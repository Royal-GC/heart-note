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
    case anniversary, meals, home

    init?(url: URL) {
        guard url.scheme == "heartnote", let host = url.host, url.path.isEmpty,
              url.port == nil, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else { return nil }
        self.init(rawValue: host)
    }

    var url: URL { URL(string: "heartnote://" + rawValue)! }
}

struct HeartWidgetSnapshot: Codable, Equatable {
    enum Meal: String, CaseIterable, Codable {
        case breakfast, lunch, dinner
    }

    let anniversary: String?
    let today: String
    let myMeals: [Meal]
    let peerMeals: [Meal]
    let unreadNotes: Int
    let peerCooking: Bool

    func meals(on date: Date) -> (mine: Set<Meal>, peer: Set<Meal>)? {
        guard ShanghaiDay.encode(date) == today else { return nil }
        return (Set(myMeals), Set(peerMeals))
    }
}

enum HeartWidgetSnapshotStore {
    static let suite = "group.fun.royalgc.heartnote"
    private static let key = "heart-widget-snapshot-v1"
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
        guard let defaults = sharedDefaults, read() != value,
              let bytes = try? JSONEncoder().encode(value) else { return false }
        defaults.set(bytes, forKey: key)
        return true
    }

    @discardableResult static func clear() -> Bool {
        guard let defaults = sharedDefaults, defaults.object(forKey: key) != nil else { return false }
        defaults.removeObject(forKey: key)
        defaults.removeObject(forKey: lastReadKey)
        return true
    }
}
