import Foundation

/// How this instance shows money: credits where people buy them, and dollars where its owner pays the
/// network's price. Every balance and price arrives in credits; this is the one place they become words.
nonisolated struct MoneyShown: Equatable, Sendable {
    /// How many credits are a dollar, where amounts are shown in dollars. Nil where they are shown in credits.
    let creditsPerUsd: Double?

    static let credits = MoneyShown(creditsPerUsd: nil)

    init(creditsPerUsd: Double?) { self.creditsPerUsd = creditsPerUsd }

    /// An instance of an earlier version doesn't give the rate. Its amounts stay in credits, so none is wrong.
    init(_ description: InstanceDescription?) {
        let rate = description?.creditsPerUsd ?? 0
        self.init(creditsPerUsd: description?.paymentsMode == .owner && rate > 0 ? rate : nil)
    }

    /// Nobody buys anything here: a person has a budget, and there are no plans.
    var ownerPays: Bool { creditsPerUsd != nil }

    /// An amount as a bare figure: "1,250", or "$12.50".
    func figure(_ credits: Double) -> String {
        creditsPerUsd.map { Self.price(credits / $0) } ?? Int(credits.rounded(.down)).formatted()
    }

    /// The same, in a sentence: "1,250 credits", or "$12.50".
    func amount(_ credits: Double) -> String {
        ownerPays ? figure(credits) : "\(figure(credits)) \(Int(credits.rounded(.down)) == 1 ? "credit" : "credits")"
    }

    /// What someone has left, never said as more than it is: to the cent below, or the whole credit.
    func balance(_ credits: Double) -> String {
        guard let rate = creditsPerUsd else { return figure(credits) }
        return Self.usd(((credits / rate) * 100 + 1e-9).rounded(.down) / 100)
    }

    /// A third place is shown only where it says something: a picture can cost $0.024.
    static func price(_ amount: Double) -> String {
        amount.formatted(.currency(code: "USD").locale(Locale(identifier: "en_US")).precision(.fractionLength(2 ... 3)))
    }

    static func usd(_ amount: Double) -> String {
        amount.formatted(.currency(code: "USD").locale(Locale(identifier: "en_US")))
    }
}
