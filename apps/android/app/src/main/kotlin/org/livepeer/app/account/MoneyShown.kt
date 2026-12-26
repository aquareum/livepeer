package org.livepeer.app.account

import androidx.compose.runtime.compositionLocalOf
import org.livepeer.app.generated.BudgetSummary
import org.livepeer.app.generated.InstanceDescription
import org.livepeer.app.generated.InstanceDescriptionPaymentsMode
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.floor

/**
 * How this instance shows money: credits where people buy them, and dollars where its owner pays the network's
 * price. Every balance and price arrives in credits; this is the one place they become words.
 *
 * @property creditsPerUsd how many credits are a dollar, where amounts are shown in dollars; null where they are shown in credits.
 */
data class MoneyShown(val creditsPerUsd: Double?) {
    /** Nobody buys anything here: a person has a budget, and there are no plans. */
    val ownerPays: Boolean get() = creditsPerUsd != null

    /** An amount as a bare figure: "1,250", or "$12.50". */
    fun figure(credits: Double): String = creditsPerUsd?.let { price(credits / it) } ?: NumberFormat.getIntegerInstance(Locale.ENGLISH).format(credits.toLong())

    /** The same, in a sentence: "1,250 credits", or "$12.50". */
    fun amount(credits: Double): String = if (ownerPays) figure(credits) else "${figure(credits)} ${if (credits.toLong() == 1L) "credit" else "credits"}"

    /** What someone has left, never said as more than it is: to the cent below, or the whole credit. */
    fun balance(credits: Double): String = creditsPerUsd?.let { usd(floor(credits / it * 100 + 1e-9) / 100) } ?: figure(credits)

    companion object {
        val Credits = MoneyShown(null)

        /** An instance of an earlier version doesn't give the rate. Its amounts stay in credits, so none is wrong. */
        fun of(description: InstanceDescription?): MoneyShown =
            MoneyShown(description?.creditsPerUsd?.takeIf { it > 0 && description.paymentsMode == InstanceDescriptionPaymentsMode.Owner })

        /** A third place is shown only where it says something: a picture can cost $0.024. */
        fun price(amount: Double): String = NumberFormat.getCurrencyInstance(Locale.US).apply { maximumFractionDigits = 3 }.format(amount)

        fun usd(amount: Double): String = NumberFormat.getCurrencyInstance(Locale.US).format(amount)
    }
}

/** How balances and prices are shown on this instance. */
val LocalMoney = compositionLocalOf { MoneyShown.Credits }

/** A budget's amounts as numbers. The instance writes them as decimal strings. */
data class Budget(val granted: Double, val spent: Double, val available: Double) {
    constructor(summary: BudgetSummary) : this(summary.granted.toDoubleOrNull() ?: 0.0, summary.spent.toDoubleOrNull() ?: 0.0, summary.available.toDoubleOrNull() ?: 0.0)

    /** How much of it is used, from 0 to 1. */
    val used: Float get() = if (granted > 0) (spent / granted).toFloat().coerceIn(0f, 1f) else 0f
}
