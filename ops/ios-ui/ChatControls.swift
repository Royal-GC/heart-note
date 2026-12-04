import XCTest

final class ChatControls: XCTestCase {
    func testComposerAndMissButton() {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        app.launchArguments = ["-heart-note-native-token", fixtureSession, "-heart-note-native-migration-v24", "YES"]
        app.launch()
        let miss = app.buttons["chat.miss"]
        XCTAssertTrue(miss.waitForExistence(timeout: 20))
        let input = app.textFields.first
        input.tap()
        input.typeText("draft")
        let done = app.buttons["chat.dismissKeyboard"]
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        done.tap()
        XCTAssertFalse(done.exists)
        XCTAssertEqual(input.value as? String, "draft")
        input.tap()
        app.scrollViews.first.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.65)).tap()
        XCTAssertFalse(done.exists)
        XCTAssertEqual(input.value as? String, "draft")
        miss.tap()
        XCTAssertTrue(app.staticTexts["想你了"].first.waitForExistence(timeout: 12))
    }
}
