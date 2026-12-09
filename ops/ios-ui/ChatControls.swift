import XCTest

final class ChatControls: XCTestCase {
    private let quickActions = [("chat.quick.ask", "在干嘛"), ("chat.quick.work", "工作中"), ("chat.quick.goodnight", "晚安啦")]

    private func waitForDismissal(_ keyboard: XCUIElement, in app: XCUIApplication, after action: String,
                                  file: StaticString = #filePath, line: UInt = #line) {
        let hidden = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: keyboard)
        let result = XCTWaiter.wait(for: [hidden], timeout: 5)
        if result != .completed { attachKeyboardSurface(app, name: "dismiss-\(action)") }
        XCTAssertEqual(result, .completed, "The keyboard must dismiss after \(action)", file: file, line: line)
    }

    private func attachKeyboardSurface(_ app: XCUIApplication, name: String) {
        let screenshot = XCTAttachment(screenshot: app.screenshot())
        screenshot.name = "keyboard-bottom-\(name)"
        screenshot.lifetime = .keepAlways
        add(screenshot)
    }
    /// Count dark strokes inside the actual rendered icon area, excluding the text and surrounding border.
    private func assertInk(_ element: XCUIElement, area: CGRect, name: String, file: StaticString = #filePath, line: UInt = #line) throws {
        let image = try XCTUnwrap(element.screenshot().image.cgImage, file: file, line: line)
        let crop = CGRect(x: area.minX * CGFloat(image.width), y: area.minY * CGFloat(image.height),
                          width: area.width * CGFloat(image.width), height: area.height * CGFloat(image.height)).integral
        let glyph = try XCTUnwrap(image.cropping(to: crop), file: file, line: line)
        var rgba = [UInt8](repeating: 0, count: 32 * 32 * 4)
        rgba.withUnsafeMutableBytes { bytes in
            let context = CGContext(data: bytes.baseAddress, width: 32, height: 32, bitsPerComponent: 8, bytesPerRow: 32 * 4,
                                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            context.draw(glyph, in: CGRect(x: 0, y: 0, width: 32, height: 32))
        }
        let count = stride(from: 0, to: rgba.count, by: 4).filter { rgba[$0] < 185 && rgba[$0 + 1] < 140 && rgba[$0 + 2] < 170 && rgba[$0 + 3] > 180 }.count
        XCTAssertGreaterThan(count, 12, "\(name) must visibly draw its strokes", file: file, line: line)
    }

    func testComposerKeyboardAndQuickActionIcons() throws {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        continueAfterFailure = false
        app.launchEnvironment["HEARTNOTE_TEST_SESSION"] = fixtureSession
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
        for name in ["chat", "photos", "home", "location", "settings"] {
            try assertInk(app.buttons["tab." + name], area: CGRect(x: 0.25, y: 0.09, width: 0.50, height: 0.48), name: name)
        }
        for name in ["发送照片", "录制语音"] {
            try assertInk(app.buttons[name], area: CGRect(x: 0.21, y: 0.21, width: 0.58, height: 0.58), name: name)
        }
        let iconArea = CGRect(x: 0.31, y: 0.10, width: 0.38, height: 0.40)
        try assertInk(miss, area: iconArea, name: "想你了")
        for (identifier, title) in quickActions {
            let button = app.buttons[identifier]
            XCTAssertEqual(button.label, title)
            try assertInk(button, area: iconArea, name: title)
        }
        let input = app.textViews["chat.draft"]
        let conversation = app.scrollViews.firstMatch
        let keyboard = app.keyboards.firstMatch
        func assertKeyboardAtLatest() {
            XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
            let bottomVisible = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
                dated.exists && dated.isHittable && dated.frame.maxY <= input.frame.minY
            }, object: input)
            let result = XCTWaiter.wait(for: [bottomVisible], timeout: 5)
            if result != .completed { attachKeyboardSurface(app, name: "latest") }
            XCTAssertEqual(result, .completed, "The most recent timestamp must be visible above the input")
        }
        input.tap()
        assertKeyboardAtLatest()
        let done = app.buttons["chat.dismissKeyboard"]
        XCTAssertFalse(done.exists)
        input.typeText("12345\n67890")
        conversation.swipeDown()
        XCTAssertFalse(dated.isHittable)
        XCTAssertTrue(keyboard.exists)
        conversation.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.65)).tap()
        waitForDismissal(keyboard, in: app, after: "first-blank-tap")
        XCTAssertFalse(done.exists)
        XCTAssertEqual(input.value as? String, "12345\n67890")
        XCTAssertFalse(dated.isHittable, "Dismissing the keyboard should preserve the history position")
        input.tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        XCTAssertFalse(dated.isHittable, "Reopening the keyboard should preserve the history position")
        conversation.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.65)).tap()
        waitForDismissal(keyboard, in: app, after: "second-blank-tap")
        XCTAssertFalse(dated.isHittable)
    }

    func testReturningFromBackgroundRestoresNavigationAndDraft() {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        continueAfterFailure = false
        app.launchEnvironment["HEARTNOTE_TEST_SESSION"] = fixtureSession
        app.launch()
        let tab = app.buttons["tab.chat"]
        XCTAssertTrue(tab.waitForExistence(timeout: 20))
        let input = app.textViews["chat.draft"]
        let keyboard = app.keyboards.firstMatch
        let draft = "draft survives switching apps"
        let restingBottom = tab.frame.maxY

        input.tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        if let existing = input.value as? String, !existing.isEmpty {
            input.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: existing.count))
        }
        input.typeText(draft)
        XCTAssertLessThan(tab.frame.maxY, restingBottom - 80)

        for _ in 0..<3 {
            XCUIDevice.shared.press(.home)
            app.activate()
            waitForDismissal(keyboard, in: app, after: "background")
            let docked = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
                tab.isHittable && abs(tab.frame.maxY - restingBottom) <= 2
            }, object: tab)
            let result = XCTWaiter.wait(for: [docked], timeout: 5)
            if result != .completed { attachKeyboardSurface(app, name: "background-gap") }
            XCTAssertEqual(result, .completed)
            XCTAssertEqual(input.value as? String, draft)
            input.tap()
            XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        }
    }

    func testSwitchingVoiceAndKeyboardKeepsNavigationVisible() {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        app.launchEnvironment["HEARTNOTE_TEST_SESSION"] = fixtureSession
        app.launch()
        let voice = app.buttons["录制语音"]
        XCTAssertTrue(voice.waitForExistence(timeout: 20))
        voice.tap()
        XCTAssertTrue(app.buttons["按住说话"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["结束录音"].exists)
        app.buttons["切换到键盘"].tap()
        XCTAssertTrue(app.textViews["chat.draft"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        for tab in ["chat", "photos", "home", "location", "settings"] {
            XCTAssertTrue(app.buttons["tab." + tab].isHittable, "Tab \(tab) stays available above the keyboard")
        }
        app.buttons["tab.photos"].tap()
        XCTAssertTrue(app.buttons["tab.photos"].isSelected)
    }

    func testQuickActionsSendAndPreserveDraft() throws {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        continueAfterFailure = false
        app.launchEnvironment["HEARTNOTE_TEST_SESSION"] = fixtureSession
        app.launch()
        let miss = app.buttons["chat.miss"]
        XCTAssertTrue(miss.waitForExistence(timeout: 20))
        let input = app.textViews["chat.draft"]
        let keyboard = app.keyboards.firstMatch
        let conversation = app.scrollViews.firstMatch
        let draft = "12345\n67890"
        input.tap()
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5))
        if let existing = input.value as? String, !existing.isEmpty {
            input.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: existing.count))
        }
        input.typeText(draft)
        XCTAssertEqual(input.value as? String, draft)
        if !miss.isHittable { attachKeyboardSurface(app, name: "miss-unhittable") }
        XCTAssertTrue(miss.isHittable)
        miss.tap()
        let sent = conversation.staticTexts["想你了"].waitForExistence(timeout: 12)
        if !sent { attachKeyboardSurface(app, name: "miss-not-sent") }
        XCTAssertTrue(sent, "Tapping the shortcut with the keyboard visible must send a message")
        waitForDismissal(keyboard, in: app, after: "miss")
        XCTAssertEqual(input.value as? String, draft)
        for (identifier, title) in quickActions {
            app.buttons[identifier].tap()
            XCTAssertTrue(conversation.staticTexts[title].waitForExistence(timeout: 8))
            XCTAssertEqual(input.value as? String, draft)
        }
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "HEARTNOTE_TEST_SESSION")
        app.launch()
        XCTAssertTrue(input.waitForExistence(timeout: 12))
        XCTAssertEqual(input.value as? String, draft)
    }

    func testMealHistoryAndPairedScreens() throws {
        let app = XCUIApplication(bundleIdentifier: "fun.royalgc.heartnote")
        continueAfterFailure = false
        app.launchEnvironment["HEARTNOTE_TEST_SESSION"] = fixtureSession
        app.launchEnvironment["TZ"] = "UTC"
        app.launch()
        app.activate()
        XCTAssertTrue(app.buttons["tab.photos"].waitForExistence(timeout: 20))
        app.buttons["tab.photos"].tap()
        XCTAssertTrue(app.buttons["私密相册"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.webViews.firstMatch.exists)
        let previous = app.buttons["meal.previous"]
        let next = app.buttons["meal.next"]
        let date = app.staticTexts["meal.date"]
        let returnToToday = app.buttons["meal.today"]
        let addLunch = app.buttons["添加超超 · 午餐打卡"]
        let ownPhoto = app.buttons["超超 · 早餐照片"]
        let peerDinner = app.buttons["萱萱 · 晚餐照片"]
        XCTAssertTrue(addLunch.waitForExistence(timeout: 8))
        XCTAssertTrue(ownPhoto.isHittable)
        XCTAssertTrue(peerDinner.isHittable, "Today's partner check-in is visible without scrolling")
        ownPhoto.press(forDuration: 0.8)
        XCTAssertTrue(app.buttons["重新拍照"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["从相册选照片"].exists)
        app.buttons["删除打卡"].tap()
        let delete = app.alerts["删除这条打卡？"]
        XCTAssertTrue(delete.waitForExistence(timeout: 5))
        delete.buttons["取消"].tap()
        XCTAssertFalse(next.isEnabled)
        let today = date.label
        let start = ownPhoto.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.55))
        let finish = app.coordinate(withNormalizedOffset: CGVector(dx: 0.91, dy: 0))
            .withOffset(CGVector(dx: 0, dy: ownPhoto.frame.midY - app.frame.minY))
        start.press(forDuration: 0.03, thenDragTo: finish)
        let turned = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", today), object: date)
        XCTAssertEqual(XCTWaiter.wait(for: [turned], timeout: 5), .completed)
        XCTAssertFalse(app.buttons["关闭"].exists, "A swipe starting on the image must not open its preview")
        let yesterday = date.label
        XCTAssertNotEqual(today, yesterday)
        XCTAssertFalse(addLunch.exists)
        XCTAssertTrue(ownPhoto.waitForExistence(timeout: 8))
        XCTAssertFalse(peerDinner.exists)
        XCTAssertTrue(app.staticTexts.matching(identifier: "晚餐").firstMatch.isHittable)
        let photo = app.buttons["萱萱 · 午餐照片"]
        XCTAssertTrue(photo.waitForExistence(timeout: 8))
        // Wait for actual bytes. Opening the preview also verifies the authenticated photo URL.
        let preview = app.buttons["关闭"]
        for _ in 0..<3 {
            photo.tap()
            if preview.waitForExistence(timeout: 3) { break }
        }
        XCTAssertTrue(preview.exists)
        XCTAssertTrue(app.buttons["存到系统相册"].isHittable)
        preview.tap()
        let meals = XCTAttachment(screenshot: app.screenshot())
        meals.name = "meal-history"
        meals.lifetime = .keepAlways
        add(meals)
        if previous.isEnabled {
            previous.tap()
            XCTAssertNotEqual(yesterday, date.label)
            XCTAssertFalse(photo.exists)
            XCTAssertFalse(addLunch.exists)
            next.tap()
            XCTAssertTrue(photo.waitForExistence(timeout: 8))
            XCTAssertEqual(date.label, yesterday)
        }
        XCTAssertFalse(app.datePickers.firstMatch.exists)
        XCTAssertTrue(returnToToday.isHittable)
        returnToToday.tap()
        XCTAssertTrue(addLunch.waitForExistence(timeout: 8))
        XCTAssertTrue(peerDinner.isHittable)
        XCTAssertEqual(date.label, today)
        XCTAssertFalse(next.isEnabled)
        XCTAssertFalse(returnToToday.exists)
        app.buttons["私密相册"].tap()
        app.buttons["吃饭打卡"].tap()
        XCTAssertTrue(peerDinner.waitForExistence(timeout: 8))
        app.buttons["tab.location"].tap()
        XCTAssertTrue(app.staticTexts["萱萱的位置"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["在地图中查看"].waitForExistence(timeout: 12), "Reading a peer location requires no local location permission")
        let uploadTime = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "更新于 ")).firstMatch
        XCTAssertTrue(uploadTime.exists)
        let lastUpload = uploadTime.label
        app.buttons["location.refresh"].tap()
        XCTAssertTrue(app.staticTexts["已刷新，暂无新位置。"].waitForExistence(timeout: 8))
        XCTAssertEqual(uploadTime.label, lastUpload)
        app.buttons["tab.home"].tap()
        let room = app.webViews.firstMatch.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "找对方")).firstMatch
        XCTAssertTrue(room.waitForExistence(timeout: 20), "Bundled scene must read its paired home through the native API")
        let house = XCTAttachment(screenshot: app.screenshot())
        house.name = "bundled-home"
        house.lifetime = .keepAlways
        add(house)
    }
}
