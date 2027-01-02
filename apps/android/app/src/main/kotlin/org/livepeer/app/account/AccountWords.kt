package org.livepeer.app.account

import org.livepeer.app.generated.AccountInvitationRole
import org.livepeer.app.generated.AccountList
import org.livepeer.app.generated.AccountSummary
import org.livepeer.app.generated.AccountSummaryKind
import org.livepeer.app.generated.AccountSummaryStatus
import org.livepeer.app.generated.Me
import org.livepeer.app.generated.WorkspaceRole

/**
 * An account as the person it is shown to has it. The workspace with their own id is the one they started in, so the app
 * treats it as their own account, as it does on an instance without workspaces, and finds the chats it kept there.
 */
fun AccountSummary.seenBy(person: String?): AccountSummary = if (id == person) copy(kind = AccountSummaryKind.Personal) else this

fun AccountList.seenBy(person: String?): AccountList = copy(accounts = accounts.map { it.seenBy(person) })

/**
 * Itself where what someone makes is theirs until they share it, and there is someone to share with. Only an instance
 * that says who pays keeps work apart.
 */
val AccountSummary.sharing: AccountSummary? get() = takeIf { paidBy != null && memberCount > 1 }

/** False from an instance of an earlier version, where a workspace sees everything made in it. */
val AccountList.keepsWorkPrivate: Boolean get() = accounts.any { it.paidBy != null }

/** What is left in the account the app is working in. Null for a member, who isn't told. */
val Me.credits: Double? get() = balance.credits.takeIf { balance.withheld != true }

/** The words and letters an account is shown with. */
object AccountWords {
    /** The workspace the app is working in, or null in the person's own account. */
    fun workspace(me: Me?): AccountSummary? = me?.account?.takeIf { it.kind == AccountSummaryKind.Workspace }

    fun initial(name: String): String = name.trim().firstOrNull()?.uppercase() ?: "?"

    fun role(role: WorkspaceRole): String = when (role) {
        WorkspaceRole.Owner -> "Owner"
        WorkspaceRole.Admin -> "Admin"
        WorkspaceRole.Member, WorkspaceRole.Unknown -> "Member"
    }

    /**
     * The line under an account's name: who is in it and, where the person is working, what they can still spend.
     * Someone with a limit is told what is left of it, since that stops them first.
     */
    fun under(account: AccountSummary, credits: Double?, current: Boolean, money: MoneyShown): String {
        if (account.status == AccountSummaryStatus.Paused) return "Suspended"
        val people = if (account.memberCount > 1) "${account.memberCount.toInt()} people" else "Just you"
        val limit = account.limitLeft
        return when {
            !current -> people
            limit != null -> "$people · ${if (money.ownerPays) "${money.balance(limit)} left this month" else "${money.amount(limit)} left"}"
            credits != null -> "$people · ${if (money.ownerPays) "${money.balance(credits)} left" else money.amount(credits)}"
            else -> people
        }
    }

    /** The role an invitation offers, said to the person: "You'll be a member". */
    fun youWillBe(role: AccountInvitationRole): String = if (role == AccountInvitationRole.Admin) "You'll be an admin" else "You'll be a member"

    /** What that role lets them do, said to them. */
    fun forYou(role: AccountInvitationRole): String =
        if (role == AccountInvitationRole.Admin) "Invite and remove people, make API keys and see everyone's usage, as well as making things." else "Make things with the workspace's credit, and see what you've used."

    /** Where the person is working and as what, for Settings: "Working in Northlight Studio · Admin". */
    fun workingIn(account: AccountSummary): String = "Working in ${account.name} · ${role(account.role)}"

    fun spoken(account: AccountSummary, under: String, current: Boolean): String =
        "${account.name}, ${if (account.kind == AccountSummaryKind.Workspace) "workspace" else "your own workspace"}, $under" + if (current) ", current" else ""
}
