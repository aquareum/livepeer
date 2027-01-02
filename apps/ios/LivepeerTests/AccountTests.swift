import Foundation
import Testing
@testable import Livepeer

/// The sign-in responses, and when the app can be used with an instance at all.
struct AccountTests {
    private func fixture<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
        let fixtures = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../docs/mobile/fixtures").standardizedFileURL
        return try JSONDecoder().decode(type, from: Data(contentsOf: fixtures.appending(path: "\(name).json")))
    }

    @Test func signInResponses() throws {
        let issued = try fixture("create_device_session", as: DeviceToken.self)
        #expect(issued.token.hasPrefix("aqd_"))
        #expect(issued.device.platform == .ios && issued.device.current)
        let me = try fixture("get_me", as: Me.self)
        #expect(!me.name.isEmpty && me.balance.credits > 0)
        #expect(try !fixture("list_devices", as: [DeviceSession].self).isEmpty)
    }

    @Test func accountsAndTheOneInUse() throws {
        let me = try fixture("get_me", as: Me.self)
        #expect(me.account.seen(by: me.id).kind == .personal && me.account.id == me.id && me.account.role == .owner)

        let list = try fixture("list_accounts", as: AccountList.self).seen(by: me.id)
        #expect(list.current == me.id && list.workspacesSupported)
        #expect(list.accounts.map(\.kind) == [.personal, .workspace])
        #expect(list.invitations.first?.workspaceName == "Harbour Films")

        // After a switch the list names the workspace, and "me" carries it with its balance.
        let switched = try fixture("switch_account", as: AccountList.self)
        let inWorkspace = try fixture("get_me_workspace", as: Me.self)
        #expect(switched.current == inWorkspace.account.id)
        #expect(inWorkspace.account.kind == .workspace && inWorkspace.account.role == .admin)
        #expect(inWorkspace.balance.credits == inWorkspace.account.credits && inWorkspace.balance.credits != me.balance.credits)
        #expect(inWorkspace.id == me.id)
    }

    @Test func theWorkspaceSomeoneStartedInIsTheirOwnAccount() throws {
        let me = try fixture("get_me", as: Me.self)
        let list = try fixture("list_accounts", as: AccountList.self)
        #expect(list.accounts.map(\.kind) == [.workspace, .workspace])
        #expect(list.seen(by: me.id).accounts.map(\.kind) == [.personal, .workspace])
        #expect(list.seen(by: nil) == list)
    }

    @Test func accountWords() throws {
        let list = try fixture("list_accounts", as: AccountList.self)
        let own = try #require(list.accounts.first).seen(by: fixture("get_me", as: Me.self).id)
        let workspace = try #require(list.accounts.last)
        #expect(AccountWords.workingIn(workspace) == "Working in Northlight Studio · Admin")
        #expect(AccountWords.initials(of: own.name) == "JR" && AccountWords.initial(of: workspace.name) == "N")
        #expect(AccountWords.spoken(workspace, under: "4 people", current: true) == "Northlight Studio, workspace, 4 people, current")
        #expect(AccountWords.spoken(own, under: "Just you", current: false) == "Jo Rivera, your own workspace, Just you")
        #expect(AccountWords.youWillBe(.member) == "You'll be a member" && AccountWords.youWillBe(.admin) == "You'll be an admin")
        #expect(AccountWords.forYou(.member) != AccountWords.forYou(.admin))
    }

    @Test func whatIsSaidUnderAnAccount() throws {
        let list = try fixture("list_accounts", as: AccountList.self)
        let own = try #require(list.accounts.first)
        var workspace = try #require(list.accounts.last)
        let dollars = MoneyShown(creditsPerUsd: 100)
        // Money is said only of the account in use.
        #expect(AccountWords.under(own, credits: nil, current: false, money: .credits) == "Just you")
        #expect(AccountWords.under(own, credits: 2480, current: true, money: .credits) == "Just you · 2,480 credits")
        #expect(AccountWords.under(workspace, credits: 36660, current: true, money: dollars) == "4 people · $366.60 left")
        // A member isn't told what is left, unless they have a limit of their own.
        #expect(AccountWords.under(workspace, credits: nil, current: true, money: dollars) == "4 people")
        workspace.limitLeft = 1250
        #expect(AccountWords.under(workspace, credits: nil, current: true, money: dollars) == "4 people · $12.50 left this month")
        #expect(AccountWords.under(workspace, credits: nil, current: true, money: .credits) == "4 people · 1,250 credits left")
        workspace.status = .paused
        #expect(AccountWords.under(workspace, credits: nil, current: true, money: .credits) == "Suspended")
    }

    @Test func whoThereIsToShareWith() throws {
        var list = try fixture("list_accounts", as: AccountList.self)
        #expect(list.keepsWorkPrivate)
        #expect(list.accounts.map { $0.sharing?.name } == [nil, "Northlight Studio"])
        // An instance of an earlier version shows everything in a workspace to everyone in it.
        for index in list.accounts.indices { list.accounts[index].paidBy = nil }
        #expect(!list.keepsWorkPrivate && list.accounts.allSatisfy { $0.sharing == nil })
    }

    @Test func aWorkspacesLibraryInItsTwoParts() throws {
        let items = try fixture("search_library_workspace", as: [MediaItem].self)
        #expect(LibraryModel.shown(items, in: .mine).allSatisfy { $0.mine == true && $0.shared == false })
        #expect(LibraryModel.shown(items, in: .shared).allSatisfy { $0.shared == true })
        #expect(LibraryModel.shown(items, in: .mine).count + LibraryModel.shown(items, in: .shared).count == items.count)
        #expect(Set(LibraryModel.shown(items, in: .shared).map(\.mine)) == [true, false])
    }

    @Test func availability() throws {
        let instance = try fixture("get_instance", as: InstanceDescription.self)
        #expect(InstanceStore.availability(of: instance, bundleID: "org.livepeer.app.dev", version: "0.1.0") == .available)
        #expect(InstanceStore.availability(of: instance, bundleID: "Org.Livepeer.App.Dev", version: "0.1.0") == .available)
        // An app the instance doesn't list can't sign in, so it isn't offered.
        #expect(InstanceStore.availability(of: instance, bundleID: "org.example.other", version: "0.1.0") == .notOffered)

        var off = instance
        off.surfaces.mobile = false
        #expect(InstanceStore.availability(of: off, bundleID: "org.livepeer.app.dev", version: "0.1.0") == .notOffered)

        var newer = instance
        newer.mobile.ios?.minimumVersion = "0.10.0"
        #expect(InstanceStore.availability(of: newer, bundleID: "org.livepeer.app.dev", version: "0.9.3") == .updateRequired)
        #expect(InstanceStore.availability(of: newer, bundleID: "org.livepeer.app.dev", version: "0.10.0") == .available)
    }

    @Test func errorsCarryTheirReason() throws {
        let data = Data(#"{"error":{"status":403,"message":"This service doesn't offer its app on phones right now.","code":"mobile_off"}}"#.utf8)
        struct Envelope: Decodable { struct Body: Decodable { let status: Int; let message: String; let code: String? }; let error: Body }
        let body = try JSONDecoder().decode(Envelope.self, from: data).error
        #expect(APIError(status: body.status, message: body.message, code: body.code).isMobileOff)
        #expect(APIError(status: 401, message: "", code: "signed_out").isSignedOut)
    }
}
