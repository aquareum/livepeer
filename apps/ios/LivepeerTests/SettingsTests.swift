import Foundation
import Testing
@testable import Livepeer

/// Settings as the instance describes them: plan and credits, usage, preferences and privacy.
struct SettingsTests {
    private func fixture<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
        let fixtures = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../docs/mobile/fixtures").standardizedFileURL
        return try JSONDecoder().decode(type, from: Data(contentsOf: fixtures.appending(path: "\(name).json")))
    }

    @Test func planAndCreditsDecodeAndPricesReadAsPeopleSayThem() throws {
        let details = try fixture("get_account", as: PlanAndCredits.self)
        #expect(details.plan == nil)
        let creator = try #require(details.plans.first)
        #expect(SettingsModel.price(of: creator).hasSuffix(" a month"))
        var yearly = creator
        yearly.interval = .year
        yearly.price = Money(amount: "99.50", currency: "USD")
        #expect(SettingsModel.price(of: yearly) == "$99.50 a year")
        yearly.price = Money(amount: "120.00", currency: "USD")
        #expect(SettingsModel.price(of: yearly) == "$120 a year")
    }

    @Test func moneyIsShownAsTheInstanceSays() throws {
        var instance = try fixture("get_instance", as: InstanceDescription.self)
        #expect(MoneyShown(nil) == .credits)
        // One of an earlier version says only who pays.
        instance.amountsIn = nil
        instance.paymentsMode = .merchant
        instance.creditsPerUsd = 100
        #expect(MoneyShown(instance).amount(1250) == "1,250 credits" && MoneyShown(instance).amount(1) == "1 credit")
        instance.paymentsMode = .owner
        #expect(MoneyShown(instance).figure(1250) == "$12.50" && MoneyShown(instance).amount(1) == "$0.01")
        #expect(MoneyShown(instance).amount(2.4) == "$0.024" && MoneyShown(instance).balance(497.6) == "$4.97")
        instance.paymentsMode = .merchant
        instance.amountsIn = .dollars
        #expect(MoneyShown(instance).amount(1250) == "$12.50" && !MoneyShown(instance).ownerPays)
        instance.amountsIn = .credits
        #expect(MoneyShown(instance) == .credits)
        instance.amountsIn = .dollars
        instance.creditsPerUsd = nil
        #expect(MoneyShown(instance) == .credits)
    }

    @Test func aBudgetIsReadFromItsAmounts() {
        let half = Budget(BudgetSummary(granted: "5.00", spent: "2.50", available: "2.50", currency: "USD"))
        #expect(half.used == 0.5 && half.available == 2.5)
        #expect(Budget(BudgetSummary(granted: "0", spent: "0", available: "0", currency: "USD")).used == 0)
    }

    @Test func usagePreferencesAndPrivacyDecode() throws {
        let usage = try fixture("get_usage", as: Usage.self)
        #expect(usage.summary.byApp.reduce(0) { $0 + $1.credits } == usage.summary.credits)
        let preferences = try fixture("get_preferences", as: Preferences.self)
        #expect(preferences.defaultAspect == .v16x9)
        #expect(!preferences.adultContent)
        let privacy = try fixture("get_privacy", as: PrivacyDescription.self)
        #expect(privacy.tiers.contains { $0.status == "Planned, not available" })
    }
}
