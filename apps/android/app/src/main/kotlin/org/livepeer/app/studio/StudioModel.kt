package org.livepeer.app.studio

import org.livepeer.app.api.ApiError
import org.livepeer.app.generated.Api
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationInputRole
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.StudioSlot
import org.livepeer.app.generated.StudioSlotAccepts
import org.livepeer.app.generated.GenerationState
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.StudioMedium
import org.livepeer.app.generated.StudioMode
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
    val made: Map<MediaKind, List<Generation>> = emptyMap(),
    /** What one result of the current draft costs, once quoted. */
    val quote: Int? = null,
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
    /** The first slot Generate is waiting for. */
    val missing: StudioSlot? get() = slots.withIndex().firstOrNull { (index, slot) -> slot.required && draft.inputs.getOrNull(index) == null }?.value
    /** The capability the draft runs: once it has an input, the one that can take it. */
    val app: String? get() = mode?.let { if (draft.hasInput) it.inputApp ?: it.app else it.app }
    val ready: Boolean get() = mode?.available == true && draft.canGenerate && missing == null && sending == null && !generating

    /** The draft with a slot filled, or emptied with null. */
    fun withInput(index: Int, item: MediaItem?): StudioDraft =
        if (index !in slots.indices) draft else draft.copy(inputs = slots.indices.map { if (it == index) item else draft.inputs.getOrNull(it) })
    val cost: Int? get() = quote?.let { it * draft.variants }
    val rendering: Boolean get() = made.values.flatten().any { it.state == GenerationState.Queued || it.state == GenerationState.Running }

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
        return StudioDraft(mode = mode?.value.orEmpty(), aspect = medium?.aspects?.firstOrNull()?.value, durationSeconds = mode?.durations?.firstOrNull(), resolution = medium?.resolutions?.firstOrNull()?.value)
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
    fun switchedAccount() = _state.update { it.copy(made = emptyMap(), generating = false, error = null) }

    fun choose(kind: MediaKind) = _state.update { it.copy(kind = kind, error = null) }

    fun setDraft(draft: StudioDraft) = _state.update { it.copy(drafts = it.drafts + (it.kind to draft)) }

    /** Opens a medium with words to start from, as "Open in the studio" does from a conversation. */
    fun open(kind: MediaKind, prompt: String) = _state.update { state ->
        // Once loaded, a medium the instance doesn't offer keeps the studio on the one it's showing.
        val target = if (state.loading || state.mediums.any { it.kind == kind }) kind else state.kind
        val draft = (state.drafts[target] ?: state.fresh(target)).copy(prompt = prompt)
        state.copy(kind = target, drafts = state.drafts + (target to draft))
    }

    /** Fills a slot of the current draft, or empties it with null. */
    fun setInput(index: Int, item: MediaItem?) = _state.update { it.copy(drafts = it.drafts + (it.kind to it.withInput(index, item)), error = null) }

    /** Sends a file from the phone to the library and puts it in a slot. [upload] answers null when it didn't arrive. */
    suspend fun fill(index: Int, upload: suspend () -> MediaItem?) {
        val before = _state.value
        if (before.sending != null) return
        _state.update { it.copy(sending = index) }
        try {
            val item = upload() ?: return
            // The draft may have moved on while the file was on its way.
            _state.update { if (it.kind == before.kind && it.draft.mode == before.draft.mode) it.copy(drafts = it.drafts + (it.kind to it.withInput(index, item))) else it }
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
        val app = state.app ?: return _state.update { it.copy(quote = null) }
        val quote = runCatching { api.quoteGeneration(state.kind.value, app, state.draft.durationSeconds, state.draft.resolution) }.getOrNull()
        _state.update { it.copy(quote = quote?.credits?.toInt()) }
    }

    /** Starts the draft, once per variant. Each result appears at once and renders in place. */
    suspend fun generate(): Boolean {
        val state = _state.value
        val app = state.app ?: return false
        if (!state.ready) return false
        _state.update { it.copy(generating = true, error = null) }
        val draft = state.draft
        val kind = state.kind
        // Each input goes by its library id, under what its slot is for.
        val filled = state.slots.mapIndexedNotNull { index, slot -> draft.inputs.getOrNull(index)?.let { slot.role to it.id } }
        val ids = { role: GenerationInputRole -> filled.filter { it.first == role }.map { it.second } }
        return try {
            val started = coroutineScope {
                (1..draft.variants).map {
                    async {
                        api.createGeneration(
                            kind.value, app, draft.prompt.trim(), draft.aspect, draft.durationSeconds, draft.resolution,
                            firstFrame = ids(GenerationInputRole.FirstFrame).firstOrNull(), lastFrame = ids(GenerationInputRole.LastFrame).firstOrNull(),
                            references = ids(GenerationInputRole.Reference).ifEmpty { null }, source = ids(GenerationInputRole.Source).firstOrNull(),
                        )
                    }
                }.awaitAll()
            }
            _state.update { it.copy(generating = false, made = it.made + (kind to started + it.made[kind].orEmpty())) }
            true
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            // The instance says which input it couldn't use, in words for the person.
            val why = (error as? ApiError)?.takeIf { it.code?.startsWith("input_") == true }?.message
            _state.update { it.copy(generating = false, error = why ?: "That didn’t start. Nothing was charged — try again.") }
            false
        }
    }

    /** Follows what is rendering until it finishes: quick at first, then backing off. */
    suspend fun follow() {
        val started = TimeSource.Monotonic.markNow()
        while (_state.value.rendering) {
            val elapsed = started.elapsedNow()
            delay(if (elapsed < 10.seconds) 700.milliseconds else if (elapsed < 30.seconds) 1500.milliseconds else if (elapsed < 90.seconds) 3.seconds else 5.seconds)
            val pending = _state.value.made.values.flatten().filter { it.state == GenerationState.Queued || it.state == GenerationState.Running }
            val fresh = coroutineScope { pending.map { async { runCatching { api.getGeneration(it.id) }.getOrNull() } }.awaitAll() }.filterNotNull().associateBy { it.id }
            _state.update { state -> state.copy(made = state.made.mapValues { (_, list) -> list.map { fresh[it.id] ?: it } }) }
        }
    }

    /** Puts a result's words back in the draft, to change and try again. */
    fun reuse(generation: Generation) = setDraft(_state.value.draft.copy(prompt = generation.request.prompt))
}
