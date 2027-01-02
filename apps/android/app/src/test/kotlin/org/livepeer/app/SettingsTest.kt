package org.livepeer.app

import org.livepeer.app.account.Budget
import org.livepeer.app.account.MoneyShown
import org.livepeer.app.api.ApiTransport
import org.livepeer.app.generated.BudgetSummary
import org.livepeer.app.generated.InstanceDescription
import org.livepeer.app.generated.InstanceDescriptionAmountsIn
import org.livepeer.app.generated.InstanceDescriptionPaymentsMode
import org.livepeer.app.generated.Money
import org.livepeer.app.generated.PlanAndCredits
import org.livepeer.app.generated.PlanInterval
import org.livepeer.app.generated.Preferences
import org.livepeer.app.generated.PreferencesDefaultAspect
import org.livepeer.app.generated.PrivacyDescription
import org.livepeer.app.generated.Usage
import org.livepeer.app.settings.SettingsModel
import kotlinx.serialization.DeserializationStrategy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Settings as the instance describes them: plan and credits, usage, preferences and privacy. */
class SettingsTest {
    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    @Test
    fun planAndCreditsDecodeAndPricesReadAsPeopleSayThem() {
        val details = fixture("get_account", PlanAndCredits.serializer())
        assertNull(details.plan)
        val creator = details.plans.first()
        assertTrue(SettingsModel.price(creator).endsWith(" a month"))
        assertEquals("$99.50 a year", SettingsModel.price(creator.copy(interval = PlanInterval.Year, price = Money("99.50", "USD"))))
        assertEquals("$120 a year", SettingsModel.price(creator.copy(interval = PlanInterval.Year, price = Money("120.00", "USD"))))
    }

    @Test
    fun moneyIsShownAsTheInstanceSays() {
        val instance = fixture("get_instance", InstanceDescription.serializer()).copy(amountsIn = null)
        assertEquals(MoneyShown.Credits, MoneyShown.of(null))
        // One of an earlier version says only who pays.
        val merchant = MoneyShown.of(instance.copy(paymentsMode = InstanceDescriptionPaymentsMode.Merchant, creditsPerUsd = 100.0))
        assertEquals("1,250 credits", merchant.amount(1250.0))
        assertEquals("1 credit", merchant.amount(1.0))
        val owner = instance.copy(paymentsMode = InstanceDescriptionPaymentsMode.Owner, creditsPerUsd = 100.0)
        assertEquals("$12.50", MoneyShown.of(owner).figure(1250.0))
        assertEquals("$0.01", MoneyShown.of(owner).amount(1.0))
        assertEquals("$0.024", MoneyShown.of(owner).amount(2.4))
        assertEquals("$4.97", MoneyShown.of(owner).balance(497.6))
        assertEquals(MoneyShown.Credits, MoneyShown.of(owner.copy(creditsPerUsd = null)))
        val sells = owner.copy(paymentsMode = InstanceDescriptionPaymentsMode.Merchant, amountsIn = InstanceDescriptionAmountsIn.Dollars)
        assertEquals(MoneyShown(100.0, ownerPays = false), MoneyShown.of(sells))
        assertEquals(MoneyShown.Credits, MoneyShown.of(sells.copy(amountsIn = InstanceDescriptionAmountsIn.Credits)))
    }

    @Test
    fun aBudgetIsReadFromItsAmounts() {
        val half = Budget(BudgetSummary(granted = "5.00", spent = "2.50", available = "2.50", currency = "USD"))
        assertEquals(0.5f, half.used, 0f)
        assertEquals(2.5, half.available, 0.0)
        assertEquals(0f, Budget(BudgetSummary(granted = "0", spent = "0", available = "0", currency = "USD")).used, 0f)
    }

    @Test
    fun usagePreferencesAndPrivacyDecode() {
        val usage = fixture("get_usage", Usage.serializer())
        assertEquals(usage.summary.credits, usage.summary.byApp.sumOf { it.credits }, 0.0)
        val preferences = fixture("get_preferences", Preferences.serializer())
        assertEquals(PreferencesDefaultAspect.V16x9, preferences.defaultAspect)
        assertFalse(preferences.adultContent)
        assertTrue(fixture("get_privacy", PrivacyDescription.serializer()).tiers.any { it.status == "Planned, not available" })
    }
}
