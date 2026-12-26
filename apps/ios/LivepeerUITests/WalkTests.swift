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
        see(flag); shot("chat-reply-actions")
        app.buttons["Copy this reply"].firstMatch.tap(); see(app.buttons["Copied"].firstMatch)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/ios-chat-reply-copied-\(theme).png"))
        tap(app.buttons["Share this reply"].firstMatch)
        Thread.sleep(forTimeInterval: 6); shot("chat-reply-share")
    }
    func testChatDark() throws { try chat("dark") }
    func testChatLight() throws { try chat("light") }

}
