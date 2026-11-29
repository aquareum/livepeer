package org.livepeer.app.chat

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.livepeer.app.generated.AgentMessageState
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.ConversationSummary
import org.livepeer.app.generated.Message

/**
 * The rules for a conversation that lives in two places: on the instance for a while, and on this phone.
 * They are the web's (`packages/user-app/src/chat/chat-history.ts`), so a conversation reads the same on both.
 */
object ChatHistory {
    /** The most of a conversation a message carries: more than the agent reads, few enough to stay small. */
    const val ENTRIES = 16
    const val ENTRY_CHARACTERS = 2000

    /** One message as a device keeps it for the instance: who said it and the words. */
    data class Entry(val id: String, val role: String, val text: String, val createdAt: String)

    /**
     * What was said so far, to send with a message. The instance reads it only when it no longer has the
     * conversation, so the agent carries on from where the person left it.
     */
    fun historyOf(conversation: Conversation): List<Entry> = conversation.messages.mapNotNull { message ->
        when (message) {
            is Message.User -> message.value.text.takeIf(String::isNotEmpty)?.let { Entry(message.value.id, "user", it.take(ENTRY_CHARACTERS), message.value.createdAt) }
            is Message.Agent -> message.value.takeIf { it.state == AgentMessageState.Done }?.text?.takeIf(String::isNotEmpty)?.let { Entry(message.value.id, "agent", it.take(ENTRY_CHARACTERS), message.value.createdAt) }
        }
    }.takeLast(ENTRIES)

    /** The history as the API takes it. */
    fun json(entries: List<Entry>): JsonElement = JsonArray(entries.map { entry ->
        JsonObject(mapOf("id" to JsonPrimitive(entry.id), "role" to JsonPrimitive(entry.role), "text" to JsonPrimitive(entry.text), "created_at" to JsonPrimitive(entry.createdAt)))
    })

    /**
     * The conversation as the instance sent it back, keeping this phone's own copy of every message it already
     * had and that is finished: an instance that carried on from the history knows only the words of those,
     * not their steps and what they made.
     */
    fun merge(local: Conversation, fromInstance: Conversation): Conversation {
        val kept = local.messages.filter { it.isFinished }.associateBy { it.id }
        return fromInstance.copy(title = local.title.ifEmpty { fromInstance.title }, messages = fromInstance.messages.map { kept[it.id] ?: it })
    }

    /** The instance's conversations and this phone's as one list, newest first, each once. */
    fun recents(fromInstance: List<ConversationSummary>, fromDevice: List<ConversationSummary>): List<ConversationSummary> {
        val byId = LinkedHashMap<String, ConversationSummary>()
        for (entry in fromDevice + fromInstance) {
            val known = byId[entry.id]
            if (known == null || entry.updatedAt > known.updatedAt) byId[entry.id] = entry
        }
        return byId.values.sortedByDescending { it.updatedAt }
    }
}

val Message.id: String
    get() = when (this) {
        is Message.User -> value.id
        is Message.Agent -> value.id
    }

/** Nothing more will come of it: what a person said, or a turn the agent has finished. */
val Message.isFinished: Boolean
    get() = when (this) {
        is Message.User -> true
        is Message.Agent -> value.state == AgentMessageState.Done
    }
