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
            .widgetURL(destination.url)
    }
    .configurationDisplayName(destination.title)
    .description(destination.description)
    .supportedFamilies([.systemSmall])
}

private struct HeartTimelineEntry: TimelineEntry {
    let date: Date
    let snapshot: HeartWidgetSnapshot?
}

private struct HeartTimeline: TimelineProvider {
    func placeholder(in context: Context) -> HeartTimelineEntry {
        HeartTimelineEntry(date: Date(), snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (HeartTimelineEntry) -> Void) {
        let now = Date()
        let snapshot = context.isPreview
            ? HeartWidgetSnapshot(anniversary: "2025-05-20", today: ShanghaiDay.encode(now),
                                  myMeals: [.breakfast, .lunch], peerMeals: [.breakfast], unreadNotes: 1, peerCooking: true)
            : HeartWidgetSnapshotStore.read()
        completion(HeartTimelineEntry(date: now, snapshot: snapshot))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HeartTimelineEntry>) -> Void) {
        let now = Date()
        let snapshot = HeartWidgetSnapshotStore.readForTimeline()
        let start = ShanghaiDay.calendar.startOfDay(for: now)
        let midnights = (1...7).compactMap { ShanghaiDay.calendar.date(byAdding: .day, value: $0, to: start) }
        let entries = ([now] + midnights).map { HeartTimelineEntry(date: $0, snapshot: snapshot) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

private struct HeartWidgetView: View {
    let destination: HeartWidgetDestination
    let entry: HeartTimelineEntry

    private var tint: Color { Color(red: 0.48, green: 0.17, blue: 0.30) }
    private var paper: Color { Color(red: 1, green: 0.956, blue: 0.944) }

    var body: some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) { paper }
        } else {
            content.padding(13).background(paper)
        }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 7) {
            Label(destination.title, systemImage: destination.icon)
                .font(.caption.weight(.semibold)).foregroundColor(tint)
                .lineLimit(1).minimumScaleFactor(0.72)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            details
                .privacySensitive()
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
                    smallText("打开 App 同步今天的打卡")
                }
            case .home:
                if snapshot.unreadNotes > 0 {
                    smallText("\(snapshot.unreadNotes) 张新便签")
                } else {
                    smallText("暂无新便签")
                }
                if snapshot.peerCooking { smallText("对方备好了食材") }
            }
        } else {
            if HeartWidgetSnapshotStore.canShare {
                smallText("打开 App 同步")
            } else {
                smallText("轻点前往" + destination.title)
                smallText("未开通数据共享")
            }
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
