package org.livepeer.app.chat

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import org.livepeer.app.api.ApiTransport
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.ConversationSummary
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationState
import java.io.File
import java.security.MessageDigest

/**
 * A conversation as this phone keeps it, with the finished generations it shows, so they appear without
 * asking the instance again.
 */
@Serializable
data class KeptChat(
    @SerialName("conversation") val conversation: Conversation,
    @SerialName("generations") val generations: Map<String, Generation> = emptyMap(),
)

/**
 * Conversations kept on this phone. An instance that doesn't keep chats holds a conversation only for an hour
 * after its last message; this is where the rest of it lives, as the browser's copy is on the web.
 *
 * One file a conversation, in the app's own storage, which the system encrypts and no other app can read. The
 * app takes no part in backups (`allowBackup` is off), so a conversation an instance was asked not to keep
 * doesn't turn up in a cloud backup instead.
 */
class DeviceChats(private val root: File) {
    /** The conversations of one person in one account. Two accounts on one phone never see each other's. */
    fun scope(person: String, account: String) = Scope(File(File(root, name(person)), name(account)))

    /** Forgets every conversation on this phone: the person signed out, was signed out, or deleted their account. */
    fun removeAll() {
        root.deleteRecursively()
    }

    class Scope internal constructor(private val folder: File) {
        private fun file(id: String) = File(folder, name(id) + ".json")

        /** Keeps a conversation with the finished generations it shows. */
        suspend fun keep(chat: KeptChat) = withContext(Dispatchers.IO) {
            runCatching {
                folder.mkdirs()
                // Written beside it and moved into place, so a copy is never left half written.
                val draft = File(folder, name(chat.conversation.id) + ".tmp")
                draft.writeText(ApiTransport.json.encodeToString(KeptChat.serializer(), chat.copy(generations = chat.generations.filterValues(::finished))))
                if (!draft.renameTo(file(chat.conversation.id))) draft.delete()
            }
            Unit
        }

        suspend fun read(id: String): KeptChat? = withContext(Dispatchers.IO) { decode(file(id)) }

        suspend fun delete(id: String) = withContext(Dispatchers.IO) {
            file(id).delete()
            Unit
        }

        /** This account's conversations on this phone, newest first. */
        suspend fun list(): List<ConversationSummary> = withContext(Dispatchers.IO) {
            folder.listFiles { file -> file.extension == "json" }.orEmpty()
                .mapNotNull { decode(it)?.conversation }
                .map { ConversationSummary(id = it.id, title = it.title, updatedAt = it.updatedAt) }
                .sortedByDescending { it.updatedAt }
        }

        private fun decode(file: File): KeptChat? = runCatching { ApiTransport.json.decodeFromString(KeptChat.serializer(), file.readText()) }.getOrNull()
    }

    companion object {
        fun finished(generation: Generation) = generation.state == GenerationState.Succeeded || generation.state == GenerationState.Failed

        /** Ids come from the instance; a file is named by a digest of one, so nothing in an id can reach outside the folder. */
        private fun name(text: String): String = MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}
