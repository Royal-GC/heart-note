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
        exerciseKeyboard(last: text("明天一起出发"))
        exerciseAlbum()
    }

    private func exerciseKeyboard(last: XCUIElement) {
        let editor = app.textViews["chat.draft"]
        let keyboard = app.keyboards.firstMatch
        let latest = app.buttons["chat.latest"]
        func checkTail(_ name: String) {
            usleep(600000)
            capture(name)
            XCTAssertTrue(last.isHittable)
            XCTAssertLessThanOrEqual(last.frame.maxY, editor.frame.minY + 1)
            XCTAssertLessThan(editor.frame.minY - last.frame.maxY, 95)
            XCTAssertFalse(latest.exists)
        }
        guard editor.waitForExistence(timeout: 8) else { return XCTFail("Missing native composer") }
        editor.tap()
        guard keyboard.waitForExistence(timeout: 8) else {
            capture("keyboard-missing")
            return XCTFail("Software keyboard not present")
        }
        checkTail("keyboard-open")
        let oneLine = editor.frame.height
        let threeLines = "first\nsecond\nthird"
        let typed = NSPredicate { object, _ in
            guard let input = object as? XCUIElement, let entered = input.value as? String else { return false }
            return entered.lowercased() == threeLines && input.frame.height > oneLine + 10
        }
        editor.typeText(threeLines)
        // Simulator delivery of the remaining key events can lag typeText.
        // Check both the actual text and the layout before taking a screenshot.
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: typed, object: editor)], timeout: 18), .completed)
        checkTail("keyboard-multiline")
        XCTAssertGreaterThan(editor.frame.height, oneLine + 10)
        let list = app.scrollViews.firstMatch
        list.swipeDown()
        if !latest.waitForExistence(timeout: 2) { list.swipeDown() }
        guard latest.waitForExistence(timeout: 10) else {
            capture("keyboard-history-missing")
            return XCTFail("History was not scrollable with keyboard visible")
        }
        XCTAssertTrue(keyboard.exists)
        XCTAssertLessThan(latest.frame.midX, app.frame.midX)
        capture("keyboard-history")
        list.coordinate(withNormalizedOffset: CGVector(dx: 0.50, dy: 0.42)).tap()
        let closed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: keyboard)
        XCTAssertEqual(XCTWaiter.wait(for: [closed], timeout: 6), .completed)
        editor.tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        XCTAssertTrue(latest.waitForExistence(timeout: 6))
        capture("keyboard-history-restored")
        latest.tap()
        checkTail("keyboard-latest")
        XCTAssertTrue(keyboard.exists)
        app.buttons["录制语音"].tap()
        app.buttons["切换到键盘"].tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 6))
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: typed, object: editor)], timeout: 10), .completed)
        checkTail("keyboard-after-voice")
        for (id, label) in [("chat.miss", "想你了"), ("chat.quick.ask", "在干嘛"),
                            ("chat.quick.work", "工作中"), ("chat.quick.goodnight", "晚安啦")] {
            let action = app.buttons[id]
            action.tap()
            let sent = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", "已送出" + label), object: action)
            XCTAssertEqual(XCTWaiter.wait(for: [sent], timeout: 5), .completed)
            XCTAssertTrue(keyboard.exists)
            XCTAssertTrue(typed.evaluate(with: editor))
        }
        capture("keyboard-shortcuts")
    }

    private func exerciseAlbum() {
        app.buttons["tab.photos"].tap()
        app.buttons["私密相册"].tap()
        let add = app.buttons["vault.add"]
        guard add.waitForExistence(timeout: 10) else { return XCTFail("Missing private album") }
        add.tap()
        let grid = app.images.matching(identifier: "PXGGridLayout-Info")
        guard grid.element(boundBy: 1).waitForExistence(timeout: 80) else {
            capture("vault-picker-missing")
            return XCTFail("Missing PhotosUI thumbnails")
        }
        // iOS 26 exposes the photo's accessibility image under a separate
        // selection overlay. Hit the center of the actual grid tile in the sheet.
        for index in 0...1 {
            let tile = grid.element(boundBy: index).frame
            guard !tile.isEmpty, app.frame.contains(tile) else {
                capture("vault-picker-invisible")
                return XCTFail("Missing visible photo cell")
            }
            app.coordinate(withNormalizedOffset: .zero)
                .withOffset(CGVector(dx: tile.midX - app.frame.minX, dy: tile.midY - app.frame.minY)).tap()
        }
        capture("vault-picker")
        // PhotosUI keeps the presenting screen in the accessibility tree, so a
        // prefix search for 添加 can resolve to the obscured vault.add button.
        let finish = app.buttons.matching(identifier: "Add").firstMatch
        guard finish.waitForExistence(timeout: 8), finish.isEnabled, !finish.frame.isEmpty else {
            return XCTFail("Missing PhotosUI confirmation")
        }
        for index in 0...1 { XCTAssertTrue(grid.element(boundBy: index).isSelected) }
        if finish.isHittable { finish.tap() }
        else {
            let center = CGVector(dx: finish.frame.midX - app.frame.minX, dy: finish.frame.midY - app.frame.minY)
            app.coordinate(withNormalizedOffset: .zero).withOffset(center).tap()
        }
        let retry = app.buttons["备份本机照片"]
        let partial = app.staticTexts.matching(NSPredicate(format: "label CONTAINS '已上传 1 张' AND label CONTAINS '1 张仅存本机'")).firstMatch
        guard partial.waitForExistence(timeout: 30), retry.waitForExistence(timeout: 8), retry.isHittable else {
            capture("vault-partial-missing")
            return XCTFail("No partial upload state")
        }
        capture("vault-partial")
        retry.tap()
        let saved = app.staticTexts.matching(NSPredicate(format: "label == '超超上传'"))
        XCTAssertTrue(saved.element(boundBy: 1).waitForExistence(timeout: 25))
        XCTAssertEqual(saved.count, 2)
        XCTAssertFalse(retry.exists)
        capture("vault-complete")
    }
}
