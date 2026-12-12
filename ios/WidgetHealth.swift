import SwiftUI
import UIKit
import WidgetKit

/// Bundle presence, shared storage and widgets on the Home Screen are separate facts.
/// WidgetCenter doesn't report whether an unconfigured kind is listed in the gallery.
struct WidgetHealth: View {
    let anniversary: String?
    let refresh: () -> Void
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

    private static let types = [("anniversary", "纪念日"), ("meals", "吃饭打卡"), ("home", "小家门牌")]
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
                if !HeartWidgetSnapshotStore.canShare {
                    Text("当前主应用没有共享数据权限。请让签名方为主应用和扩展配置同一个 App Group。缺少权限时，小组件只能作为入口。")
                    Text(HeartWidgetSnapshotStore.suite).font(.caption.monospaced()).textSelection(.enabled)
                } else if let read = sharedRead {
                    Text("小组件最近读取数据 · \(read.formatted(date: .abbreviated, time: .shortened))")
                } else {
                    Text("主应用可共享数据，等待小组件首次读取。")
                }
                Divider()
                Text("在主屏幕长按空白处，点「编辑」或「＋」→「添加小组件」，搜索「心上铃」。左右滑动可选纪念日、吃饭打卡和小家门牌。")
                if installed?.isEmpty != false {
                    Text("搜不到？本页只能检查包内容和已添加的组件。请让签名方确认扩展也有匹配的签名和描述文件，保留原应用和配对。")
                }
            }
            if let source = Self.offlineSource {
                Divider()
                DisclosureGroup("备用方案 · 离线纪念日") {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("如果重签后仍然搜不到心上铃，可以添加 Scriptable 小组件。它能算纪念日天数，提供小家和吃饭打卡入口，不显示实时便签或餐次。")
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
        .onAppear { check() }
        .onChange(of: phase) { if $0 == .active { check() } }
    }

    private static let offlineSource: String? = {
        guard let url = Bundle.main.url(forResource: "OfflineWidget", withExtension: "js") else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }()

    private func check(reload: Bool = false) {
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
                    installed = configurations.map(\.kind).filter { $0.hasPrefix("heart-note-") }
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
