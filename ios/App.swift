import SwiftUI
import UIKit
import UserNotifications
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let userInfo = notification.request.content.userInfo
        let sequence = userInfo["seq"] as? Int
        let localSession = userInfo["heart-local-session"] as? String
        Task { @MainActor in
            completionHandler(HeartMessageAlerts.shared.presentationOptions(sequence: sequence, localSession: localSession))
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let opensChat = response.actionIdentifier == UNNotificationDefaultActionIdentifier
        Task { @MainActor in
            if opensChat { NotificationCenter.default.post(name: HeartNativeSession.openChat, object: nil) }
            completionHandler()
        }
    }
}

@MainActor final class HeartSceneLifecycle: ObservableObject {
    @Published var phase: ScenePhase = .inactive
    @Published var widgetLink: HeartWidgetLink?
    @Published var pendingDevice: WidgetDevice?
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

    func sceneDidBecomeActive(_ scene: UIScene) {
        lifecycle.phase = .active
        window?.setNeedsLayout()
    }
    func sceneWillResignActive(_ scene: UIScene) {
        window?.endEditing(true)
        HeartMessageAlerts.shared.setBannerAllowed(false)
        lifecycle.phase = .inactive
    }
    func sceneDidEnterBackground(_ scene: UIScene) { lifecycle.phase = .background }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let screen = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: screen)
        window.rootViewController = HeartSceneViewController(lifecycle: lifecycle)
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
        if let link = contexts.lazy.compactMap({ WidgetDevice(url: $0.url) }).first {
            lifecycle.widgetLink = nil
            lifecycle.pendingDevice = link
            return
        }
        lifecycle.pendingDevice = nil
        if let destination = contexts.lazy.compactMap({ HeartWidgetDestination(url: $0.url) }).first {
            lifecycle.widgetLink = HeartWidgetLink(destination: destination)
        }
    }

    private func openChat() {
        DispatchQueue.main.async { NotificationCenter.default.post(name: HeartNativeSession.openChat, object: nil) }
    }
}

/// UIKit supplies the keyboard boundary for the whole scene, including the tab bar.
@MainActor
private final class HeartSceneViewController: UIViewController {
    private let host: UIViewController
    private let keyboardEdge = UIView()
    private var displayLink: CADisplayLink?
    private var trackingUntil: CFTimeInterval = 0

    init(lifecycle: HeartSceneLifecycle) {
        let root = HeartNativeRoot().environmentObject(lifecycle).ignoresSafeArea(.keyboard, edges: .bottom)
        let hosting = UIHostingController(rootView: root)
        if #available(iOS 16.4, *) { hosting.safeAreaRegions = .container }
        host = hosting
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { return nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = HeartNativeRoot.windowBackground
        addChild(host)
        let content = host.view!
        content.backgroundColor = .clear
        view.addSubview(content)
        // Auto Layout supplies the keyboard destination immediately. Only the
        // guide marker should animate to it. SwiftUI receives the height that's
        // actually visible at each refresh, including candidate bar changes.
        keyboardEdge.isUserInteractionEnabled = false
        keyboardEdge.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(keyboardEdge)
        NSLayoutConstraint.activate([
            keyboardEdge.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            keyboardEdge.widthAnchor.constraint(equalToConstant: 1),
            keyboardEdge.heightAnchor.constraint(equalToConstant: 1),
            keyboardEdge.topAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
        ])
        host.didMove(toParent: self)
        NotificationCenter.default.addObserver(self, selector: #selector(trackKeyboard(_:)),
                                               name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        positionContent()
    }

    @objc private func trackKeyboard(_ event: Notification) {
        guard view.window != nil else { return }
        let duration = (event.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? NSNumber)?.doubleValue ?? 0
        trackingUntil = CACurrentMediaTime() + duration + 0.10
        guard displayLink == nil else { return }
        let link = CADisplayLink(target: self, selector: #selector(updateKeyboard))
        displayLink = link
        link.add(to: .main, forMode: .common)
    }

    @objc private func updateKeyboard() {
        if CACurrentMediaTime() >= trackingUntil || view.window == nil {
            displayLink?.invalidate()
            displayLink = nil
        }
        positionContent()
    }

    private func positionContent() {
        let edge = displayLink != nil ? keyboardEdge.layer.presentation()?.frame.minY : nil
        let height = min(view.bounds.height, edge ?? keyboardEdge.frame.minY)
        guard height > 0 else { return }
        let frame = CGRect(x: 0, y: 0, width: view.bounds.width, height: height)
        guard host.view.frame != frame else { return }
        UIView.performWithoutAnimation {
            host.view.frame = frame
            host.view.layoutIfNeeded()
        }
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
