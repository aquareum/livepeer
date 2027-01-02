import Foundation

/// How this instance shows money: in dollars, or in credits to the customers of one whose
/// owner chose that. Every balance and price arrives in credits; this is the one place they become words.
nonisolated struct MoneyShown: Equatable, Sendable {
    /// How many credits are a dollar, where amounts are shown in dollars. Nil where they are shown in credits.
    let creditsPerUsd: Double?

    /// Nobody buys anything here: a person has a budget, and there are no plans.
    let ownerPays: Bool

    static let credits = MoneyShown(creditsPerUsd: nil)

    init(creditsPerUsd: Double?, ownerPays: Bool = false) {
        self.creditsPerUsd = creditsPerUsd
        self.ownerPays = ownerPays
    }

    /// An instance of an earlier version doesn't say what it shows, which was dollars only where its owner pays. One
    /// older still doesn't give the rate. Its amounts stay in credits, so none is wrong.
    init(_ description: InstanceDescription?) {
        let rate = description?.creditsPerUsd ?? 0
        let owner = description?.paymentsMode == .owner && rate > 0
        let dollars = description?.amountsIn.map { $0 == .dollars } ?? owner
        self.init(creditsPerUsd: dollars && rate > 0 ? rate : nil, ownerPays: owner)
    }

    var inCredits: Bool { creditsPerUsd == nil }

    /// An amount as a bare figure: "1,250", or "$12.50".
    func figure(_ credits: Double) -> String {
        creditsPerUsd.map { Self.price(credits / $0) } ?? Int(credits.rounded(.down)).formatted()
    }

    /// The same, in a sentence: "1,250 credits", or "$12.50".
    func amount(_ credits: Double) -> String {
        inCredits ? "\(figure(credits)) \(Int(credits.rounded(.down)) == 1 ? "credit" : "credits")" : figure(credits)
    }

    /// What someone has left, never said as more than it is: to the cent below, or the whole credit.
    func balance(_ credits: Double) -> String {
        guard let rate = creditsPerUsd else { return figure(credits) }
        return Self.usd(((credits / rate) * 100 + 1e-9).rounded(.down) / 100)
    }

    /// What is left, said aloud: "1,250 credits", or "$12.50".
    func spokenBalance(_ credits: Double) -> String { inCredits ? amount(credits) : balance(credits) }

    /// A third place is shown only where it says something: a picture can cost $0.024.
    static func price(_ amount: Double) -> String {
        amount.formatted(.currency(code: "USD").locale(Locale(identifier: "en_US")).precision(.fractionLength(2 ... 3)))
    }

    static func usd(_ amount: Double) -> String {
        amount.formatted(.currency(code: "USD").locale(Locale(identifier: "en_US")))
    }
}

extension PlanAllowance {
    /// "$20.00 to spend a month", or "2,000 credits a month".
    nonisolated func line(in money: MoneyShown) -> String {
        "\(money.amount(credits)) \(money.inCredits ? "a" : "to spend a") \(period == .year ? "year" : "month")"
    }
}
