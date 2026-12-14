import Foundation
import CryptoKit

/// Private to the single WidgetKit extension that supplies all four kinds.
/// There is no App Group, shared keychain, clipboard, or app login token here.
private struct Installation {
    let directory: URL
    let token: String
    let device: WidgetDevice
    var cache: URL { directory.appendingPathComponent("latest.json") }

    init() throws {
        let files = FileManager.default
        var folder = try files.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                   appropriateFor: nil, create: true).appendingPathComponent("HeartFeed", isDirectory: true)
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try folder.setResourceValues(flags)
        let key = folder.appendingPathComponent("device.key")
        if !files.fileExists(atPath: key.path) {
            let random = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
            // Publish only complete keys. A concurrent extension process keeps the first key.
            let staging = folder.appendingPathComponent(UUID().uuidString)
            try random.write(to: staging, options: .completeFileProtectionUntilFirstUserAuthentication)
            defer { try? files.removeItem(at: staging) }
            do { try files.moveItem(at: staging, to: key) }
            catch { if !files.fileExists(atPath: key.path) { throw error } }
        }
        let bytes = try Data(contentsOf: key)
        guard bytes.count == 32 else { throw CocoaError(.fileReadCorruptFile) }
        let value = "hw1_" + bytes.map { String(format: "%02x", $0) }.joined()
        let digest = SHA256.hash(data: Data(value.utf8)).map { String(format: "%02x", $0) }.joined()
        guard let device = WidgetDevice(id: digest) else { throw CocoaError(.fileReadCorruptFile) }
        self.device = device
        self.token = value
        self.directory = folder
    }
}

private final class DirectConnection: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct HeartFeedResult {
    let snapshot: HeartWidgetSnapshot?
    var link: WidgetDevice?
    var upgrade: WidgetDevice?
    var fetched: Date?
    var offline = false
}

actor WidgetFeed {
    static let shared = WidgetFeed()
    private struct Saved: Codable {
        let device: String
        let fetched: Date
        let snapshot: HeartWidgetSnapshot
    }
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.timeoutIntervalForRequest = 5
        config.timeoutIntervalForResource = 7
        return URLSession(configuration: config, delegate: DirectConnection(), delegateQueue: nil)
    }()
    private var current: Task<HeartFeedResult, Never>?

    func timeline() async -> HeartFeedResult {
        if let current = current { return await current.value }
        let job = Task { await Self.fetch() }
        current = job
        let result = await job.value
        current = nil
        return result
    }

    private static func fetch() async -> HeartFeedResult {
        let local = HeartWidgetSnapshotStore.readForTimeline()
        let synced = HeartWidgetSnapshotStore.synced
        let age = Date().timeIntervalSince(synced ?? .distantPast)
        let shared = local.map { value in
            HeartFeedResult(snapshot: age < 3600 ? value : value.withoutLocation,
                            fetched: synced, offline: age >= 3600)
        }
        if let shared = shared, (0..<100).contains(age) { return shared }
        guard let install = try? Installation() else {
            return shared ?? HeartFeedResult(snapshot: nil, offline: true)
        }
        let saved = (try? Data(contentsOf: install.cache)).flatMap { try? JSONDecoder().decode(Saved.self, from: $0) }
        let previous = saved?.device == install.device.id ? saved?.snapshot : nil
        let path = "https://royalgc.fun/heart-note/api/widget/feed/cards" + (previous?.knownCoverQuery ?? "")
        var request = URLRequest(url: URL(string: path)!)
        request.setValue("Bearer " + install.token, forHTTPHeaderField: "Authorization")
        do {
            let (data, response) = try await session.data(for: request)
            switch (response as? HTTPURLResponse)?.statusCode {
            case 200:
                let value = try JSONDecoder().decode(HeartWidgetSnapshot.self, from: data).reusingCover(previous)
                let record = Saved(device: install.device.id, fetched: Date(), snapshot: value.withoutLocation)
                try? JSONEncoder().encode(record).write(to: install.cache, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                if value.cards != true, let shared = shared { return shared }
                return HeartFeedResult(snapshot: value, upgrade: value.cards == true ? nil : install.device, fetched: record.fetched)
            case 401, 403:
                try? FileManager.default.removeItem(at: install.cache)
                return shared ?? HeartFeedResult(snapshot: nil, link: install.device)
            default: break
            }
        } catch { /* Retain decoration during a brief outage, never a cached map. */ }
        if let shared = shared { return shared }
        if let saved = saved, let previous = previous, (0..<86400).contains(Date().timeIntervalSince(saved.fetched)) {
            return HeartFeedResult(snapshot: previous.withoutLocation, upgrade: previous.cards == true ? nil : install.device,
                                   fetched: saved.fetched, offline: true)
        }
        return HeartFeedResult(snapshot: nil, link: install.device, offline: true)
    }
}
