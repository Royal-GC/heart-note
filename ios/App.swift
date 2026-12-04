import SwiftUI
import UIKit
import UserNotifications
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    private static let requestPush = Notification.Name("heart-note-request-native-push")
    private static let pushStatus = Notification.Name("heart-note-native-push-status")
    private var observer: NSObjectProtocol?
    private var explicitlyRequested = false

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let notifications = UNUserNotificationCenter.current()
        notifications.delegate = self
        observer = NotificationCenter.default.addObserver(forName: Self.requestPush, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.authorizePush() }
        }
        notifications.getNotificationSettings { settings in
            if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
                DispatchQueue.main.async { application.registerForRemoteNotifications() }
            }
        }
        return true
    }

    private func authorizePush() {
        explicitlyRequested = true
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { granted, error in
            DispatchQueue.main.async {
                if granted && error == nil {
                    self.report("通知权限已允许，正在连接苹果推送。")
                    UIApplication.shared.registerForRemoteNotifications()
                } else {
                    self.report("通知未获授权，可以在 iPhone 系统设置中开启。")
                }
            }
        }
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = UserDefaults.standard.string(forKey: "heart-note-native-token") ?? ""
        guard !token.isEmpty else {
            if explicitlyRequested { report("完成配对后再开启消息通知。") }
            return
        }
        let device = deviceToken.map { String(format: "%02x", $0) }.joined()
        let environment = apnsEnvironment()
        Task { @MainActor in
            do {
                var request = URLRequest(url: URL(string: "https://royalgc.fun/heart-note/api/native-notifications")!, timeoutInterval: 12)
                request.httpMethod = "POST"
                request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = try JSONSerialization.data(withJSONObject: [
                    "token": device, "sandbox": environment == "development",
                    "topic": Bundle.main.bundleIdentifier ?? "fun.royalgc.heartnote"
                ])
                let (_, response) = try await URLSession.shared.data(for: request)
                if (response as? HTTPURLResponse)?.statusCode == 200 {
                    report("原生后台消息通知已开启。")
                } else if (response as? HTTPURLResponse)?.statusCode == 503 {
                    report("系统通知权限已开启，服务器的苹果推送密钥尚未配置。")
                } else { report("通知注册失败，请检查签名和配对状态。") }
            } catch { report("连接不到通知服务，请稍后再试。") }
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
        if explicitlyRequested { report("系统通知权限与后台推送是分开的。请确认自签描述文件包含苹果推送权限。") }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }

    private func report(_ message: String) {
        NotificationCenter.default.post(name: Self.pushStatus, object: nil, userInfo: ["message": message])
    }
}

@objc(HeartNoteSceneDelegate)
final class HeartNoteSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var migration: LegacyInboxMigration?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let screen = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: screen)
        let root = UIHostingController(rootView: HeartNativeRoot())
        window.rootViewController = root
        window.makeKeyAndVisible()
        self.window = window
        migration = LegacyInboxMigration()
        migration?.start()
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
    @State private var hint = ""
    @State private var pending = false

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Button("用主屏幕提醒作为备用") {
                Task { await enableLink() }
            }
            .disabled(pending)
            if !hint.isEmpty {
                Text(hint).font(.footnote).foregroundColor(.secondary)
            }
        }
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
            var request = URLRequest(url: URL(string: "https://royalgc.fun/heart-note/api/push/link")!, timeoutInterval: 10)
            request.httpMethod = "POST"
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data("{}".utf8)
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let body = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let code = body["code"] as? String else { throw URLError(.cannotParseResponse) }
            UIPasteboard.general.string = code
            hint = "连接码已复制。请将提醒页添加到主屏幕，从新图标打开并粘贴连接码。"
            await UIApplication.shared.open(URL(string: "https://royalgc.fun/heart-note/notifications.html")!)
        } catch {
            hint = "暂时无法生成连接码，请稍后再试。"
        }
    }
}
