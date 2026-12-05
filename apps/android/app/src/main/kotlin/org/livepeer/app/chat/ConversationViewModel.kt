package org.livepeer.app.chat

import org.livepeer.app.composer.ComposerDefaults
import org.livepeer.app.composer.draft
import org.livepeer.app.composer.taking
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import org.livepeer.app.api.ApiError
import org.livepeer.app.api.attempt
import org.livepeer.app.generated.Api
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationState
import org.livepeer.app.generated.Message
import org.livepeer.app.generated.AgentMessageState
import org.livepeer.app.home.Draft
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TimeSource

data class ConversationState(
    /** Null until the first read, when the screen was opened by id alone. */
    val conversation: Conversation? = null,
    val generations: Map<String, Generation> = emptyMap(),
    /** How each capability reads where it did a piece of work, keyed by app. */
    val labels: Map<String, String> = emptyMap(),
    val draft: Draft = Draft(),
    val sending: Boolean = false,
    val sendError: String? = null,
    /** Set when the conversation can't be read at all. */
    val loadFailed: Boolean = false,
    /** Set when the conversation is neither on the instance nor on this phone. */
    val nowhere: Nowhere? = null,
    /** Shots the instance no longer knows, so a conversation opened from the phone doesn't wait on them. */
    val lostGenerations: Set<String> = emptySet(),
) {
    private val generationIds: List<String>
        get() = conversation?.messages.orEmpty().flatMap { (it as? Message.Agent)?.value?.generationIds.orEmpty() }

    val pendingGenerations: List<String>
        // One that has ended is not waited on again.
        get() = generationIds.filter { id -> id !in lostGenerations && generations[id]?.inFlight != false }

    /** True while there is something to wait for: a turn in progress or a shot still rendering. */
    val working: Boolean
        get() = conversation == null || pendingGenerations.isNotEmpty() || conversation.messages.any { (it as? Message.Agent)?.value?.state == AgentMessageState.Working }
}

/** Nowhere to be found, with whether the instance keeps chats: the two cases read differently. */
data class Nowhere(val instanceKeepsChats: Boolean)

/**
 * One conversation, kept current while the agent works. `chats` is this phone's own copies for the person and
 * account the app is working in, null for a guest.
 */
class ConversationViewModel(private val api: Api, private val id: String, seed: Conversation?, private val chats: DeviceChats.Scope? = null, private val defaults: StateFlow<ComposerDefaults> = MutableStateFlow(ComposerDefaults())) : ViewModel() {
    private var readFromPhone = false
    private var lastKept: KeptChat? = null

    private val _state = MutableStateFlow(ConversationState(conversation = seed, draft = seed?.let { carriedOn(it, defaults.value) } ?: defaults.value.draft()))
    val state: StateFlow<ConversationState> = _state

    init {
        // The person's shape and length. A composer they haven't moved off the old ones follows a change.
        viewModelScope.launch {
            var held = defaults.value
            defaults.collect { next ->
                _state.update { it.copy(draft = it.draft.taking(next, replacing = held)) }
                held = next
            }
        }
    }

    fun setDraft(draft: Draft) = _state.update { it.copy(draft = draft) }

    /**
     * Follows the conversation until nothing is in progress: quick at first, then backing off, as a
     * long render doesn't need watching closely. Ends when the caller is cancelled, which the screen
     * does when it is no longer in front.
     */
    suspend fun follow() {
        if (_state.value.labels.isEmpty()) {
            runCatching { api.listCapabilityLabels() }.onSuccess { all -> _state.update { it.copy(labels = all.associate { label -> label.app to label.work }) } }
        }
        readPhoneCopy()
        val started = TimeSource.Monotonic.markNow()
        var ended = _state.value.generations.values.filter { it.state == GenerationState.Failed || it.state == GenerationState.Succeeded }.map { it.id }
        while (true) {
            refresh(ended)
            ended = emptyList()
            if (!_state.value.working || _state.value.loadFailed || _state.value.nowhere != null) return
            val elapsed = started.elapsedNow()
            delay(if (elapsed < 10.seconds) 700.milliseconds else if (elapsed < 30.seconds) 1500.milliseconds else if (elapsed < 90.seconds) 3.seconds else 5.seconds)
        }
    }

    /**
     * The phone's copy is read before anything is asked of the instance: what is kept here must never be
     * written over by a thinner copy, and a conversation the instance has forgotten opens from here alone.
     */
    private suspend fun readPhoneCopy() {
        if (readFromPhone) return
        readFromPhone = true
        val kept = chats?.read(id) ?: return
        lastKept = kept
        _state.update {
            val conversation = it.conversation?.let { seed -> ChatHistory.merge(local = kept.conversation, fromInstance = seed) } ?: kept.conversation
            it.copy(conversation = conversation, generations = kept.generations + it.generations, draft = if (it.conversation == null) carriedOn(conversation, defaults.value) else it.draft)
        }
    }

    /**
     * `ended` names shots the phone kept as ended, asked about once as the conversation opens. What the phone kept
     * may be behind what the instance knows: a cost settled or given back, or the address a video plays from,
     * which copies kept before videos could be played don't have. What the instance no longer has stays as it
     * was kept.
     */
    private suspend fun refresh(ended: List<String> = emptyList()) {
        try {
            val fresh = api.getConversation(id)
            _state.update {
                it.copy(conversation = it.conversation?.let { local -> ChatHistory.merge(local, fresh) } ?: fresh, loadFailed = false, nowhere = null, draft = if (it.conversation == null) carriedOn(fresh, defaults.value) else it.draft)
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: ApiError) {
            if (error.isSignedOut) {
                _state.update { it.copy(loadFailed = true) }
                return
            }
            if (error.status != 404) return
            // Forgotten by the instance. With a copy here it carries on from the phone; the next message brings
            // it back. With none, it is nowhere, and the screen says which kind of nowhere.
            if (_state.value.conversation == null) {
                val keeps = runCatching { api.getPrivacy().retainsChats }.getOrDefault(false)
                _state.update { it.copy(nowhere = Nowhere(keeps)) }
                return
            }
        } catch (error: Exception) {
            if (_state.value.conversation == null) _state.update { it.copy(loadFailed = true) }
            return // A dropped poll is retried on the next turn of the loop.
        }
        val read = coroutineScope {
            (_state.value.pendingGenerations + ended).map { id ->
                async {
                    try {
                        id to Result.success(api.getGeneration(id))
                    } catch (error: CancellationException) {
                        throw error
                    } catch (error: Exception) {
                        id to Result.failure(error)
                    }
                }
            }.awaitAll()
        }
        val found = read.mapNotNull { it.second.getOrNull() }
        val lost = read.filter { (it.second.exceptionOrNull() as? ApiError)?.status == 404 }.map { it.first }
        if (found.isNotEmpty()) settle(found)
        if (lost.isNotEmpty()) _state.update { it.copy(lostGenerations = it.lostGenerations + lost) }
        keepOnPhone()
    }

    /** Keeps what is on screen once the agent has finished its turn; nothing is kept while it is still deciding. */
    private suspend fun keepOnPhone() {
        val conversation = _state.value.conversation ?: return
        if (chats == null || !conversation.messages.all { it.isFinished }) return
        val chat = KeptChat(conversation, _state.value.generations.filterValues(DeviceChats::finished))
        if (chat == lastKept) return
        chats.keep(chat)
        lastKept = chat
    }

    /** Cancels a shot that is still waiting. One a runner took in the meantime is read again, and shows as being made. */
    fun cancel(generation: Generation) {
        viewModelScope.launch {
            val fresh = try {
                api.cancelGeneration(generation.id)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                // Anything else: still waiting as far as anyone knows, and the tile keeps its Cancel.
                if ((error as? ApiError)?.code != "already_started") return@launch
                attempt { api.getGeneration(generation.id) } ?: return@launch
            }
            settle(listOf(fresh))
            keepOnPhone()
        }
    }

    /** Takes newer readings of some shots. One that has ended stays ended, whatever order the answers arrive in. */
    private fun settle(fresh: List<Generation>) = _state.update { state ->
        state.copy(generations = state.generations + fresh.filter { state.generations[it.id]?.let { known -> known.inFlight || !it.inFlight } ?: true }.associateBy { it.id })
    }

    fun retry() {
        _state.update { it.copy(loadFailed = false, nowhere = null) }
        viewModelScope.launch { follow() }
    }

    fun send() {
        val draft = _state.value.draft
        if (!draft.canSend || _state.value.sending) return
        _state.update { it.copy(sending = true, sendError = null) }
        viewModelScope.launch {
            try {
                val fresh = api.sendMessage(
                    id,
                    text = draft.text,
                    app = draft.app,
                    aspect = if (draft.isVideo) draft.aspect else null,
                    durationSeconds = if (draft.isVideo) draft.durationSeconds.toDouble() else null,
                    attachmentIds = draft.attachments.map { it.id }.ifEmpty { null },
                    agentModel = draft.model,
                    characterSlug = draft.cast?.slug,
                    // What was said so far goes with every message: the instance reads it only if it has forgotten the rest.
                    history = _state.value.conversation?.let { ChatHistory.json(ChatHistory.historyOf(it)) },
                )
                _state.update { it.copy(conversation = it.conversation?.let { local -> ChatHistory.merge(local, fresh) } ?: fresh, sending = false, draft = draft.carriedOn(defaults.value)) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(sending = false, sendError = "That message didn’t send. Try again.") }
            }
        }
    }
}

/**
 * A conversation carries on as it was: the same model runs the agent, and a cast character stays cast so
 * the next message can direct them further.
 */
private fun carriedOn(conversation: Conversation, defaults: ComposerDefaults): Draft {
    val last = conversation.messages.filterIsInstance<Message.User>().lastOrNull()?.value ?: return defaults.draft()
    return defaults.draft().copy(cast = last.cast, model = last.agentModel)
}
