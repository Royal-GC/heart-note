import AVFoundation
import CryptoKit
import ImageIO
import Photos
import PhotosUI
import SwiftUI
import UIKit
import UserNotifications
import WebKit
import WidgetKit

private func rgb(_ red: Double, _ green: Double, _ blue: Double) -> Color {
    Color(red: red / 255.0, green: green / 255.0, blue: blue / 255.0)
}

private let paper = rgb(255, 247, 240)
private let ink = rgb(65, 42, 54)
private let berry = rgb(142, 52, 86)
private let card = rgb(255, 252, 248)
private let blush = rgb(248, 224, 230)
private let lavender = rgb(239, 227, 242)
private let shortcutInk = rgb(105, 60, 112)
private let shortcutBorder = rgb(217, 189, 217)
private let muted = rgb(118, 89, 105)
private let outlineColor = rgb(238, 219, 217)

struct HeartPageTitle: View {
    let title: String
    var subtitle: String? = nil
    let symbol: String

    var body: some View {
        HStack(spacing: 6) {
            HeartGlyph(name: symbol, size: 16).foregroundColor(berry)
                .frame(width: 27, height: 27)
                .background(blush, in: RoundedRectangle(cornerRadius: 8))
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.system(size: 19, weight: .bold)).accessibilityAddTraits(.isHeader)
                if let subtitle = subtitle { Text(subtitle).font(.caption2).foregroundColor(muted) }
            }
            Spacer(minLength: 0)
        }
    }
}

private let nativePhotoThumbs: NSCache<NSString, UIImage> = {
    let cache = NSCache<NSString, UIImage>()
    cache.totalCostLimit = 32 * 1024 * 1024
    return cache
}()

private func forgetNativePhoto(_ path: String, token: String) {
    nativePhotoThumbs.removeObject(forKey: NativePhotoCache.key(token: token, path: path) as NSString)
    Task { await NativePhotoCache.shared.remove(token: token, path: path) }
}

private enum NativeMember {
    static let own = "超超"
    static let peer = "萱萱"

    static func name(mine: Bool) -> String { mine ? own : peer }
}

enum HeartNativeSession {
    static let tokenKey = "heart-note-native-token"
    static let sessionChanged = Notification.Name("heart-note-native-session-changed")
    static let openChat = Notification.Name("heart-note-open-chat")
    static let albumChanged = Notification.Name("heart-note-native-album-changed")

    static func valid(_ token: String) -> Bool {
        token.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil
    }

    static func album(_ token: String) throws -> URL {
        guard valid(token) else { throw URLError(.userAuthenticationRequired) }
        let hash = SHA256.hash(data: Data(token.utf8)).map { String(format: "%02x", $0) }.joined()
        var folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("PrivatePhotos", isDirectory: true).appendingPathComponent(hash, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var metadata = URLResourceValues()
        metadata.isExcludedFromBackup = true
        try folder.setResourceValues(metadata)
        return folder
    }

    static func importPrivatePhoto(id: String, encoded: String, token: String, millis: Double) {
        guard let id = UUID(uuidString: id), encoded.utf8.count <= 4 * 1024 * 1024,
              let bytes = Data(base64Encoded: encoded), let image = UIImage(data: bytes),
              let normalized = normalizedJPEG(image), let folder = try? album(token) else { return }
        let path = folder.appendingPathComponent(id.uuidString.lowercased()).appendingPathExtension("jpg")
        guard !FileManager.default.fileExists(atPath: path.path) else { return }
        do {
            try normalized.write(to: path, options: [.atomic, .completeFileProtection])
            if millis.isFinite && millis > 0 { try? FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSince1970: millis / 1000)], ofItemAtPath: path.path) }
            NotificationCenter.default.post(name: albumChanged, object: nil)
        } catch {}
    }
}

struct NativeError: LocalizedError {
    let status: Int
    let code: String
    var errorDescription: String? {
        switch code {
        case "unauthorized": return "信箱会话已失效。"
        case "invalid_invite", "invite_expired", "room_full": return "请核对配对码或索取一个新的配对码。"
        case "meal_slot_taken", "meal_not_current", "meal_conflict": return "这餐的照片刚刚有变化，请查看最新打卡后再试。"
        case "meal_day_closed": return "这一天的打卡已归档，可以查看和保存照片。"
        case "meal_quota_exceeded": return "吃饭打卡的照片空间已满，已有照片会保留。"
        case "photo_quota_exceeded": return "聊天照片空间已满。"
        case "vault_quota_exceeded": return "私密相册的云端空间已满。"
        case "vault_unavailable", "vault_storage_unavailable": return "私密相册暂时无法连接，稍后可再同步。"
        case "voice_quota_exceeded": return "语音空间已满。"
        case "invalid_photo": return "无法读取这张照片，请换一张试试。"
        case "photo_too_large": return "这张照片太大，请换一张较小的照片。"
        case "photo_storage_low": return "服务器照片空间不足，请稍后重试。"
        default:
            if status == 413 { return "文件太大，请换一个较小的文件。" }
            if status == 507 { return "服务器空间不足，请稍后重试。" }
            return status == 429 ? "操作太快，请稍等一下。" : "暂时没能完成，请稍后再试。"
        }
    }
}

final class HeartNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct NativeAPI: Sendable {
    static let base = "https://royalgc.fun/heart-note/api"
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.timeoutIntervalForRequest = 34
        return URLSession(configuration: config, delegate: HeartNoRedirect(), delegateQueue: nil)
    }()
    let token: String

    func json<T: Decodable>(_ path: String, _ payload: [String: Any]? = nil) async throws -> T {
        let bytes = try await data(Self.base + path, payload)
        return try JSONDecoder().decode(T.self, from: bytes)
    }

    func file(_ path: String) async throws -> Data {
        guard path.range(of: "^/heart-note/api/(photos|voices|meals/photos|vault/photos)/[a-fA-F0-9-]{36}$", options: .regularExpression) != nil else {
            throw URLError(.badURL)
        }
        return try await data(Self.base + path.dropFirst("/heart-note/api".count), nil)
    }

    // A dropped acknowledgement can arrive after the write was committed.
    // Only replay ID-backed uploads, using the exact same request body once.
    private static func perform(_ request: URLRequest, retryPhoto: Bool) async throws -> (Data, URLResponse) {
        do {
            return try await session.data(for: request)
        } catch let error as URLError where retryPhoto && (error.code == .networkConnectionLost || error.code == .timedOut) {
            try Task.checkCancellation()
            return try await session.data(for: request)
        }
    }

    private func data(_ address: String, _ payload: [String: Any]?) async throws -> Data {
        guard let url = URL(string: address) else { throw URLError(.badURL) }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        if !token.isEmpty { req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let payload = payload {
            req.httpMethod = "POST"
            req.httpBody = try JSONSerialization.data(withJSONObject: payload, options: .withoutEscapingSlashes)
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let photo = (payload?["id"] is String) && (address == Self.base + "/meals" || address == Self.base + "/photos")
        let (body, response) = try await Self.perform(req, retryPhoto: photo)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 500
        guard 200..<300 ~= code else {
            let details = (try? JSONSerialization.jsonObject(with: body)) as? [String: String]
            throw NativeError(status: code, code: details?["error"] ?? "")
        }
        return body
    }
}

private struct NativeRoom: Decodable { let paired: Bool; let invite: String? }
private struct NativeToken: Decodable { let token: String; let invite: String? }
private struct NativeFile: Decodable { let id: String; let url: String; let mime: String; let durationMs: Int? }
private struct NativeReply: Decodable { let seq: Int; let kind: String; let text: String }
private struct NativeMessage: Decodable, Identifiable {
    let id: String, kind: String, text: String, at: String
    let seq: Int
    let mine: Bool
    let photo: NativeFile?
    let voice: NativeFile?
    let voiceRead: Bool?
    let reply: NativeReply?
}
private enum ChatTimestamp {
    static let precise: ISO8601DateFormatter = {
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return parser
    }()
    static let seconds = ISO8601DateFormatter()
    static func label(_ value: String) -> String {
        guard let date = precise.date(from: value) ?? seconds.date(from: value) else { return value }
        let calendar = Calendar.autoupdatingCurrent
        let clock = date.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).locale(Locale(identifier: "zh_CN")))
        if calendar.isDateInToday(date) { return clock }
        if calendar.isDateInYesterday(date) { return "昨天 " + clock }
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        let prefix = calendar.component(.year, from: Date()) == parts.year ? "" : "\(parts.year ?? 0)年"
        return "\(prefix)\(parts.month ?? 0)月\(parts.day ?? 0)日 " + clock
    }
}

private struct NativeState: Decodable {
    let version: Int
    let retractionVersion: Int?
    let peerRead: Int?
    let ownRead: Int?
    let unread: Int?
    let peerTyping: Bool?
    let anniversary: String?
}
private struct NativeThread: Decodable { let messages: [NativeMessage]; let state: NativeState; let hasOlder: Bool? }
private struct NativeMessageWrite: Decodable { let message: NativeMessage }
private struct NativeRetractions: Decodable {
    let retractions: [Int]
    let voiceReads: [Int]?
    let version: Int
}
private struct NativeRemove: Decodable { let removed: Bool? }
private struct NativeMeal: Decodable, Identifiable {
    let id: String, date: String, meal: String
    let mine: Bool
    let photo: NativeFile
}
private struct NativeMeals: Decodable { let meals: [NativeMeal]; let today: String; let firstDay: String? }
private struct NativeMealWrite: Decodable { let meal: NativeMeal }
private struct NativeVaultPhoto: Decodable, Identifiable {
    let id: String, at: String, mime: String, url: String
    let seq: Int
    let mine: Bool?
    var file: NativeFile { NativeFile(id: id, url: url, mime: mime, durationMs: nil) }
}
private struct NativeVault: Decodable { let photos: [NativeVaultPhoto]; let hasOlder: Bool; let nextBefore: Int? }
private struct NativeVaultWrite: Decodable { let photo: NativeVaultPhoto }

private func caption(_ kind: String, _ text: String) -> String {
    switch kind {
    case "miss": return "想你了"
    case "hug": return "抱抱"
    case "goodnight": return "晚安"
    case "home": return "我到家啦"
    case "photo": return "照片"
    case "voice": return "语音"
    default: return text
    }
}

private struct ChatBubbleBounds: Equatable {
    let rect: CGRect
    let canMarkRead: Bool
}

private struct ChatRowFrames: PreferenceKey {
    static let defaultValue: [Int: ChatBubbleBounds] = [:]

    static func reduce(value: inout [Int: ChatBubbleBounds], nextValue: () -> [Int: ChatBubbleBounds]) {
        value.merge(nextValue(), uniquingKeysWith: { _, current in current })
    }
}

@MainActor private final class NativeInboxModel: ObservableObject {
    @Published var token = ""
    @Published var invite: String?
    @Published var paired = false
    @Published var messages: [NativeMessage] = []
    @Published var revoked = Set<Int>()
    let shatters = ChatShatters()
    let draft = NativeChatDraft()
    @Published var heardVoice = Set<Int>()
    @Published var roomState: NativeState?
    @Published var hasOlder = false
    @Published var status: String?
    @Published var sending = false
    @Published var reconnecting = false
    private var polling: Task<Void, Never>?
    private var typingTask: Task<Void, Never>?
    private var reading: Task<Void, Never>?
    private var lastTyping = Date.distantPast
    private var visibleRead = 0
    private var nextRead = 0
    private var cursor = 0
    private var retractionVersion = 0
    private var active = true
    private var retry: (String, String)?
    @Published private(set) var cards: HeartWidgetSnapshot?
    private var widgetRefresh: Task<Void, Never>?
    private var widgetGeneration = 0
    private var lastWidgetRead = Date.distantPast
    private var quickRetries: [String: String] = [:]
    var api: NativeAPI { NativeAPI(token: token) }
    var unread: Int { max(0, roomState?.unread ?? 0) }

    func importSession() {
        let stored = UserDefaults.standard.string(forKey: HeartNativeSession.tokenKey) ?? ""
        guard HeartNativeSession.valid(stored) else {
            HeartMessageAlerts.shared.useSession("")
            clearWidgetSnapshot()
            return
        }
        guard stored != token else { return }
        HeartMessageAlerts.shared.useSession(stored)
        polling?.cancel()
        polling = nil
        reading?.cancel()
        reading = nil
        let previous = token
        if !previous.isEmpty {
            clearWidgetSnapshot()
            nativePhotoThumbs.removeAllObjects()
            Task { await NativePhotoCache.shared.removeSession(previous) }
        }
        token = stored
        paired = false
        quickRetries.removeAll()
        shatters.detach()
        messages = []; revoked = []; heardVoice = []; roomState = nil
        cursor = 0; retractionVersion = 0; visibleRead = 0; nextRead = 0
        begin()
    }

    func foreground(_ enabled: Bool) {
        active = enabled
        if enabled { begin(); scheduleRead(); refreshWidgets(force: true) }
        else {
            polling?.cancel(); polling = nil; typingChanged("")
            reading?.cancel(); reading = nil
            widgetRefresh?.cancel()
            widgetRefresh = nil
        }
    }

    func refreshWidgets(force: Bool = false) {
        guard active, paired, !token.isEmpty else { return }
        // The shared cover preview must also work after third-party signing.
        // The extension always keeps its own restricted credential.
        if !HeartWidgetSnapshotStore.canShare && force { WidgetCenter.shared.reloadAllTimelines() }
        if !force && (widgetRefresh != nil || Date().timeIntervalSince(lastWidgetRead) < 60) { return }
        widgetRefresh?.cancel()
        widgetGeneration += 1
        let generation = widgetGeneration
        let connection = api
        widgetRefresh = Task {
            defer { if widgetGeneration == generation { widgetRefresh = nil } }
            let previous = cards
            let path = "/widget/cards" + (previous?.knownCoverQuery ?? "")
            guard let value: HeartWidgetSnapshot = try? await connection.json(path),
                  !Task.isCancelled, token == connection.token, paired, active else { return }
            let snapshot = value.reusingCover(previous)
            lastWidgetRead = Date()
            let changed = snapshot != previous
            if changed { cards = snapshot }
            if HeartWidgetSnapshotStore.write(snapshot) || (changed && !force && !HeartWidgetSnapshotStore.canShare) {
                WidgetCenter.shared.reloadAllTimelines()
            }
        }
    }

    func coverSaved(_ jpeg: Data?) {
        // Invalidate any older read and show the accepted photo immediately.
        // A failed follow-up fetch must not undo a successful write.
        widgetRefresh?.cancel()
        widgetGeneration += 1
        widgetRefresh = nil
        var value = cards ?? HeartWidgetSnapshot(anniversary: roomState?.anniversary, peerCooking: false)
        value.coverJPEG = jpeg
        value.coverKey = jpeg.map { SHA256.hash(data: $0).map { String(format: "%02x", $0) }.joined() }
        cards = value
        refreshWidgets(force: true)
    }

    private func clearWidgetSnapshot() {
        widgetRefresh?.cancel()
        widgetRefresh = nil
        lastWidgetRead = .distantPast
        cards = nil
        if HeartWidgetSnapshotStore.clear() { WidgetCenter.shared.reloadAllTimelines() }
    }

    func pair(_ code: String? = nil) async {
        guard !sending else { return }
        sending = true
        defer { sending = false }
        do {
            let response: NativeToken = try await NativeAPI(token: "").json(code == nil ? "/rooms" : "/join", code.map { ["invite": $0] } ?? [:])
            UserDefaults.standard.set(response.token, forKey: HeartNativeSession.tokenKey)
            invite = response.invite
            importSession()
            NotificationCenter.default.post(name: HeartNativeSession.sessionChanged, object: nil)
        } catch { status = error.localizedDescription }
    }

    func visible(_ item: NativeMessage) {
        guard active, !item.mine, item.kind != "retracted", item.kind != "voice", item.seq > nextRead else { return }
        nextRead = item.seq
        scheduleRead()
    }

    private func scheduleRead() {
        guard active, paired, reading == nil, nextRead > visibleRead else { return }
        let connection = api
        reading = Task {
            try? await Task.sleep(nanoseconds: 200_000_000)
            guard !Task.isCancelled, connection.token == token else { return }
            guard nextRead > visibleRead else { reading = nil; return }
            let seq = nextRead
            let result: NativeState? = try? await connection.json("/state", ["read": seq])
            guard !Task.isCancelled, token == connection.token else { return }
            reading = nil
            guard let result = result else { return }
            visibleRead = max(visibleRead, seq)
            merge(result)
            scheduleRead()
        }
    }

    func typingChanged(_ text: String) {
        guard paired else { return }
        let typing = !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if typing && Date().timeIntervalSince(lastTyping) < 3 { return }
        if !typing && lastTyping == .distantPast { return }
        lastTyping = typing ? Date() : .distantPast
        typingTask?.cancel()
        let transport = api
        typingTask = Task {
            if let result: NativeState = try? await transport.json("/state", ["typing": typing]),
               !Task.isCancelled, transport.token == token { merge(result) }
        }
    }

    func older() async {
        guard hasOlder, let first = messages.first else { return }
        do {
            let result: NativeThread = try await api.json("/messages?before=\(first.seq)")
            hasOlder = result.hasOlder ?? false
            merge(result.messages)
        } catch { status = error.localizedDescription }
    }

    func retract(_ item: NativeMessage) async {
        do {
            let connection = api
            let response: NativeMessageWrite = try await connection.json("/messages/retract", ["seq": item.seq])
            guard token == connection.token else { return }
            applyRetractions([item.seq], connection: connection)
            merge([response.message])
        } catch { status = error.localizedDescription }
    }

    func send(text: String = "", reply: Int? = nil, miss: Bool = false, data: Data? = nil, duration: Int? = nil, quick: Bool = false) async -> Bool {
        guard !sending, paired else { return false }
        sending = true
        defer { sending = false }
        let path: String
        var payload: [String: Any]
        if let data = data {
            path = duration == nil ? "/photos" : "/voices"
            payload = ["data": data.base64EncodedString(), "mime": duration == nil ? "image/jpeg" : "audio/mp4"]
            if let duration = duration { payload["durationMs"] = duration }
        } else {
            path = "/messages"
            payload = ["kind": miss ? "miss" : "note"]
            if !miss { payload["text"] = text }
            if quick { payload["quick"] = true }
        }
        let draftKey = data == nil ? "\(miss):\(reply ?? 0):\(text)" : nil
        let existingId = quick ? quickRetries[text] : (draftKey != nil && draftKey == retry?.0 ? retry?.1 : nil)
        let id = existingId ?? UUID().uuidString
        payload["id"] = id.lowercased()
        if let reply = reply { payload["replyTo"] = reply }
        let connection = api
        do {
            let result: NativeMessageWrite = try await connection.json(path, payload)
            guard connection.token == token else { return false }
            if let data = data, let photo = result.message.photo {
                await NativePhotoCache.shared.store(data, token: connection.token, path: photo.url)
                guard connection.token == token else { return false }
            }
            if quick { quickRetries[text] = nil }
            else { retry = nil }
            merge([result.message])
            return true
        } catch {
            guard connection.token == token else { return false }
            if quick { quickRetries[text] = id }
            else if let draftKey = draftKey { retry = (draftKey, id) }
            status = error.localizedDescription
            return false
        }
    }

    func saveAnniversary(_ date: Date) async -> Bool {
        do {
            let state: NativeState = try await api.json("/state", ["anniversary": ShanghaiDay.encode(date)])
            merge(state)
            refreshWidgets(force: true)
            return true
        } catch {
            status = error.localizedDescription
            return false
        }
    }

    private func begin() {
        guard active, !token.isEmpty, polling == nil else { return }
        let connection = api
        polling = Task { await poll(connection) }
    }

    private func poll(_ connection: NativeAPI) async {
        var backoff = 0
        while !Task.isCancelled && token == connection.token {
            do {
                if !paired {
                    let room: NativeRoom = try await connection.json("/room")
                    guard !Task.isCancelled else { return }
                    paired = room.paired; invite = room.invite
                    if !paired { clearWidgetSnapshot(); try await Task.sleep(nanoseconds: 4_000_000_000); continue }
                    refreshWidgets(force: true)
                }
                let needsHistory = roomState == nil
                let path = needsHistory ? "/messages" : "/messages?after=\(cursor)&wait=18&state=\(roomState?.version ?? 0)"
                let result: NativeThread = try await connection.json(path)
                guard !Task.isCancelled, token == connection.token else { return }
                cursor = max(cursor, result.messages.last?.seq ?? 0)
                if let older = result.hasOlder { hasOlder = older }
                merge(result.state); merge(result.messages)
                if !needsHistory && unread > 0 {
                    let fresh = result.messages.filter { !$0.mine && $0.kind != "retracted" && $0.seq > visibleRead }
                    if let latest = fresh.last { HeartMessageAlerts.shared.enqueue(latest.seq, count: fresh.count) }
                }
                scheduleRead()
                let newHeart = !needsHistory && result.messages.contains {
                    !$0.mine && ($0.kind == "miss" || ($0.kind == "note" && $0.text == "想你了"))
                }
                refreshWidgets(force: newHeart)
                while retractionVersion < (result.state.retractionVersion ?? 0) {
                    let history: NativeRetractions = try await connection.json("/retractions?after=\(retractionVersion)")
                    guard !Task.isCancelled else { return }
                    applyRetractions(history.retractions, connection: connection)
                    if let receipts = history.voiceReads { heardVoice.formUnion(receipts) }
                    guard history.version > retractionVersion else { break }
                    retractionVersion = history.version
                }
                reconnecting = false
                backoff = 0
            } catch let error as NativeError where error.status == 401 {
                guard !Task.isCancelled, token == connection.token else { return }
                UserDefaults.standard.removeObject(forKey: HeartNativeSession.tokenKey)
                HeartMessageAlerts.shared.useSession("")
                clearWidgetSnapshot()
                nativePhotoThumbs.removeAllObjects()
                reading?.cancel(); reading = nil
                token = ""; invite = nil; paired = false; messages = []; polling = nil; roomState = nil
                status = error.localizedDescription
                Task { await NativePhotoCache.shared.removeSession(connection.token) }
                return
            } catch {
                guard !Task.isCancelled else { return }
                reconnecting = true
                backoff = min(backoff + 1, 5)
                try? await Task.sleep(nanoseconds: UInt64(backoff) * 1_000_000_000)
            }
        }
    }

    private func applyRetractions(_ sequences: [Int], connection: NativeAPI) {
        let changed = Set(sequences).subtracting(revoked)
        guard !changed.isEmpty else { return }
        // Snapshot the visible bubbles before the list removes or reflows any row.
        // A local response and the long poll may report the same sequence.
        for item in messages where changed.contains(item.seq) {
            if active && item.kind != "retracted" { shatters.emit(item.seq, mine: item.mine) }
            if let photo = item.photo { forgetNativePhoto(photo.url, token: connection.token) }
        }
        if messages.contains(where: {
            changed.contains($0.seq) && !$0.mine && ($0.kind == "miss" || ($0.kind == "note" && $0.text == "想你了"))
        }) { refreshWidgets(force: true) }
        revoked.formUnion(changed)
    }

    private func merge(_ arrived: [NativeMessage]) {
        guard !arrived.isEmpty else { return }
        var bySequence = Dictionary(uniqueKeysWithValues: messages.map { ($0.seq, $0) })
        let removals = arrived.filter { $0.kind == "retracted" && bySequence[$0.seq] != nil }.map(\.seq)
        if !removals.isEmpty { applyRetractions(removals, connection: api) }
        for message in arrived { bySequence[message.seq] = message }
        messages = bySequence.values.sorted { $0.seq < $1.seq }
    }

    private func merge(_ state: NativeState) {
        guard state.version >= (roomState?.version ?? 0) else { return }
        visibleRead = max(visibleRead, state.ownRead ?? 0)
        roomState = state
        if let unread = state.unread { HeartMessageAlerts.shared.sync(unread: max(0, unread), readThrough: visibleRead) }
    }
}

// Only the input and send button observe keystrokes. Relaying every marked-text
// edit through the entire conversation forces a layout pass on all visible rows.
@MainActor private final class NativeChatDraft: ObservableObject {
    private static let key = "hearted-draft"
    @Published var text = UserDefaults.standard.string(forKey: NativeChatDraft.key) ?? "" {
        didSet {
            guard text != oldValue else { return }
            save?.cancel()
            if text.isEmpty { persist(); return }
            save = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 250_000_000)
                if !Task.isCancelled { self?.persist() }
            }
        }
    }
    private var save: Task<Void, Never>?

    func persist() {
        save?.cancel()
        save = nil
        if UserDefaults.standard.string(forKey: Self.key) != text {
            UserDefaults.standard.set(text, forKey: Self.key)
        }
    }
}

private struct NativeTextEntry: View {
    @ObservedObject var draft: NativeChatDraft
    @Binding var composing: Bool
    @State private var height: CGFloat = 44
    let fontSize: CGFloat
    let sending: Bool
    let typing: (String) -> Void
    let send: () -> Void

    var body: some View {
        HStack(spacing: 5) {
            ZStack(alignment: .leading) {
                if draft.text.isEmpty {
                    Text("说点什么…").font(.system(size: fontSize)).foregroundColor(muted)
                        .padding(.leading, 10).allowsHitTesting(false).accessibilityHidden(true)
                }
                HeartDraftEditor(text: $draft.text, focused: $composing, height: $height, fontSize: fontSize)
            }
            .frame(height: height)
            .background(paper, in: RoundedRectangle(cornerRadius: 14))
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(outlineColor).allowsHitTesting(false) }
            .onChange(of: draft.text) { if composing { typing($0) } }
            let disabled = draft.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || sending
            Button(action: send) {
                Text("发送").font(.system(size: 15, weight: .semibold)).foregroundColor(.white)
                    .frame(width: 57, height: 44).background(berry.opacity(disabled ? 0.5 : 1), in: RoundedRectangle(cornerRadius: 14))
            }.buttonStyle(.plain).disabled(disabled)
        }.onDisappear { draft.persist() }
    }
}

struct HeartNativeRoot: View {
    static var windowBackground: UIColor { UIColor(paper) }

    @EnvironmentObject private var lifecycle: HeartSceneLifecycle
    private var phase: ScenePhase { lifecycle.phase }
    @StateObject private var model = NativeInboxModel()
    @StateObject private var audio = NativeAudio()
    @StateObject private var location = HeartLocation()
    @StateObject private var chatScroll = HeartChatScroll()
    @AppStorage("hearted-font-size") private var fontSize = 18.0
    @AppStorage("hearted-spacing") private var spacing = 5.0
    @AppStorage("hearted-wall-transparency") private var transparency = 0.0
    @AppStorage("hearted-wall-style") private var wallpaper = "petals"
    @State private var composing = false
    @StateObject private var homeDraftNavigation = HomeDraftNavigation()
    @State private var tab = Tab.chat
    @State private var photoTab = PhotoTab.meals
    @State private var inviteCode = ""
    @State private var pendingShortcut: String?
    @State private var deliveredShortcuts: Set<String> = []
    @StateObject private var settingsBookmark = SettingsBookmark()
    @State private var savingCover = false
    @State private var removeCover = false
    @State private var coverNotice = ""
    @State private var voiceDraft: (bytes: Data, duration: Int)?
    @State private var voiceMode = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var voicePressed = false
    @State private var voiceCancelled = false
    @State private var voiceFeedback = ""
    @State private var quoted: NativeMessage?
    @State private var removal: NativeMessage?
    @State private var selected: PickRequest?
    @State private var preview: NativeImage?
    @State private var wallPhoto: UIImage?
    @State private var anniversary = Date()
    @State private var editingAnniversary = false
    @State private var savingAnniversary = false
    @State private var photoRefresh = 0
    @State private var uploadingMeal: String?
    @StateObject private var vaultBatch = NativeVaultBatch()
    @State private var mealPresentation = 0

    private enum Tab: String, CaseIterable {
        case chat = "聊天", photos = "照片", home = "小家", location = "位置", settings = "设置"
        var symbol: String {
            switch self { case .chat: return "chat"; case .photos: return "photos"; case .home: return "home"; case .location: return "location"; case .settings: return "settings" }
        }
    }
    private enum PhotoTab { case meals, vault }
    private enum Destination { case chat, wallpaper, cover, vault, meal(String, String?, String) }
    private struct PickRequest: Identifiable {
        let id = UUID()
        let destination: Destination
        let camera: Bool
        var isCover: Bool {
            if case .cover = destination { return true }
            return false
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            if model.paired {
                screen.frame(maxWidth: .infinity, maxHeight: .infinity)
                navigation
            } else { onboarding.frame(maxWidth: .infinity, maxHeight: .infinity) }
        }
        .background {
            paper.ignoresSafeArea()
        }
        .foregroundColor(ink)
        .tint(berry)
        .preferredColorScheme(.light)
        .task { model.importSession(); readWallpaper() }
        .onChange(of: phase) { value in
            model.foreground(value == .active)
            updateMessageAlerts(requestPermission: true)
            location.configure(token: model.paired ? model.token : "", active: value == .active)
            if value != .active {
                model.draft.persist()
                composing = false
                finishVoiceHold(false)
            }
            if value == .background { audio.cancel() }
        }
        .onChange(of: composing) { value in
            if !value { model.draft.persist() }
            model.typingChanged(value ? model.draft.text : "")
        }
        .onChange(of: tab) { _ in updateMessageAlerts() }
        .onChange(of: model.token) { _ in
            selected = nil
            uploadingMeal = nil
            vaultBatch.cancel()
        }
        .onChange(of: model.paired) { paired in
            updateMessageAlerts(requestPermission: true)
            location.configure(token: paired ? model.token : "", active: phase == .active)
        }
        .onOpenURL { url in if url.scheme == "heartnote" && url.host == "inbox" { tab = .chat } }
        .onAppear {
            location.configure(token: model.paired ? model.token : "", active: phase == .active)
            openWidget(lifecycle.widgetLink)
            if lifecycle.pendingDevice != nil { settingsBookmark.jump(bottom: true); tab = .settings }
            updateMessageAlerts(requestPermission: true)
        }
        .onChange(of: lifecycle.pendingDevice) { device in
            if device != nil {
                composing = false; audio.cancel(); preview = nil; selected = nil; removal = nil
                settingsBookmark.jump(bottom: true)
                tab = .settings
            }
        }
        .onChange(of: lifecycle.widgetLink) { openWidget($0) }
        .onReceive(NotificationCenter.default.publisher(for: HeartNativeSession.sessionChanged)) { _ in model.importSession() }
        .onReceive(NotificationCenter.default.publisher(for: HeartNativeSession.openChat)) { _ in
            preview = nil; selected = nil; removal = nil; model.status = nil; tab = .chat
        }
        .sheet(item: $selected) { pick in
            if case .vault = pick.destination {
                NativeVaultPicker { providers in
                    guard selected?.id == pick.id else { return }
                    selected = nil
                    vaultBatch.start(api: model.api, selection: providers)
                }.ignoresSafeArea()
            } else if pick.camera {
                NativeCamera(failed: { pickFailed(pick) }) { finishPick($0, pick: pick) }.ignoresSafeArea()
            } else {
                NativeAlbumPicker(cover: pick.isCover, failed: { pickFailed(pick) }) {
                    finishPick($0, pick: pick)
                }.ignoresSafeArea()
            }
        }
        .sheet(item: $preview) { item in
            VStack(spacing: 16) {
                Image(uiImage: item.image).resizable().scaledToFit().frame(maxWidth: .infinity, maxHeight: .infinity)
                HStack {
                    Button("关闭") { preview = nil }
                    Spacer()
                    Button("存到系统相册") { Task { await save(item.image) } }
                }.padding(.horizontal, 7)
            }.padding(20).background(paper.ignoresSafeArea())
        }
        .alert("心上铃", isPresented: Binding(get: { model.status != nil }, set: { if !$0 { model.status = nil } })) {
            Button("好", role: .cancel) { model.status = nil }
        } message: { Text(model.status ?? "") }
        .confirmationDialog("撤回这条消息？", isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } }), titleVisibility: .visible) {
            if let item = removal { Button("撤回", role: .destructive) { Task { await model.retract(item) } } }
        }
    }

    private func updateMessageAlerts(requestPermission: Bool = false) {
        let pairedInForeground = phase == .active && model.paired
        HeartMessageAlerts.shared.setBannerAllowed(pairedInForeground && tab != .chat)
        if pairedInForeground && requestPermission {
            Task { await HeartMessageAlerts.shared.authorize(manual: false) }
        }
    }

    private func openWidget(_ link: HeartWidgetLink?) {
        guard let link = link else { return }
        composing = false; audio.cancel(); preview = nil; selected = nil; removal = nil
        switch link.destination {
        case .anniversary: settingsBookmark.jump(bottom: false); tab = .settings
        case .miss: tab = .chat
        case .location: tab = .location
        case .home: tab = .home
        }
    }

    @ViewBuilder private var screen: some View {
        switch tab {
        case .chat: chat
        case .photos: photos
        case .location: HeartLocationScreen(model: location)
        case .settings: settings
        case .home:
            NativeHomeScreen(token: model.token, draftNavigation: homeDraftNavigation, openMeals: { tab = .photos; photoTab = .meals },
                             didWrite: { model.refreshWidgets(force: true) })
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .ignoresSafeArea(.container, edges: [.top, .leading, .trailing])
        }
    }

    private var navigation: some View {
        HStack(spacing: 7) {
            ForEach(Tab.allCases, id: \.self) { destination in
                Button {
                    if destination != .chat { composing = false; audio.cancel(); model.typingChanged("") }
                    if tab == .home && destination != .home {
                        homeDraftNavigation.leave { tab = destination }
                    } else { tab = destination }
                } label: {
                    VStack(spacing: 2) {
                        HeartGlyph(name: destination.symbol, size: 24)
                        Text(destination.rawValue).font(.system(size: 12, weight: .medium))
                    }
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .foregroundColor(tab == destination ? berry : muted)
                    .background(tab == destination ? blush : Color.clear, in: RoundedRectangle(cornerRadius: 15))
                    .overlay(alignment: .top) {
                        if destination == .chat, model.unread > 0 {
                            Text(model.unread > 99 ? "99+" : String(model.unread))
                                .font(.system(size: 10, weight: .semibold, design: .monospaced))
                                .foregroundColor(.white).padding(.horizontal, 4).frame(minWidth: 17, minHeight: 17)
                                .background(berry, in: Capsule()).offset(x: 23, y: 1)
                                .accessibilityHidden(true).allowsHitTesting(false)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("tab." + destination.symbol)
                .accessibilityLabel(destination == .chat && model.unread > 0
                                    ? "聊天，\(model.unread) 条未读消息" : destination.rawValue)
                .accessibilityAddTraits(tab == destination ? .isSelected : [])
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 5)
        .background(alignment: .top) { card.ignoresSafeArea(edges: .bottom) }
        .overlay(alignment: .top) { Rectangle().fill(outlineColor).frame(height: 1) }
    }

    private var onboarding: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Image(systemName: "tray.full.fill").font(.system(size: 44)).foregroundColor(berry)
                Text("心上铃").font(.system(size: 40, weight: .semibold, design: .serif))
                if let invite = model.invite {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("把配对码发给对方").font(.headline)
                        Text(invite).font(.system(size: 28, weight: .semibold, design: .monospaced)).textSelection(.enabled)
                        Button("复制配对码") { UIPasteboard.general.string = invite }.buttonStyle(.bordered)
                    }.padding(16).frame(maxWidth: .infinity, alignment: .leading).background(card, in: RoundedRectangle(cornerRadius: 15))
                } else if model.token.isEmpty {
                    Button { Task { await model.pair() } } label: {
                        Text("创建两人信箱").foregroundColor(.white).frame(maxWidth: .infinity)
                    }
                        .buttonStyle(.borderedProminent).controlSize(.large)
                    TextField("输入对方的配对码", text: $inviteCode).textInputAutocapitalization(.characters).autocorrectionDisabled().textFieldStyle(.roundedBorder)
                    Button("用配对码加入") { Task { await model.pair(inviteCode.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }) } }
                        .buttonStyle(.bordered).disabled(inviteCode.isEmpty)
                } else { ProgressView("正在打开信箱…") }
            }.padding(24).frame(maxWidth: 540, alignment: .leading).disabled(model.sending)
        }
    }

    private var chat: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                quickChatButton("想你了", identifier: "chat.miss") { HeartGlyph(name: "heart", size: 15) }
                quickChatButton("在干嘛", identifier: "chat.quick.ask") { HeartGlyph(name: "chat", size: 15) }
                quickChatButton("工作中", identifier: "chat.quick.work") { Image(systemName: "briefcase").font(.system(size: 14)) }
                quickChatButton("晚安啦", identifier: "chat.quick.goodnight") { Image(systemName: "moon").font(.system(size: 14)) }
            }
                .disabled(model.sending || pendingShortcut != nil)
                .padding(.horizontal, 14).padding(.vertical, 4)
                .background(card)
                .overlay(alignment: .bottom) { Rectangle().fill(outlineColor).frame(height: 1).allowsHitTesting(false) }
            chatConversation
            .contentShape(Rectangle())
            .background { chatWallpaper.clipped().allowsHitTesting(false) }
            .overlay(alignment: .top) {
                if let status = model.reconnecting ? "正在重连…" : model.roomState?.peerTyping == true ? "\(NativeMember.peer)正在输入…" : nil {
                    Text(status).font(.caption).foregroundColor(muted)
                        .padding(.horizontal, 9).padding(.vertical, 4)
                        .background(card, in: Capsule()).padding(.top, 4).allowsHitTesting(false)
                }
            }
            .clipped()
            composer
        }
    }

    private func chatMessages(width: CGFloat, loadOlder: @escaping () -> Void) -> some View {
        LazyVStack(spacing: spacing) {
            if model.hasOlder { Button("查看更早的消息", action: loadOlder).font(.caption).buttonStyle(.bordered) }
            let visible = model.messages.filter { $0.kind != "retracted" && !model.revoked.contains($0.seq) }
            if visible.isEmpty {
                Text("还没有消息").font(.subheadline).foregroundColor(ink.opacity(0.65)).padding(30)
            }
            ForEach(visible, id: \.seq) { item in
                bubble(item, photoWidth: min(216, max(1, width - 90))).id(item.seq)
                    .transition(.identity)
            }
        }.padding(12)
    }

    private func dismissChatKeyboard() {
        composing = false
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }

    private var chatConversation: some View {
        GeometryReader { viewport in
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(spacing: 0) {
                        chatMessages(width: viewport.size.width) {
                            guard let oldest = model.messages.first?.seq else { return }
                            chatScroll.keepReadingHistory()
                            Task {
                                await model.older()
                                if let first = model.messages.first?.seq, first < oldest {
                                    proxy.scrollTo(oldest, anchor: .top)
                                }
                            }
                        }
                        Color.clear.frame(height: 1).id("bottom")
                    }
                    .frame(minHeight: viewport.size.height, alignment: .bottom)
                    .background { HeartChatScrollAnchor(scroll: chatScroll).allowsHitTesting(false) }
                }
                .coordinateSpace(name: "chatViewport")
                .onPreferenceChange(ChatRowFrames.self) { rows in
                    model.shatters.frames = rows
                    markVisibleChatRows(rows, viewport: viewport.size)
                    updateReturnButton(rows, height: viewport.size.height)
                }
                .overlay {
                    if !reduceMotion && phase == .active {
                        ChatShatterLayer(store: model.shatters)
                            .allowsHitTesting(false).accessibilityHidden(true).clipped()
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    if chatScroll.showReturn {
                        Button {
                            chatScroll.jumpToLatest()
                            proxy.scrollTo("bottom", anchor: .bottom)
                        } label: {
                            Label("回到最新", systemImage: "arrow.down")
                                .font(.caption.weight(.medium)).padding(.horizontal, 12).padding(.vertical, 9)
                                .background(card, in: Capsule())
                                .overlay(Capsule().strokeBorder(outlineColor))
                        }
                        .accessibilityIdentifier("chat.latest")
                        .padding(.leading, 12).padding(.bottom, 8)
                    }
                }
                .onChange(of: viewport.size) { size in
                    chatScroll.viewportChanged()
                    updateReturnButton(model.shatters.frames, height: size.height)
                }
                .onChange(of: composing) { _ in chatScroll.viewportChanged() }
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidChangeFrameNotification)) { _ in
                    chatScroll.viewportChanged()
                }
                .onDisappear { model.shatters.detach() }
                .onAppear {
                    chatScroll.jumpToLatest()
                    proxy.scrollTo("bottom", anchor: .bottom)
                }
                .onChange(of: model.revoked) { _ in
                    updateReturnButton(model.shatters.frames, height: viewport.size.height)
                }
                .onChange(of: model.messages.last?.seq) { _ in
                    updateReturnButton(model.shatters.frames, height: viewport.size.height)
                    if model.messages.last?.mine == true {
                        chatScroll.jumpToLatest()
                        proxy.scrollTo("bottom", anchor: .bottom)
                    } else if chatScroll.followsLatest {
                        chatScroll.viewportChanged()
                    }
                }
            }
        }
    }

    private func updateReturnButton(_ rows: [Int: ChatBubbleBounds], height: CGFloat) {
        // Lazy stacks only report mounted rows. Compare with the actual five
        // newest bubbles, including messages that haven't been mounted yet.
        let last = rows.filter { $0.value.rect.minY < height && $0.value.rect.maxY > 0 }.keys.max() ?? Int.max
        var count = 0
        for item in model.messages.reversed() {
            if item.seq <= last || count == 5 { break }
            if item.kind != "retracted" && !model.revoked.contains(item.seq) { count += 1 }
        }
        chatScroll.updateReturnButton(enoughHidden: count == 5)
    }

    private func markVisibleChatRows(_ rows: [Int: ChatBubbleBounds], viewport: CGSize) {
        guard tab == .chat, phase == .active else { return }
        let visible = CGRect(origin: .zero, size: viewport)
        var latest = 0
        for (seq, bounds) in rows where bounds.canMarkRead {
            let frame = bounds.rect
            let overlap = visible.intersection(frame)
            if frame.height > 0 && !overlap.isNull && overlap.height >= min(64, frame.height / 2) { latest = max(latest, seq) }
        }
        if latest > 0, let item = model.messages.last(where: { $0.seq == latest }) { model.visible(item) }
    }

    private func quickChatButton<Icon: View>(_ text: String, identifier: String, @ViewBuilder icon: () -> Icon) -> some View {
        let delivered = deliveredShortcuts.contains(text)
        let pending = pendingShortcut == text
        return Button {
            guard pendingShortcut == nil, !delivered else { return }
            pendingShortcut = text
            Task {
                let miss = identifier == "chat.miss"
                let ok = await model.send(text: miss ? "" : text, miss: miss, quick: !miss)
                pendingShortcut = nil
                guard ok else { return }
                deliveredShortcuts.insert(text)
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                try? await Task.sleep(nanoseconds: 1_600_000_000)
                deliveredShortcuts.remove(text)
            }
        } label: {
            quickChatLabel(delivered ? "已送出" : pending ? "发送中" : text) {
                if delivered { HeartGlyph(name: "check", size: 15) }
                else { icon() }
            }
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.16), value: delivered)
        }
        .buttonStyle(ShortcutPress())
        .accessibilityLabel(delivered ? "已送出" + text : text)
        .accessibilityIdentifier(identifier)
        .disabled(delivered)
    }

    private struct ShortcutPress: ButtonStyle {
        @Environment(\.accessibilityReduceMotion) var reduceMotion
        func makeBody(configuration: Configuration) -> some View {
            configuration.label
                .scaleEffect(configuration.isPressed && !reduceMotion ? 0.94 : 1)
                .opacity(configuration.isPressed ? 0.78 : 1)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.14), value: configuration.isPressed)
        }
    }

    private func quickChatLabel<Icon: View>(_ text: String, @ViewBuilder icon: () -> Icon) -> some View {
        VStack(spacing: 3) {
            icon().frame(height: 16).accessibilityHidden(true)
            Text(text).font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity, minHeight: 44)
        .foregroundColor(berry).background(blush, in: RoundedRectangle(cornerRadius: 12)).contentShape(Rectangle())
    }

    private var chatWallpaper: some View {
        GeometryReader { geometry in
            ZStack {
                paper
                if wallpaper == "photo", let image = wallPhoto {
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(width: geometry.size.width, height: geometry.size.height).clipped().opacity(1-transparency)
                } else if wallpaper != "plain" {
                    let tone = wallpaper == "moon" ? lavender : wallpaper == "leaf" ? Color.green.opacity(0.12) : blush
                    LinearGradient(colors: [tone, paper], startPoint: .topLeading, endPoint: .bottomTrailing).opacity(1-transparency)
                }
            }
        }
    }

    private func bubble(_ item: NativeMessage, photoWidth: CGFloat) -> some View {
        let revoked = item.kind == "retracted" || model.revoked.contains(item.seq)
        let shortcut = revoked ? nil : ChatShortcut(kind: item.kind, text: item.text)
        let outgoing = item.mine && shortcut == nil && !revoked
        let photo = revoked ? nil : item.photo
        return HStack {
            if item.mine { Spacer(minLength: 44) }
            VStack(alignment: item.mine ? .trailing : .leading, spacing: 4) {
                if !revoked, let quote = item.reply {
                    Text(model.revoked.contains(quote.seq) ? "原消息已撤回" : caption(quote.kind, quote.text))
                        .lineLimit(1).font(.caption).padding(5).background(outgoing ? Color.white.opacity(0.18) : blush, in: RoundedRectangle(cornerRadius: 6))
                }
                if let file = photo {
                    NativeRemotePhoto(file: file, token: model.token, previewWidth: photoWidth) {
                        preview = NativeImage(image: $0)
                    }
                } else if !revoked, let voice = item.voice {
                    Button {
                        Task {
                            do {
                                let data = try await model.api.file(voice.url)
                                guard !model.revoked.contains(item.seq) else { return }
                                try audio.play(data)
                            } catch { model.status = "语音暂时无法播放。" }
                        }
                    } label: { Label("\(max(1, (voice.durationMs ?? 0) / 1000)) 秒", systemImage: "waveform") }
                        .buttonStyle(.bordered)
                } else {
                    HStack(spacing: 6) {
                        if let shortcut = shortcut { quickMessageIcon(shortcut) }
                        Text(revoked ? "消息已撤回" : caption(item.kind, item.text))
                            .font(.system(size: fontSize, weight: shortcut == nil ? .regular : .semibold))
                            .textSelection(.enabled)
                    }
                }
                HStack(spacing: 5) {
                    Text(ChatTimestamp.label(item.at))
                    if item.mine && !revoked {
                        let read = item.voice != nil ? (item.voiceRead == true || model.heardVoice.contains(item.seq))
                                                     : (model.roomState?.peerRead ?? 0) >= item.seq
                        Text(read ? "已读" : "未读")
                    }
                }.font(.caption2.monospacedDigit()).foregroundColor(outgoing ? .white.opacity(0.88) : muted)
            }
            .foregroundColor(shortcut != nil ? shortcutInk : outgoing ? .white : revoked ? muted : ink)
            .padding(.horizontal, photo == nil ? 11 : 6).padding(.vertical, photo == nil ? 7 : 5)
            .background(shortcut != nil ? lavender : outgoing ? berry : card, in: RoundedRectangle(cornerRadius: 16))
            .overlay {
                RoundedRectangle(cornerRadius: 16).strokeBorder(shortcut != nil ? shortcutBorder : outgoing ? berry : outlineColor)
                    .allowsHitTesting(false)
            }
            .background {
                // This view includes the bubble padding, quote and timestamp.
                // The outside alignment spacer must never contribute pixels.
                GeometryReader { bubble in
                    Color.clear.preference(key: ChatRowFrames.self, value: [
                        item.seq: ChatBubbleBounds(rect: bubble.frame(in: .named("chatViewport")),
                                                   canMarkRead: !item.mine && item.kind != "voice")
                    ])
                }
            }
            .contextMenu {
                if !revoked {
                    Button {
                        quoted = item
                        if voiceDraft == nil && !audio.recording { voiceMode = false; composing = true }
                    } label: { Label("引用", systemImage: "arrowshape.turn.up.left") }
                    if item.mine { Button(role: .destructive) { removal = item } label: { Label("撤回", systemImage: "arrow.uturn.backward") } }
                }
            }
            if !item.mine { Spacer(minLength: 44) }
        }
    }

    private enum ChatShortcut {
        case miss, ask, work, goodnight

        init?(kind: String, text: String) {
            switch (kind, text) {
            case ("miss", _), ("note", "想你了"): self = .miss
            case ("note", "在干嘛"): self = .ask
            case ("note", "工作中"): self = .work
            case ("goodnight", _), ("note", "晚安啦"): self = .goodnight
            default: return nil
            }
        }
    }

    @ViewBuilder private func quickMessageIcon(_ shortcut: ChatShortcut) -> some View {
        switch shortcut {
        case .miss: HeartGlyph(name: "heart", size: 18)
        case .ask: HeartGlyph(name: "chat", size: 18)
        case .work: Image(systemName: "briefcase").font(.system(size: 17)).accessibilityHidden(true)
        case .goodnight: Image(systemName: "moon").font(.system(size: 17)).accessibilityHidden(true)
        }
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 5) {
            if let quoted = quoted {
                HStack {
                    Text("引用 · " + caption(quoted.kind, quoted.text)).lineLimit(1).font(.caption)
                    Spacer()
                    Button { self.quoted = nil } label: { HeartGlyph(name: "close", size: 19) }.accessibilityLabel("取消引用")
                }
            }
            if let clip = voiceDraft {
                HStack {
                    Button { try? audio.play(clip.bytes) } label: {
                        Label("试听 · \(max(1, clip.duration / 1000)) 秒", systemImage: "play.fill")
                    }
                    Spacer()
                    Button("丢弃") { audio.stopPlayback(); voiceDraft = nil }
                    Button("发送语音") {
                        audio.stopPlayback()
                        Task {
                            if await model.send(reply: quoted?.seq, data: clip.bytes, duration: clip.duration) {
                                quoted = nil; voiceDraft = nil
                            }
                        }
                    }.buttonStyle(.borderedProminent)
                }.padding(8).background(blush, in: RoundedRectangle(cornerRadius: 14)).disabled(model.sending)
            } else if voiceMode {
                voiceComposer
            } else {
            HStack(spacing: 5) {
                Menu {
                    Button { openPicker(.chat, camera: false) } label: { Label("从相册选", systemImage: "photo") }
                    Button { openPicker(.chat, camera: true) } label: { Label("拍照", systemImage: "camera") }
                } label: { composerIcon("photos") }.accessibilityLabel("发送照片")
                Button {
                    dismissChatKeyboard()
                    voiceFeedback = ""
                    voiceMode = true
                } label: { composerIcon("mic") }
                    .accessibilityLabel("录制语音").disabled(model.sending)
                NativeTextEntry(draft: model.draft, composing: $composing, fontSize: fontSize,
                                sending: model.sending, typing: model.typingChanged, send: sendDraft)
            }.font(.system(size: 16, weight: .medium))
            }
        }
        .padding(.horizontal, 10).padding(.vertical, 8).background(card)
        .overlay(alignment: .top) { Rectangle().fill(outlineColor).frame(height: 1) }
    }

    private var voiceComposer: some View {
        HStack(spacing: 6) {
            Button {
                audio.cancel()
                voiceMode = false
                composing = true
            } label: {
                Image(systemName: "keyboard").font(.system(size: 21)).frame(width: 44, height: 44)
                    .foregroundColor(berry).background(blush, in: RoundedRectangle(cornerRadius: 14))
            }.buttonStyle(.plain).accessibilityLabel("切换到键盘")
            HStack(spacing: 8) {
                Text(voiceHoldLabel).font(.subheadline.weight(.semibold))
                if audio.recording {
                    TimelineView(.periodic(from: audio.started, by: 1)) { tick in
                        Text("\(max(0, min(60, Int(tick.date.timeIntervalSince(audio.started))))) 秒").font(.caption.monospacedDigit())
                    }
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44)
            .foregroundColor(audio.recording ? .white : berry)
            .background(voiceHoldBackground, in: RoundedRectangle(cornerRadius: 14))
            .scaleEffect(voicePressed && !reduceMotion ? 0.96 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: voicePressed ? 0.10 : 0.17), value: voicePressed)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.14), value: audio.recording)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.14), value: voiceCancelled)
            .overlay {
                HeartVoiceHold(pressed: {
                    voicePressed = true
                    voiceTouchFeedback()
                }, began: {
                    if !voiceCancelled { startVoiceHold() }
                }, changed: { voiceCancelled = $0 }, ended: finishVoiceHold)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(audio.recording ? "结束录音" : "按住说话")
            .accessibilityAction {
                if audio.recording { finishVoiceHold(true) }
                else { voiceTouchFeedback(); startVoiceHold() }
            }
            .accessibilityAction(named: Text("取消录音")) { finishVoiceHold(false) }
            .disabled(model.sending)
            .onDisappear { finishVoiceHold(false) }
        }
    }

    private var voiceHoldBackground: Color {
        if audio.recording { return voiceCancelled ? Color(red: 0.65, green: 0.25, blue: 0.29) : berry }
        return voicePressed ? berry.opacity(0.21) : blush
    }

    private var voiceHoldLabel: String {
        if audio.recording { return voiceCancelled ? "松开取消" : "松开试听 · 上滑取消" }
        return voiceFeedback.isEmpty ? "按住说话" : voiceFeedback
    }

    private func composerIcon(_ symbol: String) -> some View {
        HeartGlyph(name: symbol, size: 21).frame(width: 44, height: 44)
            .foregroundColor(berry).background(blush, in: RoundedRectangle(cornerRadius: 14)).contentShape(Rectangle())
    }

    private func sendDraft() {
        let message = model.draft.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !message.isEmpty else { return }
        guard message.unicodeScalars.count <= 1000 else { model.status = "最多发送 1000 个字。"; return }
        Task {
            if await model.send(text: message, reply: quoted?.seq) {
                if model.draft.text.trimmingCharacters(in: .whitespacesAndNewlines) == message { model.draft.text = "" }
                quoted = nil
            }
        }
    }

    private func voiceTouchFeedback() {
        guard voiceMode, !model.sending, !audio.recording else { return }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    private func startVoiceHold() {
        guard voiceMode, !model.sending, !audio.recording else { return }
        voiceCancelled = false
        voiceFeedback = ""
        guard NativeAudio.hasPermission else {
            Task {
                let allowed = await NativeAudio.authorize()
                guard voiceMode && tab == .chat else { return }
                voiceFeedback = allowed ? "按住说话" : "请在系统设置中允许麦克风"
            }
            return
        }
        do {
            try audio.start { bytes, duration in
                if let bytes = bytes, let duration = duration { voiceDraft = (bytes, duration) }
                else { voiceFeedback = "录音太短，请按住说话" }
            }
        } catch { model.status = error.localizedDescription }
    }

    private func finishVoiceHold(_ keep: Bool) {
        voicePressed = false
        voiceCancelled = false
        audio.finish(cancelled: !keep)
    }

    private var photos: some View {
        VStack(spacing: 4) {
            HeartPageTitle(title: "照片", symbol: "photos").padding(.horizontal, 14).padding(.top, 4)
            HStack(spacing: 6) {
                photoSection("吃饭打卡", .meals)
                photoSection("私密相册", .vault)
            }.padding(.horizontal, 12)
            if photoTab == .meals {
                NativeMealScreen(api: model.api, refresh: photoRefresh, uploading: uploadingMeal, choose: { slot, prior, day, camera in
                    openPicker(.meal(slot, prior, day), camera: camera)
                }, open: { preview = NativeImage(image: $0) }, didWrite: { model.refreshWidgets(force: true) })
                    .id(mealPresentation)
            } else {
                NativeVaultScreen(api: model.api, batch: vaultBatch,
                                  add: { openPicker(.vault, camera: false) }, open: { preview = NativeImage(image: $0) })
            }
        }
    }

    private var settings: some View {
        VStack(spacing: 0) {
            HeartPageTitle(title: "设置", subtitle: "当前身份 · \(NativeMember.own)", symbol: "settings")
                .padding(.horizontal, 14).padding(.top, 4).padding(.bottom, 8)
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    anniversaryCard
                    HeartLocationSettings(model: location)
                    chatAppearance
                    WidgetHealth(api: model.api, pending: $lifecycle.pendingDevice) { model.refreshWidgets(force: true) }
                    Text("心上铃  ·  v\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")  (\(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? ""))")
                        .font(.footnote.monospacedDigit()).foregroundColor(muted)
                        .frame(maxWidth: .infinity).padding(.vertical, 9)
                        .accessibilityIdentifier("settings.version")
                }.padding(.horizontal, 14).padding(.top, 6).padding(.bottom, 8)
                    .background(SettingsScrollAnchor(memory: settingsBookmark))
            }.onAppear { model.refreshWidgets() }
        }
    }

    private func photoSection(_ title: String, _ section: PhotoTab) -> some View {
        Button { photoTab = section } label: {
            Text(title).font(.system(size: 13, weight: .semibold))
                .foregroundColor(photoTab == section ? berry : muted)
                .frame(maxWidth: .infinity, minHeight: 34)
                .background(photoTab == section ? blush : card, in: RoundedRectangle(cornerRadius: 10))
        }.buttonStyle(.plain).accessibilityAddTraits(photoTab == section ? .isSelected : [])
    }

    private var chatAppearance: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("聊天外观", systemImage: "paintpalette").font(.headline)
            Text("消息字号 \(Int(fontSize))")
            Slider(value: $fontSize, in: 12...18, step: 1).accessibilityLabel("消息字号")
            Text("气泡间距 \(Int(spacing))")
            Slider(value: $spacing, in: 0...5, step: 1).accessibilityLabel("气泡间距")
            Picker("聊天壁纸", selection: $wallpaper) {
                Text("玫瑰信笺").tag("petals")
                Text("月夜").tag("moon")
                Text("午后花园").tag("leaf")
                Text("素色").tag("plain")
                Text("本机照片").tag("photo")
            }
            Button { openPicker(.wallpaper, camera: false) } label: { Label("从相册选壁纸", systemImage: "photo.on.rectangle") }
            Text("壁纸透明度 \(Int(transparency * 100))%")
            Slider(value: $transparency, in: 0...1, step: 0.01).accessibilityLabel("壁纸透明度")
        }
        .padding(16).background(card, in: RoundedRectangle(cornerRadius: 18))
        .overlay { RoundedRectangle(cornerRadius: 18).strokeBorder(outlineColor) }
    }

    private var anniversaryCard: some View {
        let current = ShanghaiDay.parse(model.roomState?.anniversary)
        return VStack(alignment: .leading, spacing: 12) {
            Label("纪念日", systemImage: "heart.fill").font(.headline).foregroundColor(berry)
                .accessibilityAddTraits(.isHeader)
            if let current = current {
                Text("在一起的第 \(ShanghaiDay.days(since: current)) 天")
                    .font(.title.weight(.bold).monospacedDigit())
                    .fixedSize(horizontal: false, vertical: true)
                Text(ShanghaiDay.display(current)).font(.subheadline).foregroundColor(ink.opacity(0.76))
            } else if model.roomState == nil {
                Text("正在读取纪念日…").font(.subheadline).foregroundColor(ink.opacity(0.76))
            } else {
                Text("还未设置纪念日").font(.title3.weight(.semibold))
            }
            if editingAnniversary {
                DatePicker("纪念日日期", selection: $anniversary, in: ...Date(), displayedComponents: .date)
                    .environment(\.calendar, ShanghaiDay.calendar)
                    .environment(\.timeZone, ShanghaiDay.calendar.timeZone)
                HStack {
                    Button {
                        savingAnniversary = true
                        Task {
                            if await model.saveAnniversary(anniversary) { editingAnniversary = false }
                            savingAnniversary = false
                        }
                    } label: { Text("保存纪念日").foregroundColor(.white) }
                    .buttonStyle(.borderedProminent)
                    Button("取消") { editingAnniversary = false }.buttonStyle(.bordered)
                }.disabled(savingAnniversary)
            } else if model.roomState != nil {
                Button {
                    anniversary = current ?? Date()
                    editingAnniversary = true
                } label: { Label(current == nil ? "设置纪念日" : "修改纪念日", systemImage: "pencil") }
                .buttonStyle(.bordered)
            }
            Divider()
            coverControl
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading)
        .background(LinearGradient(colors: [blush, card, lavender], startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 22))
        .overlay { RoundedRectangle(cornerRadius: 22).strokeBorder(berry.opacity(0.15)) }
    }

    private var coverControl: some View {
        let image = model.cards?.coverJPEG.flatMap { UIImage(data: $0) }
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Group {
                    if let image = image {
                        Image(uiImage: image).resizable().scaledToFit()
                            .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                    } else {
                        ZStack {
                            RoundedRectangle(cornerRadius: 13).fill(blush)
                            Image(systemName: "photo.on.rectangle.angled").font(.title2).foregroundColor(berry)
                        }
                    }
                }.frame(width: 72, height: 78).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 6) {
                    Text("纪念日合照").font(.subheadline.bold())
                    HStack {
                        Button(image == nil ? "选择照片" : "更换照片") { openPicker(.cover, camera: false) }
                            .buttonStyle(.bordered).accessibilityIdentifier("cover.choose")
                        if image != nil {
                            Button("移除", role: .destructive) { removeCover = true }
                                .accessibilityIdentifier("cover.remove")
                        }
                        if savingCover { ProgressView() }
                    }.font(.subheadline)
                }.disabled(savingCover)
            }
            Text("中号和大号纪念日卡片共用这张照片。两个人都能更换或移除。")
                .font(.footnote).foregroundColor(muted).fixedSize(horizontal: false, vertical: true)
            if !coverNotice.isEmpty { Text(coverNotice).font(.footnote).foregroundColor(berry) }
        }
        .confirmationDialog("从两个人的纪念日卡片移除这张照片？", isPresented: $removeCover, titleVisibility: .visible) {
            Button("移除合照", role: .destructive) { Task { await saveCover(nil) } }
            Button("取消", role: .cancel) {}
        }
    }

    private func saveCover(_ bytes: Data?) async {
        guard !savingCover else { return }
        let connection = model.api
        savingCover = true
        coverNotice = ""
        defer { savingCover = false }
        // The picker prepares the widget-size JPEG once. Only an explicit
        // confirmation of removal is allowed to send null to the server.
        var payload: [String: Any] = ["jpeg": NSNull()]
        if let bytes = bytes { payload["jpeg"] = bytes.base64EncodedString() }
        do {
            struct Response: Decodable { let hasCover: Bool }
            let result: Response = try await connection.json("/widget/cover", payload)
            guard connection.token == model.token else { return }
            coverNotice = result.hasCover ? "合照已保存，桌面刷新后就能看见。" : "已移除两个人的合照。"
            model.coverSaved(bytes)
        } catch {
            guard connection.token == model.token else { return }
            if let problem = error as? NativeError {
                switch problem.status {
                case 401: coverNotice = "登录已失效，请先确认信箱的登录状态。"
                case 403: coverNotice = "请先完成两个人的配对，再设置合照。"
                case 413: coverNotice = "照片太大，请选择一张较小的照片。"
                case 429: coverNotice = "操作有点快，请稍等一下再试。"
                case 400 where problem.code == "invalid_cover":
                    coverNotice = "照片格式无法识别，请换一张试试。"
                default: coverNotice = "服务暂时无法更新合照，请稍后再试（\(problem.status)）。"
                }
            } else if let issue = error as? URLError {
                coverNotice = issue.code == .timedOut ? "上传超时，请稍后再试。" : "网络连接中断，请联网后重试。"
            } else {
                coverNotice = "没能确认更新结果，请重新打开设置查看合照。"
                model.refreshWidgets(force: true)
            }
        }
    }

    private func cameraPermission() async -> Bool {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: return true
        case .notDetermined: return await AVCaptureDevice.requestAccess(for: .video)
        default: return false
        }
    }

    private func openPicker(_ destination: Destination, camera: Bool) {
        composing = false
        if !camera { selected = PickRequest(destination: destination, camera: false); return }
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else { model.status = "此设备没有可用相机，可以从相册选。"; return }
        let token = model.token
        Task {
            let allowed = await cameraPermission()
            guard model.token == token, selected == nil else { return }
            if allowed { selected = PickRequest(destination: destination, camera: true) }
            else { model.status = "请在系统设置中允许相机。"}
        }
    }

    private func pickFailed(_ pick: PickRequest) {
        guard selected?.id == pick.id else { return }
        selected = nil
        if pick.isCover { coverNotice = "没能读取这张照片。请确认原图已下载，或换一张试试。" }
        else { model.status = "没能读取这张照片，请重拍或从相册重新选择。" }
    }

    private func finishPick(_ bytes: Data?, pick: PickRequest) {
        guard selected?.id == pick.id else { return }
        selected = nil
        guard let bytes = bytes else { return }
        let destination = pick.destination
        let connection = model.api
        if case let .meal(slot, _, _) = destination {
            guard uploadingMeal == nil else { return }
            uploadingMeal = slot
        }
        Task {
            guard connection.token == model.token else { return }
            defer {
                if case .meal = destination, connection.token == model.token {
                    uploadingMeal = nil
                    photoRefresh += 1
                }
            }
            do {
                switch destination {
                case .chat: if await model.send(reply: quoted?.seq, data: bytes) { quoted = nil }
                case .cover: await saveCover(bytes)
                case .wallpaper:
                    try bytes.write(to: wallpaperURL(), options: [.atomic, .completeFileProtection])
                    wallpaper = "photo"; wallPhoto = UIImage(data: bytes)
                case .vault: return // NativeVaultPicker owns the entire selection.
                case let .meal(slot, replace, chosenDay):
                    guard chosenDay == ShanghaiDay.encode(Date()) else {
                        model.status = "已跨天，请回到今天重新选择打卡照片。"
                        return
                    }
                    var payload = ["id": UUID().uuidString.lowercased(), "meal": slot, "expectedDay": chosenDay,
                                   "mime": "image/jpeg", "data": bytes.base64EncodedString()]
                    if let replace = replace { payload["replaceId"] = replace }
                    let uploaded: NativeMealWrite = try await connection.json("/meals", payload)
                    guard model.token == connection.token else { return }
                    guard uploaded.meal.id == payload["id"], uploaded.meal.mine, uploaded.meal.date == chosenDay,
                          uploaded.meal.meal == slot else { throw URLError(.badServerResponse) }
                    if let replace = replace { forgetNativePhoto("/heart-note/api/meals/photos/\(replace)", token: connection.token) }
                    await NativePhotoCache.shared.store(bytes, token: connection.token, path: uploaded.meal.photo.url)
                    if model.token == connection.token { model.refreshWidgets(force: true) }
                }
            } catch {
                guard model.token == connection.token else { return }
                if case .meal = destination, error is URLError {
                    model.status = "网络连接中断，打卡结果暂时无法确认。请联网后查看这一餐再重试。"
                } else { model.status = error.localizedDescription }
            }
        }
    }

    private func save(_ image: UIImage) async {
        let permission = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard permission == .authorized || permission == .limited else { model.status = "请允许心上铃添加照片。"; return }
        do {
            try await PHPhotoLibrary.shared().performChanges { PHAssetChangeRequest.creationRequestForAsset(from: image) }
            preview = nil
            model.status = "已存到系统相册。"
        } catch { model.status = "照片保存失败，请稍后再试。" }
    }

    private func wallpaperURL() throws -> URL {
        try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("ChatWallpaper.jpg")
    }

    private func readWallpaper() {
        if let path = try? wallpaperURL(), let bytes = try? Data(contentsOf: path) { wallPhoto = UIImage(data: bytes) }
    }
}

private struct NativeImage: Identifiable { let id = UUID(); let image: UIImage }

private func coverJPEG(_ image: UIImage) -> Data? {
    // Re-rendering applies orientation and strips any camera location metadata.
    let maximum = max(image.size.width, image.size.height)
    guard maximum > 0 else { return nil }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1; format.opaque = true
    format.preferredRange = .standard
    for edge in [CGFloat(896), 720, 576, 440, 320] {
        let scale = min(1, edge / maximum)
        let size = CGSize(width: max(1, round(image.size.width * scale)), height: max(1, round(image.size.height * scale)))
        let jpeg = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.78) { renderer in
            UIColor.white.setFill()
            renderer.fill(CGRect(origin: .zero, size: size))
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        if jpeg.count <= 150 * 1024 { return jpeg }
    }
    return nil
}

private func normalizedJPEG(_ image: UIImage) -> Data? {
    let maximum = max(image.size.width, image.size.height)
    guard maximum > 0 else { return nil }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1; format.opaque = true
    format.preferredRange = .standard
    for dimension in [CGFloat(2300), 1600, 1000] {
        let ratio = min(1, dimension/maximum)
        let size = CGSize(width: max(1, image.size.width*ratio), height: max(1, image.size.height*ratio))
        let output = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.8) { renderer in
            UIColor.white.setFill()
            renderer.fill(CGRect(origin: .zero, size: size))
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        if output.count <= 3 * 1024 * 1024 { return output }
    }
    return nil
}

private struct NativeVaultPicker: UIViewControllerRepresentable {
    let result: ([NSItemProvider]) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(result) }
    func makeUIViewController(context: Context) -> PHPickerViewController {
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = 0
        config.selection = .ordered
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ controller: PHPickerViewController, context: Context) {}
    final class Coordinator: NSObject, PHPickerViewControllerDelegate {
        let result: ([NSItemProvider]) -> Void
        init(_ result: @escaping ([NSItemProvider]) -> Void) { self.result = result }
        func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
            result(results.map(\.itemProvider))
        }
    }
}

// Decode a single bounded image while the Photos temporary URL is still valid.
// Never hold a whole selection of camera originals in memory.
private func pickedJPEG(_ provider: NSItemProvider, cover: Bool = false) async -> Data? {
    let encode: (UIImage) -> Data? = cover ? coverJPEG : normalizedJPEG
    let data: Data? = await withCheckedContinuation { continuation in
        provider.loadFileRepresentation(forTypeIdentifier: "public.image") { url, _ in
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: cover ? 896 : 2300
            ]
            guard let url = url, let source = CGImageSourceCreateWithURL(url as CFURL, nil),
                  let thumb = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
                continuation.resume(returning: nil)
                return
            }
            continuation.resume(returning: autoreleasepool { encode(UIImage(cgImage: thumb)) })
        }
    }
    if let data = data { return data }
    guard !Task.isCancelled, provider.canLoadObject(ofClass: UIImage.self) else { return nil }
    return await withCheckedContinuation { continuation in
        provider.loadObject(ofClass: UIImage.self) { object, _ in
            continuation.resume(returning: autoreleasepool { (object as? UIImage).flatMap(encode) })
        }
    }
}

private func saveVaultSelection(_ provider: NSItemProvider, folder: URL) async -> URL? {
    guard let bytes = await pickedJPEG(provider), !Task.isCancelled else { return nil }
    let file = folder.appendingPathComponent(UUID().uuidString.lowercased()).appendingPathExtension("jpg")
    do {
        try bytes.write(to: file, options: [.atomic, .completeFileProtection])
        return file
    } catch { return nil }
}

private func uploadVaultFile(_ file: URL, api: NativeAPI) async throws {
    let data = try Data(contentsOf: file)
    let id = file.deletingPathExtension().lastPathComponent
    try Task.checkCancellation()
    let result: NativeVaultWrite = try await api.json("/vault", ["id": id, "mime": "image/jpeg", "data": data.base64EncodedString()])
    guard result.photo.id == id else { throw URLError(.badServerResponse) }
    try Task.checkCancellation()
    await NativePhotoCache.shared.store(data, token: api.token, path: result.photo.url)
    // The cloud list is paginated. Remember successful uploads beyond its first page.
    try? Data().write(to: file.appendingPathExtension("backed"), options: [.atomic, .completeFileProtection])
}

@MainActor
private final class NativeVaultBatch: ObservableObject {
    @Published private(set) var busy = false
    @Published private(set) var note = ""
    @Published private(set) var revision = 0
    private var work: Task<Void, Never>?

    func cancel() {
        work?.cancel()
        work = nil
        busy = false
        note = ""
    }

    func start(api: NativeAPI, selection: [NSItemProvider] = [], retry: [URL] = []) {
        guard !busy, !selection.isEmpty || !retry.isEmpty else { return }
        guard let folder = try? HeartNativeSession.album(api.token) else { note = "本机相册暂时打不开。"; return }
        busy = true
        work = Task {
            var files = retry
            var failed = 0
            for (index, provider) in selection.enumerated() {
                guard !Task.isCancelled else { return }
                note = "正在保存 \(index + 1)/\(selection.count)"
                if let file = await saveVaultSelection(provider, folder: folder) { files.append(file) }
                else { failed += 1 }
            }
            guard !Task.isCancelled else { return }
            if !selection.isEmpty { NotificationCenter.default.post(name: HeartNativeSession.albumChanged, object: nil) }
            var uploaded = 0
            for (index, file) in files.enumerated() {
                guard !Task.isCancelled else { return }
                note = "正在上传 \(index + 1)/\(files.count)"
                do {
                    try await uploadVaultFile(file, api: api)
                    uploaded += 1
                } catch let error as URLError where error.code == .notConnectedToInternet { break }
                catch let error as NativeError where error.status == 401 || error.status == 429 || error.code == "vault_quota_exceeded" { break }
                catch { continue }
            }
            guard !Task.isCancelled else { return }
            var results = ["已上传 \(uploaded) 张"]
            if uploaded < files.count { results.append("\(files.count - uploaded) 张仅存本机，可稍后备份") }
            if failed > 0 { results.append("\(failed) 张未能保存") }
            note = results.joined(separator: " · ")
            busy = false
            revision += 1
            work = nil
        }
    }
}

private struct NativeAlbumPicker: UIViewControllerRepresentable {
    let cover: Bool
    let failed: () -> Void
    let result: (Data?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(cover, failed, result) }
    func makeUIViewController(context: Context) -> PHPickerViewController {
        var config = PHPickerConfiguration()
        config.selectionLimit = 1
        config.filter = .images
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ uiViewController: PHPickerViewController, context: Context) {}
    final class Coordinator: NSObject, PHPickerViewControllerDelegate {
        let cover: Bool
        let failed: () -> Void
        let result: (Data?) -> Void
        init(_ cover: Bool, _ failed: @escaping () -> Void, _ result: @escaping (Data?) -> Void) {
            self.cover = cover; self.failed = failed; self.result = result
        }
        func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
            guard let provider = results.first?.itemProvider else { result(nil); return }
            Task { @MainActor [self] in
                guard let data = await pickedJPEG(provider, cover: cover) else { failed(); return }
                result(data)
            }
        }
    }
}

private struct NativeCamera: UIViewControllerRepresentable {
    let failed: () -> Void
    let result: (Data?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(failed, result) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.cameraCaptureMode = .photo
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let failed: () -> Void
        let result: (Data?) -> Void
        init(_ failed: @escaping () -> Void, _ result: @escaping (Data?) -> Void) {
            self.failed = failed; self.result = result
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { result(nil) }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            guard let bytes = (info[.originalImage] as? UIImage).flatMap(normalizedJPEG) else { failed(); return }
            result(bytes)
        }
    }
}

private struct NativeRemotePhoto: View {
    let file: NativeFile
    let token: String
    var fillsCell = false
    var pagingTap = false
    var previewWidth: CGFloat = 216
    let show: (UIImage) -> Void
    @State private var loaded: (key: String, image: UIImage)?
    @State private var failed = false
    @State private var opening = false

    private var key: String { NativePhotoCache.key(token: token, path: file.url) }
    private var image: UIImage? { loaded?.key == key ? loaded?.image : nativePhotoThumbs.object(forKey: key as NSString) }

    var body: some View {
        Group {
            if pagingTap {
                photoContent
                    .contentShape(Rectangle())
                    .onTapGesture(perform: activate)
                    .accessibilityElement(children: .ignore)
                    .accessibilityAddTraits(.isButton)
                    .accessibilityAction { activate() }
            } else {
                Button(action: activate) { photoContent }
                    .buttonStyle(.plain)
                    .disabled(opening)
            }
        }
        .accessibilityLabel(image == nil ? (failed ? "重试照片" : "加载照片") : "查看照片")
        .task(id: key) { await load() }
    }

    private var photoContent: some View {
        Group {
            if let image = image {
                if fillsCell {
                    GeometryReader { geometry in
                        Image(uiImage: image).resizable().scaledToFill()
                            .frame(width: geometry.size.width, height: geometry.size.height).clipped()
                    }
                } else {
                    let scale = min(previewWidth / image.size.width, 216 / image.size.height)
                    Image(uiImage: image).resizable()
                        .frame(width: image.size.width * scale, height: image.size.height * scale)
                }
            } else {
                Label(failed ? "重试照片" : "加载中…", systemImage: "photo").font(.caption)
                    .frame(maxWidth: fillsCell ? .infinity : min(145, previewWidth), minHeight: 48)
                    .padding(.horizontal, 4)
            }
        }
        .background(lavender, in: RoundedRectangle(cornerRadius: 10))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func activate() {
        guard !opening else { return }
        Task { if image == nil { await load() } else { await open() } }
    }

    private static func bytes(file: NativeFile, token: String) async throws -> Data {
        let connection = NativeAPI(token: token)
        let path = file.url
        return try await NativePhotoCache.shared.data(token: token, path: path) { try await connection.file(path) }
    }

    @MainActor static func loadThumbnail(file: NativeFile, token: String) async throws -> UIImage {
        let key = NativePhotoCache.key(token: token, path: file.url) as NSString
        if let cached = nativePhotoThumbs.object(forKey: key) { return cached }
        let data = try await bytes(file: file, token: token)
        try Task.checkCancellation()
        guard let fetched = await Task.detached(priority: .userInitiated, operation: {
            NativePhotoCache.thumbnail(data, maxPixels: 760)
        }).value else {
            await NativePhotoCache.shared.remove(token: token, path: file.url)
            throw URLError(.cannotDecodeContentData)
        }
        try Task.checkCancellation()
        let cost = fetched.cgImage.map { $0.bytesPerRow * $0.height } ?? data.count
        nativePhotoThumbs.setObject(fetched, forKey: key, cost: cost)
        return fetched
    }

    private func load() async {
        guard image == nil else { return }
        let identity = key
        failed = false
        do {
            let fetched = try await Self.loadThumbnail(file: file, token: token)
            guard !Task.isCancelled else { return }
            loaded = (identity, fetched)
        } catch { if !Task.isCancelled { failed = true } }
    }

    private func open() async {
        guard !opening else { return }
        opening = true
        defer { opening = false }
        do {
            let data = try await Self.bytes(file: file, token: token)
            if let original = UIImage(data: data) { show(original) }
        } catch {
            loaded = nil
            nativePhotoThumbs.removeObject(forKey: key as NSString)
            failed = true
        }
    }
}

@MainActor private final class NativeAudio: NSObject, ObservableObject, AVAudioRecorderDelegate {
    @Published var recording = false
    private var recorder: AVAudioRecorder?
    private var player: AVAudioPlayer?
    private var completion: ((Data?, Int?) -> Void)?
    private(set) var started = Date()
    func stopPlayback() { player?.stop() }

    static var hasPermission: Bool {
        if #available(iOS 17, *) { return AVAudioApplication.shared.recordPermission == .granted }
        return AVAudioSession.sharedInstance().recordPermission == .granted
    }

    static func authorize() async -> Bool {
        await withCheckedContinuation { continuation in
            if #available(iOS 17, *) { AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) } }
            else { AVAudioSession.sharedInstance().requestRecordPermission { continuation.resume(returning: $0) } }
        }
    }

    func start(_ result: @escaping (Data?, Int?) -> Void) throws {
        guard !recording, Self.hasPermission else { return }
        player?.stop()
        let session = AVAudioSession.sharedInstance()
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension("m4a")
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
            let device = try AVAudioRecorder(url: url, settings: [
                AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                AVSampleRateKey: 24000,
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: 48000
            ])
            device.delegate = self
            guard device.record(forDuration: 60) else { throw URLError(.cannotCreateFile) }
            recorder = device; recording = true; started = Date(); completion = result
        } catch {
            try? FileManager.default.removeItem(at: url)
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            throw error
        }
    }

    func cancel() { stopPlayback(); finish(cancelled: true) }

    func finish(cancelled: Bool = false) {
        guard let device = recorder else { return }
        let milliseconds = min(60_000, Int(Date().timeIntervalSince(started) * 1000))
        device.delegate = nil; device.stop(); recording = false; recorder = nil
        let result = completion
        completion = nil
        defer {
            try? FileManager.default.removeItem(at: device.url)
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        if cancelled { return }
        guard milliseconds >= 200, let data = try? Data(contentsOf: device.url), !data.isEmpty, data.count <= 2 * 1024 * 1024 else {
            result?(nil, nil); return
        }
        result?(data, milliseconds)
    }

    nonisolated func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
        DispatchQueue.main.async { [weak self, weak recorder] in
            guard let recorder = recorder, self?.recorder === recorder else { return }
            self?.finish(cancelled: !flag)
        }
    }

    func play(_ bytes: Data) throws {
        if recording { return }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback)
        try session.setActive(true)
        player?.stop()
        let next = try AVAudioPlayer(data: bytes)
        guard next.play() else { throw URLError(.cannotDecodeContentData) }
        player = next
    }
}

private struct NativeHomeScreen: View {
    let token: String
    let draftNavigation: HomeDraftNavigation
    let openMeals: () -> Void
    let didWrite: () -> Void
    @State private var loading = true
    @State private var failed = false
    @State private var attempt = 0

    var body: some View {
        ZStack {
            NativeGame(token: token, draftNavigation: draftNavigation, openMeals: openMeals, didWrite: didWrite) { success in
                failed = !success
                loading = false
            }.id(attempt)
            if loading || failed {
                Color(red: 0.97, green: 0.93, blue: 0.85).ignoresSafeArea()
                VStack(spacing: 14) {
                    Image(systemName: "house.fill").font(.largeTitle)
                    Text(failed ? "暂时打不开小家" : "正在打开小家").font(.title3)
                    if failed {
                        Button("重新加载") { failed = false; loading = true; attempt += 1 }.buttonStyle(.bordered)
                    } else { ProgressView() }
                }.foregroundColor(Color(red: 0.40, green: 0.30, blue: 0.21))
            }
        }
    }
}

/// The overlay is fixed to the scroll viewport, not the disappearing row. It
/// holds only geometry and colour. It never snapshots message contents.
private final class ChatShatters: ObservableObject {
    struct Burst {
        let frame: CGRect
        let mine: Bool
        let start: TimeInterval
    }
    static let lifetime: TimeInterval = 1.18
    var frames: [Int: ChatBubbleBounds] = [:]
    @Published private(set) var bursts: [Burst] = []

    func detach() {
        frames.removeAll()
        if !bursts.isEmpty { bursts = [] }
    }

    func emit(_ seq: Int, mine: Bool) {
        guard !UIAccessibility.isReduceMotionEnabled,
              let frame = frames.removeValue(forKey: seq)?.rect, !frame.isEmpty,
              frame.minX.isFinite, frame.minY.isFinite, frame.width.isFinite, frame.height.isFinite else { return }
        let now = ProcessInfo.processInfo.systemUptime
        bursts.append(Burst(frame: frame, mine: mine, start: now))
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.lifetime) { [weak self] in
            self?.bursts.removeAll { $0.start <= now }
        }
    }
}

private struct ChatShatterLayer: View {
    @ObservedObject var store: ChatShatters

    var body: some View {
        if !store.bursts.isEmpty {
            TimelineView(.animation) { _ in
                let now = ProcessInfo.processInfo.systemUptime
                let bursts = store.bursts
                Canvas { context, size in
                    let viewport = CGRect(origin: .zero, size: size)
                    for burst in bursts {
                        paint(burst, in: &context, viewport: viewport, now: now)
                    }
                }
            }
        }
    }

    private func paint(_ burst: ChatShatters.Burst, in context: inout GraphicsContext,
                       viewport: CGRect, now: TimeInterval) {
        let visible = burst.frame.intersection(viewport)
        let time = max(0, (now - burst.start) / ChatShatters.lifetime)
        guard time < 1, !visible.isEmpty else { return }
        let shade = burst.mine ? berry : Color(red: 0.59, green: 0.42, blue: 0.64)
        let count = max(32, min(180, Int(visible.width * visible.height / 108)))
        let shape = Path(roundedRect: burst.frame, cornerRadius: 16)
        for index in 0..<count {
            let u = CGFloat((index * 755 + 43) % 1000) / 1000
            let v = CGFloat((index * 569 + 17) % 1000) / 1000
            let start = CGPoint(x: visible.minX + u * visible.width, y: visible.minY + v * visible.height)
            guard shape.contains(start) else { continue }
            let delay = CGFloat(index * 37 % 17)
            let t = max(0, (CGFloat(time) * 118 - delay) / 102)
            if t >= 1 { continue }
            let drift = t * (2 - t)
            let spread = CGFloat(26 + index % 7 * 6)
            let x = start.x + (u - 0.5) * spread * drift
            let y = start.y + (v - 0.72) * spread * drift + CGFloat(12 + index % 8) * t * t
            let width = CGFloat(3 + index % 4) * (1 - 0.66 * t)
            let rect = CGRect(x: -width / 2, y: -width * 0.3, width: width, height: width * 0.6)
            let turn = Double(65 + index % 9 * 13) * (index.isMultiple(of: 2) ? 1 : -1)
            var shard = context
            shard.translateBy(x: x, y: y)
            shard.rotate(by: .degrees(turn * Double(t)))
            shard.opacity = Double((1 - t * t) * (0.68 + v * 0.32))
            shard.fill(Path(roundedRect: rect, cornerRadius: 0.7), with: .color(shade))
        }
    }
}

private struct NativeMealScreen: View {
    let api: NativeAPI
    let refresh: Int
    let uploading: String?
    let choose: (String, String?, String, Bool) -> Void
    let open: (UIImage) -> Void
    let didWrite: () -> Void
    @State private var today = ShanghaiDay.calendar.startOfDay(for: Date())
    @State private var historyDay: Date?
    @State private var records: [Date: [NativeMeal]] = [:]
    @State private var message = ""
    @State private var request = UUID()
    @State private var deleteCandidate: NativeMeal?
    @State private var firstRecordedDay: Date?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @EnvironmentObject private var lifecycle: HeartSceneLifecycle
    private let slots = [("breakfast", "早餐"), ("lunch", "午餐"), ("dinner", "晚餐")]
    private static let firstCheckIn = ShanghaiDay.parse("2026-12-04")!
    private var earliest: Date { min(today, Self.firstCheckIn, firstRecordedDay ?? Self.firstCheckIn) }
    private var date: Date { historyDay ?? today }
    private var pageDates: [Date] {
        let calendar = ShanghaiDay.calendar
        let count = calendar.dateComponents([.day], from: earliest, to: today).day ?? 0
        return (0...max(0, count)).compactMap { calendar.date(byAdding: .day, value: $0, to: earliest) }
    }
    private var selection: Binding<Date> { Binding(get: { date }, set: { select($0, animated: false) }) }

    var body: some View {
        VStack(spacing: 6) {
            HStack(spacing: 6) {
                dateArrow("chevron.left", label: "前一天", offset: -1, enabled: date > earliest)
                Text(ShanghaiDay.label(date, today: today)).font(.subheadline.weight(.semibold))
                    .lineLimit(1).minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity, minHeight: 36)
                    .accessibilityIdentifier("meal.date")
                dateArrow("chevron.right", label: "后一天", offset: 1, enabled: date < today)
                if historyDay != nil {
                    Button { select(today) } label: {
                        Text("回今天").font(.caption.weight(.semibold)).lineLimit(1)
                            .padding(.horizontal, 8).frame(minHeight: 36)
                    }.accessibilityLabel("回到今天").accessibilityIdentifier("meal.today")
                }
            }.buttonStyle(MealDateStyle())
            if !message.isEmpty {
                HStack(spacing: 6) {
                    Text(message).font(.caption).lineLimit(2)
                    Button("重试") { Task { await load() } }.font(.caption)
                }
            }
            TabView(selection: selection) {
                ForEach(pageDates, id: \.self) { pageDay in
                    HStack(alignment: .top, spacing: 7) {
                        memberCard(mine: true, for: pageDay)
                        memberCard(mine: false, for: pageDay)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .allowsHitTesting(pageDay == date)
                    .accessibilityHidden(pageDay != date)
                    .tag(pageDay)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .accessibilityIdentifier("meal.pager")
        }
        .padding(.horizontal, 12).padding(.vertical, 4)
        .task(id: "\(historyDay.map(ShanghaiDay.encode) ?? "today")-\(refresh)-\(lifecycle.phase == .active)") {
            guard lifecycle.phase == .active else { return }
            repeat {
                await load()
                guard historyDay == nil, !Task.isCancelled else { return }
                do { try await Task.sleep(nanoseconds: 6_000_000_000) } catch { return }
            } while !Task.isCancelled
        }
        .alert("删除这条打卡？", isPresented: Binding(get: { deleteCandidate != nil }, set: { if !$0 { deleteCandidate = nil } }),
               presenting: deleteCandidate) { entry in
            Button("取消", role: .cancel) {}
            Button("删除", role: .destructive) { Task { await remove(entry.id) } }
        }
    }

    private func dateArrow(_ symbol: String, label: String, offset: Int, enabled: Bool) -> some View {
        Button {
            moveDay(offset)
        } label: {
            Image(systemName: symbol).font(.system(size: 13, weight: .semibold)).frame(width: 40, height: 36)
        }.accessibilityLabel(label).accessibilityIdentifier(offset < 0 ? "meal.previous" : "meal.next")
            .disabled(!enabled).opacity(enabled ? 1 : 0.5)
    }

    private struct MealDateStyle: ButtonStyle {
        func makeBody(configuration: Configuration) -> some View {
            configuration.label.foregroundColor(berry)
                .background(configuration.isPressed ? blush : card, in: RoundedRectangle(cornerRadius: 14))
                .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(outlineColor).allowsHitTesting(false) }
                .contentShape(Rectangle())
        }
    }

    private func moveDay(_ offset: Int) {
        if let target = ShanghaiDay.calendar.date(byAdding: .day, value: offset, to: date) { select(target) }
    }

    private func select(_ target: Date, animated: Bool = true) {
        let normalized = ShanghaiDay.calendar.startOfDay(for: target)
        guard normalized >= earliest, normalized <= today, normalized != date else { return }
        message = ""
        if animated && !reduceMotion {
            withAnimation(.easeOut(duration: 0.24)) { historyDay = normalized == today ? nil : normalized }
        } else {
            historyDay = normalized == today ? nil : normalized
        }
    }

    private func memberCard(mine: Bool, for pageDay: Date) -> some View {
        let name = NativeMember.name(mine: mine)
        let entries = records[pageDay]
        let canEdit = mine && pageDay == today && entries != nil && uploading == nil
        let day = ShanghaiDay.encode(pageDay)
        return VStack(alignment: .leading, spacing: 5) {
            Text(name).font(.subheadline.weight(.semibold)).foregroundColor(mine ? berry : ink)
                .padding(.horizontal, 8).padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading)
                .background(mine ? blush : lavender, in: RoundedRectangle(cornerRadius: 10))
            ForEach(slots, id: \.0) { slot in
                VStack(alignment: .leading, spacing: 2) {
                    let entry = entries?.first { $0.meal == slot.0 && $0.mine == mine }
                    Text(slot.1).font(.caption.weight(.semibold)).frame(height: 20)
                    if mine && today == pageDay && uploading == slot.0 {
                        ProgressView("正在保存…").font(.caption)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        mealCell(entry, slot: slot.0, label: name + " · " + slot.1, day: day,
                                 loaded: entries != nil, canEdit: canEdit)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            }
        }
        .padding(7).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(card, in: RoundedRectangle(cornerRadius: 17))
        .overlay { RoundedRectangle(cornerRadius: 17).strokeBorder(outlineColor) }
        .accessibilityElement(children: .contain).accessibilityLabel(name)
    }

    @ViewBuilder private func mealCell(_ entry: NativeMeal?, slot: String, label: String, day: String,
                                       loaded: Bool, canEdit: Bool) -> some View {
        if let entry = entry {
            let photo = NativeRemotePhoto(file: entry.photo, token: api.token, fillsCell: true, pagingTap: true, show: open)
                .accessibilityLabel(label + "照片")
            if canEdit {
                photo
                    .contextMenu {
                        Button("重新拍照") { choose(slot, entry.id, entry.date, true) }
                        Button("从相册选照片") { choose(slot, entry.id, entry.date, false) }
                        Button("删除打卡", role: .destructive) { deleteCandidate = entry }
                    }
                    .accessibilityHint("长按可编辑这条打卡")
                    .accessibilityAction(named: Text("重新拍照")) { choose(slot, entry.id, entry.date, true) }
                    .accessibilityAction(named: Text("从相册选照片")) { choose(slot, entry.id, entry.date, false) }
                    .accessibilityAction(named: Text("删除打卡")) { deleteCandidate = entry }
            } else {
                photo
            }
        } else if canEdit {
            Menu {
                Button("拍照") { choose(slot, nil, day, true) }
                Button("从相册选") { choose(slot, nil, day, false) }
            } label: {
                ZStack {
                    RoundedRectangle(cornerRadius: 11).strokeBorder(berry.opacity(0.65), style: StrokeStyle(lineWidth: 1.5, dash: [5, 4]))
                    HeartGlyph(name: "plus", size: 24)
                }.contentShape(Rectangle())
            }.accessibilityLabel("添加" + label + "打卡")
        } else {
            Text(loaded ? "还没有打卡" : (message.isEmpty ? "正在读取…" : "未能读取")).font(.caption).foregroundColor(ink.opacity(0.55))
                .frame(maxWidth: .infinity, maxHeight: .infinity).background(card, in: RoundedRectangle(cornerRadius: 11))
        }
    }

    private func remove(_ id: String) async {
        do {
            let result: NativeRemove = try await api.json("/meals/remove", ["id": id])
            if result.removed == true {
                forgetNativePhoto("/heart-note/api/meals/photos/\(id)", token: api.token)
                didWrite()
                await load()
            }
        } catch { message = error.localizedDescription }
    }

    @MainActor private func load() async {
        let requestedHistoryDay = historyDay
        let calendar = ShanghaiDay.calendar
        let limit = 5
        let query: String
        if let requestedHistoryDay = requestedHistoryDay,
           let upper = calendar.date(byAdding: .day, value: 3, to: requestedHistoryDay) {
            query = "/meals?limit=\(limit)&before=" + ShanghaiDay.encode(upper)
        } else {
            query = "/meals?limit=\(limit)"
        }
        let ticket = UUID()
        request = ticket
        do {
            let body: NativeMeals = try await api.json(query)
            guard !Task.isCancelled, request == ticket, requestedHistoryDay == historyDay else { return }
            guard let serverDay = ShanghaiDay.parse(body.today) else { throw URLError(.cannotParseResponse) }
            today = serverDay
            firstRecordedDay = ShanghaiDay.parse(body.firstDay)
            let center = requestedHistoryDay ?? serverDay
            var updated = records.filter { abs(calendar.dateComponents([.day], from: center, to: $0.key).day ?? 0) <= 6 }
            let grouped = Dictionary(grouping: body.meals, by: \.date)
            for offset in -2...2 {
                guard let nearby = calendar.date(byAdding: .day, value: offset, to: center),
                      nearby >= earliest, nearby <= today else { continue }
                updated[nearby] = grouped[ShanghaiDay.encode(nearby)] ?? []
            }
            records = updated
            message = ""
            for offset in [-1, 1] {
                guard let nearby = calendar.date(byAdding: .day, value: offset, to: center) else { continue }
                for item in updated[nearby] ?? [] {
                    guard !Task.isCancelled else { return }
                    _ = try? await NativeRemotePhoto.loadThumbnail(file: item.photo, token: api.token)
                }
            }
        } catch {
            if !Task.isCancelled && request == ticket && requestedHistoryDay == historyDay {
                message = "这一天的打卡未能加载。"
            }
        }
    }
}

private struct NativeVaultScreen: View {
    let api: NativeAPI
    @ObservedObject var batch: NativeVaultBatch
    let add: () -> Void
    let open: (UIImage) -> Void
    @State private var cloud: [NativeVaultPhoto] = []
    @State private var local: [URL] = []
    @State private var message = ""
    @State private var nextBefore: Int?
    private var localOnly: [URL] {
        let ids = Set(cloud.filter { $0.mine != false }.map(\.id))
        return local.filter { !ids.contains($0.deletingPathExtension().lastPathComponent) }
    }
    private var pending: [URL] {
        localOnly.filter { !FileManager.default.fileExists(atPath: $0.appendingPathExtension("backed").path) }
    }
    @State private var itemToDelete: DeleteItem?
    private struct DeleteItem { let id: String; let local: URL? }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                albumHeader
                if !message.isEmpty { Text(message).font(.caption) }
                if !localOnly.isEmpty { localPhotos }
                if !cloud.isEmpty { cloudPhotos }
                if let cursor = nextBefore { Button("查看更早照片") { Task { await load(cursor: cursor) } }.buttonStyle(.bordered) }
            }.padding(.horizontal, 12).padding(.vertical, 5)
        }.task(id: batch.revision) { await load() }.refreshable { await load() }
        .onReceive(NotificationCenter.default.publisher(for: HeartNativeSession.albumChanged)) { _ in files() }
        .confirmationDialog("删除这张照片？", isPresented: Binding(get: { itemToDelete != nil }, set: { if !$0 { itemToDelete = nil } })) {
            if let item = itemToDelete {
                Button("删除", role: .destructive) { Task {
                    do {
                        let _: NativeRemove = try await api.json("/vault/remove", ["id": item.id])
                        forgetNativePhoto("/heart-note/api/vault/photos/\(item.id)", token: api.token)
                        if let path = item.local {
                            try FileManager.default.removeItem(at: path)
                            try? FileManager.default.removeItem(at: path.appendingPathExtension("backed"))
                        }
                        await load()
                    } catch { message = error.localizedDescription }
                } }
            }
        }
    }

    private var albumHeader: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Label("双人相册", systemImage: "photo.on.rectangle").font(.subheadline.weight(.semibold))
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Button(action: add) { Label("添加照片", systemImage: "plus").foregroundColor(.white) }
                    .font(.caption.weight(.semibold)).buttonStyle(.borderedProminent).controlSize(.small)
                    .disabled(batch.busy).accessibilityIdentifier("vault.add")
            }
            if !batch.note.isEmpty {
                HStack(spacing: 5) {
                    if batch.busy { ProgressView().controlSize(.small) }
                    Text(batch.note).font(.caption).accessibilityIdentifier("vault.progress")
                }
            }
            Text("可以一次选多张。照片只对超超和萱萱可见，未备份的照片保存在本机。")
                .foregroundColor(ink.opacity(0.72)).font(.caption2)
        }
        .padding(8).frame(maxWidth: .infinity, alignment: .leading)
        .background(card, in: RoundedRectangle(cornerRadius: 17))
        .overlay { RoundedRectangle(cornerRadius: 17).strokeBorder(outlineColor) }
    }

    @ViewBuilder private var localPhotos: some View {
        HStack {
            Text("本机照片").font(.subheadline.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Spacer()
            let toUpload = pending
            if !toUpload.isEmpty {
                Button("备份本机照片") { batch.start(api: api, retry: toUpload) }
                    .font(.caption).buttonStyle(.bordered).controlSize(.small).disabled(batch.busy)
            }
        }
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 94), spacing: 8)], spacing: 9) {
            ForEach(localOnly, id: \.self) { file in
                NativeLocalPhoto(url: file, show: open).frame(height: 95)
                    .contextMenu {
                        Button("删除照片", role: .destructive) {
                            guard !batch.busy else { return }
                            itemToDelete = DeleteItem(id: file.deletingPathExtension().lastPathComponent, local: file)
                        }
                    }
            }
        }
    }

    @ViewBuilder private var cloudPhotos: some View {
        Text("云端照片").font(.headline).accessibilityAddTraits(.isHeader)
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 94), spacing: 8)], spacing: 9) {
            ForEach(cloud, id: \.seq) { item in
                if item.mine != false {
                    remotePhoto(item).contextMenu {
                        Button("删除照片", role: .destructive) {
                            guard !batch.busy else { return }
                            let sameFile = local.first { $0.deletingPathExtension().lastPathComponent == item.id }
                            itemToDelete = DeleteItem(id: item.id, local: sameFile)
                        }
                    }
                } else {
                    remotePhoto(item)
                }
            }
        }
    }

    private func remotePhoto(_ item: NativeVaultPhoto) -> some View {
        VStack(spacing: 5) {
            NativeRemotePhoto(file: item.file, token: api.token, fillsCell: true, show: open).frame(height: 95)
            if let mine = item.mine { Text("\(NativeMember.name(mine: mine))上传").font(.caption2).foregroundColor(ink.opacity(0.72)) }
        }
    }

    private func files() {
        guard let folder = try? HeartNativeSession.album(api.token) else { return }
        local = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey]))?
            .filter { $0.pathExtension == "jpg" && UUID(uuidString: $0.deletingPathExtension().lastPathComponent) != nil }
            .sorted { left, right in
                let a = (try? left.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
                let b = (try? right.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
                return a > b
            } ?? []
    }

    private func load(cursor: Int? = nil) async {
        files()
        do {
            let response: NativeVault = try await api.json(cursor.map { "/vault?before=\($0)" } ?? "/vault")
            guard !Task.isCancelled else { return }
            nextBefore = response.nextBefore
            if cursor != nil { cloud.append(contentsOf: response.photos.filter { item in !cloud.contains(where: { $0.seq == item.seq }) }) }
            else { cloud = response.photos }
            message = ""
        } catch { if !Task.isCancelled { message = "云端相册暂时没连上，已保存的本机照片仍可查看。" } }
    }
}

private struct NativeLocalPhoto: View {
    let url: URL
    let show: (UIImage) -> Void
    @State private var thumbnail: UIImage?

    var body: some View {
        Button {
            if let data = try? Data(contentsOf: url), let image = UIImage(data: data) { show(image) }
        } label: {
            GeometryReader { geometry in
                if let thumbnail = thumbnail {
                    Image(uiImage: thumbnail).resizable().scaledToFill()
                        .frame(width: geometry.size.width, height: geometry.size.height).clipped()
                } else {
                    Image(systemName: "photo").frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .background(lavender, in: RoundedRectangle(cornerRadius: 10))
            .clipShape(RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("查看本机照片")
        .task(id: url) {
            let location = url
            let image = await Task.detached(priority: .userInitiated) {
                guard let data = try? Data(contentsOf: location) else { return nil as UIImage? }
                return NativePhotoCache.thumbnail(data, maxPixels: 380)
            }.value
            if !Task.isCancelled { thumbnail = image }
        }
    }
}
