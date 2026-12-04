import AVFoundation
import ImageIO
import Photos
import PhotosUI
import UIKit
import UniformTypeIdentifiers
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

    func sceneWillResignActive(_ scene: UIScene) {
        (window?.rootViewController as? InboxController)?.cancelVoiceIfRecording()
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

private final class InboxController: UIViewController, WKNavigationDelegate, PHPickerViewControllerDelegate, AVAudioRecorderDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    private let inbox = URL(string: "https://royalgc.fun/heart-note/")!
    private let notifications = URL(string: "https://royalgc.fun/heart-note/notifications.html")!
    private let paper = UIColor(red: 1, green: 0.966, blue: 0.946, alpha: 1)
    private let ink = UIColor(red: 0.28, green: 0.14, blue: 0.19, alpha: 1)
    private var browser: WKWebView!
    private var offline: UIStackView!
    private let loading = UIActivityIndicatorView(style: .medium)
    private let sendFeedback = UIImpactFeedbackGenerator(style: .soft)
    private let reactionFeedback = UIImpactFeedbackGenerator(style: .medium)
    private let selectionFeedback = UISelectionFeedbackGenerator()
    private var lastFeedback = -1.0
    private var layoutHeight = 0
    private var layoutKeyboard = false
    private var pickerPurpose = "chat"
    private var recorder: AVAudioRecorder?
    private var recordingStarted: TimeInterval = 0
    private var voiceGeneration = 0
    private var requestingMicrophone = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = paper
        let configuration = WKWebViewConfiguration()
        configuration.applicationNameForUserAgent = "HeartNote/iOS"
        configuration.ignoresViewportScaleLimits = false
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let bridge = ChatScriptBridge(inbox: self)
        configuration.userContentController.add(bridge, name: "heartShare")
        configuration.userContentController.add(bridge, name: "heartFeedback")
        configuration.userContentController.add(bridge, name: "heartPhotoSave")
        configuration.userContentController.add(bridge, name: "heartPhotoPick")
        configuration.userContentController.add(bridge, name: "heartMealCamera")
        configuration.userContentController.add(bridge, name: "heartVoice")
        configuration.userContentController.add(bridge, name: "heartNotifications")
        configuration.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.dataset.native = 'ios'; if (document.body) document.body.dataset.native = 'ios';",
            injectionTime: .atDocumentEnd,
            forMainFrameOnly: true
        ))
        browser = WKWebView(frame: .zero, configuration: configuration)
        browser.isOpaque = false
        browser.backgroundColor = paper
        browser.scrollView.backgroundColor = paper
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.scrollView.bounces = false
        browser.scrollView.keyboardDismissMode = .none
        browser.scrollView.minimumZoomScale = 1
        browser.scrollView.maximumZoomScale = 1
        browser.scrollView.bouncesZoom = false
        browser.scrollView.pinchGestureRecognizer?.isEnabled = false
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
        let keyboard = view.keyboardLayoutGuide
        NSLayoutConstraint.activate([
            browser.topAnchor.constraint(equalTo: edges.topAnchor),
            browser.bottomAnchor.constraint(equalTo: keyboard.topAnchor),
            browser.leadingAnchor.constraint(equalTo: edges.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: edges.trailingAnchor),
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        updateWebLayout()
    }

    private func updateWebLayout(force: Bool = false) {
        guard let browser, browser.bounds.height > 0 else { return }
        let height = Int(browser.bounds.height.rounded())
        let keyboard = view.safeAreaLayoutGuide.layoutFrame.maxY - browser.frame.maxY > 40
        guard force || height != layoutHeight || keyboard != layoutKeyboard else { return }
        layoutHeight = height
        layoutKeyboard = keyboard
        browser.scrollView.setContentOffset(.zero, animated: false)
        let source = """
            document.documentElement.dataset.native = 'ios';
            if (document.body) document.body.dataset.native = 'ios';
            document.documentElement.style.setProperty('--native-content-height', '\(height)px');
            window.scrollTo(0, 0);
            window.dispatchEvent(new CustomEvent('heart-note-native-layout', {detail: {height: \(height), keyboard: \(keyboard)}}));
            """
        browser.evaluateJavaScript(source, completionHandler: nil)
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
        updateWebLayout(force: true)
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
        webView.scrollView.setZoomScale(1, animated: false)
        webView.scrollView.pinchGestureRecognizer?.isEnabled = false
        updateWebLayout(force: true)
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
        } else if message.name == "heartPhotoSave" {
            savePhoto(message.body)
        } else if message.name == "heartPhotoPick" {
            pickPhoto(message.body)
        } else if message.name == "heartMealCamera", message.body as? String == "meal" {
            openMealCamera()
        } else if message.name == "heartVoice", let action = message.body as? String {
            if action == "start" { startVoice() }
            if action == "stop" { finishVoice(cancelled: false) }
            if action == "cancel" { finishVoice(cancelled: true) }
        } else if message.name == "heartNotifications" {
            openNotificationSetup(message.body)
        }
    }

    private func startVoice() {
        guard recorder == nil, !requestingMicrophone else { return }
        requestingMicrophone = true
        voiceGeneration += 1
        let generation = voiceGeneration
        let result: (Bool) -> Void = { [weak self] allowed in
            DispatchQueue.main.async {
                guard let self, self.voiceGeneration == generation else { return }
                self.requestingMicrophone = false
                guard allowed else {
                    self.showVoice("error", message: "请在 iPhone 设置中允许心上铃使用麦克风。")
                    return
                }
                self.recordVoice()
            }
        }
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: result)
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(result)
        }
    }

    private func recordVoice() {
        let session = AVAudioSession.sharedInstance()
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("heart-note-\(UUID().uuidString).m4a")
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
            let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC,
                                          AVSampleRateKey: 24000, AVNumberOfChannelsKey: 1,
                                          AVEncoderBitRateKey: 48000]
            let audio = try AVAudioRecorder(url: url, settings: settings)
            audio.delegate = self
            guard audio.record(forDuration: 60) else {
                try? FileManager.default.removeItem(at: url)
                try? session.setActive(false, options: .notifyOthersOnDeactivation)
                showVoice("error", message: "暂时无法开始录音，请稍后再试。")
                return
            }
            recorder = audio
            recordingStarted = ProcessInfo.processInfo.systemUptime
            showVoice("recording")
        } catch {
            try? FileManager.default.removeItem(at: url)
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            showVoice("error", message: "暂时无法开始录音，请稍后再试。")
        }
    }

    func cancelVoiceIfRecording() {
        if recorder != nil { finishVoice(cancelled: true) }
    }

    private func finishVoice(cancelled: Bool, automatically: Bool = false) {
        voiceGeneration += 1
        if requestingMicrophone {
            requestingMicrophone = false
            showVoice("cancelled")
            return
        }
        guard let audio = recorder else { return }
        let duration = automatically ? min(60, ProcessInfo.processInfo.systemUptime - recordingStarted) : audio.currentTime
        recorder = nil
        audio.delegate = nil
        audio.stop()
        let url = audio.url
        defer {
            try? FileManager.default.removeItem(at: url)
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        if cancelled {
            showVoice("cancelled")
            return
        }
        let durationMs = min(60000, Int((duration * 1000).rounded()))
        guard durationMs >= 200, let data = try? Data(contentsOf: url), !data.isEmpty, data.count <= 2 * 1024 * 1024 else {
            showVoice("error", message: "录音太短或无法读取，请再录一次。")
            return
        }
        sendWebEvent("heart-note-native-voice", detail: ["status": "ready", "mime": "audio/mp4", "data": data.base64EncodedString(), "durationMs": durationMs])
    }

    func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
        guard recorder === self.recorder else { return }
        finishVoice(cancelled: !flag, automatically: true)
    }

    private func showVoice(_ status: String, message: String? = nil) {
        var detail = ["status": status]
        if let message { detail["error"] = message }
        sendWebEvent("heart-note-native-voice", detail: detail)
    }

    private func pickPhoto(_ payload: Any) {
        guard let purpose = payload as? String, ["chat", "wallpaper", "vault", "meal"].contains(purpose),
              presentedViewController == nil else { return }
        pickerPurpose = purpose
        var configuration = PHPickerConfiguration()
        configuration.filter = .images
        configuration.selectionLimit = 1
        configuration.preferredAssetRepresentationMode = .current
        let picker = PHPickerViewController(configuration: configuration)
        picker.delegate = self
        browser.endEditing(true)
        present(picker, animated: true)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        let purpose = pickerPurpose
        guard let provider = results.first?.itemProvider else {
            sendWebEvent("heart-note-native-photo", detail: ["purpose": purpose, "cancelled": true])
            return
        }
        let type = provider.registeredTypeIdentifiers.first { UTType($0)?.conforms(to: .image) == true }
        guard let type else {
            sendWebEvent("heart-note-native-photo", detail: ["purpose": purpose, "error": "读取不到这张照片。"])
            return
        }
        provider.loadFileRepresentation(forTypeIdentifier: type) { [weak self] url, _ in
            let photo = url.flatMap { Self.compatibleJPEG(at: $0, purpose: purpose) }
            guard let self else { return }
            if let photo {
                self.sendWebEvent("heart-note-native-photo", detail: ["purpose": purpose, "data": photo.base64EncodedString(), "mime": "image/jpeg", "name": "photo.jpg"])
            } else {
                self.sendWebEvent("heart-note-native-photo", detail: ["purpose": purpose, "error": "这张照片无法转换，请换一张试试。"])
            }
        }
    }

    private func openMealCamera() {
        guard presentedViewController == nil else { return }
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            sendWebEvent("heart-note-native-photo", detail: ["purpose": "meal", "error": "相机暂时不可用，可以从相册选照片。"])
            return
        }
        let permission = AVCaptureDevice.authorizationStatus(for: .video)
        if permission == .authorized {
            showMealCamera()
        } else if permission == .notDetermined {
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    guard let self else { return }
                    if granted { self.showMealCamera() }
                    else { self.mealCameraDenied() }
                }
            }
        } else {
            mealCameraDenied()
        }
    }

    private func mealCameraDenied() {
        sendWebEvent("heart-note-native-photo", detail: ["purpose": "meal", "error": "请在系统设置中允许相机权限，或从相册选择照片。"])
    }

    private func showMealCamera() {
        guard presentedViewController == nil else { return }
        let camera = UIImagePickerController()
        camera.delegate = self
        camera.sourceType = .camera
        camera.mediaTypes = [UTType.image.identifier]
        camera.cameraCaptureMode = .photo
        camera.modalPresentationStyle = .fullScreen
        browser.endEditing(true)
        present(camera, animated: true)
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        sendWebEvent("heart-note-native-photo", detail: ["purpose": "meal", "cancelled": true])
    }

    func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        let photo = info[.originalImage] as? UIImage
        picker.dismiss(animated: true) { [weak self] in
            guard let self else { return }
            guard let photo, let payload = self.mealJPEG(photo) else {
                self.sendWebEvent("heart-note-native-photo", detail: ["purpose": "meal", "error": "没有读到照片，请重新拍摄。"])
                return
            }
            self.sendWebEvent("heart-note-native-photo", detail: ["purpose": "meal", "mime": "image/jpeg",
                "data": payload.base64EncodedString(), "name": "meal.jpg"])
        }
    }

    private func mealJPEG(_ photo: UIImage) -> Data? {
        let longestEdge = max(photo.size.width, photo.size.height)
        guard longestEdge > 0 else { return nil }
        for maximum in [CGFloat(2000), 1300, 850] {
            let ratio = min(1, maximum / longestEdge)
            let size = CGSize(width: max(1, (photo.size.width * ratio).rounded()),
                              height: max(1, (photo.size.height * ratio).rounded()))
            let format = UIGraphicsImageRendererFormat()
            format.opaque = true
            format.scale = 1
            let rendered = UIGraphicsImageRenderer(size: size, format: format).image { _ in
                photo.draw(in: CGRect(origin: .zero, size: size))
            }
            if let data = rendered.jpegData(compressionQuality: 0.83), data.count <= 3 * 1024 * 1024 {
                return data
            }
        }
        return nil
    }

    private nonisolated static func compatibleJPEG(at url: URL, purpose: String) -> Data? {
        let settings = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithURL(url as CFURL, settings) else { return nil }
        let limits = purpose == "wallpaper" ? [1450, 1100] : [2400, 1800, 1300]
        let byteLimit = purpose == "wallpaper" ? 900 * 1024 : 3 * 1024 * 1024
        for limit in limits {
            let options = [kCGImageSourceCreateThumbnailFromImageAlways: true,
                           kCGImageSourceCreateThumbnailWithTransform: true,
                           kCGImageSourceThumbnailMaxPixelSize: limit] as CFDictionary
            guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options) else { continue }
            for quality in [0.88, 0.74, 0.60] {
                let output = NSMutableData()
                guard let writer = CGImageDestinationCreateWithData(output, UTType.jpeg.identifier as CFString, 1, nil) else { continue }
                CGImageDestinationAddImage(writer, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
                if CGImageDestinationFinalize(writer), output.length <= byteLimit {
                    return output as Data
                }
            }
        }
        return nil
    }

    private func openNotificationSetup(_ payload: Any) {
        guard let data = payload as? [String: Any], data["action"] as? String == "setup",
              let code = data["code"] as? String,
              code.range(of: "^[2-9A-HJ-NP-Z]{12}$", options: .regularExpression) != nil else { return }
        UIPasteboard.general.string = code
        UIApplication.shared.open(notifications)
    }

    private func savePhoto(_ payload: Any) {
        let fileTypes: [String: UTType] = ["image/jpeg": .jpeg, "image/png": .png, "image/gif": .gif, "image/webp": .webP]
        guard let data = payload as? [String: Any], let mime = data["mime"] as? String,
              let fileType = fileTypes[mime], let encoded = data["data"] as? String,
              encoded.utf8.count <= 4 * 1024 * 1024,
              let image = Data(base64Encoded: encoded), !image.isEmpty, image.count <= 3 * 1024 * 1024,
              UIImage(data: image) != nil else {
            photoResult(false, message: "这张照片无法保存。")
            return
        }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { [weak self] status in
            guard status == .authorized || status == .limited else {
                self?.photoResult(false, message: "请在 iPhone 设置中允许心上铃添加照片。")
                return
            }
            PHPhotoLibrary.shared().performChanges {
                let request = PHAssetCreationRequest.forAsset()
                let options = PHAssetResourceCreationOptions()
                options.uniformTypeIdentifier = fileType.identifier
                request.addResource(with: .photo, data: image, options: options)
            } completionHandler: { success, _ in
                self?.photoResult(success, message: success ? "照片已存到相册。" : "照片暂时无法保存，请重试。")
            }
        }
    }

    private nonisolated func photoResult(_ ok: Bool, message: String) {
        sendWebEvent("heart-note-photo-save-result", detail: ["ok": ok, "message": message])
    }

    private nonisolated func sendWebEvent(_ name: String, detail: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: detail),
              let value = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.browser.evaluateJavaScript("window.dispatchEvent(new CustomEvent('\(name)', {detail: \(value)}))", completionHandler: nil)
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
