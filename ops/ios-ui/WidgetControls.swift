import XCTest
import UIKit

@MainActor
final class WidgetControls: XCTestCase {
    private let missingGroup = false
    private let photoLayout = false
    private let wardrobeCheck = false
    private lazy var spring = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private lazy var app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")

    private func capture(_ name: String, _ target: XCUIApplication) {
        print("Captured " + name)
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
        let tree = XCTAttachment(string: target.debugDescription)
        tree.name = name + "-tree"
        tree.lifetime = .keepAlways
        add(tree)
    }

    private func item(_ text: String) -> XCUIElement {
        spring.descendants(matching: .any)
            .matching(NSPredicate(format: "label MATCHES[c] %@ OR identifier MATCHES[c] %@", text, text)).firstMatch
    }

    private func openApp() {
        print("Inspecting the application started by simctl")
        capture("00-start", spring)
        if app.state != .runningForeground {
            let icon = spring.icons["心上铃"]
            if icon.exists, icon.isHittable { icon.tap() }
            sleep(3)
        }
        guard app.state == .runningForeground else {
            XCTFail("App did not start")
            capture("00-home-screen", spring)
            return
        }
        let dismiss = spring.alerts.buttons.firstMatch
        if dismiss.waitForExistence(timeout: 5) { dismiss.tap() }
        print("Looking for settings")
        let settings = app.buttons["tab.settings"]
        guard settings.waitForExistence(timeout: 12) else {
            capture("00-app", app)
            XCTFail("Did not reach settings")
            return
        }
        settings.tap()
        sleep(1)
        capture("01-cover", app)
        XCTAssertTrue(app.buttons["cover.choose"].exists)
        XCTAssertFalse(app.staticTexts["消息提醒"].exists)
        let version = app.staticTexts["settings.version"]
        for _ in 0..<4 {
            if version.exists && version.isHittable { break }
            app.swipeUp()
        }
        sleep(1)
        XCTAssertTrue(version.isHittable)
        let before = version.frame.minY
        app.buttons["tab.chat"].tap()
        settings.tap()
        sleep(1)
        capture("01-restored", app)
        XCTAssertFalse(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "备用方案")).firstMatch.exists)
        XCTAssertEqual(version.frame.minY, before, accuracy: 5)
        let button = app.buttons["check-widgets"]
        if button.waitForExistence(timeout: 5), button.isHittable { button.tap() }
        sleep(2)
        capture("01-settings", app)
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "安装包内有小组件扩展")).firstMatch.exists)
    }

    /// The app icon and existing widgets share a label on SpringBoard.
    /// Pick the small app icon to edit, and the actual result cell in the gallery.
    private func addWidget(_ index: Int) throws {
        let first = photoLayout ? index == 2 : index == 7
        let names = ["纪念日", "纪念日", "纪念日", "想你了", "对方位置", "对方位置", "对方位置", "小家门牌"]
        let kind = names[index]
        let label = index == 1 ? "medium" : index == 3 ? "11-miss" : (index == 6 ? "12-map" : "13-anniversary")
        print("Opening SpringBoard")
        if app.state == .runningForeground { XCUIDevice.shared.press(.home) }
        sleep(2)
        let point = { (x: CGFloat, y: CGFloat) in
            self.spring.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
        }
        // Launch the widget gallery just like a user, with the app installed and opened.
        let icons = spring.icons.matching(identifier: "心上铃").allElementsBoundByIndex
        if let icon = icons.first(where: { $0.frame.width < 100 && $0.isHittable }) {
            icon.press(forDuration: 1.2)
            let editScreen = item("Edit Home Screen|编辑主屏幕")
            if editScreen.waitForExistence(timeout: 2) { editScreen.tap() }
        } else {
            point(0.50, 0.72).press(forDuration: 1.6)
        }
        sleep(1)
        if first { capture("02-home", spring) }
        let edit = item("Edit|编辑")
        if edit.exists { edit.tap() } else { point(0.105, 0.081).tap() }
        sleep(1)
        if first { capture("03-edit", spring) }
        let add = item("Add Widget(s)?|添加小组件|Add Widgets…|添加小组件…")
        guard add.waitForExistence(timeout: 3) else {
            capture(label + "-edit-failure", spring)
            XCTFail("No gallery menu"); return
        }
        add.tap()
        sleep(2)
        if first { capture("04-gallery", spring) }
        let search = spring.searchFields.matching(NSPredicate(format: "label MATCHES[c] %@", "Search Widgets|搜索小组件")).firstMatch
        if search.exists, search.isHittable {
            search.tap()
            sleep(1)
            search.typeText("心上铃")
            sleep(2)
            let tutorial = spring.buttons["Continue"]
            if tutorial.exists && tutorial.isHittable { tutorial.tap(); sleep(1) }
            if first { capture("04-search", spring) }
        }
        let name = spring.cells.matching(NSPredicate(format:"label MATCHES %@", "心上铃|心上铃小组件|HeartNote")).firstMatch
        // On a clean SpringBoard, the search index may lag the first installation.
        if first && !name.waitForExistence(timeout: 10) {
            for _ in 0..<3 {
                guard !name.exists, search.isHittable else { break }
                search.tap()
                search.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 3))
                sleep(3)
                search.typeText("心上铃")
                if name.waitForExistence(timeout: 12) { break }
            }
        }
        for _ in 0..<7 {
            if name.exists && name.isHittable { break }
            point(0.62,0.81).press(forDuration: 0.15, thenDragTo: point(0.62,0.21))
        }
        if first { capture("05-list", spring) }
        guard name.exists && name.isHittable else { throw NSError(domain: "App missing in gallery list", code: 1) }
        name.tap()
        sleep(2)
        if first { capture("06-anniversary", spring) }
        XCTAssertTrue(item("纪念日").exists)
        for n in 0..<index {
            point(0.84,0.56).press(forDuration: 0.15, thenDragTo: point(0.14,0.56))
            sleep(2)
            XCTAssertTrue(item(names[n + 1]).exists)
            if first { capture("07-kind-\(n + 1)", spring) }
        }
        if index == 2 {
            // WidgetKit exposes multiple anniversary sizes under the same name.
            // Advance once more if the carousel stopped on the medium preview.
            let page = spring.pageIndicators.firstMatch
            if page.exists, let value = page.value as? String,
               value.contains("2 of 8") || value.contains("2/8") {
                point(0.84,0.56).press(forDuration: 0.15, thenDragTo: point(0.14,0.56))
                sleep(2)
            }
        }
        if !first { capture(label + "-preview", spring) }
        XCTAssertTrue(item(kind).exists)
        let insert = item(" *(Add Widget|添加小组件) *")
        guard insert.waitForExistence(timeout: 3) else { return XCTFail("No add button") }
        insert.tap()
        sleep(3)
        let done = item("Done|完成")
        if done.exists { done.tap() }
        sleep(3)
        capture(first ? "08-installed" : label + "-installed", spring)
        let widget = item(kind)
        if index < 3 && !(first && missingGroup) { XCTAssertTrue(item("第 .* 天").waitForExistence(timeout: 9)) }
        if index == 3 { XCTAssertTrue(item("17:27").waitForExistence(timeout: 9)) }
        if index == 6 { sleep(6); capture("12-map-ready", spring) }
        if first {
            XCTAssertTrue(item(missingGroup ? "轻点连接小组件" : photoLayout ? "我们的合照" : "3 张新便签").waitForExistence(timeout: 6))
        }
        guard widget.waitForExistence(timeout: 5), widget.isHittable else {
            XCTFail("Missing installed widget " + kind); return
        }
        widget.tap()
        guard app.wait(for: .runningForeground, timeout: 10) else {
            XCTFail("Widget did not launch the app"); return
        }
    }


    /// Measure the two installed widgets after each change. The images come
    /// from the local-only fixture, never the user's photo library.
    private func checkPhotoLayout() throws {
        try addWidget(2)
        if missingGroup {
            let confirm = app.buttons["确认连接"]
            guard confirm.waitForExistence(timeout: 9) else { return XCTFail("No pairing prompt") }
            confirm.tap()
            let connected = app.descendants(matching: .any)
                .matching(NSPredicate(format: "label CONTAINS %@", "联网已授权")).firstMatch
            XCTAssertTrue(connected.waitForExistence(timeout: 10))
            sleep(3)
        }
        try addWidget(1)
        XCTAssertTrue(app.buttons["tab.settings"].isSelected)
        let pictures = spring.images.matching(identifier: "我们的合照")
        for (kind, ratio) in [("square", 1.0), ("portrait", 221.0 / 393), ("wide", 393.0 / 221), ("classic", 393.0 / 295)] {
            let url = URL(string: "http://127.0.0.1:18317/test-photo/" + kind)!
            let result = try Data(contentsOf: url)
            XCTAssertTrue(String(decoding: result, as: UTF8.self).contains(kind))
            // On foreground the main app and extension fetch the same revision.
            if app.state == .runningForeground { XCUIDevice.shared.press(.home); sleep(2) }
            app.activate()
            sleep(4)
            capture("photo-" + kind + "-settings", app)
            XCUIDevice.shared.press(.home)
            sleep(3)
            var frames: [CGRect] = []
            for _ in 0..<12 {
                frames = pictures.allElementsBoundByIndex.map { $0.frame }.filter {
                    !$0.isEmpty && self.spring.frame.contains($0)
                }
                if frames.count >= 2, frames.allSatisfy({ abs(Double($0.width / $0.height) - ratio) < 0.04 }) { break }
                sleep(1)
            }
            capture("photo-" + kind, spring)
            print("Photo dimensions \(kind) \(frames)")
            XCTAssertEqual(frames.count, 2, "Expected one image per installed widget")
            for frame in frames {
                XCTAssertEqual(Double(frame.width / frame.height), ratio, accuracy: 0.04)
            }
        }
    }

    // A missing WebGL map still produces a valid, opaque silhouette. Inspect
    // the screenshot in addition to the visibility of the native controls.
    private func captureFitting(_ name: String) {
        let screen = XCUIScreen.main.screenshot()
        let shot = XCTAttachment(screenshot: screen)
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
        guard let image = screen.image.cgImage else { return XCTFail("Missing screenshot") }
        let w = 200, h = 400
        let space = CGColorSpaceCreateDeviceRGB()
        var rgba = [UInt8](repeating: 0, count: w * h * 4)
        rgba.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) -> Void in
            guard let context = CGContext(data: bytes.baseAddress, width: w, height: h,
                bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
                bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue) else {
                return XCTFail("Could not sample the wardrobe")
            }
            context.draw(image, in: CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
        }
        var black = 0
        for p in stride(from: 0, to: rgba.count, by: 4) {
            if max(rgba[p], rgba[p + 1], rgba[p + 2]) < 12 { black += 1 }
        }
        print("Captured \(name) with \(black) near-black pixels out of \(w * h)")
        XCTAssertLessThan(black, w * h / 100, "Missing model textures in \(name)")
    }

    /// The local pair owns a wide-brim hat in the picnic set. Leave the draft unchanged.
    private func checkWardrobeCatalog() {
        let dismiss = spring.alerts.buttons.firstMatch
        if dismiss.waitForExistence(timeout: 4) { dismiss.tap() }
        let home = app.buttons["tab.home"]
        guard home.waitForExistence(timeout: 8) else { return XCTFail("Missing home tab") }
        home.tap()
        let closet = app.buttons["衣橱"].firstMatch
        guard closet.waitForExistence(timeout: 75) else {
            capture("catalog-entrance", app)
            return XCTFail("Missing wardrobe")
        }
        let elements = app.webViews.firstMatch.descendants(matching: .any)
        func control(_ label: String) -> XCUIElement {
            elements.matching(NSPredicate(format: "label == %@", label)).firstMatch
        }
        // WKWebView exposes the tool rail under the loading overlay. On a cold
        // simulator the two models can still be compiling after the rail appears.
        let loading = control("正在打开小家")
        let progress = control("正在试穿…")
        let deadline = Date().addingTimeInterval(125)
        while loading.exists && Date() < deadline { sleep(1) }
        guard !loading.exists else {
            capture("catalog-loading", app)
            return XCTFail("Residents did not finish loading")
        }
        sleep(1)
        // Exercise the bundled art, WKWebView controls and a real native
        // bridge round trip before checking that the closet stays neutral.
        let lighting = control("切换小家光线")
        guard lighting.waitForExistence(timeout: 10) else {
            capture("house-entrance", app)
            return XCTFail("Missing lighting control")
        }
        for name in ["晴昼", "晚霞", "星夜"] {
            lighting.tap()
            let choice = control(name)
            guard choice.waitForExistence(timeout: 8) else {
                capture("house-light-choices", app)
                return XCTFail("Missing light choice " + name)
            }
            choice.tap()
            sleep(2)
            capture("house-" + name, app)
        }
        let garden = control("一楼 后花园")
        let stop = control("停下")
        guard garden.waitForExistence(timeout: 8) else {
            capture("house-navigation", app)
            return XCTFail("No garden in the room bar")
        }
        garden.tap()
        guard stop.waitForExistence(timeout: 7) else {
            capture("house-walk", app)
            return XCTFail("No stop button on the path to the garden")
        }
        stop.tap()
        sleep(1)
        XCTAssertFalse(stop.exists)
        capture("house-stopped", app)
        garden.tap()
        sleep(2)
        capture("house-passage", app)
        let arriveBy = Date().addingTimeInterval(35)
        while stop.exists && Date() < arriveBy { sleep(1) }
        XCTAssertFalse(stop.exists)
        XCTAssertTrue(control("后花园").waitForExistence(timeout: 8))
        capture("house-garden", app)
        let picnic = control("晴空野餐")
        for _ in 0..<3 {
            if closet.exists && closet.isHittable { closet.tap() }
            if picnic.waitForExistence(timeout: 15) { break }
        }
        guard picnic.exists else {
            capture("catalog-list", app)
            return XCTFail("Missing second row of sets")
        }
        func waitForPreview() {
            let end = Date().addingTimeInterval(75)
            while progress.exists && Date() < end { sleep(1) }
            XCTAssertFalse(progress.exists)
            XCTAssertFalse(control("重试素材").exists)
            sleep(2)
        }
        XCTAssertTrue(picnic.isHittable)
        XCTAssertTrue(control("夜航星星").isHittable)
        waitForPreview()
        captureFitting("catalog-sets")
        picnic.tap()
        control("双人试穿").tap()
        control("身上").tap()
        let hat = elements.matching(NSPredicate(format: "label CONTAINS %@", "前往帽饰")).firstMatch
        guard hat.waitForExistence(timeout: 8) else {
            capture("catalog-wearing", app)
            return XCTFail("Missing shortcut to worn hat")
        }
        hat.tap()
        let brim = elements.matching(NSPredicate(format: "label CONTAINS %@", "奶油渔夫帽")).firstMatch
        XCTAssertTrue(brim.waitForExistence(timeout: 8))
        XCTAssertTrue(brim.isHittable)
        XCTAssertTrue(control("全身").exists)
        XCTAssertTrue(control("单人试穿").exists)
        waitForPreview()
        captureFitting("catalog-brim")
        control("原搭").tap()
        XCTAssertTrue(control("返回试穿").waitForExistence(timeout: 6))
        waitForPreview()
        captureFitting("catalog-original")
        control("返回试穿").tap()
        XCTAssertTrue(control("原搭").waitForExistence(timeout: 6))
        control("撤销").tap()
        sleep(1)
        XCTAssertTrue(control("穿这套").waitForExistence(timeout: 5))
        XCTAssertFalse(control("穿这套").isEnabled)
    }

    func testWidgetGallery() throws {
        if wardrobeCheck { return checkWardrobeCatalog() }
        openApp()
        if photoLayout { return try checkPhotoLayout() }
        try addWidget(7)
        if missingGroup {
            let confirm = app.buttons["确认连接"]
            let appeared = confirm.waitForExistence(timeout: 8)
            capture("08-confirm", app)
            guard appeared else { return XCTFail("did not ask before linking") }
            confirm.tap()
            let linked = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "联网已授权")).firstMatch
            XCTAssertTrue(linked.waitForExistence(timeout: 8))
            sleep(3)
            capture("08-linked", app)
            XCUIDevice.shared.press(.home)
            let received = item("3 张新便签").waitForExistence(timeout: 20)
            capture("08-feed", spring)
            guard received else { return XCTFail("did not refresh after approval") }
            item("小家门牌").tap()
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        }
        XCTAssertTrue(app.buttons["衣橱"].waitForExistence(timeout: 35))
        sleep(2)
        capture("08-doorway", app)
        XCTAssertTrue(app.buttons["tab.home"].isSelected)
        let scene = app.webViews.firstMatch.frame
        XCTAssertEqual(scene.minX, 0, accuracy: 0.5)
        XCTAssertEqual(scene.minY, 0, accuracy: 0.5)
        XCTAssertEqual(scene.width, app.frame.width, accuracy: 0.5)
        let closet = app.buttons["衣橱"].firstMatch
        closet.tap()
        // WebKit exposes buttons with aria-pressed as switches on iOS 18.
        func control(_ name: String) -> XCUIElement {
            app.webViews.firstMatch.descendants(matching: .any)
                .matching(NSPredicate(format: "label == %@", name)).firstMatch
        }
        let together = control("双人试穿")
        XCTAssertTrue(together.waitForExistence(timeout: 8))
        sleep(2)
        capture("08-fitting", app)
        together.tap()
        XCTAssertTrue(control("单人试穿").waitForExistence(timeout: 6))
        let set = control("蜂蜜面包")
        XCTAssertTrue(set.waitForExistence(timeout: 5))
        set.tap()
        sleep(3)
        capture("08-couple", app)
        let before = control("原搭")
        XCTAssertTrue(before.waitForExistence(timeout: 6))
        before.tap()
        sleep(1)
        capture("08-original", app)
        control("返回试穿").tap()
        sleep(1)
        control("细看").tap()
        XCTAssertTrue(control("全身").waitForExistence(timeout: 5))
        sleep(1)
        capture("08-detail", app)
        control("全身").tap()
        XCTAssertTrue(control("细看").waitForExistence(timeout: 5))
        let undo = control("撤销")
        XCTAssertTrue(undo.isEnabled)
        undo.tap()
        sleep(1)
        XCTAssertFalse(control("穿这套").isEnabled)
        let settings = app.buttons["tab.settings"]
        if settings.exists && settings.isHittable { settings.tap() }
        sleep(1)
        let check = app.buttons["check-widgets"]
        if !check.isHittable { app.swipeUp() }
        if check.exists && check.isHittable { check.tap() }
        sleep(3)
        capture("09-checked", app)
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "已添加 1 个")).firstMatch.exists)
        let status = missingGroup ? "小组件最近联网" : "小组件最近读取数据"
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", status)).firstMatch.exists)
        let home = app.buttons["tab.home"]
        if home.exists && home.isHittable {
            home.tap()
            sleep(14)
            capture("10-home", app)
        }


        try addWidget(3)
        sleep(1)
        XCTAssertTrue(app.buttons["tab.chat"].isSelected)
        capture("11-miss-destination", app)
        try addWidget(6)
        sleep(2)
        XCTAssertTrue(app.buttons["tab.location"].isSelected)
        capture("12-map-destination", app)
        try addWidget(2)
        sleep(2)
        XCTAssertTrue(app.buttons["tab.settings"].isSelected)
        XCTAssertTrue(app.buttons["cover.choose"].isHittable)
        capture("14-anniversary-destination", app)
        for _ in 0..<4 {
            if check.isHittable { break }
            app.swipeUp()
        }
        if check.isHittable && check.isEnabled { check.tap() }
        sleep(3)
        capture("14-all", app)
        let all = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "已添加 4 个")).firstMatch
        XCTAssertTrue(all.waitForExistence(timeout: 6))
    }
}
