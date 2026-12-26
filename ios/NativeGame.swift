import ImageIO
import SwiftUI
import UIKit
import WebKit

@MainActor final class HomeDraftNavigation: ObservableObject {
    weak var view: WKWebView?

    func leave(_ proceed: @escaping () -> Void) {
        guard let view else { proceed(); return }
        view.callAsyncJavaScript("return await window.heartHomeMayLeave?.() ?? true", arguments: [:],
                                 in: nil, in: .page) { result in
            switch result {
            case .success(let allowed): if allowed as? Bool == true { proceed() }
            case .failure: proceed()
            }
        }
    }
}

/// The application ships a complete scene. Only the paired home's data travels over the network.
struct NativeGame: UIViewRepresentable {
    let token: String
    let draftNavigation: HomeDraftNavigation
    let openMeals: () -> Void
    let didWrite: () -> Void
    let didLoad: (Bool) -> Void
    private static let handler = "heartHomeAPI"
    private static let widgetActions: Set<String> = ["note", "read", "cook", "enjoy"]
    private static let photoAssets: Set<String> = ["manor", "manor-sunset", "manor-night"]
    private static let modelAssets: Set<String> = [
        "bob", "chao-base", "chao-beanie", "chao-beret", "chao-bucket",
        "chao-rig-body", "flower", "hair-6", "hair-7", "hair-8",
        "hair-9", "honey", "knit-chao", "look-academyf", "look-coffeef",
        "look-harborf",
        "look-c05", "look-c08", "look-c09", "look-c10", "look-ck02",
        "look-ck03", "look-ck05", "look-ck08", "look-ck09", "look-x02",
        "look-x04", "look-x05", "look-x06", "look-xk01", "look-xk02",
        "look-xk04", "look-xk05", "look-xk06", "look-xk07", "look-xk08",
        "look-xk09", "look-xk10",
        "look-c13", "look-c14", "look-ck13", "look-ck14",
        "look-x13", "look-x14", "look-xk13", "look-xk14",
        "mary-jane", "pants",
        "pinafore", "plaid", "prop-bakery", "prop-bed", "prop-boat",
        "rug-lily", "rug-moon", "rug-toast",
        "kitten", "prop-catbed", "prop-chaise", "prop-clicker", "prop-desk", "prop-flowershelf",
        "prop-gramophone", "prop-hearth", "prop-jam", "prop-keycaps", "prop-lily",
        "prop-moon", "prop-nest", "prop-pond", "prop-scope", "prop-sofa",
        "prop-swing", "prop-taskchair", "prop-terminal",
        "prop-vanity", "prop-writingdesk", "shirt", "sneaker", "sock",
        "teddy", "tuft", "varsity", "xuan-base", "xuan-beanie",
        "xuan-beret", "xuan-bucket", "xuan-rig-body"
    ]
    fileprivate static var page: URL? {
        Bundle.main.url(forResource: "home", withExtension: "html", subdirectory: "HomeScene")
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        // The bundled player only starts on a local tap. Authorization and
        // the transfer of a private track can outlive that tap.
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let scripts = configuration.userContentController
        scripts.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: Self.handler)
        scripts.addUserScript(WKUserScript(source: Self.bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let view = WKWebView(frame: .zero, configuration: configuration)
        draftNavigation.view = view
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.pinchGestureRecognizer?.isEnabled = false
        if let page = Self.page { view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent()) }
        else { DispatchQueue.main.async { self.didLoad(false) } }
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {
        if context.coordinator.owner.token != token { context.coordinator.cancel() }
        context.coordinator.owner = self
    }
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        coordinator.cancel()
        coordinator.session.invalidateAndCancel()
        view.configuration.userContentController.removeScriptMessageHandler(forName: handler, contentWorld: .page)
        view.navigationDelegate = nil
        view.stopLoading()
    }

    private static let bridge = """
    (() => {
        const native = window.webkit.messageHandlers.heartHomeAPI;
        window.heartHomePhotoAsset = async name => native.postMessage({photoAsset:name});
        window.heartHomeModelAsset = async name => native.postMessage({modelAsset:name});
        const original = window.fetch.bind(window);
        let count = 0;
        window.fetch = async (path, options = {}) => {
            if (typeof path !== 'string' || !path.startsWith('/heart-note/api/')) return original(path, options);
            const id = String(++count), signal = options.signal;
            if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
            const stop = () => { native.postMessage({cancel:id}).catch(() => {}); };
            signal?.addEventListener('abort', stop, {once:true});
            try {
                const result = await native.postMessage({id, path:path.slice('/heart-note/api'.length),
                    method:options.method || 'GET', body:options.body || ''});
                if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
                let bytes = result.data;
                if (result.binary) {
                    const raw = atob(result.data);
                    bytes = new Uint8Array(raw.length);
                    for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i);
                }
                return new Response(bytes, {status:result.status, headers:{'Content-Type':result.mime}});
            } finally { signal?.removeEventListener('abort', stop); }
        };
    })();
    """

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
        var owner: NativeGame
        private var pending: [String: Task<Void, Never>] = [:]
        fileprivate let session = URLSession(configuration: .ephemeral, delegate: HeartNoRedirect(), delegateQueue: nil)
        init(_ owner: NativeGame) { self.owner = owner }
        func cancel() {
            for task in pending.values { task.cancel() }
            pending.removeAll()
        }
        func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
            let activate = "typeof window.heartHomeNative === 'function' && (window.heartHomeNative(true,'ios'),true)"
            view.evaluateJavaScript(activate) { [weak self] value, _ in self?.owner.didLoad(value as? Bool == true) }
        }
        func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            if (error as NSError).code != NSURLErrorCancelled { owner.didLoad(false) }
        }
        func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            if (error as NSError).code != NSURLErrorCancelled { owner.didLoad(false) }
        }
        func webViewWebContentProcessDidTerminate(_ view: WKWebView) { cancel(); owner.didLoad(false) }
        func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if action.request.url?.absoluteString == "heartnote://meals", view.url == NativeGame.page { owner.openMeals(); decisionHandler(.cancel); return }
            decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == NativeGame.page ? .allow : .cancel)
        }

        // Only the photo booth's canonical UUID v4 and JPEG can use the larger write allowance.
        private static func photoPayload(_ body: String) -> Data? {
            guard let fields = try? JSONDecoder().decode([String: String].self, from: Data(body.utf8)),
                  fields.count == 3, fields["mime"] == "image/jpeg",
                  let id = fields["id"], id.utf8.count == 36, let uuid = UUID(uuidString: id),
                  uuid.uuidString.lowercased() == id.lowercased(), uuid.uuid.6 >> 4 == 4, uuid.uuid.8 >> 6 == 2,
                  let encoded = fields["data"], let jpeg = Data(base64Encoded: encoded),
                  jpeg.starts(with: [0xff, 0xd8, 0xff]), jpeg.suffix(2).elementsEqual([0xff, 0xd9]),
                  let source = CGImageSourceCreateWithData(jpeg as CFData, nil),
                  CGImageSourceGetCount(source) == 1, CGImageSourceCopyPropertiesAtIndex(source, 0, nil) != nil
            else { return nil }
            return try? JSONSerialization.data(withJSONObject: fields, options: .withoutEscapingSlashes)
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping (Any?, String?) -> Void) {
            guard message.frameInfo.isMainFrame, let page = NativeGame.page,
                  message.webView?.url == page, message.frameInfo.request.url == page,
                  let arguments = message.body as? [String: String] else { replyHandler(nil, "Invalid source"); return }
            if let id = arguments["cancel"] { pending[id]?.cancel(); replyHandler(true, nil); return }
            // Keep the export canvas origin-clean without enabling broad file URL access.
            if let name = arguments["photoAsset"] ?? arguments["modelAsset"] {
                let model = arguments["modelAsset"] != nil
                guard arguments.count == 1, (model ? NativeGame.modelAssets.contains(name) : NativeGame.photoAssets.contains(name)) else {
                    replyHandler(nil, "Unknown scene asset"); return
                }
                let url = page.deletingLastPathComponent().appendingPathComponent("home-" + name + (model ? ".glb" : ".webp"))
                Task {
                    let encoded = await Task.detached(priority: .userInitiated) {
                        (try? Data(contentsOf: url))?.base64EncodedString()
                    }.value
                    guard let encoded = encoded else { replyHandler(nil, "Scene asset unavailable"); return }
                    replyHandler(model ? encoded : "data:image/webp;base64," + encoded, nil)
                }
                return
            }
            guard let id = arguments["id"], id.count < 20, pending[id] == nil,
                  let path = arguments["path"], path.utf8.count <= 300,
                  let parts = URLComponents(string: path), parts.host == nil, parts.scheme == nil, parts.fragment == nil,
                  let method = arguments["method"], let body = arguments["body"],
                  HeartNativeSession.valid(owner.token) else { replyHandler(nil, "Invalid request"); return }
            let upload = method == "POST" && path == "/vault" && arguments.count == 4
            guard body.utf8.count <= (upload ? 2_097_152 : 32_768) else { replyHandler(nil, "Request too large"); return }
            let photo = parts.path.range(of: "^/vault/photos/[a-fA-F0-9-]{36}$", options: .regularExpression) != nil
            let audio = parts.query == nil && path.range(
                of: "^/home/records/((0|[1-9][0-9]?)|[a-f0-9]{24}/(0|[1-9][0-9]?)/(0|[1-9][0-9]{0,2}))$",
                options: .regularExpression) != nil
            let read = method == "GET" && (["/home", "/vault"].contains(parts.path) || photo || audio || path == "/home/records/playback")
            let homeWriteQueries: Set<String> = ["scene=2", "scene=3", "scene=3&wardrobe=separates", "scene=4&wardrobe=separates"]
            let write = method == "POST" && parts.path == "/home"
                && (parts.query.map(homeWriteQueries.contains) ?? true) && !body.isEmpty
            guard read || write || upload, let url = URL(string: NativeAPI.base + path) else { replyHandler(nil, "Unknown operation"); return }
            var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: audio ? 75 : 35)
            request.httpMethod = method
            request.setValue("Bearer " + owner.token, forHTTPHeaderField: "Authorization")
            var refreshWidget = false
            if upload {
                guard let payload = Self.photoPayload(body) else { replyHandler(nil, "Invalid home photo"); return }
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = payload
            } else if write {
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = Data(body.utf8)
                let action = request.httpBody.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }?["action"] as? String
                refreshWidget = action.map(NativeGame.widgetActions.contains) ?? false
            }
            pending[id] = Task {
                defer { pending.removeValue(forKey: id) }
                do {
                    let (data, response) = try await session.data(for: request)
                    guard !Task.isCancelled, let http = response as? HTTPURLResponse else { throw URLError(.cancelled) }
                    if refreshWidget && (200..<300).contains(http.statusCode) { owner.didWrite() }
                    let binary = (photo || audio) && http.statusCode == 200
                    replyHandler(["status": http.statusCode, "binary": binary, "mime": http.mimeType ?? "application/json",
                                  "data": binary ? data.base64EncodedString() : String(decoding: data, as: UTF8.self)], nil)
                } catch { replyHandler(nil, "Request interrupted") }
            }
        }
    }
}
