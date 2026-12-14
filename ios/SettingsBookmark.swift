import SwiftUI
import UIKit

/// Track only this page's scroll view. Leave SwiftUI's scroll delegate intact.
/// A bottom bookmark follows the last card as the device list arrives.
@MainActor final class SettingsBookmark: ObservableObject {
    private let key = "heart.settings.scroll.v1"
    private weak var owner: UIScrollView?
    private var movement: NSKeyValueObservation?
    private var layout: NSKeyValueObservation?
    private var bounds: NSKeyValueObservation?
    private var target: CGFloat?
    private var bottom = false
    private var restoring = false

    func jump(bottom: Bool) {
        self.bottom = bottom
        target = 0
        if let scroll = owner { restore(scroll) }
    }

    func attach(_ scroll: UIScrollView) {
        guard owner !== scroll else { return }
        if target == nil {
            let y = UserDefaults.standard.double(forKey: key)
            bottom = y < 0
            target = CGFloat(max(y, 0))
        }
        owner = scroll
        movement = scroll.observe(\.contentOffset, options: [.new]) { [weak self] view, _ in
            // UIKit posts scroll offset changes synchronously on the main thread.
            MainActor.assumeIsolated {
                guard let self = self, !self.restoring, view.isDragging || view.isDecelerating || view.isTracking else { return }
                self.remember(view)
            }
        }
        layout = scroll.observe(\.contentSize, options: [.new]) { [weak self] view, _ in
            DispatchQueue.main.async { self?.restore(view) }
        }
        bounds = scroll.observe(\.bounds, options: [.old, .new]) { [weak self] view, change in
            if change.newValue?.size != change.oldValue?.size {
                DispatchQueue.main.async { self?.restore(view) }
            }
        }
        restore(scroll)
    }

    private func range(_ scroll: UIScrollView) -> CGFloat {
        max(0, scroll.contentSize.height + scroll.adjustedContentInset.top +
            scroll.adjustedContentInset.bottom - scroll.bounds.height)
    }

    private func remember(_ scroll: UIScrollView) {
        let end = range(scroll)
        guard owner === scroll, end > 0 else { return }
        let value = max(0, min(scroll.contentOffset.y + scroll.adjustedContentInset.top, end))
        target = value
        bottom = value > 0 && end - value < 3
        UserDefaults.standard.set(bottom ? -1 : Double(value), forKey: key)
    }

    private func restore(_ scroll: UIScrollView) {
        guard owner === scroll, !scroll.isTracking, !scroll.isDragging, !scroll.isDecelerating,
              scroll.contentSize.height > 0, scroll.bounds.height > 0, let saved = target else { return }
        let limit = range(scroll)
        let y = (bottom ? limit : min(limit, saved)) - scroll.adjustedContentInset.top
        guard abs(scroll.contentOffset.y - y) > 0.5 else { return }
        restoring = true
        scroll.setContentOffset(CGPoint(x: scroll.contentOffset.x, y: y), animated: false)
        restoring = false
    }
}

struct SettingsScrollAnchor: UIViewRepresentable {
    let memory: SettingsBookmark

    final class Marker: UIView {
        weak var memory: SettingsBookmark?
        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window != nil else { return }
            DispatchQueue.main.async { [weak self] in
                var parent = self?.superview
                while let view = parent {
                    if let scroll = view as? UIScrollView {
                        self?.memory?.attach(scroll)
                        break
                    }
                    parent = view.superview
                }
            }
        }
    }
    func makeUIView(context: Context) -> Marker {
        let marker = Marker()
        marker.memory = memory
        marker.isUserInteractionEnabled = false
        return marker
    }
    func updateUIView(_ uiView: Marker, context: Context) {}
}
