import XCTest

/// The local fixture has one short message on each side, a multi-line message
/// and a quote. Only the simulator copy slows down the effect for screenshots.
@MainActor
final class RecallControls: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = name + "-tree"
        tree.lifetime = .keepAlways
        add(tree)
    }

    func testRetractionOrigins() throws {
        let spring = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if app.state != .runningForeground { app.activate() }
        if spring.alerts.buttons.firstMatch.waitForExistence(timeout: 2) { spring.alerts.buttons.firstMatch.tap() }
        XCTAssertTrue(app.buttons["tab.chat"].waitForExistence(timeout: 10))
        app.buttons["tab.chat"].tap()
        func text(_ label: String) -> XCUIElement {
            app.descendants(matching: .any)
                .matching(NSPredicate(format: "label == %@ OR value == %@", label, label)).firstMatch
        }
        sleep(2)
        capture("recall-original")
        let mine = text("好呀"), peer = text("收到啦")
        guard mine.waitForExistence(timeout: 8), peer.exists else {
            capture("recall-missing")
            return XCTFail("Fixture messages were missing")
        }
        mine.press(forDuration: 0.85)
        let remove = app.buttons["撤回"].firstMatch
        guard remove.waitForExistence(timeout: 3) else {
            capture("recall-menu")
            return XCTFail("Missing message menu")
        }
        remove.tap()
        sleep(1)
        guard remove.waitForExistence(timeout: 3) else {
            capture("recall-dialog")
            return XCTFail("Missing confirmation")
        }
        remove.tap()
        usleep(530000)
        capture("recall-mine")
        XCTAssertFalse(mine.exists)
        XCTAssertTrue(peer.exists)
        sleep(5)
        capture("recall-before-peer")
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:18317/heart-note/api/test-peer")!).resume()
        let hidden = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: peer)
        XCTAssertEqual(XCTWaiter.wait(for: [hidden], timeout: 10), .completed)
        capture("recall-peer")
        sleep(5)
        capture("recall-final")
        XCTAssertTrue(text("明天一起出发").exists)
    }
}
