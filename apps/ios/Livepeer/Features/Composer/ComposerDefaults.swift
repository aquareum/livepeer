import Foundation

/// The shape and length a person likes a new video to start at, from their preferences. Until the instance
/// has answered, for a guest, and when it can't be read, a composer starts at 16:9 and 5 seconds.
struct ComposerDefaults: Equatable {
    var aspect = "16:9"
    var durationSeconds: Double = 5

    init() {}

    init(aspect: String, durationSeconds: Double) {
        self.aspect = aspect
        self.durationSeconds = durationSeconds
    }

    /// A shape this build doesn't know leaves the shape where it starts.
    init(_ preferences: Preferences) {
        if preferences.defaultAspect != .unknown { aspect = preferences.defaultAspect.rawValue }
        durationSeconds = preferences.defaultDuration
    }
}

extension Draft {
    /// A composer with nothing in it yet, at the person's shape and length.
    init(startingFrom defaults: ComposerDefaults) {
        self.init(aspect: defaults.aspect, durationSeconds: defaults.durationSeconds)
    }

    /// Takes a change of defaults. A shape or length the person has moved off the old default stays theirs.
    mutating func take(_ defaults: ComposerDefaults, replacing old: ComposerDefaults) {
        if aspect == old.aspect { aspect = defaults.aspect }
        if durationSeconds == old.durationSeconds { durationSeconds = defaults.durationSeconds }
    }
}
