import SwiftUI
import UIKit

struct HeartGlyph: View {
    let name: String
    var size: CGFloat = 22

    var body: some View {
        HeartIconPaths.path(name)
            .applying(CGAffineTransform(scaleX: size / 24, y: size / 24))
            .stroke(style: StrokeStyle(lineWidth: size * (name == "more" ? 3 : 1.85) / 24, lineCap: .round, lineJoin: .round))
            .frame(width: size, height: size).accessibilityHidden(true)
    }
}

@MainActor
final class HeartChatScroll: NSObject, ObservableObject {
    private weak var scroll: UIScrollView?
    private var observations: [NSKeyValueObservation] = []
    private var alignmentQueued = false
    private var layoutPending = false
    private var historyY: CGFloat?
    private var moving = false
    private(set) var followsLatest = true
    @Published private(set) var showReturn = false

    private var enoughHidden = false

    func updateReturnButton(enoughHidden: Bool) {
        self.enoughHidden = enoughHidden
        queueAlignment()
    }

    private weak var anchor: UIView?
    private var dismissTap: UITapGestureRecognizer?

    func attach(from marker: UIView) {
        var parent = marker.superview
        while parent != nil && !(parent is UIScrollView) { parent = parent?.superview }
        guard let view = parent as? UIScrollView, marker.window != nil else { return }
        if scroll === view { anchor = marker; return }
        detach()
        anchor = marker
        scroll = view
        view.keyboardDismissMode = .none
        view.alwaysBounceVertical = true
        let tap = UITapGestureRecognizer(target: self, action: #selector(dismissKeyboard))
        tap.cancelsTouchesInView = false
        tap.delaysTouchesBegan = false
        tap.delaysTouchesEnded = false
        view.addGestureRecognizer(tap)
        tap.require(toFail: view.panGestureRecognizer)
        dismissTap = tap
        view.panGestureRecognizer.addTarget(self, action: #selector(panChanged(_:)))
        observations = [
            view.observe(\.bounds, options: [.old, .new]) { [weak self] _, change in
                guard change.oldValue?.size != change.newValue?.size else { return }
                MainActor.assumeIsolated { self?.viewportChanged() }
            },
            view.observe(\.contentSize) { [weak self] _, _ in
                MainActor.assumeIsolated { self?.viewportChanged() }
            },
            view.observe(\.contentInset) { [weak self] _, _ in
                MainActor.assumeIsolated { self?.viewportChanged() }
            },
            view.observe(\.contentOffset) { [weak self] view, _ in
                MainActor.assumeIsolated { self?.trackInteraction(in: view) }
            }
        ]
        viewportChanged()
    }

    func detach(from marker: UIView? = nil) {
        guard marker == nil || marker === anchor else { return }
        observations.removeAll()
        scroll?.panGestureRecognizer.removeTarget(self, action: #selector(panChanged(_:)))
        if let tap = dismissTap { scroll?.removeGestureRecognizer(tap) }
        dismissTap = nil
        anchor = nil
        scroll = nil
        moving = false
        layoutPending = false
    }

    @objc private func dismissKeyboard() {
        scroll?.window?.endEditing(false)
    }

    @objc private func panChanged(_ pan: UIPanGestureRecognizer) {
        guard let view = scroll else { return }
        switch pan.state {
        case .began, .changed:
            moving = true
            trackInteraction(in: view)
        case .ended, .cancelled, .failed:
            moving = false
            queueAlignment()
        default: break
        }
    }

    func jumpToLatest() {
        followsLatest = true
        historyY = nil
        if showReturn { showReturn = false }
        viewportChanged()
    }

    func keepReadingHistory() {
        followsLatest = false
        historyY = nil // the caller anchors the newly loaded page by message ID
        layoutPending = false
    }

    func viewportChanged() {
        layoutPending = true
        // Keep the tail on the same display frame as the resizing composer.
        // Only published button state and late measurements need a later pass.
        if let view = scroll, view.bounds.height > 1, followsLatest,
           !moving, !view.isTracking, !view.isDragging, !view.isDecelerating {
            let end = bottom(in: view)
            if abs(view.contentOffset.y - end) > 0.5 {
                view.contentOffset = CGPoint(x: view.contentOffset.x, y: end)
            }
        }
        queueAlignment()
    }

    private func bottom(in view: UIScrollView) -> CGFloat {
        let insets = view.adjustedContentInset
        return max(-insets.top, view.contentSize.height + insets.bottom - view.bounds.height)
    }

    private func trackInteraction(in view: UIScrollView) {
        guard moving || view.isDragging || view.isDecelerating else { return }
        // Only a gesture changes reading intent. The keyboard can make the
        // entire tail fit temporarily without the reader having scrolled there.
        followsLatest = bottom(in: view) - view.contentOffset.y <= 24
        historyY = followsLatest ? nil : max(-view.adjustedContentInset.top, view.contentOffset.y)
    }

    private func queueAlignment(after delay: TimeInterval = 0) {
        guard !alignmentQueued, scroll != nil else { return }
        alignmentQueued = true
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self = self else { return }
            self.alignmentQueued = false
            guard let view = self.scroll, view.window != nil, view.bounds.height > 1 else { return }
            // Never compete with a drag, tap or fling. Run one final alignment
            // when it settles, even if the last keyboard frame arrived mid-fling.
            if self.moving || view.isDragging || view.isTracking || view.isDecelerating {
                self.queueAlignment(after: 1.0 / 30)
                return
            }
            let end = self.bottom(in: view)
            if self.layoutPending {
                self.layoutPending = false
                let desired = self.followsLatest ? end : self.historyY ?? view.contentOffset.y
                let y = min(end, max(-view.adjustedContentInset.top, desired))
                if abs(view.contentOffset.y - y) > 0.5 {
                    view.setContentOffset(CGPoint(x: view.contentOffset.x, y: y), animated: false)
                }
            }
            let away = !self.followsLatest && self.enoughHidden && end > view.contentOffset.y + 1
            if self.showReturn != away { self.showReturn = away }
        }
    }
}

struct HeartChatScrollAnchor: UIViewRepresentable {
    let scroll: HeartChatScroll

    func makeUIView(context: Context) -> Marker {
        let view = Marker()
        view.isUserInteractionEnabled = false
        view.scroll = scroll
        return view
    }

    func updateUIView(_ view: Marker, context: Context) { scroll.attach(from: view) }

    static func dismantleUIView(_ view: Marker, coordinator: ()) {
        view.scroll?.detach(from: view)
        view.scroll = nil
    }

    final class Marker: UIView {
        weak var scroll: HeartChatScroll?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            if window != nil { scroll?.attach(from: self) }
            else { scroll?.detach(from: self) }
        }
    }
}

struct HeartVoiceHold: UIViewRepresentable {
    var pressed: () -> Void
    var began: () -> Void
    var changed: (Bool) -> Void
    var ended: (Bool) -> Void

    func makeUIView(context: Context) -> HoldControl { HoldControl() }

    func updateUIView(_ view: HoldControl, context: Context) {
        view.pressed = pressed
        view.began = began
        view.changed = changed
        view.ended = ended
    }

    final class HoldControl: UIControl {
        var pressed: (() -> Void)?
        var began: (() -> Void)?
        var changed: ((Bool) -> Void)?
        var ended: ((Bool) -> Void)?
        private var startY: CGFloat = 0
        private var pendingStart: Task<Void, Never>?

        override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
            startY = touch.location(in: nil).y
            pressed?()
            pendingStart = Task { [weak self] in
                do { try await Task.sleep(nanoseconds: 50_000_000) }
                catch { return }
                guard let self = self, !Task.isCancelled, self.window != nil else { return }
                self.pendingStart = nil
                self.began?()
            }
            return true
        }

        override func continueTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
            changed?(startY - touch.location(in: nil).y > 54)
            return true
        }

        override func endTracking(_ touch: UITouch?, with event: UIEvent?) {
            pendingStart?.cancel()
            pendingStart = nil
            ended?(touch.map { startY - $0.location(in: nil).y <= 54 } ?? false)
        }

        override func cancelTracking(with event: UIEvent?) {
            pendingStart?.cancel()
            pendingStart = nil
            super.cancelTracking(with: event)
            ended?(false)
        }
    }
}

/// UIKit owns marked text, selection, line wrapping and the system keyboard.
struct HeartDraftEditor: UIViewRepresentable {
    @Binding var text: String
    @Binding var focused: Bool
    @Binding var height: CGFloat
    let fontSize: CGFloat

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> Input {
        let input = Input()
        input.backgroundColor = .clear
        input.textColor = UIColor(red: 65/255, green: 42/255, blue: 54/255, alpha: 1)
        input.textContainerInset = UIEdgeInsets(top: 11, left: 10, bottom: 10, right: 10)
        input.textContainer.lineFragmentPadding = 0
        input.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        input.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        input.autocapitalizationType = .sentences
        input.accessibilityIdentifier = "chat.draft"
        input.accessibilityLabel = "说点什么…"
        input.delegate = context.coordinator
        input.widthChanged = { [weak coordinator = context.coordinator] view in coordinator?.measure(view) }
        return input
    }

    func updateUIView(_ input: Input, context: Context) {
        let coordinator = context.coordinator
        coordinator.owner = self
        if input.font?.pointSize != fontSize { input.font = .systemFont(ofSize: fontSize) }
        if input.text != text && input.markedTextRange == nil { input.text = text }
        input.requestFocus(focused)
        coordinator.measure(input)
    }

    static func dismantleUIView(_ input: Input, coordinator: Coordinator) {
        input.delegate = nil
        input.widthChanged = nil
        input.requestFocus(false)
    }

    final class Input: UITextView {
        private var wantsFocus = false
        private var measuredWidth: CGFloat = 0
        var widthChanged: ((Input) -> Void)?

        override func layoutSubviews() {
            super.layoutSubviews()
            guard bounds.width > 0, abs(bounds.width - measuredWidth) > 0.5 else { return }
            measuredWidth = bounds.width
            // On creation and after rotating the first UIView update can see a
            // zero or stale width. Wait until the text container is laid out.
            DispatchQueue.main.async { [weak self] in
                guard let self = self, self.window != nil else { return }
                self.widthChanged?(self)
            }
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            if window != nil { measuredWidth = 0; setNeedsLayout() }
            if wantsFocus { focusWhenAttached() }
        }

        func requestFocus(_ focused: Bool) {
            wantsFocus = focused
            if focused { focusWhenAttached() }
            else if isFirstResponder { resignFirstResponder() }
        }

        private func focusWhenAttached() {
            guard window != nil, !isFirstResponder else { return }
            DispatchQueue.main.async { [weak self] in
                guard let self = self, self.wantsFocus, let window = self.window, window.isKeyWindow,
                      window.windowScene?.activationState == .foregroundActive, !self.isFirstResponder else { return }
                self.becomeFirstResponder()
            }
        }
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        var owner: HeartDraftEditor
        private var pendingHeight: CGFloat?
        private var measured: (text: String, width: CGFloat, line: CGFloat)?
        init(_ owner: HeartDraftEditor) { self.owner = owner }

        func textViewDidBeginEditing(_ input: UITextView) {
            if !owner.focused { owner.focused = true }
        }
        func textViewDidEndEditing(_ input: UITextView) {
            if owner.text != input.text { owner.text = input.text }
            if owner.focused { owner.focused = false }
        }

        func textViewDidChange(_ input: UITextView) {
            if owner.text != input.text { owner.text = input.text }
            measure(input)
        }

        func measure(_ input: UITextView) {
            guard input.bounds.width > 0, let lineHeight = input.font?.lineHeight else { return }
            if let last = measured, last.text == input.text, last.width == input.bounds.width, last.line == lineHeight { return }
            measured = (input.text, input.bounds.width, lineHeight)
            let inset = input.textContainerInset.top + input.textContainerInset.bottom
            let natural = input.sizeThatFits(CGSize(width: input.bounds.width, height: .greatestFiniteMagnitude)).height
            let capped = ceil(max(44, min(natural, inset + 4 * lineHeight)))
            let scrolls = natural > capped + 1
            if input.isScrollEnabled != scrolls { input.isScrollEnabled = scrolls }
            // Coalesce IME marked-text, wrapping and delete changes in the same turn.
            guard pendingHeight != capped else { return }
            if abs(owner.height - capped) <= 0.5 { pendingHeight = nil; return }
            pendingHeight = capped
            DispatchQueue.main.async { [weak self, weak input] in
                guard let self = self, input?.delegate === self, self.pendingHeight == capped else { return }
                self.pendingHeight = nil
                self.owner.height = capped
            }
        }
    }
}
