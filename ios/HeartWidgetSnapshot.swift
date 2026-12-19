import Foundation

enum ShanghaiDay {
    static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        return calendar
    }

    private static func formatter(_ template: String) -> DateFormatter {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.calendar = calendar
        format.timeZone = calendar.timeZone
        format.dateFormat = template
        return format
    }

    static func parse(_ value: String?) -> Date? { value.flatMap { formatter("yyyy-MM-dd").date(from: $0) } }
    static func encode(_ date: Date) -> String { formatter("yyyy-MM-dd").string(from: date) }
    static func display(_ date: Date) -> String { formatter("yyyy年M月d日").string(from: date) }

    static func label(_ date: Date, today: Date) -> String {
        let format = formatter(calendar.isDate(date, equalTo: today, toGranularity: .year) ? "M月d日 EEEE" : "yyyy年 M月d日 EEEE")
        format.locale = Locale(identifier: "zh_CN")
        return (calendar.isDate(date, inSameDayAs: today) ? "今天 · " : "") + format.string(from: date)
    }

    static func days(since date: Date, today: Date = Date()) -> Int {
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: date), to: calendar.startOfDay(for: today)).day ?? 0
        return max(1, days + 1)
    }
}

enum HeartWidgetDestination: String {
    case anniversary, miss, location, home

    init?(url: URL) {
        guard url.scheme == "heartnote", let host = url.host, url.path.isEmpty,
              url.port == nil, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else { return nil }
        self.init(rawValue: host)
    }

    var url: URL { URL(string: "heartnote://" + rawValue)! }
}

struct HeartWidgetSnapshot: Codable, Equatable {
    struct Point: Codable, Equatable {
        let lat: Double
        let lon: Double
        let at: String
    }
    struct Home: Codable, Equatable {
        let name: String
        let place: String
        let floor: String
    }
    let anniversary: String?
    let unreadNotes: Int
    let peerCooking: Bool
    var cards: Bool?
    var lastMissAt: String?
    var peerLocation: Point?
    var peerHome: Home?
    var coverWaiting: Bool?
    var coverKey: String?
    var coverJPEG: Data?

    var knownCoverQuery: String {
        guard let key = coverKey, coverJPEG != nil,
              key.utf8.count == 64, key.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
        else { return "" }
        return "?known=" + key
    }

    func reusingCover(_ previous: HeartWidgetSnapshot?) -> Self {
        var next = self
        if let digest = coverKey, digest == previous?.coverKey, coverJPEG == nil {
            next.coverJPEG = previous?.coverJPEG
        }
        return next
    }

    var withoutLocation: Self {
        var next = self
        next.peerLocation = nil
        return next
    }
}

enum HeartWidgetSnapshotStore {
    static let suite = "group.fun.royalgc.heartnote"
    private static let key = "heart-widget-snapshot-v2"
    private static let syncKey = "heart-widget-sync-v2"
    static var synced: Date? { sharedDefaults?.object(forKey: syncKey) as? Date }
    static var canShare: Bool {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: suite) != nil
    }

    private static var sharedDefaults: UserDefaults? {
        guard canShare else { return nil }
        return UserDefaults(suiteName: suite)
    }

    private static let lastReadKey = "heart-widget-read-v1"
    static var lastExtensionRead: Date? { sharedDefaults?.object(forKey: lastReadKey) as? Date }

    static func readForTimeline() -> HeartWidgetSnapshot? {
        guard let value = read() else { return nil }
        sharedDefaults?.set(Date(), forKey: lastReadKey)
        return value
    }

    static func read() -> HeartWidgetSnapshot? {
        guard let bytes = sharedDefaults?.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(HeartWidgetSnapshot.self, from: bytes)
    }

    @discardableResult static func write(_ value: HeartWidgetSnapshot) -> Bool {
        guard let defaults = sharedDefaults else { return false }
        let stale = Date().timeIntervalSince(synced ?? .distantPast) > 1800
        defaults.set(Date(), forKey: syncKey)
        defaults.removeObject(forKey: "heart-widget-snapshot-v1")
        guard read() != value, let bytes = try? JSONEncoder().encode(value) else { return stale }
        defaults.set(bytes, forKey: key)
        return true
    }

    @discardableResult static func clear() -> Bool {
        guard let defaults = sharedDefaults else { return false }
        let changed = defaults.object(forKey: key) != nil || defaults.object(forKey: "heart-widget-snapshot-v1") != nil
        defaults.removeObject(forKey: "heart-widget-snapshot-v1")
        defaults.removeObject(forKey: syncKey)
        defaults.removeObject(forKey: key)
        defaults.removeObject(forKey: lastReadKey)
        return changed
    }
}

/// Only a public SHA-256 digest can cross the URL boundary. Knowing it never
/// authorizes reading the feed. A member still has to confirm it inside the app.
struct WidgetDevice: Identifiable, Equatable {
    let id: String
    var number: String { String(id.prefix(6)).uppercased() }
    var url: URL { URL(string: "heartnote://widget-link/" + id)! }
    init?(id: String) {
        guard id.utf8.count == 64, id.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }) else { return nil }
        self.id = id
    }
    init?(url: URL) {
        let prefix = "heartnote://widget-link/"
        guard url.absoluteString.hasPrefix(prefix) else { return nil }
        self.init(id: String(url.absoluteString.dropFirst(prefix.count)))
    }
}
