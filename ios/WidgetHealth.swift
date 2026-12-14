import SwiftUI
import UIKit
import WidgetKit

/// Bundle presence, shared storage and widgets on the Home Screen are separate facts.
/// WidgetCenter doesn't report whether an unconfigured kind is listed in the gallery.
struct WidgetHealth: View {
    let anniversary: String?
    let api: NativeAPI
    @Binding var pending: WidgetDevice?
    let refresh: () -> Void
    private struct Grant: Decodable, Identifiable {
        let device: String
        let lastRead: Int
        let cards: Bool?
        var id: String { device }
        var number: String { String(device.prefix(6)).uppercased() }
    }
    private struct Grants: Decodable { let devices: [Grant] }
    @State private var grants: [Grant] = []
    @State private var revoking: Grant?
    @State private var updating = false
    @State private var status: String?
    @State private var grantRequest = UUID()
    @State private var copied = false
    @Environment(\.scenePhase) private var phase
    @State private var installed: [String]?
    @State private var failed = false
    @State private var checking = false
    @State private var sharedRead: Date?
    @State private var request = UUID()

    private enum Package {
        case missing, incomplete, mismatched, present

        static func inspect(_ main: Bundle) -> Package {
            guard let folder = main.builtInPlugInsURL,
                  let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil),
                  let url = files.first(where: { $0.pathExtension == "appex" && (
                      $0.lastPathComponent == "HeartNoteWidgets.appex" ||
                      (Bundle(url: $0)?.infoDictionary?["NSExtension"] as? [String: Any])?["NSExtensionPointIdentifier"] as? String == "com.apple.widgetkit-extension"
                  ) }) else { return .missing }
            guard let ext = Bundle(url: url),
                  let spec = ext.infoDictionary?["NSExtension"] as? [String: Any],
                  spec["NSExtensionPointIdentifier"] as? String == "com.apple.widgetkit-extension",
                  let executable = ext.executableURL, FileManager.default.fileExists(atPath: executable.path) else { return .incomplete }
            guard let id = main.bundleIdentifier, ext.bundleIdentifier?.hasPrefix(id + ".") == true,
                  ["CFBundleVersion", "CFBundleShortVersionString"].allSatisfy({
                      (main.infoDictionary?[$0] as? String) == (ext.infoDictionary?[$0] as? String)
                  }) else { return .mismatched }
            return .present
        }

        var warning: String? {
            switch self {
            case .missing: return "已安装的 App 里没有小组件扩展。重签时请保留 PlugIns 下的 .appex，连同主应用一起签名，再用原身份覆盖安装。"
            case .incomplete: return "小组件扩展缺少程序或配置。请使用完整安装包，签名时保留并签署扩展。"
            case .mismatched: return "扩展与主应用的标识或版本不匹配。请检查两者的 Bundle ID 前缀和版本，再一起签名。"
            case .present: return nil
            }
        }
    }

    private static let types = [("anniversary", "纪念日"), ("miss", "想你了"), ("location", "对方位置"), ("home", "小家门牌")]
    private let package = Package.inspect(.main)
    private var configured: String {
        if failed { return "系统暂未返回结果，请稍后再检测。" }
        guard let kinds = installed else { return "正在查询已添加的小组件…" }
        guard !kinds.isEmpty else { return "尚未添加到主屏幕" }
        let names = Self.types.filter { kinds.contains("heart-note-" + $0.0) }.map { $0.1 }
        return "已添加 \(kinds.count) 个 · " + names.joined(separator: "、")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("iPhone 小组件", systemImage: "square.grid.2x2").font(.headline)
                Spacer()
                Button(checking ? "检测中…" : "重新检测") { check(reload: true) }
                    .disabled(checking).font(.footnote.weight(.semibold)).buttonStyle(.borderless)
                    .accessibilityIdentifier("check-widgets")
            }
            if let warning = package.warning {
                Label(warning, systemImage: "exclamationmark.triangle.fill").foregroundColor(.orange)
            } else {
                Label("安装包内有小组件扩展", systemImage: "checkmark.circle.fill").foregroundColor(.green)
                Label(configured, systemImage: "iphone").accessibilityIdentifier("configured-widgets")
                networkSection
                if HeartWidgetSnapshotStore.canShare, let read = sharedRead {
                    Text("小组件最近读取数据 · \(read.formatted(date: .abbreviated, time: .shortened))")
                }
                Divider()
                Text("在主屏幕长按空白处，点「编辑」或「＋」→「添加小组件」，搜索「心上铃」。左右滑动可选纪念日、想你了、对方位置和小家门牌。纪念日中号和大号可放合照，位置大卡显示地图。")
                if installed?.isEmpty != false {
                    Text("搜不到？本页只能检查包内容和已添加的组件。请让签名方确认扩展也有匹配的签名和描述文件，保留原应用和配对。")
                }
            }
            if let source = Self.offlineSource {
                Divider()
                DisclosureGroup("备用方案 · 离线纪念日") {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("如果重签后仍然搜不到心上铃，可以添加 Scriptable 小组件。它能算纪念日天数，提供小家和位置页入口。")
                        if let date = anniversary, ShanghaiDay.parse(date) != nil {
                            Text("复制时会带上纪念日 \(date)。脚本只在本机计算，不含登录或配对信息。")
                        } else {
                            Text("先在上方设置纪念日，或在小组件参数里填写日期，格式为 YYYY-MM-DD。")
                        }
                        Link("在 App Store 查看 Scriptable", destination: URL(string: "https://apps.apple.com/cn/app/scriptable/id1405459188")!)
                        Button(copied ? "已复制，去 Scriptable 粘贴" : "复制离线小组件脚本") {
                            let date = ShanghaiDay.parse(anniversary).map { ShanghaiDay.encode($0) } ?? ""
                            let script = source.replacingOccurrences(of: "const savedDate = \"\";", with: "const savedDate = \"\(date)\";")
                            UIPasteboard.general.setItems([["public.utf8-plain-text": script]], options: [.localOnly: true])
                            copied = true
                        }.buttonStyle(.bordered)
                        Text("打开 Scriptable，点 ＋，粘贴脚本并保存为「心上铃」。回主屏幕添加 Scriptable 小组件，长按它，点「编辑小组件」，选择刚保存的脚本。")
                        Text("更改纪念日后可重新复制。也可以直接改小组件参数。")
                    }.padding(.top, 9)
                }
                .onChange(of: anniversary) { _ in copied = false }
            }
        }
        .font(.footnote)
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(red: 1, green: 0.988, blue: 0.973), in: RoundedRectangle(cornerRadius: 18))
        .overlay { RoundedRectangle(cornerRadius: 18).strokeBorder(Color(red: 0.93, green: 0.86, blue: 0.85)) }
        .alert(item: $pending) { device in
            Alert(title: Text("连接小组件 " + device.number + "？"),
                  message: Text("请核对桌面上的编号。仅在刚点过自己手机上相同编号的组件时确认。确认后，这台设备可在桌面显示你们的纪念日与合照、对方最近一次“想你了”的时间、已共享的大致位置和小家摘要。"),
                  primaryButton: .default(Text("确认连接")) { change("link", device.id) },
                  secondaryButton: .cancel(Text("取消")))
        }
        .alert("解除这个小组件的联网授权？", isPresented: Binding(get: { revoking != nil }, set: { if !$0 { revoking = nil } }), presenting: revoking) { grant in
            Button("解除连接", role: .destructive) { change("unlink", grant.id) }
            Button("取消", role: .cancel) {}
        } message: { grant in
            Text("编号 " + grant.number + " 将无法再联网读取数据。桌面已显示的内容会在小组件下次联网刷新后更新。不会影响你们的配对。")
        }
        .onAppear { check() }
        .onChange(of: phase) { if $0 == .active { check() } }
    }

    @ViewBuilder private var networkSection: some View {
        if updating { ProgressView() }
        if let message = status { Text(message).foregroundColor(.secondary) }
        if grants.isEmpty && !HeartWidgetSnapshotStore.canShare {
            Text("回到桌面，轻点任意一个显示编号的心上铃小组件。核对编号并确认一次，四个小组件就能独立联网。")
                .accessibilityIdentifier("widget-link-guide")
            Text("升级后还显示旧提示？点「重新检测」后稍等，或再添加一个心上铃小组件。")
                .foregroundColor(.secondary)
        } else if grants.isEmpty && sharedRead == nil {
            Text("本机共享已开启。若桌面有编号，轻点小组件连接。")
        }
        ForEach(grants) { grant in
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Label("联网已授权 · " + grant.number, systemImage: "checkmark.shield.fill")
                        .foregroundColor(Color(red: 0.13, green: 0.42, blue: 0.30))
                    if grant.cards != true {
                        Text("旧版权限。先在桌面点新卡片核对编号，再确认显示合照和位置。")
                    }
                    if grant.lastRead > 0 {
                        let time = Date(timeIntervalSince1970: TimeInterval(grant.lastRead))
                        Text("小组件最近联网 · " + time.formatted(date: .abbreviated, time: .shortened))
                    } else {
                        Text("等待桌面首次刷新")
                    }
                }
                Spacer()
                Button("解除") { revoking = grant }.buttonStyle(.borderless).disabled(updating)
            }
        }
        if !grants.isEmpty {
            Text("位置来自对方已开启的共享，关闭共享后会在下次刷新时清除。iOS 安排刷新时间，连续 90 天未联网需重新连接。")
                .foregroundColor(.secondary)
        }
    }

    private func change(_ action: String, _ id: String) {
        guard !updating else { return }
        updating = true
        status = nil
        grantRequest = UUID()
        Task { @MainActor in
            defer { updating = false }
            do {
                var input: [String: Any] = ["device": id]
                if action == "link" { input["cards"] = true }
                let result: Grants = try await api.json("/widget/" + action, input)
                grants = result.devices
                status = action == "link" ? "已连接，回到桌面查看。首次刷新可能需要稍等。" : "已解除联网授权。"
                WidgetCenter.shared.reloadAllTimelines()
                if action == "link" {
                    try? await Task.sleep(nanoseconds: 2_000_000_000)
                    updating = false
                    readDevices()
                }
            } catch let error as NativeError where error.code == "widget_limit" {
                status = "联网设备已达上限，请先解除不用的编号。"
            } catch let error as NativeError where error.code == "widget_in_use" {
                status = "该编号已绑定其他身份，请在原身份下解除连接。"
            } catch {
                status = "操作未完成。请检查网络，点「重新检测」核实，或重新轻点桌面组件。"
            }
        }
    }

    private func readDevices() {
        guard !updating else { return }
        let stamp = UUID()
        grantRequest = stamp
        Task { @MainActor in
            do {
                let result: Grants = try await api.json("/widget/devices")
                guard stamp == grantRequest else { return }
                grants = result.devices
                if status == "暂时无法查询联网授权，请稍后重试。" { status = nil }
            } catch {
                if stamp == grantRequest { status = "暂时无法查询联网授权，请稍后重试。" }
            }
        }
    }

    private static let offlineSource: String? = {
        guard let url = Bundle.main.url(forResource: "OfflineWidget", withExtension: "js") else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }()

    private func check(reload: Bool = false) {
        if reload { status = nil }
        readDevices()
        guard package.warning == nil else { return }
        let stamp = UUID()
        request = stamp
        checking = true
        sharedRead = HeartWidgetSnapshotStore.lastExtensionRead
        if reload {
            refresh()
            WidgetCenter.shared.reloadAllTimelines()
        }
        WidgetCenter.shared.getCurrentConfigurations { result in
            DispatchQueue.main.async {
                guard stamp == request else { return }
                checking = false
                sharedRead = HeartWidgetSnapshotStore.lastExtensionRead
                switch result {
                case .success(let configurations):
                    failed = false
                    installed = configurations.map(\.kind).filter { kind in Self.types.contains { kind == "heart-note-" + $0.0 } }
                case .failure:
                    failed = true
                    installed = nil
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
            guard checking, request == stamp else { return }
            checking = false
            failed = true
        }
    }
}
