extension ReportReason {
    /// The reasons a person can choose, in the order the report tray lists them.
    static let offered: [ReportReason] = [.sexual, .hateful, .violent, .impersonation, .spam, .other]

    /// The longest note a report carries; the instance cuts anything longer.
    static let noteLimit = 500

    var label: String {
        switch self {
        case .sexual: "Sexual content"
        case .hateful: "Hateful or harassing"
        case .violent: "Violent or dangerous"
        case .impersonation: "Pretends to be a real person"
        case .spam: "Spam or a scam"
        case .other, .unknown: "Something else"
        }
    }
}
