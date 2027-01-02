package org.livepeer.app.account

import androidx.compose.runtime.compositionLocalOf
import org.livepeer.app.generated.BudgetSummary
import org.livepeer.app.generated.InstanceDescription
import org.livepeer.app.generated.InstanceDescriptionAmountsIn
import org.livepeer.app.generated.InstanceDescriptionPaymentsMode
import org.livepeer.app.generated.PlanAllowance
import org.livepeer.app.generated.PlanAllowancePeriod
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.floor

/**
 * How this instance shows money: in dollars, or in credits to the customers of one whose owner chose that. Every balance and price arrives in credits; this is the one place they become words.
 *
 * @property creditsPerUsd how many credits are a dollar, where amounts are shown in dollars; null where they are shown in credits.
 * @property ownerPays nobody buys anything here: a person has a budget, and there are no plans.
 */
data class MoneyShown(val creditsPerUsd: Double?, val ownerPays: Boolean = false) {
    val inCredits: Boolean get() = creditsPerUsd == null

    /** An amount as a bare figure: "1,250", or "$12.50". */
    fun figure(credits: Double): String = creditsPerUsd?.let { price(credits / it) } ?: NumberFormat.getIntegerInstance(Locale.ENGLISH).format(credits.toLong())

    /** The same, in a sentence: "1,250 credits", or "$12.50". */
    fun amount(credits: Double): String = if (inCredits) "${figure(credits)} ${if (credits.toLong() == 1L) "credit" else "credits"}" else figure(credits)

    /** What someone has left, never said as more than it is: to the cent below, or the whole credit. */
    fun balance(credits: Double): String = creditsPerUsd?.let { usd(floor(credits / it * 100 + 1e-9) / 100) } ?: figure(credits)

    /** What is left, said aloud: "1,250 credits", or "$12.50". */
    fun spokenBalance(credits: Double): String = if (inCredits) amount(credits) else balance(credits)

    companion object {
        val Credits = MoneyShown(null)

        /**
         * An instance of an earlier version doesn't say what it shows, which was dollars only where its owner pays. One
         * older still doesn't give the rate. Its amounts stay in credits, so none is wrong.
         */
        fun of(description: InstanceDescription?): MoneyShown {
            val rate = description?.creditsPerUsd?.takeIf { it > 0 }
            val owner = rate != null && description.paymentsMode == InstanceDescriptionPaymentsMode.Owner
            val dollars = description?.amountsIn?.let { it == InstanceDescriptionAmountsIn.Dollars } ?: owner
            return MoneyShown(rate.takeIf { dollars }, owner)
        }

        /** A third place is shown only where it says something: a picture can cost $0.024. */
        fun price(amount: Double): String = NumberFormat.getCurrencyInstance(Locale.US).apply { maximumFractionDigits = 3 }.format(amount)

        fun usd(amount: Double): String = NumberFormat.getCurrencyInstance(Locale.US).format(amount)
    }
}

/** How balances and prices are shown on this instance. */
val LocalMoney = compositionLocalOf { MoneyShown.Credits }

/** "$20.00 to spend a month", or "2,000 credits a month". */
fun PlanAllowance.line(money: MoneyShown): String = "${money.amount(credits)} ${if (money.inCredits) "a" else "to spend a"} ${if (period == PlanAllowancePeriod.Year) "year" else "month"}"

/** A budget's amounts as numbers. The instance writes them as decimal strings. */
data class Budget(val granted: Double, val spent: Double, val available: Double) {
    constructor(summary: BudgetSummary) : this(summary.granted.toDoubleOrNull() ?: 0.0, summary.spent.toDoubleOrNull() ?: 0.0, summary.available.toDoubleOrNull() ?: 0.0)

    /** How much of it is used, from 0 to 1. */
    val used: Float get() = if (granted > 0) (spent / granted).toFloat().coerceIn(0f, 1f) else 0f
}
