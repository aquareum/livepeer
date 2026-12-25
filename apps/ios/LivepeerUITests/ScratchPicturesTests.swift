import XCTest

/// Temporary: pictures of the report on each screen. Not for main.
@MainActor
final class ScratchPicturesTests: XCTestCase {
    private let app = XCUIApplication()
    private let patience: TimeInterval = 60

    private func launch(_ theme: String, large: Bool = false) throws {
        continueAfterFailure = true
        app.launchEnvironment["LIVEPEER_UI_TEST_SESSION"] = try Instance.signIn()
        app.launchArguments = ["-theme", theme]
        if large { app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"] }
        app.launch()
    }

    private func snap(_ name: String) {
        Thread.sleep(forTimeInterval: 2)
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = "shot-\(name)"
        picture.lifetime = .keepAlways
        add(picture)
    }

    private func tap(_ label: String) {
        let button = app.buttons[label].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: patience), label)
        button.tap()
    }

    private func library(_ theme: String, large: Bool = false) throws {
        try launch(theme, large: large)
        let suffix = large ? "large-text-\(theme)" : theme
        tap("Library")
        tap("Harbour at first light, video")
        XCTAssertTrue(app.buttons["Report this video"].firstMatch.waitForExistence(timeout: patience))
        snap("library-item-\(suffix)")
        if large {
            app.scrollViews.containing(.button, identifier: "Open in Create").firstMatch.swipeUp()
            snap("library-item-end-\(suffix)")
        }
        tap("Report this video")
        if large {
            XCTAssertTrue(app.buttons["Send report"].waitForExistence(timeout: patience))
            snap("result-report-top-\(suffix)")
        }
        tap("Spam or a scam")
        snap("result-report-\(suffix)")
        if large {
            app.scrollViews.containing(.button, identifier: "Send report").firstMatch.swipeUp()
            snap("result-report-end-\(suffix)")
        }
        tap("Send report")
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: patience))
        snap("result-report-sent-\(suffix)")
    }

    private func studio(_ theme: String) throws {
        try launch(theme)
        tap("Create")
        tap("Image")
        let prompt = app.textFields["Prompt"]
        XCTAssertTrue(prompt.waitForExistence(timeout: patience))
        prompt.tap()
        prompt.typeText("A paper boat in the rain")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Generate")).firstMatch.tap()
        XCTAssertTrue(app.buttons["Report this picture"].firstMatch.waitForExistence(timeout: patience))
        snap("studio-report-flag-\(theme)")
    }

    private func chat(_ theme: String) throws {
        try launch(theme)
        let box = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND (elementType == 49 OR elementType == 52)", "Describe what you want to make")).firstMatch
        XCTAssertTrue(box.waitForExistence(timeout: patience))
        box.tap()
        box.typeText("Make a video of a red kite over a beach")
        tap("Send")
        let flag = app.buttons["Report this video"].firstMatch
        XCTAssertTrue(flag.waitForExistence(timeout: 90))
        snap("chat-report-flag-\(theme)")
        flag.tap()
        tap("Something else")
        let words = app.descendants(matching: .any).matching(NSPredicate(format: "placeholderValue == %@", "Anything to add (optional)")).firstMatch
        words.tap()
        words.typeText("Same shop in every shot")
        snap("chat-report-typed-\(theme)")
        tap("Send report")
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: patience))
        snap("chat-report-sent-\(theme)")
    }

    func testCharacter() throws {
        try launch("dark")
        tap("Characters")
        let mara = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", "Mara")).firstMatch
        XCTAssertTrue(mara.waitForExistence(timeout: patience))
        mara.tap()
        tap("More")
        tap("Report Mara…")
        tap("Spam or a scam")
        snap("character-report-dark")
        tap("Send report")
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: patience))
        snap("character-report-sent-dark")
    }

    func testLibraryDark() throws { try library("dark") }
    func testLibraryLight() throws { try library("light") }
    func testLibraryLarge() throws { try library("light", large: true) }
    func testStudioDark() throws { try studio("dark") }
    func testStudioLight() throws { try studio("light") }
    func testChatDark() throws { try chat("dark") }
    func testChatLight() throws { try chat("light") }
}
