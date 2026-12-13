import SwiftUI
import WidgetKit

@main
struct HeartNoteWidgets: WidgetBundle {
    var body: some Widget {
        AnniversaryWidget()
        MealsWidget()
        HomeWidget()
    }
}

private struct AnniversaryWidget: Widget {
    var body: some WidgetConfiguration { heartConfiguration(for: .anniversary) }
}

private struct MealsWidget: Widget {
    var body: some WidgetConfiguration { heartConfiguration(for: .meals) }
}

private struct HomeWidget: Widget {
    var body: some WidgetConfiguration { heartConfiguration(for: .home) }
}

@MainActor private func heartConfiguration(for destination: HeartWidgetDestination) -> some WidgetConfiguration {
    StaticConfiguration(kind: "heart-note-" + destination.rawValue, provider: HeartTimeline()) { entry in
        HeartWidgetView(destination: destination, entry: entry)
            .widgetURL(entry.feed.link?.url ?? destination.url)
    }
    .configurationDisplayName(destination.title)
    .description(destination.description)
    .supportedFamilies([.systemSmall])
}

private struct HeartTimelineEntry: TimelineEntry {
    let date: Date
    let feed: HeartFeedResult
    var snapshot: HeartWidgetSnapshot? { feed.snapshot }
}

private struct HeartTimeline: TimelineProvider {
    func placeholder(in context: Context) -> HeartTimelineEntry {
        HeartTimelineEntry(date: Date(), feed: HeartFeedResult(snapshot: nil))
    }

    func getSnapshot(in context: Context, completion: @escaping (HeartTimelineEntry) -> Void) {
        let now = Date()
        let snapshot = context.isPreview
            ? HeartWidgetSnapshot(anniversary: "2025-05-20", today: ShanghaiDay.encode(now),
                                  myMeals: [.breakfast, .lunch], peerMeals: [.breakfast], unreadNotes: 1, peerCooking: true)
            : HeartWidgetSnapshotStore.read()
        if context.isPreview || snapshot != nil {
            completion(HeartTimelineEntry(date: now, feed: HeartFeedResult(snapshot: snapshot)))
        } else {
            Task { completion(HeartTimelineEntry(date: now, feed: await WidgetFeed.shared.timeline())) }
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HeartTimelineEntry>) -> Void) {
        Task {
            let feed = await WidgetFeed.shared.timeline()
            let now = Date()
            let calendar = ShanghaiDay.calendar
            let start = calendar.startOfDay(for: now)
            let midnights = (1...7).compactMap { calendar.date(byAdding: .day, value: $0, to: start) }
            // Precompute midnight rollovers even when iOS delays a network refresh.
            let expiry = feed.fetched?.addingTimeInterval(86400)
            var dates = [now] + midnights
            if let deadline = expiry, deadline > now { dates.append(deadline) }
            let entries = Set(dates).sorted().map { date -> HeartTimelineEntry in
                if let deadline = expiry, date >= deadline {
                    return HeartTimelineEntry(date: date, feed: HeartFeedResult(snapshot: nil, offline: true))
                }
                return HeartTimelineEntry(date: date, feed: feed)
            }
            let delay: TimeInterval = feed.offline || feed.snapshot == nil ? 900 : 1500
            let retry = min(now.addingTimeInterval(delay), midnights.first ?? now.addingTimeInterval(delay))
            completion(Timeline(entries: entries, policy: .after(retry)))
        }
    }
}

private struct HeartWidgetView: View {
    let destination: HeartWidgetDestination
    let entry: HeartTimelineEntry

    private var tint: Color {
        switch destination {
        case .anniversary: return Color(red: 0.60, green: 0.14, blue: 0.28)
        case .meals: return Color(red: 0.12, green: 0.37, blue: 0.29)
        case .home: return Color(red: 0.44, green: 0.27, blue: 0.57)
        }
    }
    private var paper: Color {
        switch destination {
        case .anniversary: return Color(red: 1, green: 0.937, blue: 0.936)
        case .meals: return Color(red: 0.91, green: 0.97, blue: 0.92)
        case .home: return Color(red: 0.957, green: 0.937, blue: 0.99)
        }
    }

    var body: some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) { paper }
        } else {
            content.padding(13).background(paper)
        }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 5) {
            Label(destination.title, systemImage: destination.icon)
                .font(.caption.weight(.semibold)).foregroundColor(tint)
                .lineLimit(1).minimumScaleFactor(0.72)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            details.privacySensitive()
            if let fetched = entry.feed.fetched {
                let stale = entry.feed.offline || entry.date.timeIntervalSince(fetched) > 5400
                HStack(spacing: 3) {
                    Image(systemName: stale ? "clock" : "arrow.triangle.2.circlepath")
                    Text(stale ? "上次同步" : "更新于")
                    Text(fetched, style: .time)
                }
                .font(.system(size: 10, weight: .medium)).foregroundColor(tint)
                .lineLimit(1).minimumScaleFactor(0.7)
            }
        }
        .foregroundColor(Color(red: 0.25, green: 0.15, blue: 0.20))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder private var details: some View {
        if let snapshot = entry.snapshot {
            switch destination {
            case .anniversary:
                if let anniversary = ShanghaiDay.parse(snapshot.anniversary) {
                    Text("第 \(ShanghaiDay.days(since: anniversary, today: entry.date)) 天")
                        .font(.system(size: 28, weight: .bold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.55)
                    smallText(ShanghaiDay.display(anniversary))
                } else {
                    smallText("在 App 中设置纪念日")
                }
            case .meals:
                if let meals = snapshot.meals(on: entry.date) {
                    mealLine("我", meals.mine)
                    mealLine("对方", meals.peer)
                } else {
                    smallText("新的一天，等待同步")
                }
            case .home:
                Text(snapshot.unreadNotes > 0 ? "\(snapshot.unreadNotes) 张新便签" : "暂无新便签")
                    .font(.system(size: 20, weight: .bold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.6)
                smallText(snapshot.peerCooking ? "对方备好了食材" : "轻点回小家")
            }
        } else if let device = entry.feed.link {
            Text(device.number).font(.system(size: 23, weight: .bold, design: .monospaced))
                .foregroundColor(tint).lineLimit(1).minimumScaleFactor(0.65)
            smallText(entry.feed.offline ? "联网后轻点连接" : "轻点连接小组件")
        } else {
            smallText("打开心上铃后再试")
        }
    }

    private func smallText(_ string: String) -> some View {
        Text(string).font(.caption.weight(.medium)).lineLimit(2).minimumScaleFactor(0.75)
    }

    private func mealLine(_ label: String, _ done: Set<HeartWidgetSnapshot.Meal>) -> some View {
        HStack(spacing: 4) {
            Text(label).font(.caption2.weight(.semibold)).frame(minWidth: 25, alignment: .leading)
            ForEach(HeartWidgetSnapshot.Meal.allCases, id: \.self) { meal in
                let checkedIn = done.contains(meal)
                Text(meal.label).font(.caption2.weight(checkedIn ? .bold : .regular))
                    .padding(3)
                    .foregroundColor(checkedIn ? .white : tint)
                    .background(checkedIn ? tint : tint.opacity(0.09), in: RoundedRectangle(cornerRadius: 5))
                    .accessibilityLabel(meal.label + "餐" + (checkedIn ? "已打卡" : "未打卡"))
            }
        }
        .lineLimit(1).minimumScaleFactor(0.65)
        .accessibilityElement(children: .combine)
    }
}

private extension HeartWidgetDestination {
    var title: String {
        switch self { case .anniversary: return "纪念日"; case .meals: return "吃饭打卡"; case .home: return "小家门牌" }
    }

    var icon: String {
        switch self { case .anniversary: return "heart.fill"; case .meals: return "fork.knife"; case .home: return "house.fill" }
    }

    var description: String {
        switch self {
        case .anniversary: return "看看今天是在一起的第几天。"
        case .meals: return "看看两个人今天各打卡了哪几餐。"
        case .home: return "看看家里有没有新便签，或对方是否备好了食材。"
        }
    }
}

private extension HeartWidgetSnapshot.Meal {
    var label: String {
        switch self { case .breakfast: return "早"; case .lunch: return "午"; case .dinner: return "晚" }
    }
}
