import XCTest

@MainActor
final class CoverControls: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
    private let spring = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func capture(_ name: String) {
        print("Captured " + name)
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = name + "-tree"
        tree.lifetime = .keepAlways
        add(tree)
    }

    private func choose(_ index: Int) {
        let choose = app.buttons["cover.choose"]
        XCTAssertTrue(choose.waitForExistence(timeout: 10))
        choose.tap()
        sleep(3)
        capture("picker-\(index)")
        // PhotosUI can be out of process. The first-use privacy banner ends
        // just above the first row on iPhone 16 Pro, the second visit can omit it.
        let candidates = app.collectionViews.cells.allElementsBoundByIndex.filter {
            $0.isHittable && $0.frame.width > 65 && $0.frame.height > 65 && $0.frame.width < 220
        }
        if candidates.count > index {
            candidates[index].tap()
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.16 + 0.33 * Double(index), dy: 0.47)).tap()
        }
        sleep(3)
        capture("chosen-\(index)")
        let saved = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "合照已保存")).firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["cover.remove"].waitForExistence(timeout: 5))
    }

    func testAnniversaryPhoto() {
        if app.state != .runningForeground { app.activate() }
        let alert = spring.alerts.buttons.firstMatch
        if alert.waitForExistence(timeout: 4) { alert.tap() }
        let settings = app.buttons["tab.settings"]
        XCTAssertTrue(settings.waitForExistence(timeout: 12))
        settings.tap()
        sleep(1)
        capture("start")
        choose(0)
        guard app.buttons["cover.remove"].exists else { return }
        choose(1)
        app.buttons["tab.chat"].tap()
        settings.tap()
        XCTAssertTrue(app.buttons["cover.remove"].waitForExistence(timeout: 5))
        app.buttons["cover.remove"].tap()
        app.buttons["移除合照"].tap()
        let removed = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "已移除两个人的合照")).firstMatch
        XCTAssertTrue(removed.waitForExistence(timeout: 6))
        XCTAssertFalse(app.buttons["cover.remove"].exists)
        capture("removed")
        app.swipeUp()
        sleep(1)
        capture("settings-bottom")
        XCTAssertTrue(app.staticTexts["settings.version"].isHittable)
        XCTAssertFalse(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "备用方案")).firstMatch.exists)
    }
}
