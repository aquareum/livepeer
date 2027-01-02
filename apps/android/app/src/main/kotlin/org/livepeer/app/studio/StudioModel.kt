package org.livepeer.app.studio

import org.livepeer.app.account.MoneyShown
import org.livepeer.app.composer.ComposerDefaults
import org.livepeer.app.composer.StudioStart
import org.livepeer.app.composer.studioStart
import org.livepeer.app.api.ApiError
import org.livepeer.app.api.attempt
import org.livepeer.app.chat.canRetry
import org.livepeer.app.chat.inFlight
import org.livepeer.app.generated.Api
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationInputRole
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.StudioSlot
import org.livepeer.app.generated.StudioSlotAccepts
import org.livepeer.app.generated.GenerationRequestAspect
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Quote
import org.livepeer.app.generated.StudioMedium
import org.livepeer.app.generated.StudioMode
import org.livepeer.app.generated.VideoResolution
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TimeSource

/** Whether something in the library can fill this slot. */
fun StudioSlot.takes(item: MediaItem): Boolean = accepts.any { it.value == item.kind.value }

/** "picture", "video" or "picture or video": what the slot takes, in words. */
val StudioSlot.wants: String
    get() {
        val kinds = accepts.filter { it != StudioSlotAccepts.Unknown }
        return if (kinds.size > 1) "picture or video" else if (kinds.firstOrNull() == StudioSlotAccepts.Video) "video" else "picture"
    }

/** The label with its article, as in "Add a first frame". */
val StudioSlot.named: String get() = label.lowercase().let { "${if (it.take(1) in "aeiou") "an" else "a"} $it" }

/** The still a result shows before it has one of its own: what it was changed from, or where it starts. */
val Generation.inputStill: String? get() = inputs.firstNotNullOfOrNull { it.image }

/** One studio draft: the words, the mode, its inputs and the settings for one medium. */
data class StudioDraft(
    val mode: String,
    val prompt: String = "",
    /** What fills each of the mode's slots, in their order. Each is something in the library. */
    val inputs: List<MediaItem?> = emptyList(),
    val aspect: String? = null,
    val durationSeconds: Double? = null,
    val resolution: String? = null,
    val variants: Int = 1,
) {
    val canGenerate: Boolean get() = prompt.isNotBlank()
    val hasInput: Boolean get() = inputs.any { it != null }
}

data class StudioState(
    val loading: Boolean = true,
    val failed: Boolean = false,
    val mediums: List<StudioMedium> = emptyList(),
    val kind: MediaKind = MediaKind.Video,
    val drafts: Map<MediaKind, StudioDraft> = emptyMap(),
    /** The person's shape and length for a new video. */
    val defaults: ComposerDefaults = ComposerDefaults(),
    val made: Map<MediaKind, List<Generation>> = emptyMap(),
    /** The instance's price for one result of the current draft, once quoted. */
    val quoted: Quote? = null,
    val generating: Boolean = false,
    /** Which slot a file from the phone is on its way to, while it is. */
    val sending: Int? = null,
    /** Why the last Generate didn't start, in words for the person. */
    val error: String? = null,
) {
    val medium: StudioMedium? get() = mediums.firstOrNull { it.kind == kind }

    val modes: List<StudioMode> get() = medium?.modes.orEmpty()
    val draft: StudioDraft get() = drafts[kind] ?: fresh(kind)
    val mode: StudioMode? get() = modes.firstOrNull { it.value == draft.mode } ?: modes.firstOrNull()
    val results: List<Generation> get() = made[kind].orEmpty()

    /** The current mode's slots. One whose purpose this build doesn't know is left out. */
    val slots: List<StudioSlot> get() = mode?.inputs.orEmpty().filter { it.role != GenerationInputRole.Unknown }
    /** The video or picture the draft changes. */
    val source: String? get() = slots.indexOfFirst { it.role == GenerationInputRole.Source }.takeIf { it >= 0 }?.let { draft.inputs.getOrNull(it)?.id }
    /** The first slot Generate is waiting for. */
    val missing: StudioSlot? get() = slots.withIndex().firstOrNull { (index, slot) -> slot.required && draft.inputs.getOrNull(index) == null }?.value
    /** The capability the draft runs: once it has an input, the one that can take it. */
    val app: String? get() = mode?.let { if (draft.hasInput) it.inputApp ?: it.app else it.app }
    /** A change to a video waits for its price, unless reading it failed: then Generate asks again. */
    val ready: Boolean get() = mode?.available == true && draft.canGenerate && missing == null && sending == null && !generating && (source == null || quoted != null || error != null)

    /** The draft with a slot filled, or emptied with null. */
    fun withInput(index: Int, item: MediaItem?): StudioDraft =
        if (index !in slots.indices) draft else draft.copy(inputs = slots.indices.map { if (it == index) item else draft.inputs.getOrNull(it) })
    /** A slot filled or emptied. The last video's price isn't the next one's, so it goes with it. */
    fun filled(index: Int, item: MediaItem?): StudioState =
        copy(drafts = drafts + (kind to withInput(index, item)), error = null, quoted = if (slots.getOrNull(index)?.role == GenerationInputRole.Source) null else quoted)
    /** What one result of the current draft costs, once quoted. */
    val quote: Double? get() = quoted?.credits
    val cost: Double? get() = quote?.let { it * draft.variants }
    val rendering: Boolean get() = made.values.flatten().any { it.inFlight }

    /** What the person may still spend this month, where they have a limit in the workspace. */
    val limitLeft: Double? get() = quoted?.limitLeft

    /**
     * Whether a balance doesn't cover the draft. The instance's quote says so for one result; the count of
     * variants is checked here.
     */
    fun short(balance: Double?): Boolean = quoted?.affordable == false || cost?.let { it > minOf(balance ?: Double.POSITIVE_INFINITY, limitLeft ?: Double.POSITIVE_INFINITY) } == true

    /**
     * Why Generate is off when the balance is short: what the person has and what the draft needs. When the
     * balance would cover it, the instance has said no for another reason, and no numbers are given. A person's own
     * limit comes first, and a member, who isn't told the workspace's balance, is told who can add to it.
     */
    fun shortfall(balance: Double?, money: MoneyShown = MoneyShown.Credits, withheldBy: String? = null): String {
        val needs = cost
        val limit = limitLeft
        if (limit != null && needs != null && needs > limit) {
            return if (limit > 0) "You have ${if (money.ownerPays) money.balance(limit) else money.amount(limit)} left of your monthly limit. Ask an owner or admin to raise it." else "You’ve reached your monthly limit. Ask an owner or admin to raise it."
        }
        if (withheldBy != null) return "$withheldBy doesn’t have enough left for this. Ask its owner to add more."
        if (needs == null || balance == null || needs <= balance) return "Your ${if (money.ownerPays) "budget" else "credits"} can’t pay for this right now."
        return "You have ${money.amount(balance)}. This needs ${money.figure(needs)}."
    }

    /** With work that was started elsewhere, or before the app closed. Still in flight, so it goes before anything finished here, in the order the instance lists it. */
    fun withOpen(open: List<Generation>): StudioState {
        val known = made.values.flatten().mapTo(mutableSetOf()) { it.id }
        return copy(made = open.filter { it.id !in known }.groupBy { it.request.kind }.entries.fold(made) { all, (kind, found) -> all + (kind to found + all[kind].orEmpty()) })
    }

    /** With newer readings of what is shown. One that has ended stays ended, whatever order the answers arrive in. */
    fun settled(fresh: List<Generation>): StudioState {
        val byId = fresh.associateBy { it.id }
        return copy(made = made.mapValues { (_, list) -> list.map { old -> byId[old.id]?.takeIf { old.inFlight || !it.inFlight } ?: old } })
    }

    /** With a new job in a failed one's place. */
    fun replaced(id: String, fresh: Generation): StudioState =
        copy(made = made.mapValues { (_, list) -> list.filterNot { it.id == fresh.id }.map { if (it.id == id) fresh else it } })

    /** The studio as the instance offers it. The operator may have taken a medium out: then it opens one that's offered. */
    fun loaded(mediums: List<StudioMedium>): StudioState {
        val open = if (mediums.any { it.kind == kind }) kind else mediums.firstOrNull()?.kind ?: kind
        return copy(loading = false, failed = false, mediums = mediums, kind = open).settled()
    }

    /** Gives a draft opened with words before the studio loaded this medium's defaults, keeping the words. */
    fun settled(): StudioState = copy(drafts = drafts.mapValues { (kind, draft) -> if (draft.mode.isEmpty()) fresh(kind).copy(prompt = draft.prompt) else draft })

    fun fresh(kind: MediaKind): StudioDraft {
        val medium = mediums.firstOrNull { it.kind == kind }
        val mode = medium?.modes?.firstOrNull()
        val start = starting(kind, mode?.value, defaults)
        return StudioDraft(mode = mode?.value.orEmpty(), aspect = start.aspect, durationSeconds = start.durationSeconds, resolution = medium?.resolutions?.firstOrNull()?.value)
    }

    /** Where a draft of this medium and mode starts, given a person's defaults. */
    fun starting(kind: MediaKind, mode: String?, defaults: ComposerDefaults): StudioStart {
        val medium = mediums.firstOrNull { it.kind == kind }
        val chosen = medium?.modes?.firstOrNull { it.value == mode } ?: medium?.modes?.firstOrNull()
        return studioStart(kind == MediaKind.Video, medium?.aspects?.map { it.value }, chosen?.durations, defaults)
    }

    /** Takes a change of defaults. A video draft still at the old shape or length follows it. */
    fun taking(next: ComposerDefaults): StudioState {
        val draft = drafts[MediaKind.Video]?.takeIf { it.mode.isNotEmpty() } ?: return copy(defaults = next)
        val before = starting(MediaKind.Video, draft.mode, defaults)
        val after = starting(MediaKind.Video, draft.mode, next)
        val moved = draft.copy(aspect = if (draft.aspect == before.aspect) after.aspect else draft.aspect, durationSeconds = if (draft.durationSeconds == before.durationSeconds) after.durationSeconds else draft.durationSeconds)
        return copy(defaults = next, drafts = drafts + (MediaKind.Video to moved))
    }
}

/**
 * The studio: one medium at a time, a draft for each, and what each has made, newest first. Which mediums
 * and modes exist, and what each runs, comes from the instance (`list_studio_mediums`), which reads the web's
 * own studio. A mode's inputs are slots the instance describes; each is filled from the library, and a file from
 * the phone joins the library first.
 */
class StudioModel(private val api: Api) {
    private val _state = MutableStateFlow(StudioState())
    val state: StateFlow<StudioState> = _state
    /** Failed results being made again, so a second tap doesn't start a second job. */
    private val retrying = mutableSetOf<String>()
    /** Goes up when the app works in another account: an answer to a question asked in the last one is dropped. */
    @Volatile private var era = 0

    suspend fun load() {
        try {
            val mediums = api.listStudioMediums()
            _state.update { it.loaded(mediums) }
            requote()
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            _state.update { it.copy(loading = false, failed = it.mediums.isEmpty()) }
        }
    }

    /** The app now works in another account: what was made in the last one isn't this one's to show. */
    fun switchedAccount() {
        era += 1
        _state.update { it.copy(made = emptyMap(), generating = false, error = null) }
    }

    /** The person's shape and length for a new video, read from their preferences. */
    suspend fun take(defaults: ComposerDefaults) {
        if (_state.value.defaults == defaults) return
        _state.update { it.taking(defaults) }
        requote()
    }

    fun choose(kind: MediaKind) = _state.update { it.copy(kind = kind, error = null) }

    fun setDraft(draft: StudioDraft) = _state.update { it.copy(drafts = it.drafts + (it.kind to draft)) }

    /** Opens a medium with words to start from, as "Open in Create" does from a conversation. */
    fun open(kind: MediaKind, prompt: String) = _state.update { state ->
        // Once loaded, a medium the instance doesn't offer keeps the studio on the one it's showing.
        val target = if (state.loading || state.mediums.any { it.kind == kind }) kind else state.kind
        val draft = (state.drafts[target] ?: state.fresh(target)).copy(prompt = prompt)
        state.copy(kind = target, drafts = state.drafts + (target to draft))
    }

    /** Fills a slot of the current draft, or empties it with null. */
    fun setInput(index: Int, item: MediaItem?) = _state.update { it.filled(index, item) }

    /** Sends a file from the phone to the library and puts it in a slot. [upload] answers null when it didn't arrive. */
    suspend fun fill(index: Int, upload: suspend () -> MediaItem?) {
        val before = _state.value
        if (before.sending != null) return
        _state.update { it.copy(sending = index) }
        try {
            val item = upload() ?: return
            // The draft may have moved on while the file was on its way.
            _state.update { if (it.kind == before.kind && it.draft.mode == before.draft.mode) it.filled(index, item) else it }
        } finally {
            _state.update { it.copy(sending = null) }
        }
    }

    /** Changes mode, keeping the words and the shape. Another mode's inputs don't carry over. */
    fun choose(mode: StudioMode) {
        val draft = _state.value.draft
        val durations = mode.durations
        setDraft(draft.copy(mode = mode.value, inputs = if (mode.value == draft.mode) draft.inputs else emptyList(), durationSeconds = if (durations == null) null else draft.durationSeconds?.takeIf { it in durations } ?: durations.firstOrNull()))
    }

    /** Reads the price of one result again, after anything that changes it. */
    suspend fun requote() {
        val state = _state.value
        val app = state.app ?: return _state.update { it.copy(quoted = null) }
        // Changing a video costs by how long that video is.
        try {
            val quoted = api.quoteGeneration(state.kind.value, app, state.draft.durationSeconds, state.draft.resolution, state.source)
            // An answer about a video that has since been changed isn't this one's.
            _state.update { if (it.source == state.source) it.copy(quoted = quoted) else it }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            // A video the model can't change is refused here, before it is paid for.
            _state.update { if (it.source != state.source) it else it.copy(quoted = null, error = if (state.source != null) words(error) else it.error) }
        }
    }

    /** Starts the draft, once per variant. Each result appears at once and renders in place. */
    suspend fun generate(): Boolean {
        val state = _state.value
        val app = state.app ?: return false
        if (!state.ready) return false
        // What a change costs depends on the video, so it never starts before its price has been shown.
        if (state.source != null && state.quoted == null) {
            _state.update { it.copy(error = null) }
            requote()
            return false
        }
        _state.update { it.copy(generating = true, error = null) }
        val draft = state.draft
        val kind = state.kind
        // Each input goes by its library id, under what its slot is for.
        val filled = state.slots.mapIndexedNotNull { index, slot -> draft.inputs.getOrNull(index)?.let { slot.role to it.id } }
        val ids = { role: GenerationInputRole -> filled.filter { it.first == role }.map { it.second } }
        val asked = era
        try {
            // Each variant is its own request: some may start while another is refused.
            val outcomes = coroutineScope {
                (1..draft.variants).map {
                    async {
                        try {
                            Result.success(
                                api.createGeneration(
                                    kind.value, app, draft.prompt.trim(), draft.aspect, draft.durationSeconds, draft.resolution,
                                    firstFrame = ids(GenerationInputRole.FirstFrame).firstOrNull(), lastFrame = ids(GenerationInputRole.LastFrame).firstOrNull(),
                                    references = ids(GenerationInputRole.Reference).ifEmpty { null }, source = ids(GenerationInputRole.Source).firstOrNull(),
                                ),
                            )
                        } catch (error: CancellationException) {
                            throw error
                        } catch (error: Exception) {
                            Result.failure(error)
                        }
                    }
                }.awaitAll()
            }
            if (asked != era) return false
            val started = outcomes.mapNotNull { it.getOrNull() }
            val why = outcomes.firstNotNullOfOrNull { it.exceptionOrNull() }?.let(::words)
            // Open work may have been read meanwhile, and one of these with it: each is shown once.
            _state.update { it.copy(made = it.made + (kind to (started + it.made[kind].orEmpty()).distinctBy { made -> made.id }), error = why) }
            return started.isNotEmpty()
        } finally {
            if (asked == era) _state.update { it.copy(generating = false) }
        }
    }

    /** Shows work started before the studio was opened, or while the app was away, so it is followed again. */
    suspend fun findOpen() {
        val asked = era
        val open = attempt { api.listGenerations(open = true) } ?: return
        if (asked == era) _state.update { it.withOpen(open) }
    }

    /** Cancels one that is still waiting. One a runner took in the meantime is read again, and shows as being made. */
    suspend fun cancel(generation: Generation) {
        val fresh = try {
            api.cancelGeneration(generation.id)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            // Anything else: still waiting as far as anyone knows, and the tile keeps its Cancel.
            if ((error as? ApiError)?.code != "already_started") return
            attempt { api.getGeneration(generation.id) } ?: return
        }
        _state.update { it.settled(listOf(fresh)) }
    }

    /** The same request again as a new job, in the failed one's place. A failed job is never run a second time. */
    suspend fun retry(generation: Generation): Boolean {
        if (!generation.canRetry || !retrying.add(generation.id)) return false
        _state.update { it.copy(error = null) }
        val request = generation.request
        return try {
            val fresh = api.createGeneration(
                request.kind.value, request.app, request.prompt,
                request.aspect.takeIf { it != GenerationRequestAspect.Unknown }?.value, request.durationSeconds,
                request.resolution?.takeIf { it != VideoResolution.Unknown }?.value, request.negativePrompt,
                firstFrame = request.firstFrame, lastFrame = request.lastFrame, references = request.references, source = request.source,
            )
            _state.update { it.replaced(generation.id, fresh) }
            true
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            _state.update { it.copy(error = words(error)) }
            false
        } finally {
            retrying.remove(generation.id)
        }
    }

    /** Follows what is rendering until it finishes: quick at first, then backing off. */
    suspend fun follow() {
        val started = TimeSource.Monotonic.markNow()
        while (_state.value.rendering) {
            val elapsed = started.elapsedNow()
            delay(if (elapsed < 10.seconds) 700.milliseconds else if (elapsed < 30.seconds) 1500.milliseconds else if (elapsed < 90.seconds) 3.seconds else 5.seconds)
            // One that has succeeded or failed is never asked about again.
            val pending = _state.value.made.values.flatten().filter { it.inFlight }
            val fresh = coroutineScope { pending.map { async { attempt { api.getGeneration(it.id) } } }.awaitAll() }.filterNotNull()
            _state.update { it.settled(fresh) }
        }
    }

    /** Puts a result's words back in the draft, to change and try again. */
    fun reuse(generation: Generation) = setDraft(_state.value.draft.copy(prompt = generation.request.prompt))

    companion object {
        private val refusals = setOf("insufficient_credits", "account_paused", "too_many_in_progress", "busy", "not_available")

        /**
         * Why a generation didn't start. A refusal the instance explains is shown in its own words: not enough
         * credits, too many in flight, an input it couldn't use.
         */
        fun words(error: Throwable): String {
            val refused = error as? ApiError
            val code = refused?.code
            return if (code != null && (code in refusals || code.startsWith("input_"))) refused.message else "That didn’t start. Nothing was charged — try again."
        }
    }
}
