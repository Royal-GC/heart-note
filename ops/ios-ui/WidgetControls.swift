import XCTest

@MainActor
final class WidgetControls: XCTestCase {
    private let missingGroup = false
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
        let button = app.buttons["check-widgets"]
        if button.waitForExistence(timeout: 5), button.isHittable { button.tap() }
        sleep(2)
        capture("01-settings", app)
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "安装包内有小组件扩展")).firstMatch.exists)
    }

    /// The app icon and existing widgets share a label on SpringBoard.
    /// Pick the small app icon to edit, and the actual result cell in the gallery.
    private func addWidget(_ index: Int) throws {
        let first = index == 2
        let kind = ["纪念日", "吃饭打卡", "小家门牌"][index]
        let label = index == 1 ? "11-meals" : "13-anniversary"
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
        for _ in 0..<7 {
            if name.exists && name.isHittable { break }
            point(0.62,0.81).press(forDuration: 0.15, thenDragTo: point(0.62,0.21))
        }
        if first { capture("05-list", spring) }
        guard name.exists && name.isHittable else { return XCTFail("App missing in gallery list") }
        name.tap()
        sleep(2)
        if first { capture("06-anniversary", spring) }
        XCTAssertTrue(item("纪念日").exists)
        for n in 0..<index {
            point(0.80,0.56).press(forDuration: 0.1, thenDragTo: point(0.17,0.56))
            sleep(1)
            XCTAssertTrue(item(n == 0 ? "吃饭打卡" : "小家门牌").exists)
            if first { capture("07-kind-\(n + 1)", spring) }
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
        if index == 0 { XCTAssertTrue(item("第 .* 天").waitForExistence(timeout: 6)) }
        if index == 1 { XCTAssertTrue(item("对方").waitForExistence(timeout: 6)) }
        if first {
            XCTAssertTrue(item(missingGroup ? "轻点连接小组件" : "3 张新便签").waitForExistence(timeout: 6))
        }
        guard widget.waitForExistence(timeout: 5), widget.isHittable else {
            XCTFail("Missing installed widget " + kind); return
        }
        widget.tap()
        guard app.wait(for: .runningForeground, timeout: 10) else {
            XCTFail("Widget did not launch the app"); return
        }
    }

    func testWidgetGallery() throws {
        openApp()
        try addWidget(2)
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


        try addWidget(1)
        XCTAssertTrue(app.staticTexts["meal.date"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.buttons["tab.photos"].isSelected)
        sleep(1)
        capture("12-meals-destination", app)

        try addWidget(0)
        XCTAssertTrue(app.buttons["check-widgets"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.buttons["tab.settings"].isSelected)
        sleep(2)
        if check.isHittable && check.isEnabled { check.tap() }
        sleep(3)
        capture("14-anniversary-destination", app)
        let all = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "已添加 3 个")).firstMatch
        XCTAssertTrue(all.waitForExistence(timeout: 6))
        if missingGroup {
            let simulated = try Data(contentsOf: URL(string: "http://127.0.0.1:18317/offline")!)
            XCTAssertFalse(simulated.isEmpty)
            if check.isHittable && check.isEnabled { check.tap() }
            sleep(2)
            XCUIDevice.shared.press(.home)
            let cached = item("上次同步").waitForExistence(timeout: 12)
            capture("15-cached", spring)
            XCTAssertTrue(cached)
            XCTAssertTrue(item("3 张新便签").exists)
            item("纪念日").tap()
            let unlink = app.buttons["解除"].firstMatch
            guard unlink.waitForExistence(timeout: 10) && unlink.isHittable else { return XCTFail("missing revoke button") }
            unlink.tap()
            let approve = app.buttons["解除连接"]
            guard approve.waitForExistence(timeout: 5) else { return XCTFail("missing revoke dialog") }
            approve.tap()
            sleep(3)
            capture("16-removed", app)
            XCUIDevice.shared.press(.home)
            let unlinked = item("轻点连接小组件").waitForExistence(timeout: 15)
            capture("17-revoked", spring)
            XCTAssertTrue(unlinked)
            XCTAssertFalse(item("3 张新便签").exists)
        }
    }
}
