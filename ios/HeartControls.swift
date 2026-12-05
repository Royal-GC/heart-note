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

/// Keeps the keyboard transition anchored to the actual scrolling view as its inset changes.
@MainActor
final class HeartChatScroll: ObservableObject {
    weak var anchor: UIView?

    func settleAtBottom() -> Bool {
        var ancestor = anchor?.superview
        while let view = ancestor {
            if let scroll = view as? UIScrollView, scroll.window != nil {
                scroll.layoutIfNeeded()
                let insets = scroll.adjustedContentInset
                let y = max(-insets.top, scroll.contentSize.height + insets.bottom - scroll.bounds.height)
                if abs(scroll.contentOffset.y - y) > 0.5 {
                    scroll.setContentOffset(CGPoint(x: scroll.contentOffset.x, y: y), animated: false)
                }
                return true
            }
            ancestor = view.superview
        }
        return false
    }
}

struct HeartChatScrollAnchor: UIViewRepresentable {
    let scroll: HeartChatScroll

    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.isUserInteractionEnabled = false
        scroll.anchor = view
        return view
    }

    func updateUIView(_ view: UIView, context: Context) { scroll.anchor = view }
}

/// A bottom-edge scroll position stays attached during the keyboard's viewport resize.
@available(iOS 18.0, *)
struct HeartChatBottomPosition: ViewModifier {
    let focused: Bool
    let latest: Int?
    @State private var position = ScrollPosition(edge: .bottom)
    @State private var atBottom = false
    @State private var openingKeyboard = false

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .onScrollGeometryChange(for: Bool.self) { geometry in
                geometry.visibleRect.maxY >= geometry.contentSize.height - 2
            } action: { _, nearBottom in
                atBottom = nearBottom
            }
            .onChange(of: latest) { _, _ in
                withAnimation(.easeOut(duration: 0.2)) { position.scrollTo(edge: .bottom) }
            }
            .onChange(of: focused) { _, active in
                openingKeyboard = active
                if active {
                    withAnimation(.easeInOut(duration: 0.26)) { position.scrollTo(edge: .bottom) }
                }
            }
            .onScrollPhaseChange { _, next in
                if next == .interacting { openingKeyboard = false }
            }
            .task(id: focused) {
                guard focused else { return }
                try? await Task.sleep(nanoseconds: 420_000_000)
                guard !Task.isCancelled, openingKeyboard else { return }
                openingKeyboard = false
                if !atBottom { position.scrollTo(edge: .bottom) }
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

    func makeUIView(context: Context) -> UITextView {
        let input = UITextView()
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

    func updateUIView(_ input: UITextView, context: Context) {
        let coordinator = context.coordinator
        coordinator.owner = self
        if input.font?.pointSize != fontSize { input.font = .systemFont(ofSize: fontSize) }
        if input.text != text && input.markedTextRange == nil { input.text = text }
        if focused && !input.isFirstResponder && input.window != nil { input.becomeFirstResponder() }
        if !focused && input.isFirstResponder { input.resignFirstResponder() }
        coordinator.measure(input)
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        var owner: HeartDraftEditor
        init(_ owner: HeartDraftEditor) { self.owner = owner }

        func textViewDidBeginEditing(_ input: UITextView) { owner.focused = true }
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
