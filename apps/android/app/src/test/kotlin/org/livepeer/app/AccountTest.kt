package org.livepeer.app

import org.livepeer.app.InstanceStore.Availability
import org.livepeer.app.account.AccountWords
import org.livepeer.app.account.MoneyShown
import org.livepeer.app.account.credits
import org.livepeer.app.account.initials
import org.livepeer.app.account.keepsWorkPrivate
import org.livepeer.app.account.seenBy
import org.livepeer.app.account.sharing
import org.livepeer.app.api.ApiTransport
import org.livepeer.app.generated.AccountList
import org.livepeer.app.generated.AccountSummaryKind
import org.livepeer.app.generated.AccountSummaryStatus
import org.livepeer.app.generated.DeviceSession
import org.livepeer.app.generated.DeviceSessionPlatform
import org.livepeer.app.generated.DeviceToken
import org.livepeer.app.generated.InstanceDescription
import org.livepeer.app.generated.Me
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.WorkspaceRole
import org.livepeer.app.library.LibraryPart
import org.livepeer.app.library.LibraryState
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.builtins.ListSerializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The sign-in responses, and when the app can be used with an instance at all. */
class AccountTest {
    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    @Test
    fun signInResponses() {
        val issued = fixture("create_device_session", DeviceToken.serializer())
        assertTrue(issued.token.startsWith("aqd_"))
        assertEquals(DeviceSessionPlatform.Ios, issued.device.platform)
        val me = fixture("get_me", Me.serializer())
        assertTrue(me.name.isNotEmpty() && me.balance.credits > 0)
        assertTrue(fixture("list_devices", ListSerializer(DeviceSession.serializer())).isNotEmpty())
    }

    @Test
    fun accountsAndTheOneInUse() {
        val me = fixture("get_me", Me.serializer())
        assertEquals(me.id, me.account.id)
        assertNull(AccountWords.workspace(me.copy(account = me.account.seenBy(me.id))))

        val list = fixture("list_accounts", AccountList.serializer()).seenBy(me.id)
        assertEquals(me.id, list.current)
        assertEquals(listOf(AccountSummaryKind.Personal, AccountSummaryKind.Workspace), list.accounts.map { it.kind })
        assertEquals("Harbour Films", list.invitations.first().workspaceName)

        // After a switch the list names the workspace, and "me" carries it with its balance.
        val switched = fixture("switch_account", AccountList.serializer())
        val inWorkspace = fixture("get_me_workspace", Me.serializer())
        assertEquals(inWorkspace.account.id, switched.current)
        assertEquals(WorkspaceRole.Admin, inWorkspace.account.role)
        assertEquals(inWorkspace.account.credits, inWorkspace.balance.credits, 0.0)
        assertTrue(inWorkspace.balance.credits != me.balance.credits)
        assertEquals("Northlight Studio", AccountWords.workspace(inWorkspace)?.name)
    }

    @Test
    fun theWorkspaceSomeoneStartedInIsTheirOwnAccount() {
        val me = fixture("get_me", Me.serializer())
        val list = fixture("list_accounts", AccountList.serializer())
        assertEquals(listOf(AccountSummaryKind.Workspace, AccountSummaryKind.Workspace), list.accounts.map { it.kind })
        assertEquals(listOf(AccountSummaryKind.Personal, AccountSummaryKind.Workspace), list.seenBy(me.id).accounts.map { it.kind })
        assertEquals(list, list.seenBy(null))
    }

    @Test
    fun accountWords() {
        val list = fixture("list_accounts", AccountList.serializer())
        val own = list.accounts.first().seenBy(fixture("get_me", Me.serializer()).id)
        val workspace = list.accounts.last()
        assertEquals("Working in Northlight Studio · Admin", AccountWords.workingIn(workspace))
        assertEquals("N", AccountWords.initial(workspace.name))
        assertEquals("Northlight Studio, workspace, 4 people, current", AccountWords.spoken(workspace, "4 people", current = true))
        assertEquals("Jo Rivera, your own workspace, Just you", AccountWords.spoken(own, "Just you", current = false))
        assertEquals("You'll be a member", AccountWords.youWillBe(list.invitations.first().role))
        assertTrue(AccountWords.forYou(list.invitations.first().role).startsWith("Make things"))
    }

    @Test
    fun whatIsSaidUnderAnAccount() {
        val (own, workspace) = fixture("list_accounts", AccountList.serializer()).accounts
        val dollars = MoneyShown(creditsPerUsd = 100.0)
        // Money is said only of the account in use.
        assertEquals("Just you", AccountWords.under(own, null, current = false, MoneyShown.Credits))
        assertEquals("Just you · 2,480 credits", AccountWords.under(own, 2480.0, current = true, MoneyShown.Credits))
        assertEquals("4 people · $366.60 left", AccountWords.under(workspace, 36_660.0, current = true, dollars))
        // A member isn't told what is left, unless they have a limit of their own.
        assertEquals("4 people", AccountWords.under(workspace, null, current = true, dollars))
        val limited = workspace.copy(limitLeft = 1250.0)
        assertEquals("4 people · $12.50 left this month", AccountWords.under(limited, null, current = true, dollars))
        assertEquals("4 people · 1,250 credits left", AccountWords.under(limited, null, current = true, MoneyShown.Credits))
        assertEquals("Suspended", AccountWords.under(limited.copy(status = AccountSummaryStatus.Paused), null, current = true, MoneyShown.Credits))
        val me = fixture("get_me_workspace", Me.serializer())
        assertEquals(36_660.0, me.credits!!, 0.0)
        assertNull(me.copy(balance = me.balance.copy(withheld = true)).credits)
    }

    @Test
    fun whoThereIsToShareWith() {
        val list = fixture("list_accounts", AccountList.serializer())
        assertTrue(list.keepsWorkPrivate)
        assertEquals(listOf(null, "Northlight Studio"), list.accounts.map { it.sharing?.name })
        // An instance of an earlier version shows everything in a workspace to everyone in it.
        val earlier = list.copy(accounts = list.accounts.map { it.copy(paidBy = null) })
        assertTrue(!earlier.keepsWorkPrivate && earlier.accounts.all { it.sharing == null })
    }

    @Test
    fun aWorkspacesLibraryInItsTwoParts() {
        val state = LibraryState(items = fixture("search_library_workspace", ListSerializer(MediaItem.serializer())))
        val own = state.shown(inParts = true)
        val shared = state.copy(part = LibraryPart.Shared).shown(inParts = true)
        assertTrue(own.isNotEmpty() && own.all { it.mine == true && it.shared == false })
        assertEquals(setOf(true, false), shared.map { it.mine }.toSet())
        assertEquals(state.items.size, own.size + shared.size)
        assertEquals(state.items, state.shown(inParts = false))
    }

    @Test
    fun availability() {
        val instance = fixture("get_instance", InstanceDescription.serializer())
        assertEquals(Availability.Available, InstanceStore.availability(instance, "org.livepeer.app.dev", "0.1.0"))
        assertEquals(Availability.Available, InstanceStore.availability(null, "org.livepeer.app.dev", "0.1.0"))
        // An app the instance doesn't list can't sign in, so it isn't offered.
        assertEquals(Availability.NotOffered, InstanceStore.availability(instance, "org.example.other", "0.1.0"))
        assertEquals(Availability.NotOffered, InstanceStore.availability(instance.copy(surfaces = instance.surfaces.copy(mobile = false)), "org.livepeer.app.dev", "0.1.0"))

        val newer = instance.copy(mobile = instance.mobile.copy(android = instance.mobile.android!!.copy(minimumVersion = "0.10.0")))
        assertEquals(Availability.UpdateRequired, InstanceStore.availability(newer, "org.livepeer.app.dev", "0.9.3"))
        assertEquals(Availability.Available, InstanceStore.availability(newer, "org.livepeer.app.dev", "0.10.0"))
    }

    @Test
    fun initialsFromAName() {
        assertEquals("AS", initials("Adam Soffer"))
        assertEquals("M", initials("Mara"))
        assertEquals("", initials(null))
    }
}
