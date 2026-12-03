import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

@objc(HeartNoteSceneDelegate)
final class HeartNoteSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = InboxController()
        window.makeKeyAndVisible()
        self.window = window
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? InboxController)?.resumeChat()
    }
}

private final class ChatScriptBridge: NSObject, WKScriptMessageHandler {
    weak var inbox: InboxController?

    init(inbox: InboxController) {
        self.inbox = inbox
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        inbox?.receive(message)
    }
}

private final class InboxController: UIViewController, WKNavigationDelegate {
    private let inbox = URL(string: "https://royalgc.fun/heart-note/")!
    private let paper = UIColor(red: 1, green: 0.966, blue: 0.946, alpha: 1)
    private let ink = UIColor(red: 0.28, green: 0.14, blue: 0.19, alpha: 1)
    private var browser: WKWebView!
    private var offline: UIStackView!
    private let loading = UIActivityIndicatorView(style: .medium)
    private let sendFeedback = UIImpactFeedbackGenerator(style: .soft)
    private let reactionFeedback = UIImpactFeedbackGenerator(style: .medium)
    private let selectionFeedback = UISelectionFeedbackGenerator()
    private var lastFeedback = -1.0

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = paper
        let configuration = WKWebViewConfiguration()
        configuration.applicationNameForUserAgent = "HeartNote/iOS"
        let bridge = ChatScriptBridge(inbox: self)
        configuration.userContentController.add(bridge, name: "heartShare")
        configuration.userContentController.add(bridge, name: "heartFeedback")
        browser = WKWebView(frame: .zero, configuration: configuration)
        browser.isOpaque = false
        browser.backgroundColor = paper
        browser.scrollView.backgroundColor = paper
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.navigationDelegate = self
        attachBrowser()
        attachLoading()
        attachOfflineView()
        reloadInbox()
    }

    private func attachBrowser() {
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(browser)
        let edges = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            browser.topAnchor.constraint(equalTo: edges.topAnchor),
            browser.bottomAnchor.constraint(equalTo: edges.bottomAnchor),
            browser.leadingAnchor.constraint(equalTo: edges.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: edges.trailingAnchor),
        ])
    }

    private func attachLoading() {
        loading.color = ink
        loading.hidesWhenStopped = true
        loading.accessibilityLabel = "正在打开信箱"
        loading.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(loading)
        NSLayoutConstraint.activate([
            loading.centerXAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerXAnchor),
            loading.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
        ])
    }

    private func attachOfflineView() {
        let title = UILabel()
        title.text = "信箱暂时打不开"
        title.font = .preferredFont(forTextStyle: .title2)
        title.textColor = ink
        title.adjustsFontForContentSizeCategory = true
        let retry = UIButton(type: .system)
        retry.setTitle("重新打开", for: .normal)
        retry.addTarget(self, action: #selector(reloadInbox), for: .touchUpInside)
        retry.tintColor = ink
        retry.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        offline = UIStackView(arrangedSubviews: [title, retry])
        offline.axis = .vertical
        offline.alignment = .center
        offline.spacing = 16
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)
        NSLayoutConstraint.activate([
            offline.centerXAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerXAnchor),
            offline.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
        ])
    }

    @objc private func reloadInbox() {
        offline.isHidden = true
        browser.isHidden = false
        loading.startAnimating()
        browser.load(URLRequest(url: inbox, cachePolicy: .reloadRevalidatingCacheData, timeoutInterval: 15))
    }

    func resumeChat() {
        browser?.evaluateJavaScript("window.dispatchEvent(new Event('heart-note-resume'))", completionHandler: nil)
    }

    private func isInbox(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == inbox.host && url.port == nil &&
            url.path.split(separator: "/").first == "heart-note"
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let allowed = action.request.url.map(isInbox) ?? false
        decisionHandler(allowed && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor response: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if response.isForMainFrame, let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
            showOffline()
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    private func showError(_ error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        showOffline()
    }

    private func showOffline() {
        loading.stopAnimating()
        browser.isHidden = true
        offline.isHidden = false
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loading.stopAnimating()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showError(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showError(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reloadInbox()
    }

    func receive(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let page = message.frameInfo.request.url, isInbox(page) else { return }
        if message.name == "heartFeedback", let kind = message.body as? String {
            playFeedback(kind)
        } else if message.name == "heartShare" {
            shareInvite(message.body)
        }
    }

    private func playFeedback(_ kind: String) {
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastFeedback >= 0.15, view.window != nil else { return }
        switch kind {
        case "send": sendFeedback.impactOccurred()
        case "reaction": reactionFeedback.impactOccurred()
        case "select": selectionFeedback.selectionChanged()
        default: return
        }
        lastFeedback = now
    }

    private func shareInvite(_ payload: Any) {
        guard let data = payload as? [String: Any],
              let text = data["text"] as? String, text.count <= 600,
              let urlText = data["url"] as? String, let url = URL(string: urlText), isInbox(url),
              presentedViewController == nil else { return }
        let share = UIActivityViewController(activityItems: [text + "\n在心上铃 App 里输入配对码。"], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(share, animated: true)
    }
}
