import SwiftUI
import WidgetKit
import UIKit

@main
struct HeartNoteWidgets: WidgetBundle {
    var body: some Widget {
        AnniversaryWidget()
        MissWidget()
        LocationWidget()
        HomeWidget()
    }
}

private struct AnniversaryWidget: Widget {
    var body: some WidgetConfiguration { heartConfiguration(for: .anniversary) }
}
private struct MissWidget: Widget {
    var body: some WidgetConfiguration { heartConfiguration(for: .miss) }
}
private struct LocationWidget: Widget {
    var body: some WidgetConfiguration { heartConfiguration(for: .location) }
}
private struct HomeWidget: Widget {
    var body: some WidgetConfiguration { heartConfiguration(for: .home) }
}

@MainActor private func heartConfiguration(for destination: HeartWidgetDestination) -> some WidgetConfiguration {
    StaticConfiguration(kind: "heart-note-" + destination.rawValue, provider: HeartTimeline(destination: destination)) { entry in
        HeartWidgetView(destination: destination, entry: entry)
            .widgetURL(entry.device(for: destination)?.url ?? destination.url)
    }
    .configurationDisplayName(destination.title)
    .description(destination.description)
    .supportedFamilies(destination.families)
    .contentMarginsDisabled()
}

private struct HeartTimelineEntry: TimelineEntry {
    let date: Date
    let feed: HeartFeedResult
    var place: WidgetPlace?
    var snapshot: HeartWidgetSnapshot? { feed.snapshot }

    func device(for destination: HeartWidgetDestination) -> WidgetDevice? {
        if let link = feed.link { return link }
        if destination == .home || destination == .miss || destination == .location || (destination == .anniversary && snapshot?.coverWaiting == true) {
            return feed.upgrade
        }
        return nil
    }
}

private struct HeartTimeline: TimelineProvider {
    let destination: HeartWidgetDestination

    func placeholder(in context: Context) -> HeartTimelineEntry {
        HeartTimelineEntry(date: Date(), feed: HeartFeedResult(snapshot: nil))
    }

    private func withPlace(_ feed: HeartFeedResult, _ context: Context) async -> WidgetPlace? {
        guard destination == .location, !feed.offline, let point = feed.snapshot?.peerLocation else { return nil }
        let size = context.displaySize
        let compact = context.family == .systemSmall
        let height = max(64, size.height - (context.family == .systemLarge ? 96 : 61))
        return await WidgetPlace.resolve(point, size: compact ? nil : CGSize(width: size.width, height: height))
    }

    func getSnapshot(in context: Context, completion: @escaping (HeartTimelineEntry) -> Void) {
        let now = Date()
        if context.isPreview {
            let example = HeartWidgetSnapshot(anniversary: "2025-05-20", unreadNotes: 1, peerCooking: true,
                cards: true, lastMissAt: ISO8601DateFormatter().string(from: now.addingTimeInterval(-600)),
                peerLocation: .init(lat: 0, lon: 0, at: ISO8601DateFormatter().string(from: now)),
                peerHome: .init(name: "萱萱", place: "阳台", floor: "二楼"))
            completion(HeartTimelineEntry(date: now, feed: HeartFeedResult(snapshot: example, fetched: now),
                                          place: WidgetPlace(label: "上次共享的位置")))
        } else {
            Task {
                let feed = await WidgetFeed.shared.timeline()
                completion(HeartTimelineEntry(date: now, feed: feed, place: await withPlace(feed, context)))
            }
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HeartTimelineEntry>) -> Void) {
        Task {
            let feed = await WidgetFeed.shared.timeline()
            let place = await withPlace(feed, context)
            let now = Date(), calendar = ShanghaiDay.calendar
            let start = calendar.startOfDay(for: now)
            let midnight = calendar.date(byAdding: .day, value: 1, to: start) ?? now.addingTimeInterval(86400)
            // Rotate the day count locally. A missed background reload must not
            // leave a stale location on the Home Screen indefinitely.
            let lifetime: TimeInterval = destination == .location ? 3600 : 86400
            let expiry = feed.fetched?.addingTimeInterval(lifetime)
            var dates = [now, midnight]
            if let deadline = expiry, deadline > now { dates.append(deadline) }
            let entries = Set(dates).sorted().map { date -> HeartTimelineEntry in
                if let deadline = expiry, date >= deadline {
                    return HeartTimelineEntry(date: date, feed: HeartFeedResult(snapshot: nil, offline: true))
                }
                return HeartTimelineEntry(date: date, feed: feed, place: place)
            }
            let fast = feed.offline || feed.snapshot == nil || destination != .anniversary
            completion(Timeline(entries: entries, policy: .after(min(now.addingTimeInterval(fast ? 900 : 1500), midnight))))
        }
    }
}

private extension HeartWidgetDestination {
    var families: [WidgetFamily] {
        switch self {
        case .anniversary, .location: return [.systemSmall, .systemMedium, .systemLarge]
        default: return [.systemSmall]
        }
    }

    var title: String {
        switch self {
        case .anniversary: return "纪念日"
        case .miss: return "想你了"
        case .location: return "对方位置"
        case .home: return "小家门牌"
        }
    }

    var icon: String {
        switch self {
        case .anniversary: return "heart.fill"
        case .miss: return "envelope.fill"
        case .location: return "location.fill"
        case .home: return "house.fill"
        }
    }

    var description: String {
        switch self {
        case .anniversary: return "记住在一起的每一天。中号和大号会显示你们的合照。"
        case .miss: return "对方上一次发来「想你了」的时刻。"
        case .location: return "查看对方最近分享的位置和时间。中号和大号带地图。"
        case .home: return "看看对方在小家的哪一层、哪个房间。轻点回到小家。"
        }
    }

    var colors: [Color] {
        switch self {
        case .anniversary: return [Color(red: 1, green: 0.971, blue: 0.929), Color(red: 0.994, green: 0.85, blue: 0.855)]
        case .miss: return [Color(red: 1, green: 0.97, blue: 0.92), Color(red: 1, green: 0.875, blue: 0.789)]
        case .location: return [Color(red: 0.955, green: 0.992, blue: 0.972), Color(red: 0.825, green: 0.931, blue: 0.906)]
        case .home: return [Color(red: 0.991, green: 0.966, blue: 0.944), Color(red: 0.909, green: 0.87, blue: 0.967)]
        }
    }
    var tint: Color {
        switch self {
        case .anniversary: return Color(red: 0.644, green: 0.186, blue: 0.296)
        case .miss: return Color(red: 0.695, green: 0.258, blue: 0.17)
        case .location: return Color(red: 0.09, green: 0.395, blue: 0.352)
        case .home: return Color(red: 0.431, green: 0.276, blue: 0.512)
        }
    }
}

private struct HeartWidgetView: View {
    let destination: HeartWidgetDestination
    let entry: HeartTimelineEntry
    @Environment(\.widgetFamily) private var family
    private var tint: Color { destination.tint }
    private var ink: Color { Color(red: 0.256, green: 0.144, blue: 0.179) }
    private var large: Bool { family == .systemLarge }
    private var small: Bool { family == .systemSmall }
    private var background: some View {
        LinearGradient(colors: destination.colors, startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    var body: some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) { background }
        } else {
            content.background(background)
        }
    }

    private var content: some View {
        ZStack(alignment: .topTrailing) {
            if small {
                Image(systemName: destination == .anniversary ? "heart.fill" : destination.icon)
                    .resizable().scaledToFit().frame(width: 78, height: 78)
                    .rotationEffect(.degrees(15)).offset(x: 17, y: -8).foregroundColor(tint.opacity(0.085))
            }
            if let device = entry.device(for: destination) {
                simple(title: device.number, detail: entry.feed.offline ? "联网后轻点连接" :
                        entry.feed.upgrade == nil ? "轻点连接小组件" : "轻点确认新权限", size: 24)
            } else if let snapshot = entry.snapshot {
                details(snapshot).privacySensitive()
            } else {
                simple(title: entry.feed.offline ? "等待更新" : "尚未连接", detail: "轻点打开心上铃")
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity).clipped().foregroundColor(ink)
    }

    private var heading: some View {
        Label(destination.title, systemImage: destination.icon)
            .font(.system(size: 14, weight: .semibold)).foregroundColor(tint)
            .labelStyle(.titleAndIcon).lineLimit(1).minimumScaleFactor(0.75)
            .accessibilityAddTraits(.isHeader)
    }

    @ViewBuilder private func details(_ snapshot: HeartWidgetSnapshot) -> some View {
        switch destination {
        case .anniversary:
            anniversary(snapshot)
        case .miss:
            if let time = parse(snapshot.lastMissAt) {
                simple(title: format(time, "HH:mm"), detail: relativeDay(time) + " · 对方发来", size: 35)
            } else { simple(title: "等待一颗心", detail: "还没收到「想你了」") }
        case .home:
            if let home = snapshot.peerHome {
                let stamp = entry.feed.fetched.map {
                    format($0, ShanghaiDay.calendar.isDate($0, inSameDayAs: entry.date) ? "HH:mm" : "M月d日 HH:mm")
                }
                simple(title: "\(home.name)在\(home.place)",
                       detail: home.floor + (stamp.map { " · \($0) 更新" } ?? " · 轻点回小家"))
            } else {
                simple(title: "位置待更新", detail: "轻点回小家")
            }
        case .location:
            if let point = snapshot.peerLocation, let time = parse(point.at), let place = entry.place {
                location(place, date: time)
            } else {
                simple(title: entry.feed.offline ? "位置待更新" : "暂无共享位置", detail: "轻点进入位置页")
            }
        }
    }

    private func simple(title: String, detail: String, size: CGFloat = 21) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            heading
            Spacer(minLength: 4)
            Text(title).font(.system(size: size, weight: .bold, design: .rounded))
                .monospacedDigit().lineLimit(1).minimumScaleFactor(0.55)
            Text(detail).font(.system(size: 12, weight: .medium)).foregroundColor(tint)
                .lineLimit(2).minimumScaleFactor(0.76)
            if entry.feed.offline && entry.snapshot != nil {
                Text("上次同步").font(.caption2).foregroundColor(ink.opacity(0.65))
            }
        }.padding(16).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    @ViewBuilder private func anniversary(_ snapshot: HeartWidgetSnapshot) -> some View {
        let date = ShanghaiDay.parse(snapshot.anniversary)
        if !small, let data = snapshot.coverJPEG, let image = UIImage(data: data) {
            photoAnniversary(image, date: date)
        } else if large {
            VStack(alignment: .leading, spacing: 0) {
                emptyCover
                caption(date).padding(.horizontal, 12).frame(height: 96)
            }
        } else {
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 5) {
                    heading
                    Spacer(minLength: 4)
                    dayCount(date)
                    if let date = date { since(date) }
                }.padding(16).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                if !small { emptyCover }
            }
        }
    }

    @ViewBuilder private func dayCount(_ start: Date?) -> some View {
        if let start = start {
            let days = ShanghaiDay.days(since: start, today: entry.date)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text("第").font(.system(size: 13, weight: .semibold))
                Text(String(days)).font(.system(size: large ? 46 : 40, weight: .bold, design: .rounded))
                    .monospacedDigit().tracking(-1.2)
                Text("天").font(.system(size: 14, weight: .semibold))
            }.foregroundColor(tint).lineLimit(1).minimumScaleFactor(0.48)
                .accessibilityElement(children: .ignore).accessibilityLabel("第 \(days) 天")
        } else {
            Text("设置纪念日").font(.headline).lineLimit(1).minimumScaleFactor(0.7)
        }
    }

    private func since(_ start: Date) -> some View {
        Text(format(start, "yyyy.MM.dd") + " 起").font(.system(size: 12, weight: .medium, design: .rounded))
            .foregroundColor(ink.opacity(0.76)).lineLimit(1).minimumScaleFactor(0.8)
    }

    @ViewBuilder private func photograph(_ image: UIImage, size: CGSize) -> some View {
        let photo = Image(uiImage: image).resizable()
        Group {
            if #available(iOS 18.0, *) {
                photo.widgetAccentedRenderingMode(.fullColor)
            } else {
                photo
            }
        }
        .aspectRatio(contentMode: .fit)
        .frame(width: size.width, height: size.height)
        .clipShape(RoundedRectangle(cornerRadius: min(large ? 16 : 13, min(size.width, size.height) * 0.12),
                                    style: .continuous))
        .accessibilityLabel("我们的合照")
    }

    private func photoAnniversary(_ image: UIImage, date: Date?) -> some View {
        GeometryReader { box in
            let layout = AnniversaryLayout(image: image.size, space: box.size, large: large)
            let photo = photograph(image, size: layout.size)
            if layout.beside {
                HStack(spacing: layout.gap) {
                    VStack(spacing: large ? 13 : 8) {
                        heading
                        dayCount(date)
                        if let date = date { since(date) }
                    }.frame(maxWidth: .infinity)
                    photo.padding(.trailing, layout.trailing)
                }.frame(width: box.size.width, height: box.size.height)
            } else if layout.splitCaption {
                VStack(spacing: 0) {
                    HStack {
                        heading
                        Spacer(minLength: 4)
                        if let date = date { since(date) }
                    }.padding(.horizontal, 6).frame(height: (box.size.height - layout.size.height) * 0.35)
                    photo
                    dayCount(date).frame(maxHeight: .infinity)
                }.frame(width: box.size.width, height: box.size.height)
            } else {
                VStack(spacing: layout.gap) {
                    photo
                    caption(date).frame(maxHeight: .infinity)
                }.frame(width: box.size.width, height: box.size.height)
            }
        }.padding(large ? 12 : 10)
    }

    private func caption(_ date: Date?) -> some View {
        HStack(spacing: 6) {
            VStack(alignment: .leading, spacing: large ? 7 : 3) {
                heading
                if let date = date { since(date) }
            }
            Spacer(minLength: 0)
            dayCount(date)
        }.padding(.horizontal, 6)
    }

    private var emptyCover: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 1, green: 0.886, blue: 0.782),
                                    Color(red: 0.931, green: 0.603, blue: 0.642)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
            VStack(spacing: 10) {
                ZStack {
                    Image(systemName: "heart.fill").foregroundColor(tint).rotationEffect(.degrees(-15)).offset(x: -16)
                    Image(systemName: "heart.fill").foregroundColor(.white).rotationEffect(.degrees(14)).offset(x: 16, y: 6)
                    Image(systemName: "sparkles").font(.system(size: 16)).foregroundColor(.white).offset(x: 33, y: -30)
                }.font(.system(size: large ? 70 : 46)).shadow(color: tint.opacity(0.15), radius: 3, y: 3)
                Text("在设置中添加合照").font(.caption2.weight(.medium)).foregroundColor(ink)
            }
        }.clipShape(RoundedRectangle(cornerRadius: large ? 16 : 13, style: .continuous))
            .padding(.vertical, large ? 0 : 10).padding(.top, large ? 12 : 0)
            .padding(.leading, large ? 12 : 0).padding(.trailing, large ? 12 : 10)
    }

    @ViewBuilder private func location(_ place: WidgetPlace, date: Date) -> some View {
        let stamp = relativeDay(date) + " " + format(date, "HH:mm") + " 更新"
        if small {
            simple(title: place.label, detail: stamp, size: 19)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                GeometryReader { box in
                    if let map = place.map {
                        ZStack(alignment: .topLeading) {
                            Image(uiImage: map).resizable().frame(width: box.size.width, height: box.size.height)
                            ZStack {
                                Circle().fill(tint.opacity(0.18)).frame(width: 46, height: 46)
                                Circle().fill(tint).frame(width: 27, height: 27)
                                    .overlay(Circle().stroke(.white, lineWidth: 2))
                                    .shadow(color: .black.opacity(0.25), radius: 3, y: 2)
                                Image(systemName: "heart.fill").foregroundColor(.white).font(.system(size: 12))
                            }.position(x: box.size.width * place.anchor.x, y: box.size.height * place.anchor.y)
                        }
                    } else {
                        Label("地图暂未载入，轻点查看", systemImage: "map")
                            .font(.footnote).foregroundColor(tint)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }.clipped()
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        heading
                        Spacer(minLength: 6)
                        Text(stamp).foregroundColor(tint).font(.system(size: 11, weight: .medium))
                    }
                    Text(place.label).font(.system(size: large ? 21 : 16, weight: .semibold))
                }.lineLimit(1).minimumScaleFactor(0.65).padding(.horizontal, 15).frame(height: large ? 96 : 61)
            }
        }
    }

    private func parse(_ raw: String?) -> Date? {
        guard let value = raw else { return nil }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }

    private func format(_ date: Date, _ style: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "zh_CN")
        f.timeZone = ShanghaiDay.calendar.timeZone
        f.dateFormat = style
        return f.string(from: date)
    }

    private func relativeDay(_ date: Date) -> String {
        let calendar = ShanghaiDay.calendar
        if calendar.isDate(date, inSameDayAs: entry.date) { return "今天" }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: entry.date),
           calendar.isDate(date, inSameDayAs: yesterday) { return "昨天" }
        return format(date, calendar.isDate(date, equalTo: entry.date, toGranularity: .year) ? "M月d日" : "yyyy.M.d")
    }
}
