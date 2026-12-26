import XCTest

/// TEMPORARY: photographs the new screens in CI. Removed before review.
@MainActor
final class WalkTests: XCTestCase {
    private let app = XCUIApplication()
    private var theme = "dark"

    private func launch(_ theme: String, console: Bool) throws {
        continueAfterFailure = false
        self.theme = theme
        app.launchEnvironment["LIVEPEER_UI_TEST_SESSION"] = try Instance.signIn()
        if console { app.launchEnvironment["LIVEPEER_WALK"] = "1" }
        app.launchArguments = ["-theme", theme, "-ConsoleSkipsFaceID", "YES"]
        app.launch()
    }
    private func shot(_ name: String) {
        Thread.sleep(forTimeInterval: 2)
        try? FileManager.default.createDirectory(atPath: "/tmp/shots", withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/ios-\(name)-\(theme).png"))
    }
    private func has(_ q: XCUIElementQuery, _ text: String) -> XCUIElement { q.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch }
    private func see(_ e: XCUIElement) { if !e.waitForExistence(timeout: 90) { shot("missed"); XCTFail("Not there: \(e)") } }
    private func tap(_ e: XCUIElement) { see(e); e.tap() }
    private func reach(_ e: XCUIElement) { for _ in 0..<4 where !(e.exists && e.isHittable) { app.swipeUp() } }

    private func chat(_ theme: String) throws {
        try launch(theme, console: false)
        let prompt = app.textFields["Describe what you want to make"]
        tap(prompt)
        prompt.typeText("Write three lines for a rainy chase")
        app.buttons["Send"].firstMatch.tap()
        let flag = app.buttons["Report this reply"].firstMatch
        see(flag); shot("chat-reply-flag")
        flag.tap()
        see(has(app.staticTexts, "the message it answers"))
        app.buttons["Hateful or harassing"].tap()
        shot("reply-report")
        app.buttons["Send report"].tap()
        see(has(app.staticTexts, "Thanks.")); shot("reply-report-sent")
    }
    func testChatDark() throws { try chat("dark") }
    func testChatLight() throws { try chat("light") }

    private func console(_ theme: String, last: Bool) throws {
        try launch(theme, console: true)
        tap(app.buttons["Reports"].firstMatch)
        see(has(app.buttons, "It insulted my crew")); shot("console-reports-all")
        has(app.buttons, "It insulted my crew").tap()
        see(app.staticTexts["The reply"]); shot("console-reply")
        let close = app.buttons["Close the report"].firstMatch
        reach(close); close.tap()
        see(app.staticTexts["Close this report?"]); shot("console-reply-close")
        if last {
            app.buttons.matching(identifier: "Close the report").allElementsBoundByIndex.last { $0.isHittable }!.tap()
            see(app.staticTexts["Closed"]); shot("console-reply-closed")
        } else {
            app.buttons["Close"].firstMatch.tap()
        }
        app.navigationBars.buttons.firstMatch.tap()
        tap(has(app.buttons, "Picture"))
        let show = app.buttons["Show the picture"]
        see(show); shot("console-result")
        show.tap()
        see(has(app.images, "The reported picture")); shot("console-result-shown")
        let gone = app.buttons["Delete it"].firstMatch
        reach(gone); gone.tap()
        see(app.staticTexts["Delete this picture?"]); shot("console-result-delete")
        if last {
            app.buttons.matching(identifier: "Delete it").allElementsBoundByIndex.last { $0.isHittable }!.tap()
            see(app.staticTexts["Deleted"]); shot("console-result-deleted")
        }
    }
    func testConsoleA() throws { try console("light", last: false) }
    func testConsoleB() throws { try console("dark", last: true) }
}
