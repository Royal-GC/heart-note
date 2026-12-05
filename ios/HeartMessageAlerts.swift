import UIKit
import UserNotifications

@MainActor final class HeartMessageAlerts {
    static let shared = HeartMessageAlerts()
    private let center = UNUserNotificationCenter.current()
    private var session: String?
    private var generation = UUID().uuidString
    private var readThrough = 0
    private var badge: Int?
    private var pending = Set<Int>()
    private var allowsBanner = false
    private var authorizing = false

    private init() {}

    func useSession(_ token: String) {
        guard token != session else { return }
        let clearPreviousSession = session != nil || token.isEmpty
        cancelPending()
        session = token
        generation = UUID().uuidString
        readThrough = 0
        badge = nil
        if clearPreviousSession { sync(unread: 0, readThrough: 0) }
    }

    func setBannerAllowed(_ allowed: Bool) {
        allowsBanner = allowed
        if !allowed { cancelPending() }
    }

    func sync(unread: Int, readThrough: Int) {
        self.readThrough = max(self.readThrough, readThrough)
        guard badge != unread else { return }
        badge = unread
        refreshBadge()
        if unread == 0 {
            cancelPending()
            center.removeAllDeliveredNotifications()
        }
    }

    func authorize(manual: Bool) async {
        guard !authorizing else { return }
        authorizing = true
        defer { authorizing = false }
        let settings = await center.notificationSettings()
        if settings.authorizationStatus == .notDetermined {
            _ = try? await center.requestAuthorization(options: [.alert, .badge, .sound])
        } else if manual, let url = URL(string: UIApplication.openSettingsURLString) {
            await UIApplication.shared.open(url)
        }
        refreshBadge()
    }

    private func refreshBadge() {
        guard let badge = badge else { return }
        if #available(iOS 16, *) {
            center.setBadgeCount(badge, withCompletionHandler: nil)
        } else {
            UIApplication.shared.applicationIconBadgeNumber = badge
        }
    }

    func enqueue(_ sequence: Int, count: Int) {
        guard allowsBanner, session?.isEmpty == false, sequence > readThrough,
              pending.insert(sequence).inserted else { return }
        let requestGeneration = generation
        let content = UNMutableNotificationContent()
        content.title = "心上铃"
        content.body = count == 1 ? "你收到一条新消息" : "你收到 \(count) 条新消息"
        content.sound = .default
        content.threadIdentifier = "heart-note-chat"
        content.userInfo = ["seq": sequence, "heart-local-session": requestGeneration]
        center.add(UNNotificationRequest(identifier: identifier(sequence), content: content, trigger: nil)) { [weak self] error in
            guard error != nil else { return }
            Task { @MainActor in
                guard let self = self, self.generation == requestGeneration else { return }
                self.pending.remove(sequence)
            }
        }
    }

    func presentationOptions(sequence: Int?, localSession: String?) -> UNNotificationPresentationOptions {
        guard let sequence = sequence, localSession == generation, pending.remove(sequence) != nil,
              allowsBanner, session?.isEmpty == false, sequence > readThrough else { return [] }
        return [.banner, .list, .sound]
    }

    private func cancelPending() {
        guard !pending.isEmpty else { return }
        center.removePendingNotificationRequests(withIdentifiers: pending.map(identifier))
        pending.removeAll()
    }

    private func identifier(_ sequence: Int) -> String {
        "heart-chat-\(generation)-\(sequence)"
    }
}
