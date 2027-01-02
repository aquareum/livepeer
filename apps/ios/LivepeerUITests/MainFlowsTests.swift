import XCTest

/// The main flows, against a mock-only instance: what a guest can do, and what a signed-in person does most.
@MainActor
final class MainFlowsTests: XCTestCase {
    private let app = XCUIApplication()

    private func launch(signedIn: Bool) throws {
        continueAfterFailure = false
        app.launchEnvironment["LIVEPEER_UI_TEST_SESSION"] = signedIn ? try Instance.signIn() : "signed-out"
        app.launch()
    }

    /// How long a screen may take to appear. A busy CI machine can take most of a minute to answer one request,
    /// and a wait ends as soon as the element is there, so this costs nothing when things are quick.
    private let patience: TimeInterval = 60

    private func tab(_ name: String) -> XCUIElement { app.buttons[name].firstMatch }

    /// The account button, once it says whose account it is. It is drawn before that is known and drawn again after, and a
    /// tap in between is lost.
    private var accountButton: XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND NOT label BEGINSWITH %@", "Account, ", "Account, signed in")).firstMatch
    }

    /// Generate reads its price with it, as in "Generate, 55 credits".
    private var generate: XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Generate")).firstMatch }

    func testAGuestBrowsesAndIsAskedToSignInAtGenerate() throws {
        try launch(signedIn: false)
        XCTAssertTrue(app.staticTexts["Direct anything."].waitForExistence(timeout: patience))

        tab("Create").tap()
        XCTAssertTrue(app.buttons["Video"].waitForExistence(timeout: patience))
        let prompt = app.textFields["Prompt"]
        XCTAssertTrue(prompt.waitForExistence(timeout: patience))
        prompt.tap()
        prompt.typeText("A paper boat drifting down a rain-soaked street")
        generate.tap()
        XCTAssertTrue(app.staticTexts["Sign in to generate. Your draft stays here."].waitForExistence(timeout: patience))
    }

    func testGeneratingInTheStudioRendersAShot() throws {
        try launch(signedIn: true)
        tab("Create").tap()
        let prompt = app.textFields["Prompt"]
        XCTAssertTrue(prompt.waitForExistence(timeout: patience))
        prompt.tap()
        prompt.typeText("A lighthouse at dusk, slow push in")
        generate.tap()
        let shot = app.otherElements.matching(NSPredicate(format: "label == %@", "Shot: A lighthouse at dusk, slow push in")).firstMatch
        XCTAssertTrue(shot.waitForExistence(timeout: patience))
        // Once it is in the library it can be reported, from its own tile.
        let flag = app.buttons["Report this video"].firstMatch
        XCTAssertTrue(flag.waitForExistence(timeout: patience))
        flag.tap()
        XCTAssertTrue(app.buttons["Spam or a scam"].waitForExistence(timeout: patience))
        app.buttons["Close"].firstMatch.tap()
    }

    func testAReplyInAChatCanBeCopiedAndReported() throws {
        try launch(signedIn: true)
        let prompt = app.textFields["Describe what you want to make"]
        XCTAssertTrue(prompt.waitForExistence(timeout: patience))
        prompt.tap()
        prompt.typeText("Write three lines for a rainy chase")
        app.buttons["Send"].firstMatch.tap()
        let flag = app.buttons["Report this reply"].firstMatch
        XCTAssertTrue(flag.waitForExistence(timeout: patience))
        XCTAssertTrue(app.buttons["Share this reply"].firstMatch.exists)
        app.buttons["Copy this reply"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Copied"].firstMatch.waitForExistence(timeout: patience))
        flag.tap()
        let words = { (text: String) in self.app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch }
        XCTAssertTrue(words("the message it answers").waitForExistence(timeout: patience))
        app.buttons["Hateful or harassing"].tap()
        app.buttons["Send report"].tap()
        XCTAssertTrue(words("Thanks.").waitForExistence(timeout: patience))
    }

    func testAResultInTheLibraryCanBeReported() throws {
        try launch(signedIn: true)
        tab("Library").tap()
        let item = app.buttons["Harbour at first light, video"].firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: patience))
        item.tap()

        // The item's tray turns into the report, which says who will be able to open it before anything is sent.
        let flag = app.buttons["Report this video"].firstMatch
        XCTAssertTrue(flag.waitForExistence(timeout: patience))
        flag.tap()
        let words = { (text: String) in self.app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch }
        XCTAssertTrue(words("Your name isn't shown.").waitForExistence(timeout: patience))
        let send = app.buttons["Send report"]
        XCTAssertFalse(send.isEnabled)
        app.buttons["Spam or a scam"].tap()
        XCTAssertTrue(send.isEnabled)
        send.tap()
        XCTAssertTrue(words("Thanks.").waitForExistence(timeout: patience))
        app.buttons["Done"].tap()

        // The next one opens as itself, not as a report.
        XCTAssertTrue(send.waitForNonExistence(timeout: patience))
        item.tap()
        XCTAssertTrue(app.buttons["Open in Create"].waitForExistence(timeout: patience))
    }

    func testTheLibraryAndACharacterOpen() throws {
        try launch(signedIn: true)
        tab("Library").tap()
        XCTAssertTrue(app.navigationBars["Library"].waitForExistence(timeout: patience))
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", ", video")).firstMatch.waitForExistence(timeout: patience))

        tab("Characters").tap()
        XCTAssertTrue(app.navigationBars["Characters"].waitForExistence(timeout: patience))
        let character = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", "Mara")).firstMatch
        XCTAssertTrue(character.waitForExistence(timeout: patience))
        character.tap()
        XCTAssertTrue(app.buttons["More"].waitForExistence(timeout: patience))
    }

    func testSettingsShowThePlanAndCredits() throws {
        try launch(signedIn: true)
        XCTAssertTrue(accountButton.waitForExistence(timeout: patience))
        accountButton.tap()
        // The tray swaps who's signed in for the workspace switcher once the accounts arrive, which moves Settings
        // down. A tap before that can land where it was.
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Northlight Studio, workspace")).firstMatch.waitForExistence(timeout: patience))
        app.buttons["Settings"].tap()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: patience))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", "credits")).firstMatch.waitForExistence(timeout: patience))
    }

    func testSwitchingToAWorkspaceAndBack() throws {
        try launch(signedIn: true)
        let labelled = { (format: String, text: String) in self.app.buttons.matching(NSPredicate(format: format, text)).firstMatch }
        XCTAssertTrue(accountButton.waitForExistence(timeout: patience))
        accountButton.tap()

        // The development user is an admin of the seeded workspace.
        let workspace = labelled("label BEGINSWITH %@", "Northlight Studio, workspace")
        XCTAssertTrue(workspace.waitForExistence(timeout: patience))
        workspace.tap()

        // The tray closes, and the account button says where the app is working now.
        let inWorkspace = labelled("label CONTAINS %@", "working in Northlight Studio")
        XCTAssertTrue(inWorkspace.waitForExistence(timeout: patience))
        tab("Library").tap()
        XCTAssertTrue(app.navigationBars["Library"].waitForExistence(timeout: patience))
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", ", video")).firstMatch.waitForExistence(timeout: patience))

        // Its library is in two parts. What someone else shared says who, and isn't this person's to delete.
        app.segmentedControls.buttons["Shared"].tap()
        let theirs = labelled("label CONTAINS %@", "Inés Castellanos")
        XCTAssertTrue(theirs.waitForExistence(timeout: patience))
        theirs.tap()
        XCTAssertTrue(app.buttons["Open in Create"].waitForExistence(timeout: patience))
        XCTAssertFalse(app.buttons["Share"].exists || app.buttons["Stop sharing"].exists || app.buttons["Delete"].exists)
        app.buttons["Close"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Open in Create"].waitForNonExistence(timeout: patience))

        labelled("label CONTAINS %@", "working in Northlight Studio").tap()
        let personal = labelled("label CONTAINS %@", "your own workspace")
        XCTAssertTrue(personal.waitForExistence(timeout: patience))
        personal.tap()
        XCTAssertTrue(inWorkspace.waitForNonExistence(timeout: patience))
    }

    func testJoiningAWorkspaceFromAnInvitation() throws {
        try launch(signedIn: true)
        let labelled = { (format: String, text: String) in self.app.buttons.matching(NSPredicate(format: format, text)).firstMatch }
        XCTAssertTrue(accountButton.waitForExistence(timeout: patience))
        accountButton.tap()

        // The development user has one invitation waiting. Declining it would leave the next run without one,
        // and joining can't be undone from a phone, so this reads the invitation and closes it.
        let invitation = labelled("label BEGINSWITH %@", "Invitation to Harbour Films")
        XCTAssertTrue(invitation.waitForExistence(timeout: patience))
        invitation.tap()
        XCTAssertTrue(labelled("label BEGINSWITH %@", "Join Harbour Films").waitForExistence(timeout: patience))
        XCTAssertTrue(app.buttons["Decline"].exists)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "You'll be a member")).firstMatch.exists)
        app.buttons["Close"].firstMatch.tap()
    }
}
