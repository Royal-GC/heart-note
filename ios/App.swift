import SwiftUI
import UIKit
import UserNotifications
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    static let requestPush = Notification.Name("heart-note-request-native-push")
    private static let pushStatus = Notification.Name("heart-note-native-push-status")
    private var observer: NSObjectProtocol?
    private var sessionObserver: NSObjectProtocol?
    private var checkingPermission = false

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let notifications = UNUserNotificationCenter.current()
        notifications.delegate = self
        observer = NotificationCenter.default.addObserver(forName: Self.requestPush, object: nil, queue: .main) { [weak self] event in
            let manual = event.userInfo?["manual"] as? Bool ?? true
            Task { @MainActor in self?.authorizePush(manual: manual) }
        }
        sessionObserver = NotificationCenter.default.addObserver(forName: HeartNativeSession.sessionChanged, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.registerIfAuthorized() }
        }
        registerIfAuthorized()
        return true
    }

    private func registerIfAuthorized() {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
                DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
            }
        }
    }

    @MainActor private func authorizePush(manual: Bool) {
        guard !checkingPermission else { return }
        checkingPermission = true
        Task {
            defer { checkingPermission = false }
            let center = UNUserNotificationCenter.current()
            let settings = await center.notificationSettings()
            switch settings.authorizationStatus {
            case .notDetermined:
                if (try? await center.requestAuthorization(options: [.alert, .badge, .sound])) == true {
                    report("正在连接苹果推送。")
                    UIApplication.shared.registerForRemoteNotifications()
                } else if manual {
                    report("通知未获授权，可以在 iPhone 系统设置中开启。")
                }
            case .authorized, .provisional, .ephemeral:
                UIApplication.shared.registerForRemoteNotifications()
            default:
                if manual { report("请在 iPhone 系统设置中允许心上铃发送通知。") }
            }
        }
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = UserDefaults.standard.string(forKey: "heart-note-native-token") ?? ""
        guard !token.isEmpty else { return }
        let device = deviceToken.map { String(format: "%02x", $0) }.joined()
        let environment = apnsEnvironment()
        Task { @MainActor in
            do {
                var request = URLRequest(url: URL(string: NativeAPI.base + "/native-notifications")!, timeoutInterval: 12)
                request.httpMethod = "POST"
                request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = try JSONSerialization.data(withJSONObject: [
                    "token": device, "sandbox": environment == "development",
                    "topic": Bundle.main.bundleIdentifier ?? "fun.royalgc.heartnote"
                ])
                let (_, response) = try await URLSession.shared.data(for: request)
                guard token == UserDefaults.standard.string(forKey: HeartNativeSession.tokenKey) else { return }
                switch (response as? HTTPURLResponse)?.statusCode {
                case 200:
                    let settings = await UNUserNotificationCenter.current().notificationSettings()
                    report(settings.lockScreenSetting == .enabled ? "已连接苹果推送，已允许锁屏提醒。"
                           : "已连接苹果推送。可在系统通知设置中开启锁屏提醒。")
                case 503:
                    report("服务器尚未配置苹果推送密钥。可在下方连接主屏幕提醒。")
                default:
                    report("苹果推送注册失败，请稍后再试。")
                }
            } catch { report("暂时无法连接苹果推送。") }
        }
    }

    private func apnsEnvironment() -> String {
        guard let profile = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: profile), let text = String(data: data, encoding: .isoLatin1),
              let start = text.range(of: "<?xml"), let end = text.range(of: "</plist>", range: start.lowerBound..<text.endIndex),
              let plist = try? PropertyListSerialization.propertyList(from: Data(text[start.lowerBound..<end.upperBound].utf8), format: nil) as? [String: Any],
              let entitlements = plist["Entitlements"] as? [String: Any] else { return "production" }
        return (entitlements["aps-environment"] as? String) ?? "production"
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        report("苹果推送注册失败。请检查签名是否支持推送，或连接下方的主屏幕提醒。")
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
            NotificationCenter.default.post(name: Notification.Name("heart-note-open-chat"), object: nil)
        }
        completionHandler()
    }

    private func report(_ message: String) {
        UserDefaults.standard.set(message, forKey: "heart-note-push-status-message")
        NotificationCenter.default.post(name: Self.pushStatus, object: nil, userInfo: ["message": message])
    }
}

@MainActor final class HeartSceneLifecycle: ObservableObject {
    @Published var phase: ScenePhase = .inactive
    @Published var widgetLink: HeartWidgetLink?
}

struct HeartWidgetLink: Equatable {
    let id = UUID()
    let destination: HeartWidgetDestination
}

@objc(HeartNoteSceneDelegate)
final class HeartNoteSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var migration: LegacyInboxMigration?
    private let lifecycle = HeartSceneLifecycle()

    func sceneDidBecomeActive(_ scene: UIScene) { lifecycle.phase = .active }
    func sceneWillResignActive(_ scene: UIScene) { lifecycle.phase = .inactive }
    func sceneDidEnterBackground(_ scene: UIScene) { lifecycle.phase = .background }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let screen = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: screen)
        let root = UIHostingController(rootView: HeartNativeRoot().environmentObject(lifecycle))
        window.rootViewController = root
        window.makeKeyAndVisible()
        self.window = window
        if options.notificationResponse?.actionIdentifier == UNNotificationDefaultActionIdentifier ||
            options.urlContexts.contains(where: { $0.url.scheme == "heartnote" && $0.url.host == "inbox" }) {
            openChat()
        }
        openWidget(options.urlContexts)
        migration = LegacyInboxMigration()
        migration?.start()
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        if contexts.contains(where: { $0.url.scheme == "heartnote" && $0.url.host == "inbox" }) { openChat() }
        openWidget(contexts)
    }

    private func openWidget(_ contexts: Set<UIOpenURLContext>) {
        if let destination = contexts.lazy.compactMap({ HeartWidgetDestination(url: $0.url) }).first {
            lifecycle.widgetLink = HeartWidgetLink(destination: destination)
        }
    }

    private func openChat() {
        DispatchQueue.main.async { NotificationCenter.default.post(name: Notification.Name("heart-note-open-chat"), object: nil) }
    }
}

@MainActor
private final class LegacyInboxMigration: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    private var browser: WKWebView?
    private let marker = "heart-note-native-migration-v24"
    private let inbox = URL(string: "https://royalgc.fun/heart-note/")!

    func start() {
        guard !UserDefaults.standard.bool(forKey: marker) else { return }
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "heartLegacyMigration")
        let web = WKWebView(frame: .zero, configuration: configuration)
        browser = web
        web.navigationDelegate = self
        web.load(URLRequest(url: inbox, cachePolicy: .reloadRevalidatingCacheData, timeoutInterval: 10))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == inbox ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("""
        (async () => {
            const post = value => window.webkit.messageHandlers.heartLegacyMigration.postMessage(value);
            try {
                const token = localStorage.getItem('heart-note-session') || '';
                post({kind:'session',token});
                if (!token) { post({kind:'done'}); return; }
                const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
                const owner = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,'0')).join('');
                const opening = indexedDB.open('heart-note-private-album',1);
                opening.onupgradeneeded = () => opening.result.createObjectStore('photos',{keyPath:'id'});
                opening.onerror = () => post({kind:'retry'});
                opening.onsuccess = () => {
                    const db = opening.result;
                    const query = db.transaction('photos').objectStore('photos').getAll();
                    query.onerror = () => { db.close(); post({kind:'retry'}); };
                    query.onsuccess = async () => {
                        const photos = query.result;
                        db.close();
                        for (const item of photos) {
                            if (item.owner && item.owner !== owner) continue;
                            const blob = item.blob;
                            if (!(blob instanceof Blob) || blob.size > 3145728) continue;
                            const encoded = await new Promise((resolve,reject) => {
                                const reader = new FileReader();
                                reader.onload = () => resolve(String(reader.result).split(',')[1]);
                                reader.onerror = reject;
                                reader.readAsDataURL(blob);
                            });
                            if (encoded) post({kind:'photo',token,id:item.id,encoded,millis:item.at || 0});
                        }
                        post({kind:'done'});
                    };
                };
            } catch (_) { post({kind:'retry'}); }
        })();
        """, completionHandler: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == inbox,
              let data = message.body as? [String: Any], let kind = data["kind"] as? String else { return }
        if kind == "session" {
            let previous = UserDefaults.standard.string(forKey: "heart-note-native-token") ?? ""
            if previous.isEmpty, let value = data["token"] as? String,
               value.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil {
                UserDefaults.standard.set(value, forKey: "heart-note-native-token")
                NotificationCenter.default.post(name: Notification.Name("heart-note-native-session-changed"), object: nil)
            }
        } else if kind == "photo", let token = data["token"] as? String,
                  token == UserDefaults.standard.string(forKey: "heart-note-native-token"),
                  let id = data["id"] as? String, let encoded = data["encoded"] as? String,
                  encoded.count <= 4194304 {
            HeartNativeSession.importPrivatePhoto(id: id, encoded: encoded, token: token, millis: data["millis"] as? Double ?? 0)
        } else if kind == "done" || kind == "retry" {
            if kind == "done" { UserDefaults.standard.set(true, forKey: marker) }
            browser?.configuration.userContentController.removeScriptMessageHandler(forName: "heartLegacyMigration")
            browser = nil
        }
    }
}

struct HeartNotificationFallback: View {
    @EnvironmentObject private var lifecycle: HeartSceneLifecycle
    private var phase: ScenePhase { lifecycle.phase }
    @State private var hint = ""
    @State private var pending = false
    @State private var connected = false
    @State private var available = false
    @State private var codeText = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text("主屏幕提醒").font(.subheadline.weight(.semibold))
            Text(available ? (connected ? "已登记主屏幕提醒设备" : "尚未连接主屏幕提醒") : "正在检查提醒连接")
                .font(.subheadline)
            Button(connected ? "重新连接主屏幕提醒" : "连接 iPhone 主屏幕提醒") {
                Task { await enableLink() }
            }.buttonStyle(.bordered).disabled(pending)
            if connected {
                Button("给自己发一条测试提醒") { Task { await testReminder() } }.disabled(pending)
            } else {
                Text("iOS 16.4 及以上：把提醒页添加到主屏幕，再从新图标打开，粘贴连接码并允许通知。")
                    .font(.footnote).foregroundColor(.secondary)
            }
            if !codeText.isEmpty { Text("连接码 " + codeText).font(.body.monospaced()).textSelection(.enabled) }
            if !hint.isEmpty { Text(hint).font(.footnote).foregroundColor(.secondary) }
        }.task { await refresh() }
            .onChange(of: phase) { state in if state == .active { Task { await refresh() } } }
    }

    @MainActor private func pushAPI(_ path: String, post: Bool = false) async throws -> [String: Any] {
        let token = UserDefaults.standard.string(forKey: "heart-note-native-token") ?? ""
        var request = URLRequest(url: URL(string: NativeAPI.base + "/push/" + path)!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 14)
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        if post { request.httpMethod = "POST"; request.httpBody = Data("{}".utf8); request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (data,response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let value = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw URLError(.badServerResponse) }
        return value
    }

    @MainActor private func refresh() async {
        do {
            let status = try await pushAPI("status")
            connected = status["companion"] as? Bool ?? false; available = true
            if connected { codeText = "" }
        } catch { available = false; hint = "暂时查不到提醒连接，请检查网络。" }
    }

    @MainActor private func testReminder() async {
        pending = true; defer { pending = false }
        do {
            let response = try await pushAPI("test", post: true)
            hint = response["accepted"] as? Bool == true ? "推送服务已接收，请查看本机通知中心。" : "推送服务未接收，请重新连接提醒。"
        } catch { hint = "测试未送出，稍后可再试一次。" }
    }

    @MainActor private func enableLink() async {
        let token = UserDefaults.standard.string(forKey: "heart-note-native-token") ?? ""
        guard !token.isEmpty else {
            hint = "请先完成配对。"
            return
        }
        pending = true
        defer { pending = false }
        do {
            var request = URLRequest(url: URL(string: NativeAPI.base + "/push/link")!, timeoutInterval: 10)
            request.httpMethod = "POST"
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data("{}".utf8)
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let body = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let code = body["code"] as? String else { throw URLError(.cannotParseResponse) }
            codeText = code
            UIPasteboard.general.string = code
            hint = "连接码已复制。请将提醒页添加到主屏幕，从新图标打开并粘贴连接码。"
            await UIApplication.shared.open(URL(string: "https://royalgc.fun/heart-note/notifications.html")!)
        } catch {
            hint = "暂时无法生成连接码，请稍后再试。"
        }
    }
}
