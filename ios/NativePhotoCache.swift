import CryptoKit
import ImageIO
import UIKit

actor NativePhotoCache {
    static let shared = NativePhotoCache()

    private struct Request {
        let id = UUID()
        let task: Task<Data, Error>
    }

    private let byteLimit = 128 * 1024 * 1024
    private let fileLimit = 320
    private let maxAge: TimeInterval = 90 * 86_400
    private var requests: [URL: Request] = [:]

    func data(token: String, path: String, fetch: @escaping @Sendable () async throws -> Data) async throws -> Data {
        guard let destination = try? file(token: token, path: path) else { return try await fetch() }
        if let bytes = try? Data(contentsOf: destination), isPhoto(bytes) {
            try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: destination.path)
            return bytes
        }
        if let current = requests[destination] { return try await current.task.value }

        let request = Request(task: Task {
            let bytes = try await fetch()
            try Task.checkCancellation()
            guard isPhoto(bytes) else { throw URLError(.cannotDecodeContentData) }
            return bytes
        })
        requests[destination] = request
        defer {
            if requests[destination]?.id == request.id { requests.removeValue(forKey: destination) }
        }
        let bytes = try await request.task.value
        guard requests[destination]?.id == request.id else { throw CancellationError() }
        write(bytes, to: destination)
        return bytes
    }

    func store(_ bytes: Data, token: String, path: String) {
        guard let destination = try? file(token: token, path: path), isPhoto(bytes) else { return }
        write(bytes, to: destination)
    }

    func remove(token: String, path: String) {
        guard let destination = try? file(token: token, path: path) else { return }
        requests.removeValue(forKey: destination)?.task.cancel()
        try? FileManager.default.removeItem(at: destination)
    }

    func removeSession(_ token: String) {
        guard let folder = try? directory(token: token) else { return }
        for key in requests.keys.filter({ $0.deletingLastPathComponent() == folder }) {
            requests.removeValue(forKey: key)?.task.cancel()
        }
        try? FileManager.default.removeItem(at: folder)
    }

    nonisolated static func key(token: String, path: String) -> String {
        digest(token) + "/" + digest(path)
    }

    nonisolated static func thumbnail(_ bytes: Data, maxPixels: Int) -> UIImage? {
        let options: [String: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways as String: true,
            kCGImageSourceCreateThumbnailWithTransform as String: true,
            kCGImageSourceShouldCacheImmediately as String: true,
            kCGImageSourceThumbnailMaxPixelSize as String: maxPixels
        ]
        guard let source = CGImageSourceCreateWithData(bytes as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return UIImage(cgImage: image)
    }

    private func directory(token: String) throws -> URL {
        guard HeartNativeSession.valid(token) else { throw URLError(.userAuthenticationRequired) }
        return try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("HeartNoteRemotePhotos", isDirectory: true)
            .appendingPathComponent(Self.digest(token), isDirectory: true)
    }

    private func file(token: String, path: String) throws -> URL {
        try directory(token: token).appendingPathComponent(Self.digest(path)).appendingPathExtension("image")
    }

    private nonisolated static func digest(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    private func isPhoto(_ bytes: Data) -> Bool {
        guard let image = CGImageSourceCreateWithData(bytes as CFData, nil) else { return false }
        return CGImageSourceGetCount(image) > 0
    }

    private func write(_ data: Data, to destination: URL) {
        guard data.count <= byteLimit else { return }
        let folder = destination.deletingLastPathComponent()
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: destination, options: [.atomic, .completeFileProtection])
            prune(folder)
        } catch { /* The displayed photo can still be used when disk caching is unavailable. */ }
    }

    private func prune(_ folder: URL) {
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
        guard let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys)) else { return }
        let entries = files.compactMap { url -> (url: URL, size: Int, date: Date)? in
            guard let values = try? url.resourceValues(forKeys: keys), let size = values.fileSize else { return nil }
            return (url, size, values.contentModificationDate ?? .distantPast)
        }.sorted { $0.date > $1.date }
        var retainedBytes = 0
        let cutoff = Date().addingTimeInterval(-maxAge)
        for (index, item) in entries.enumerated() {
            if index >= fileLimit || item.date < cutoff || retainedBytes + item.size > byteLimit {
                try? FileManager.default.removeItem(at: item.url)
            } else {
                retainedBytes += item.size
            }
        }
    }
}
