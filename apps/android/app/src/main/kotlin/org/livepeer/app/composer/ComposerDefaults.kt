package org.livepeer.app.composer

import org.livepeer.app.generated.Preferences
import org.livepeer.app.generated.PreferencesDefaultAspect
import org.livepeer.app.home.Draft

/**
 * The shape and length a person likes a new video to start at, from their preferences. Until the instance
 * has answered, for a guest, and when it can't be read, a composer starts at 16:9 and 5 seconds.
 */
data class ComposerDefaults(val aspect: String = "16:9", val durationSeconds: Int = 5) {
    companion object {
        /** A shape this build doesn't know leaves the shape where it starts. */
        fun from(preferences: Preferences): ComposerDefaults = ComposerDefaults(
            aspect = if (preferences.defaultAspect == PreferencesDefaultAspect.Unknown) ComposerDefaults().aspect else preferences.defaultAspect.value,
            durationSeconds = preferences.defaultDuration.toInt(),
        )
    }
}

/** A composer with nothing in it yet, at the person's shape and length. */
fun ComposerDefaults.draft(): Draft = Draft(aspect = aspect, durationSeconds = durationSeconds)

/** Takes a change of defaults. A shape or length the person has moved off the old default stays theirs. */
fun Draft.taking(defaults: ComposerDefaults, replacing: ComposerDefaults): Draft = copy(
    aspect = if (aspect == replacing.aspect) defaults.aspect else aspect,
    durationSeconds = if (durationSeconds == replacing.durationSeconds) defaults.durationSeconds else durationSeconds,
)

/** Where a studio draft's shape and length start. */
data class StudioStart(val aspect: String?, val durationSeconds: Double?)

/**
 * The person's defaults are about video, so only a video takes them, and only where the medium lists that
 * shape and the mode that length. Anything else starts at the first on offer.
 */
fun studioStart(video: Boolean, aspects: List<String>?, durations: List<Double>?, defaults: ComposerDefaults): StudioStart = StudioStart(
    aspect = if (video && aspects?.contains(defaults.aspect) == true) defaults.aspect else aspects?.firstOrNull(),
    durationSeconds = defaults.durationSeconds.toDouble().takeIf { video && durations?.contains(it) == true } ?: durations?.firstOrNull(),
)
