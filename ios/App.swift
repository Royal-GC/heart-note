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
}

private final class InboxController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {
    private let inbox = URL(string: "https://royalgc.fun/heart-note/")!
    private let paper = UIColor(red: 1, green: 0.966, blue: 0.946, alpha: 1)
    private let ink = UIColor(red: 0.28, green: 0.14, blue: 0.19, alpha: 1)
    private var browser: WKWebView!
    private var offline: UIStackView!

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = paper
        let configuration = WKWebViewConfiguration()
        configuration.applicationNameForUserAgent = "HeartNote/iOS"
        configuration.userContentController.add(self, name: "heartShare")
        browser = WKWebView(frame: .zero, configuration: configuration)
        browser.isOpaque = false
        browser.backgroundColor = paper
        browser.scrollView.backgroundColor = paper
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.navigationDelegate = self
        attachBrowser()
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
        browser.load(URLRequest(url: inbox, cachePolicy: .reloadRevalidatingCacheData, timeoutInterval: 15))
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
            browser.isHidden = true
            offline.isHidden = false
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    private func showError(_ error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        browser.isHidden = true
        offline.isHidden = false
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

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let page = message.frameInfo.request.url, isInbox(page),
              let data = message.body as? [String: Any],
              let text = data["text"] as? String, text.count <= 600,
              let urlText = data["url"] as? String, let url = URL(string: urlText), isInbox(url),
              presentedViewController == nil else { return }
        let share = UIActivityViewController(activityItems: [text + "\n在心上铃 App 里输入配对码。"], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(share, animated: true)
    }
}
