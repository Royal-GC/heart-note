import AVFoundation
import CryptoKit
import Photos
import PhotosUI
import SwiftUI
import UIKit
import WebKit

private let paper = Color(red: 1, green: 0.96, blue: 0.93)
private let ink = Color(red: 0.28, green: 0.15, blue: 0.20)
private let berry = Color(red: 0.57, green: 0.21, blue: 0.32)
private let card = Color(red: 1, green: 0.985, blue: 0.97)
private let blush = Color(red: 0.98, green: 0.88, blue: 0.90)

enum HeartNativeSession {
    static let tokenKey = "heart-note-native-token"
    static let sessionChanged = Notification.Name("heart-note-native-session-changed")
    static let pushRequest = Notification.Name("heart-note-request-native-push")
    static let pushStatus = Notification.Name("heart-note-native-push-status")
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

private struct NativeError: LocalizedError {
    let status: Int
    let code: String
    var errorDescription: String? {
        switch code {
        case "unauthorized": return "信箱会话已失效。"
        case "invalid_invite", "invite_expired", "room_full": return "请核对配对码或索取一个新的配对码。"
        case "meal_slot_taken", "meal_not_current": return "这餐的照片刚刚有变化，请刷新后再试。"
        case "vault_quota_exceeded", "photo_quota_exceeded", "voice_quota_exceeded": return "这类文件的空间已满。"
        default: return status == 429 ? "操作太快，请稍等一下。" : "暂时没能完成，请稍后再试。"
        }
    }
}

private final class HeartNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

private struct NativeAPI {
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
        return try await data("https://royalgc.fun" + path, nil)
    }

    private func data(_ address: String, _ payload: [String: Any]?) async throws -> Data {
        guard let url = URL(string: address) else { throw URLError(.badURL) }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        if !token.isEmpty { req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let payload = payload {
            req.httpMethod = "POST"
            req.httpBody = try JSONSerialization.data(withJSONObject: payload)
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (body, response) = try await Self.session.data(for: req)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 500
        guard 200..<300 ~= code else {
            let details = (try? JSONSerialization.jsonObject(with: body)) as? [String: String]
            throw NativeError(status: code, code: details?["error"] ?? "")
        }
        return body
    }
}

private struct NativeRoom: Decodable { let paired: Bool; let invite: String?; let role: Int? }
private struct NativeToken: Decodable { let token: String; let invite: String? }
private struct NativeFile: Decodable { let id: String; let url: String; let mime: String; let durationMs: Int? }
private struct NativeReply: Decodable { let seq: Int; let kind: String; let text: String }
private struct NativeMessage: Decodable, Identifiable {
    let id: String, kind: String, text: String, at: String
    let seq: Int
    let mine: Bool
    let photo: NativeFile?
    let voice: NativeFile?
    let reply: NativeReply?
}
private struct NativeState: Decodable {
    let version: Int
    let retractionVersion: Int?
    let peerRead: Int?
    let peerTyping: Bool?
    let anniversary: String?
}
private struct NativeThread: Decodable { let messages: [NativeMessage]; let state: NativeState; let hasOlder: Bool? }
private struct NativeMessageWrite: Decodable { let message: NativeMessage }
private struct NativeRetractions: Decodable { let retractions: [Int]; let version: Int }
private struct NativeRemove: Decodable { let removed: Bool? }
private struct NativeMeal: Decodable, Identifiable {
    let id: String, date: String, meal: String
    let mine: Bool
    let photo: NativeFile
}
private struct NativeMeals: Decodable { let meals: [NativeMeal]; let today: String; let nextBefore: String? }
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

@MainActor private final class NativeInboxModel: ObservableObject {
    @Published var token = ""
    @Published var invite: String?
    @Published var paired = false
    @Published var role: Int?
    @Published var messages: [NativeMessage] = []
    @Published var revoked = Set<Int>()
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
    var api: NativeAPI { NativeAPI(token: token) }

    func importSession() {
        let stored = UserDefaults.standard.string(forKey: HeartNativeSession.tokenKey) ?? ""
        guard HeartNativeSession.valid(stored), stored != token else { return }
        polling?.cancel()
        polling = nil
        token = stored
        paired = false; role = nil
        messages = []; revoked = []; roomState = nil
        cursor = 0; retractionVersion = 0; visibleRead = 0; nextRead = 0
        begin()
    }

    func foreground(_ enabled: Bool) {
        active = enabled
        if enabled { begin() }
        else { polling?.cancel(); polling = nil; typingChanged("") }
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
        guard !item.mine, item.seq > nextRead else { return }
        nextRead = item.seq
        reading?.cancel()
        let connection = api
        reading = Task {
            try? await Task.sleep(nanoseconds: 200_000_000)
            guard !Task.isCancelled, connection.token == token, nextRead > visibleRead else { return }
            let seq = nextRead
            if let result: NativeState = try? await connection.json("/state", ["read": seq]) {
                if token == connection.token { visibleRead = max(visibleRead, seq); merge(result) }
            }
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
            let response: NativeMessageWrite = try await api.json("/messages/retract", ["seq": item.seq])
            revoked.insert(item.seq)
            merge([response.message])
        } catch { status = error.localizedDescription }
    }

    func send(text: String = "", reply: Int? = nil, miss: Bool = false, data: Data? = nil, duration: Int? = nil) async -> Bool {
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
        }
        let draftKey = data == nil ? "\(miss):\(reply ?? 0):\(text)" : nil
        let id = draftKey != nil && draftKey == retry?.0 ? retry?.1 ?? UUID().uuidString : UUID().uuidString
        payload["id"] = id.lowercased()
        if let reply = reply { payload["replyTo"] = reply }
        do {
            let result: NativeMessageWrite = try await api.json(path, payload)
            retry = nil
            merge([result.message])
            return true
        } catch {
            if let draftKey = draftKey { retry = (draftKey, id) }
            status = error.localizedDescription
            return false
        }
    }

    func saveAnniversary(_ date: Date) async {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.timeZone = TimeZone(secondsFromGMT: 8 * 3600)
        format.dateFormat = "yyyy-MM-dd"
        do { let state: NativeState = try await api.json("/state", ["anniversary": format.string(from: date)]); merge(state) }
        catch { status = error.localizedDescription }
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
                    role = room.role; paired = room.paired; invite = room.invite
                    if !paired { try await Task.sleep(nanoseconds: 4_000_000_000); continue }
                }
                let path = roomState == nil ? "/messages" : "/messages?after=\(cursor)&wait=18&state=\(roomState?.version ?? 0)"
                let result: NativeThread = try await connection.json(path)
                guard !Task.isCancelled, token == connection.token else { return }
                cursor = max(cursor, result.messages.last?.seq ?? 0)
                if let older = result.hasOlder { hasOlder = older }
                merge(result.messages); merge(result.state)
                while retractionVersion < (result.state.retractionVersion ?? 0) {
                    let history: NativeRetractions = try await connection.json("/retractions?after=\(retractionVersion)")
                    guard !Task.isCancelled else { return }
                    revoked.formUnion(history.retractions)
                    guard history.version > retractionVersion else { break }
                    retractionVersion = history.version
                }
                reconnecting = false
                backoff = 0
            } catch let error as NativeError where error.status == 401 {
                guard !Task.isCancelled, token == connection.token else { return }
                UserDefaults.standard.removeObject(forKey: HeartNativeSession.tokenKey)
                token = ""; invite = nil; paired = false; role = nil; messages = []; polling = nil
                status = error.localizedDescription
                return
            } catch {
                guard !Task.isCancelled else { return }
                reconnecting = true
                backoff = min(backoff + 1, 5)
                try? await Task.sleep(nanoseconds: UInt64(backoff) * 1_000_000_000)
            }
        }
    }

    private func merge(_ arrived: [NativeMessage]) {
        guard !arrived.isEmpty else { return }
        var bySequence = Dictionary(uniqueKeysWithValues: messages.map { ($0.seq, $0) })
        for message in arrived { bySequence[message.seq] = message }
        messages = bySequence.values.sorted { $0.seq < $1.seq }
    }

    private func merge(_ state: NativeState) {
        if state.version >= (roomState?.version ?? 0) { roomState = state }
    }
}

struct HeartNativeRoot: View {
    @Environment(\.scenePhase) private var phase
    @StateObject private var model = NativeInboxModel()
    @StateObject private var audio = NativeAudio()
    @AppStorage("hearted-font-size") private var fontSize = 18.0
    @AppStorage("hearted-spacing") private var spacing = 5.0
    @AppStorage("hearted-wall-transparency") private var transparency = 0.0
    @AppStorage("hearted-wall-style") private var wallpaper = "petals"
    @AppStorage("hearted-draft") private var draft = ""
    @FocusState private var composing: Bool
    @State private var tab = Tab.chat
    @State private var photoTab = PhotoTab.meals
    @State private var inviteCode = ""
    @State private var pushMessage = ""
    @State private var quoted: NativeMessage?
    @State private var removal: NativeMessage?
    @State private var selected: PickRequest?
    @State private var preview: NativeImage?
    @State private var wallPhoto: UIImage?
    @State private var anniversary = Date()
    @State private var photoRefresh = 0
    @State private var cache = NSCache<NSString, UIImage>()

    private enum Tab: String, CaseIterable {
        case chat = "聊天", photos = "照片", home = "小家", settings = "设置"
        var symbol: String {
            switch self { case .chat: return "bubble.left"; case .photos: return "photo"; case .home: return "house"; case .settings: return "gearshape" }
        }
    }
    private enum PhotoTab { case meals, vault }
    private enum Destination { case chat, wallpaper, vault, meal(String, String?) }
    private struct PickRequest: Identifiable {
        let id = UUID()
        let destination: Destination
        let camera: Bool
    }

    var body: some View {
        VStack(spacing: 0) {
            if model.paired {
                screen.frame(maxWidth: .infinity, maxHeight: .infinity)
                if !composing { navigation }
            } else { onboarding }
        }
        .background(paper.ignoresSafeArea())
        .foregroundColor(ink)
        .accentColor(berry)
        .task { model.importSession(); readWallpaper() }
        .onChange(of: phase) { value in
            model.foreground(value == .active)
            if value == .background { audio.cancel() }
        }
        .onReceive(NotificationCenter.default.publisher(for: HeartNativeSession.sessionChanged)) { _ in model.importSession() }
        .onReceive(NotificationCenter.default.publisher(for: HeartNativeSession.pushStatus)) { pushMessage = $0.userInfo?["message"] as? String ?? "已更新通知设置。" }
        .onReceive(NotificationCenter.default.publisher(for: Notification.Name("heart-note-open-chat"))) { _ in tab = .chat }
        .sheet(item: $selected) { pick in
            if pick.camera { NativeCamera { finishPick($0, destination: pick.destination) }.ignoresSafeArea() }
            else { NativeAlbumPicker { finishPick($0, destination: pick.destination) }.ignoresSafeArea() }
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

    @ViewBuilder private var screen: some View {
        switch tab {
        case .chat: chat
        case .photos: photos
        case .settings: settings
        case .home:
            NativeGame(token: model.token) { tab = .photos; photoTab = .meals }
                .ignoresSafeArea(edges: .top)
        }
    }

    private var navigation: some View {
        HStack(spacing: 4) {
            ForEach(Tab.allCases, id: \.self) { destination in
                Button {
                    if destination != .chat { composing = false; audio.cancel(); model.typingChanged("") }
                    tab = destination
                } label: {
                    VStack(spacing: 4) {
                        Image(systemName: destination.symbol).font(.system(size: 21, weight: .medium))
                        Text(destination.rawValue).font(.caption2.weight(.semibold))
                    }.padding(.vertical, 8).frame(maxWidth: .infinity)
                        .foregroundColor(tab == destination ? berry : ink.opacity(0.6))
                        .background(tab == destination ? blush : Color.clear, in: RoundedRectangle(cornerRadius: 14))
                }.buttonStyle(.plain)
            }
        }.padding(.horizontal, 13).padding(.vertical, 5).background(card)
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
                    Button { Task { await model.pair() } } label: { Text("创建两人信箱").frame(maxWidth: .infinity) }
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
            if model.reconnecting || model.roomState?.peerTyping == true {
                Text(model.reconnecting ? "正在重连…" : "对方正在输入…").font(.caption).padding(5)
            }
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: spacing) {
                        if model.hasOlder { Button("查看更早的消息") { Task { await model.older() } }.font(.caption).buttonStyle(.bordered) }
                        if model.messages.isEmpty {
                            Text("想说的话，发在这里。").font(.subheadline).foregroundColor(ink.opacity(0.65)).padding(30)
                        }
                        ForEach(model.messages, id: \.seq) { item in
                            bubble(item).id(item.seq).onAppear { if tab == .chat { model.visible(item) } }
                        }
                        Color.clear.frame(height: 2).id("bottom")
                    }.padding([.horizontal, .vertical], 12)
                }.onAppear { proxy.scrollTo("bottom", anchor: .bottom) }
                    .onChange(of: model.messages.last?.seq) { _ in
                        DispatchQueue.main.async { withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("bottom", anchor: .bottom) } }
                    }
            }.background { chatWallpaper.clipped() }
            composer
        }
    }

    private var chatWallpaper: some View {
        GeometryReader { geometry in
            ZStack {
                paper
                if wallpaper == "photo", let image = wallPhoto {
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(width: geometry.size.width, height: geometry.size.height).clipped().opacity(1-transparency)
                } else if wallpaper != "plain" {
                    let tone: Color = wallpaper == "moon" ? Color.indigo : wallpaper == "leaf" ? Color.green : Color.pink
                    LinearGradient(colors: [tone.opacity(0.23), paper], startPoint: .topLeading, endPoint: .bottomTrailing).opacity(1-transparency)
                }
            }
        }
    }

    private func bubble(_ item: NativeMessage) -> some View {
        let revoked = item.kind == "retracted" || model.revoked.contains(item.seq)
        return HStack {
            if item.mine { Spacer(minLength: 44) }
            VStack(alignment: item.mine ? .trailing : .leading, spacing: 4) {
                if !revoked, let quote = item.reply {
                    Text(model.revoked.contains(quote.seq) ? "原消息已撤回" : caption(quote.kind, quote.text))
                        .lineLimit(1).font(.caption).padding(5).background(berry.opacity(0.08), in: RoundedRectangle(cornerRadius: 6))
                }
                if !revoked, let file = item.photo {
                    NativeRemotePhoto(file: file, token: model.token, cache: cache) { preview = NativeImage(image: $0) }
                        .frame(maxWidth: 212, maxHeight: 212)
                } else if !revoked, let voice = item.voice {
                    Button {
                        Task {
                            do { try audio.play(await model.api.file(voice.url)) }
                            catch { model.status = "语音暂时无法播放。" }
                        }
                    } label: { Label("\(max(1, (voice.durationMs ?? 0) / 1000)) 秒", systemImage: "waveform") }
                        .buttonStyle(.bordered)
                } else {
                    Text(revoked ? "消息已撤回" : caption(item.kind, item.text)).font(.system(size: fontSize))
                        .foregroundColor(revoked ? ink.opacity(0.55) : ink).textSelection(.enabled)
                }
                if item.mine && !revoked {
                    Text((model.roomState?.peerRead ?? 0) >= item.seq ? "已读" : "已发送").font(.system(size: 9)).foregroundColor(ink.opacity(0.58))
                }
            }
            .padding(.horizontal, 9).padding(.vertical, 6)
            .background(item.mine ? blush : card, in: RoundedRectangle(cornerRadius: 14))
            .contextMenu {
                if !revoked {
                    Button { quoted = item; composing = true } label: { Label("引用", systemImage: "arrowshape.turn.up.left") }
                    if item.mine { Button(role: .destructive) { removal = item } label: { Label("撤回", systemImage: "arrow.uturn.backward") } }
                }
            }
            if !item.mine { Spacer(minLength: 44) }
        }
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 5) {
            if let quoted = quoted {
                HStack {
                    Text("引用 · " + caption(quoted.kind, quoted.text)).lineLimit(1).font(.caption)
                    Spacer()
                    Button { self.quoted = nil } label: { Image(systemName: "xmark.circle.fill") }
                }
            }
            if audio.recording {
                HStack {
                    Image(systemName: "mic.fill").foregroundColor(.red)
                    Text("正在录音 · 最长 60 秒").font(.caption)
                    Spacer()
                    Button("取消") { audio.cancel() }.font(.caption)
                }
            }
            HStack(spacing: 9) {
                Button {
                    Task { if await model.send(reply: quoted?.seq, miss: true) { quoted = nil } }
                } label: { Image(systemName: "heart.fill") }.accessibilityLabel("想你了")
                Menu {
                    Button { openPicker(.chat, camera: false) } label: { Label("从相册选", systemImage: "photo") }
                    Button { openPicker(.chat, camera: true) } label: { Label("拍照", systemImage: "camera") }
                } label: { Image(systemName: "photo").accessibilityLabel("发送照片") }
                Button {
                    if audio.recording { audio.finish() }
                    else { recordVoice() }
                } label: { Image(systemName: audio.recording ? "stop.circle.fill" : "mic") }
                    .accessibilityLabel(audio.recording ? "结束录音" : "录音")
                TextField("说点什么…", text: $draft).focused($composing).textFieldStyle(.roundedBorder)
                    .onChange(of: draft) { model.typingChanged($0) }.onSubmit(sendDraft)
                Button("发送", action: sendDraft).buttonStyle(.borderedProminent)
                    .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || model.sending)
            }.font(.system(size: 16, weight: .medium))
        }.padding(10).background(card)
    }

    private func sendDraft() {
        let message = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !message.isEmpty else { return }
        guard message.unicodeScalars.count <= 1000 else { model.status = "最多发送 1000 个字。"; return }
        Task {
            if await model.send(text: message, reply: quoted?.seq) {
                if draft.trimmingCharacters(in: .whitespacesAndNewlines) == message { draft = "" }
                quoted = nil
            }
        }
    }

    private func recordVoice() {
        composing = false
        Task {
            do {
                try await audio.start { bytes, duration in
                    if let bytes = bytes, let duration = duration {
                        Task { if await model.send(reply: quoted?.seq, data: bytes, duration: duration) { quoted = nil } }
                    } else { model.status = "录音太短或无法读取，请再录一次。" }
                }
            } catch { model.status = error.localizedDescription }
        }
    }

    private var photos: some View {
        VStack(spacing: 7) {
            Picker("照片功能", selection: $photoTab) {
                Text("吃饭打卡").tag(PhotoTab.meals)
                Text("私密相册").tag(PhotoTab.vault)
            }.pickerStyle(.segmented).padding(.horizontal, 14).padding(.top, 6)
            if photoTab == .meals {
                NativeMealScreen(api: model.api, cache: cache, refresh: photoRefresh, ownRole: model.role, choose: { slot, prior, camera in
                    openPicker(.meal(slot, prior), camera: camera)
                }, open: { preview = NativeImage(image: $0) })
            } else {
                NativeVaultScreen(api: model.api, cache: cache, refresh: photoRefresh,
                                  add: { openPicker(.vault, camera: false) }, open: { preview = NativeImage(image: $0) })
            }
        }
    }

    private var settings: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 13) {
                Text("设置").font(.title2.weight(.semibold))
                VStack(alignment: .leading, spacing: 10) {
                    Text("聊天外观").font(.headline)
                    Text("消息字号 \(Int(fontSize))")
                    Slider(value: $fontSize, in: 12...18, step: 1).accessibilityLabel("消息字号")
                    Text("气泡间距 \(Int(spacing))")
                    Slider(value: $spacing, in: 0...5, step: 1).accessibilityLabel("气泡间距")
                    Picker("聊天壁纸", selection: $wallpaper) {
                        Text("玫瑰信笺").tag("petals"); Text("月夜").tag("moon")
                        Text("午后花园").tag("leaf"); Text("素色").tag("plain"); Text("本机照片").tag("photo")
                    }
                    Button { openPicker(.wallpaper, camera: false) } label: { Label("从相册选壁纸", systemImage: "photo.on.rectangle") }
                    Text("壁纸透明度 \(Int(transparency*100))%")
                    Slider(value: $transparency, in: 0...1, step: 0.01).accessibilityLabel("壁纸透明度")
                }.padding(14).background(card, in: RoundedRectangle(cornerRadius: 14))
                permissions
                VStack(alignment: .leading, spacing: 8) {
                    Text("我们的纪念日").font(.headline)
                    if let current = model.roomState?.anniversary { Text(current) }
                    DatePicker("选择纪念日", selection: $anniversary, in: ...Date(), displayedComponents: .date)
                    Button("保存纪念日") { Task { await model.saveAnniversary(anniversary) } }
                }.padding(14).background(card, in: RoundedRectangle(cornerRadius: 14))
            }.padding(15)
        }
    }

    private var permissions: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("系统权限").font(.headline)
            Button {
                pushMessage = "正在检查通知权限…"
                NotificationCenter.default.post(name: HeartNativeSession.pushRequest, object: nil)
            } label: { Label("开启消息通知", systemImage: "bell") }
            if !pushMessage.isEmpty { Text(pushMessage).font(.subheadline) }
            HeartNotificationFallback()
            Button { Task {
                let allowed = await NativeAudio.authorize()
                model.status = allowed ? "麦克风权限已开启。" : "请在系统设置中允许麦克风。"
            } } label: { Label("麦克风权限", systemImage: "mic") }
            Button { Task {
                let allowed = await cameraPermission()
                model.status = allowed ? "相机权限已开启。" : "请在系统设置中允许相机。"
            } } label: { Label("相机权限", systemImage: "camera") }
            Button("打开系统设置") { if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) } }
        }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background(card, in: RoundedRectangle(cornerRadius: 14))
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
        Task {
            if await cameraPermission() { selected = PickRequest(destination: destination, camera: true) }
            else { model.status = "请在系统设置中允许相机。"}
        }
    }

    private func finishPick(_ bytes: Data?, destination: Destination) {
        selected = nil
        guard let bytes = bytes else { return }
        Task {
            do {
                switch destination {
                case .chat: if await model.send(reply: quoted?.seq, data: bytes) { quoted = nil }
                case .wallpaper:
                    try bytes.write(to: wallpaperURL(), options: [.atomic, .completeFileProtection])
                    wallpaper = "photo"; wallPhoto = UIImage(data: bytes)
                case .vault:
                    let id = UUID().uuidString.lowercased()
                    let file = try HeartNativeSession.album(model.token).appendingPathComponent(id).appendingPathExtension("jpg")
                    try bytes.write(to: file, options: [.atomic, .completeFileProtection])
                    photoRefresh += 1
                    do { let _: NativeVaultWrite = try await model.api.json("/vault", ["id": id, "mime": "image/jpeg", "data": bytes.base64EncodedString()]) }
                    catch { model.status = "照片已存在本机，云备份可以稍后再试。" }
                    photoRefresh += 1
                case let .meal(slot, replace):
                    var payload = ["id": UUID().uuidString.lowercased(), "meal": slot, "mime": "image/jpeg", "data": bytes.base64EncodedString()]
                    if let replace = replace { payload["replaceId"] = replace }
                    let _: NativeMealWrite = try await model.api.json("/meals", payload)
                    photoRefresh += 1
                }
            } catch { model.status = error.localizedDescription }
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

private func normalizedJPEG(_ image: UIImage) -> Data? {
    let maximum = max(image.size.width, image.size.height)
    guard maximum > 0 else { return nil }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1; format.opaque = true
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

private struct NativeAlbumPicker: UIViewControllerRepresentable {
    let result: (Data?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(result) }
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
        let result: (Data?) -> Void
        init(_ result: @escaping (Data?) -> Void) { self.result = result }
        func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
            guard let provider = results.first?.itemProvider, provider.canLoadObject(ofClass: UIImage.self) else { result(nil); return }
            provider.loadObject(ofClass: UIImage.self) { [result] object, _ in
                DispatchQueue.main.async { result((object as? UIImage).flatMap(normalizedJPEG)) }
            }
        }
    }
}

private struct NativeCamera: UIViewControllerRepresentable {
    let result: (Data?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(result) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.cameraCaptureMode = .photo
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let result: (Data?) -> Void
        init(_ result: @escaping (Data?) -> Void) { self.result = result }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { result(nil) }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            result((info[.originalImage] as? UIImage).flatMap(normalizedJPEG))
        }
    }
}

private struct NativeRemotePhoto: View {
    let file: NativeFile
    let token: String
    let cache: NSCache<NSString, UIImage>
    let show: (UIImage) -> Void
    @State private var image: UIImage?
    @State private var failed = false
    var body: some View {
        Button { if let image = image { show(image) } else { Task { await load() } } } label: {
            if let image = image {
                Image(uiImage: image).resizable().scaledToFit()
                    .frame(maxWidth: 230, maxHeight: 220).clipShape(RoundedRectangle(cornerRadius: 8))
            } else {
                Label(failed ? "重试照片" : "加载照片…", systemImage: "photo").font(.caption)
                    .padding(9)
            }
        }.buttonStyle(.plain).accessibilityLabel(image == nil ? "加载照片" : "查看照片")
            .task(id: token + file.url) { await load() }
    }
    private func load() async {
        let key = (token + "|" + file.url) as NSString
        if let cached = cache.object(forKey: key) { image = cached; return }
        do {
            let data = try await NativeAPI(token: token).file(file.url)
            guard !Task.isCancelled, let fetched = UIImage(data: data) else { return }
            cache.setObject(fetched, forKey: key)
            image = fetched; failed = false
        } catch { if !Task.isCancelled { failed = true } }
    }
}

@MainActor private final class NativeAudio: NSObject, ObservableObject, AVAudioRecorderDelegate {
    @Published var recording = false
    private var recorder: AVAudioRecorder?
    private var player: AVAudioPlayer?
    private var completion: ((Data?, Int?) -> Void)?
    private var started = Date()
    private var preparing = false

    static func authorize() async -> Bool {
        await withCheckedContinuation { continuation in
            if #available(iOS 17, *) { AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) } }
            else { AVAudioSession.sharedInstance().requestRecordPermission { continuation.resume(returning: $0) } }
        }
    }

    func start(_ result: @escaping (Data?, Int?) -> Void) async throws {
        guard !recording, !preparing else { return }
        preparing = true
        defer { preparing = false }
        guard await Self.authorize() else { throw NSError(domain: "HeartNote", code: 1, userInfo: [NSLocalizedDescriptionKey: "请在系统设置中允许麦克风。"]) }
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

    func cancel() { finish(cancelled: true) }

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
        DispatchQueue.main.async { [weak self] in self?.finish(cancelled: !flag) }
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

private struct NativeGame: UIViewRepresentable {
    let token: String
    let openMeals: () -> Void
    private let origin = URL(string: "https://royalgc.fun/heart-note/home.html")!
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> WKWebView {
        let preferences = WKWebViewConfiguration()
        preferences.websiteDataStore = .nonPersistent()
        preferences.ignoresViewportScaleLimits = false
        let view = WKWebView(frame: .zero, configuration: preferences)
        view.navigationDelegate = context.coordinator
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.pinchGestureRecognizer?.isEnabled = false
        view.load(URLRequest(url: origin, cachePolicy: .reloadIgnoringLocalCacheData))
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.owner = self
        context.coordinator.publish(view)
    }
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.evaluateJavaScript("window.heartHomeNative && window.heartHomeNative('')")
        view.stopLoading()
    }
    final class Coordinator: NSObject, WKNavigationDelegate {
        var owner: NativeGame
        init(_ owner: NativeGame) { self.owner = owner }
        func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) { publish(view) }
        func publish(_ view: WKWebView) {
            guard view.url == owner.origin, HeartNativeSession.valid(owner.token) else { return }
            view.evaluateJavaScript("window.heartHomeNative && window.heartHomeNative('\(owner.token)')")
        }
        func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let url = action.request.url
            if url?.scheme == "heartnote", url?.host == "meals" { owner.openMeals(); decisionHandler(.cancel); return }
            decisionHandler(url == owner.origin ? .allow : .cancel)
        }
    }
}

private struct NativeMealScreen: View {
    let api: NativeAPI
    let cache: NSCache<NSString, UIImage>
    let refresh: Int
    let ownRole: Int?
    let choose: (String, String?, Bool) -> Void
    let open: (UIImage) -> Void
    @State private var today = ""
    @State private var entries: [NativeMeal] = []
    @State private var message = ""
    @State private var before: String?
    private let slots = [("breakfast", "早餐"), ("lunch", "午餐"), ("dinner", "晚餐")]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack { Text("今天吃什么").font(.headline); Spacer(); Text(today).font(.caption) }
                if !message.isEmpty { Text(message).font(.caption) }
                HStack(alignment: .top, spacing: 9) {
                    memberCard(role: 1, name: "超超", day: today, editable: true)
                    memberCard(role: 2, name: "萱萱", day: today, editable: true)
                }
                ForEach(Array(Set(entries.filter { $0.date != today }.map(\.date))).sorted(by: >), id: \.self) { day in
                    Text(day).font(.headline).padding(.top, 5)
                    HStack(alignment: .top, spacing: 9) {
                        memberCard(role: 1, name: "超超", day: day, editable: false)
                        memberCard(role: 2, name: "萱萱", day: day, editable: false)
                    }
                }
                if let before = before { Button("查看更早记录") { Task { await load(before) } }.buttonStyle(.bordered) }
            }.padding(14)
        }.task(id: refresh) { await load(nil) }.refreshable { await load(nil) }
    }

    private func memberCard(role: Int, name: String, day: String, editable: Bool) -> some View {
        let mine = ownRole == role
        let canEdit = mine && editable && !day.isEmpty
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(name).font(.subheadline.weight(.semibold))
                Spacer()
                if mine { Text("我").font(.caption2).foregroundColor(berry) }
            }
            ForEach(slots, id: \.0) { slot in
                VStack(alignment: .leading, spacing: 4) {
                    Text(slot.1).font(.caption.weight(.semibold))
                    mealCell(ownRole.flatMap { _ in entries.first { $0.date == day && $0.meal == slot.0 && $0.mine == mine } },
                             slot: slot.0, label: name + " · " + slot.1, canEdit: canEdit)
                }
            }
        }
        .padding(10).frame(maxWidth: .infinity, alignment: .topLeading)
        .background(card, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(mine ? berry.opacity(0.30) : ink.opacity(0.15)))
        .accessibilityElement(children: .contain).accessibilityLabel(name)
    }

    @ViewBuilder private func mealCell(_ entry: NativeMeal?, slot: String, label: String, canEdit: Bool) -> some View {
        if let entry = entry {
            ZStack(alignment: .bottomTrailing) {
                NativeRemotePhoto(file: entry.photo, token: api.token, cache: cache, show: open)
                    .frame(maxWidth: .infinity).frame(height: 94).accessibilityLabel(label + "照片")
                if canEdit {
                    Menu {
                        Button("拍照") { choose(slot, entry.id, true) }
                        Button("从相册选") { choose(slot, entry.id, false) }
                        Button("删除今天的记录", role: .destructive) { Task { await remove(entry.id) } }
                    } label: {
                        Image(systemName: "ellipsis").font(.caption.weight(.bold))
                            .frame(width: 37, height: 31).background(card, in: Capsule())
                    }.accessibilityLabel("管理" + label + "打卡").padding(4)
                }
            }
        } else if canEdit {
            Menu {
                Button("拍照") { choose(slot, nil, true) }
                Button("从相册选") { choose(slot, nil, false) }
            } label: {
                ZStack {
                    RoundedRectangle(cornerRadius: 11).strokeBorder(berry.opacity(0.65), style: StrokeStyle(lineWidth: 1.5, dash: [5, 4]))
                    Image(systemName: "plus").font(.system(size: 25, weight: .light))
                }.frame(height: 94)
            }.accessibilityLabel("添加" + label + "打卡").frame(maxWidth: .infinity)
        } else {
            Text("还没打卡").font(.caption).foregroundColor(ink.opacity(0.55))
                .frame(maxWidth: .infinity, minHeight: 94).background(blush.opacity(0.38), in: RoundedRectangle(cornerRadius: 11))
        }
    }

    private func remove(_ id: String) async {
        do {
            let result: NativeRemove = try await api.json("/meals/remove", ["id": id])
            if result.removed == true { await load(nil) }
        } catch { message = error.localizedDescription }
    }

    private func load(_ prior: String?) async {
        do {
            let body: NativeMeals = try await api.json(prior.map { "/meals?limit=10&before=\($0)" } ?? "/meals?limit=10")
            today = body.today; before = body.nextBefore
            if prior != nil { entries.append(contentsOf: body.meals.filter { fresh in !entries.contains(where: { $0.id == fresh.id }) }) }
            else { entries = body.meals }
            message = ""
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
}

private struct NativeVaultScreen: View {
    let api: NativeAPI
    let cache: NSCache<NSString, UIImage>
    let refresh: Int
    let add: () -> Void
    let open: (UIImage) -> Void
    @State private var cloud: [NativeVaultPhoto] = []
    @State private var local: [URL] = []
    @State private var message = ""
    @State private var busy = false
    @State private var nextBefore: Int?
    @State private var itemToDelete: DeleteItem?
    private struct DeleteItem { let id: String; let local: URL? }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("你们的私密相册").font(.headline)
                    Spacer()
                    Button(action: add) { Label("从相册添加", systemImage: "plus") }.buttonStyle(.borderedProminent)
                }
                Text("云端照片只对配对的两个人可见。未备份的照片留在本机。").foregroundColor(ink.opacity(0.66)).font(.caption)
                if !message.isEmpty { Text(message).font(.caption) }
                if !local.isEmpty {
                    HStack { Text("本机").font(.headline); Spacer(); Button("备份本机照片") { Task { await backup() } }.disabled(busy) }
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 90))], spacing: 8) {
                        ForEach(local, id: \.self) { file in
                            if let bytes = try? Data(contentsOf: file), let image = UIImage(data: bytes) {
                                Button { open(image) } label: { Image(uiImage: image).resizable().scaledToFit().frame(height: 92) }
                                    .buttonStyle(.plain)
                                    .contextMenu {
                                        Button("删除照片", role: .destructive) { itemToDelete = DeleteItem(id: file.deletingPathExtension().lastPathComponent, local: file) }
                                    }
                            }
                        }
                    }
                }
                if !cloud.isEmpty {
                    Text("双人云相册").font(.headline)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 90))], spacing: 8) {
                        ForEach(cloud, id: \.seq) { item in
                            if item.mine != false {
                                remotePhoto(item)
                                    .contextMenu {
                                        Button("删除照片", role: .destructive) { itemToDelete = DeleteItem(id: item.id, local: local.first { $0.deletingPathExtension().lastPathComponent == item.id }) }
                                    }
                            } else {
                                remotePhoto(item)
                            }
                        }
                    }
                }
                if let cursor = nextBefore { Button("查看更早照片") { Task { await load(cursor: cursor) } }.buttonStyle(.bordered) }
            }.padding(14)
        }.task(id: refresh) { await load() }.refreshable { await load() }
        .onReceive(NotificationCenter.default.publisher(for: HeartNativeSession.albumChanged)) { _ in files() }
        .confirmationDialog("删除这张照片？", isPresented: Binding(get: { itemToDelete != nil }, set: { if !$0 { itemToDelete = nil } })) {
            if let item = itemToDelete {
                Button("删除", role: .destructive) { Task {
                    do {
                        let _: NativeRemove = try await api.json("/vault/remove", ["id": item.id])
                        if let path = item.local { try FileManager.default.removeItem(at: path) }
                        await load()
                    } catch { message = error.localizedDescription }
                } }
            }
        }
    }

    private func remotePhoto(_ item: NativeVaultPhoto) -> some View {
        VStack(spacing: 2) {
            NativeRemotePhoto(file: item.file, token: api.token, cache: cache, show: open).frame(height: 92)
            Text(item.mine == false ? "对方上传" : "我上传").font(.caption2).foregroundColor(ink.opacity(0.65))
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
            nextBefore = response.nextBefore
            if cursor != nil { cloud.append(contentsOf: response.photos.filter { item in !cloud.contains(where: { $0.seq == item.seq }) }) }
            else { cloud = response.photos }
            message = ""
        } catch { if !Task.isCancelled { message = "云端相册暂时没连上，已保存的本机照片仍可查看。" } }
    }

    private func backup() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        var failures = 0
        for file in local where !cloud.contains(where: { $0.mine != false && $0.id == file.deletingPathExtension().lastPathComponent }) {
            do {
                let data = try Data(contentsOf: file)
                let _: NativeVaultWrite = try await api.json("/vault", ["id": file.deletingPathExtension().lastPathComponent, "mime": "image/jpeg", "data": data.base64EncodedString()])
            } catch { failures += 1 }
        }
        await load()
        message = failures == 0 ? "本机照片已备份。" : "有 \(failures) 张没能备份，请稍后再试。"
    }
}
