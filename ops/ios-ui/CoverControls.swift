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
        // PhotosUI may still be launching after the sheet is presented.
        // Wait for a real thumbnail instead of tapping the loading spinner.
        let grid = app.images.matching(identifier: "PXGGridLayout-Info")
        let tile = grid.element(boundBy: index)
        guard tile.waitForExistence(timeout: 80) else {
            capture("picker-timeout-\(index)")
            return XCTFail("PhotosUI did not present the test image")
        }
        capture("picker-\(index)")
        guard tile.isHittable else { return XCTFail("Test thumbnail not tappable") }
        tile.tap()
        let closed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: tile)
        XCTAssertEqual(XCTWaiter.wait(for: [closed], timeout: 15), .completed)
        let saved = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "合照已保存")).firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 15))
        capture("chosen-\(index)")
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
