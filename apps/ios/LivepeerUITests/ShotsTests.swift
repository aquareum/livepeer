import XCTest

@MainActor
final class ShotsTests: XCTestCase {
    private let app = XCUIApplication()
    private func shot(_ name: String) {
        Thread.sleep(forTimeInterval: 2)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(filePath: "/tmp/ws-ios-\(name).png"))
    }
    private func labelled(_ format: String, _ text: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: format, text)).firstMatch }
    private func wait(_ element: XCUIElement) { _ = element.waitForExistence(timeout: 60) }

    func testPictures() throws {
        app.launchEnvironment["LIVEPEER_UI_TEST_SESSION"] = try Instance.signIn()
        app.launchArguments += ["-theme", "dark"]
        app.launch()
        let account = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND NOT label BEGINSWITH %@", "Account, ", "Account, signed in")).firstMatch
        wait(account); account.tap()
        let workspace = labelled("label BEGINSWITH %@", "Northlight Studio, workspace")
        wait(workspace); shot("1-own"); workspace.tap()
        let inside = labelled("label CONTAINS %@", "working in Northlight Studio")
        wait(inside); inside.tap(); wait(workspace); shot("2-tray"); app.buttons["Close"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 2)
        app.buttons["Library"].firstMatch.tap()
        let own = labelled("label CONTAINS[c] %@", ", video")
        wait(own); shot("3-private"); own.tap(); wait(app.buttons["Share"]); shot("4-share")
        app.buttons["Share"].firstMatch.tap(); wait(app.buttons["Stop sharing"]); app.buttons["Stop sharing"].firstMatch.tap(); wait(app.buttons["Share"])
        app.buttons["Close"].firstMatch.tap(); Thread.sleep(forTimeInterval: 2)
        app.segmentedControls.buttons["Shared"].tap(); shot("5-shared")
        app.buttons["Characters"].firstMatch.tap()
        let new = app.buttons["New"].firstMatch.waitForExistence(timeout: 20) ? app.buttons["New"].firstMatch : labelled("label CONTAINS %@", "Make your first character")
        wait(new); new.tap(); wait(app.navigationBars["New character"])
        for _ in 0..<6 { app.swipeUp() }
        shot("6-character")
    }
}
