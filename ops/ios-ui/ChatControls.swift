import XCTest

final class ChatControls: XCTestCase {
    private func waitForDismissal(_ keyboard: XCUIElement) {
        let hidden = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: keyboard)
        XCTAssertEqual(XCTWaiter.wait(for: [hidden], timeout: 5), .completed)
    }
    func testComposerAndMissButton() {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        app.launchArguments = ["-heart-note-native-token", fixtureSession, "-heart-note-native-migration-v24", "YES"]
        app.launchEnvironment["TZ"] = "UTC"
        app.launch()
        app.activate()
        let miss = app.buttons["chat.miss"]
        XCTAssertTrue(miss.waitForExistence(timeout: 20))
        let dated = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", ":56")).firstMatch
        XCTAssertTrue(dated.waitForExistence(timeout: 12))
        let screenshot = XCTAttachment(screenshot: app.screenshot())
        screenshot.name = "chat-times"
        screenshot.lifetime = .keepAlways
        add(screenshot)
        let input = app.textViews["chat.draft"]
        input.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        input.typeText("12345\n67890")
        let done = app.buttons["chat.dismissKeyboard"]
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        done.tap()
        waitForDismissal(app.keyboards.firstMatch)
        XCTAssertFalse(done.exists)
        XCTAssertEqual(input.value as? String, "12345\n67890")
        input.tap()
        app.scrollViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.65)).tap()
        waitForDismissal(app.keyboards.firstMatch)
        XCTAssertFalse(done.exists)
        XCTAssertEqual(input.value as? String, "12345\n67890")
        input.tap()
        miss.tap()
        waitForDismissal(app.keyboards.firstMatch)
        XCTAssertEqual(input.value as? String, "12345\n67890")
        XCTAssertTrue(app.staticTexts["想你了"].waitForExistence(timeout: 12))
        app.buttons["tab.photos"].tap()
        XCTAssertTrue(app.buttons["私密相册"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.webViews.firstMatch.exists)
        app.buttons["tab.location"].tap()
        XCTAssertTrue(app.staticTexts["萱萱的位置"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["在地图中查看"].waitForExistence(timeout: 12), "Reading a peer location requires no local location permission")
        app.buttons["tab.home"].tap()
        let room = app.webViews.firstMatch.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "找对方")).firstMatch
        XCTAssertTrue(room.waitForExistence(timeout: 20), "Bundled scene must read its paired home through the native API")
        let house = XCTAttachment(screenshot: app.screenshot())
        house.name = "bundled-home"
        house.lifetime = .keepAlways
        add(house)
        app.buttons["tab.chat"].tap()
        XCTAssertEqual(input.value as? String, "12345\n67890")
        app.terminate()
        app.launch()
        XCTAssertTrue(input.waitForExistence(timeout: 12))
        XCTAssertEqual(input.value as? String, "12345\n67890")
    }
}
