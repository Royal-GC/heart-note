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

    func testWidgetGallery() throws {
        openApp()
        print("Opening SpringBoard")
        if app.state == .runningForeground { XCUIDevice.shared.press(.home) }
        sleep(2)
        let point = { (x: CGFloat, y: CGFloat) in
            self.spring.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
        }
        // Launch the widget gallery just like a user, with the app installed and opened.
        let icon = spring.icons["心上铃"]
        if icon.exists && icon.isHittable {
            icon.press(forDuration: 1.2)
            let editScreen = item("Edit Home Screen|编辑主屏幕")
            if editScreen.waitForExistence(timeout: 2) { editScreen.tap() }
        } else {
            point(0.50, 0.72).press(forDuration: 1.6)
        }
        sleep(1)
        capture("02-home", spring)
        let edit = item("Edit|编辑")
        if edit.exists { edit.tap() } else { point(0.105, 0.081).tap() }
        sleep(1)
        capture("03-edit", spring)
        let add = item("Add Widget(s)?|添加小组件|Add Widgets…|添加小组件…")
        if add.waitForExistence(timeout: 3) { add.tap() }
        sleep(2)
        capture("04-gallery", spring)
        let search = spring.searchFields.matching(NSPredicate(format: "label MATCHES[c] %@", "Search Widgets|搜索小组件")).firstMatch
        if search.exists, search.isHittable {
            search.tap()
            sleep(1)
            search.typeText("心上铃")
            sleep(2)
            let tutorial = spring.buttons["Continue"]
            if tutorial.exists && tutorial.isHittable { tutorial.tap(); sleep(1) }
            capture("04-search", spring)
        }
        let name = spring.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES %@ AND elementType != %d AND elementType != %d", "心上铃|心上铃小组件|HeartNote", XCUIElement.ElementType.searchField.rawValue, XCUIElement.ElementType.icon.rawValue)).firstMatch
        for _ in 0..<7 {
            if name.exists && name.isHittable { break }
            point(0.62,0.81).press(forDuration: 0.15, thenDragTo: point(0.62,0.21))
        }
        capture("05-list", spring)
        guard name.exists && name.isHittable else { return XCTFail("App missing in gallery list") }
        name.tap()
        sleep(2)
        capture("06-anniversary", spring)
        XCTAssertTrue(item("纪念日").exists)
        for n in 1...2 {
            point(0.80,0.56).press(forDuration: 0.1, thenDragTo: point(0.17,0.56))
            sleep(1)
            XCTAssertTrue(item(n == 1 ? "吃饭打卡" : "小家门牌").exists)
            capture("07-kind-\(n)", spring)
        }
        let insert = item(" *(Add Widget|添加小组件) *")
        guard insert.waitForExistence(timeout: 3) else { return XCTFail("No add button") }
        insert.tap()
        sleep(3)
        let done = item("Done|完成")
        if done.exists { done.tap() }
        sleep(3)
        capture("08-installed", spring)
        let widget = item("小家门牌")
        XCTAssertTrue(item(missingGroup ? "未开通数据共享" : "3 张新便签").waitForExistence(timeout: 6))
        guard widget.exists && widget.isHittable else { return XCTFail("Door widget is missing") }
        widget.tap()
        guard app.wait(for: .runningForeground, timeout: 10) else { return XCTFail("Widget did not launch the app") }
        XCTAssertTrue(app.buttons["衣橱"].waitForExistence(timeout: 35))
        sleep(2)
        capture("08-doorway", app)
        XCTAssertTrue(app.buttons["tab.home"].isSelected)
        let scene = app.webViews.firstMatch.frame
        XCTAssertEqual(scene.minX, 0, accuracy: 0.5)
        XCTAssertEqual(scene.minY, 0, accuracy: 0.5)
        XCTAssertEqual(scene.width, app.frame.width, accuracy: 0.5)
        let settings = app.buttons["tab.settings"]
        if settings.exists && settings.isHittable { settings.tap() }
        sleep(1)
        let check = app.buttons["check-widgets"]
        if check.exists && check.isHittable { check.tap() }
        sleep(3)
        capture("09-checked", app)
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "已添加 1 个")).firstMatch.exists)
        let status = missingGroup ? "当前主应用没有共享数据权限" : "小组件最近读取数据"
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", status)).firstMatch.exists)
        let home = app.buttons["tab.home"]
        if home.exists && home.isHittable {
            home.tap()
            sleep(14)
            capture("10-home", app)
        }
    }
}
