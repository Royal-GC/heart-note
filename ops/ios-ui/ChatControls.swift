import XCTest

final class ChatControls: XCTestCase {
    private func waitForDismissal(_ keyboard: XCUIElement) {
        let hidden = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: keyboard)
        XCTAssertEqual(XCTWaiter.wait(for: [hidden], timeout: 5), .completed)
    }
    func testComposerAndMissButton() {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        app.launchArguments = ["-heart-note-native-token", fixtureSession, "-heart-note-native-migration-v24", "YES"]
        app.launch()
        let miss = app.buttons["chat.miss"]
        XCTAssertTrue(miss.waitForExistence(timeout: 20))
        let input = app.textFields.firstMatch
        input.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        input.typeText("12345")
        let done = app.buttons["chat.dismissKeyboard"]
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        done.tap()
        waitForDismissal(app.keyboards.firstMatch)
        XCTAssertFalse(done.exists)
        XCTAssertEqual(input.value as? String, "12345")
        input.tap()
        app.scrollViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.65)).tap()
        waitForDismissal(app.keyboards.firstMatch)
        XCTAssertFalse(done.exists)
        XCTAssertEqual(input.value as? String, "12345")
        miss.tap()
        XCTAssertEqual(input.value as? String, "12345")
        XCTAssertTrue(app.staticTexts["想你了"].waitForExistence(timeout: 12))
    }
}
