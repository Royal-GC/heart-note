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
final class HeartChatScroll: ObservableObject {
    private weak var scroll: UIScrollView?
    private var observations: [NSKeyValueObservation] = []
    private var alignmentQueued = false
    private(set) var followsLatest = true

    func attach(from marker: UIView) {
        var parent = marker.superview
        while parent != nil && !(parent is UIScrollView) { parent = parent?.superview }
        guard let view = parent as? UIScrollView, scroll !== view else { return }
        scroll = view
        followsLatest = true
        observations = [
            view.observe(\.bounds, options: [.old, .new]) { [weak self] _, change in
                guard change.oldValue?.size != change.newValue?.size else { return }
                MainActor.assumeIsolated { self?.queueAlignment() }
            },
            view.observe(\.contentSize) { [weak self] _, _ in
                MainActor.assumeIsolated { self?.queueAlignment() }
            },
            view.observe(\.contentInset) { [weak self] _, _ in
                MainActor.assumeIsolated { self?.queueAlignment() }
            },
            view.observe(\.contentOffset) { [weak self] view, _ in
                MainActor.assumeIsolated { self?.trackInteraction(in: view) }
            }
        ]
        queueAlignment()
    }

    func jumpToLatest() {
        followsLatest = true
        queueAlignment()
    }

    func keepReadingHistory() { followsLatest = false }

    private func bottom(in view: UIScrollView) -> CGFloat {
        let insets = view.adjustedContentInset
        return max(-insets.top, view.contentSize.height + insets.bottom - view.bounds.height)
    }

    private func trackInteraction(in view: UIScrollView) {
        if view.isDragging || view.isDecelerating {
            followsLatest = bottom(in: view) - view.contentOffset.y <= 32
        }
    }

    private func queueAlignment() {
        guard followsLatest, !alignmentQueued else { return }
        alignmentQueued = true
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.alignmentQueued = false
            guard self.followsLatest, let view = self.scroll, view.window != nil,
                  !view.isDragging, !view.isDecelerating else { return }
            let y = self.bottom(in: view)
            if abs(view.contentOffset.y - y) > 0.5 {
                view.setContentOffset(CGPoint(x: view.contentOffset.x, y: y), animated: false)
            }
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

    final class Marker: UIView {
        weak var scroll: HeartChatScroll?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            if window != nil { scroll?.attach(from: self) }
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
        input.requestFocus(false)
    }

    final class Input: UITextView {
        private var wantsFocus = false

        override func didMoveToWindow() {
            super.didMoveToWindow()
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
            let inset = input.textContainerInset.top + input.textContainerInset.bottom
            let natural = input.sizeThatFits(CGSize(width: input.bounds.width, height: .greatestFiniteMagnitude)).height
            let capped = ceil(max(44, min(natural, inset + 4 * lineHeight)))
            let scrolls = natural > capped + 1
            if input.isScrollEnabled != scrolls { input.isScrollEnabled = scrolls }
            if abs(owner.height - capped) > 0.5 {
                DispatchQueue.main.async { [weak self] in self?.owner.height = capped }
            }
        }
    }
}
