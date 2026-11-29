package org.livepeer.app

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.livepeer.app.api.ApiTransport
import org.livepeer.app.chat.ChatHistory
import org.livepeer.app.chat.DeviceChats
import org.livepeer.app.chat.KeptChat
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.ConversationSummary
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationState
import org.livepeer.app.generated.Message
import java.io.File

/** Conversations kept on the phone: the web's merge rules, and the store they are kept in. */
class DeviceChatsTest {
    @get:Rule
    val folder = TemporaryFolder()

    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    @Test
    fun historyCarriesWhatWasSaidAndOnlyFinishedTurns() {
        val entries = ChatHistory.historyOf(fixture("get_conversation_done", Conversation.serializer()))
        assertEquals("user", entries.first().role)
        assertTrue(entries.size <= ChatHistory.ENTRIES)
        assertTrue(entries.all { it.text.isNotEmpty() && it.text.length <= ChatHistory.ENTRY_CHARACTERS })
        assertTrue(ChatHistory.historyOf(fixture("get_conversation_working", Conversation.serializer())).all { it.role == "user" })
        assertEquals(setOf("id", "role", "text", "created_at"), (ChatHistory.json(entries) as JsonArray).first().jsonObject.keys)
    }

    @Test
    fun thePhoneKeepsItsOwnCopyOfFinishedTurns() {
        val local = fixture("get_conversation_done", Conversation.serializer())
        // An instance that carried on from the history knows the words of earlier turns and nothing else.
        val thin = local.copy(title = "Conversation", messages = local.messages.map { message ->
            if (message is Message.Agent) Message.Agent(message.value.copy(steps = emptyList(), generationIds = emptyList())) else message
        })
        val merged = ChatHistory.merge(local, thin)
        assertEquals(local.messages, merged.messages)
        assertEquals(local.title, merged.title)

        // A turn still being worked on is the instance's to tell.
        val working = fixture("get_conversation_working", Conversation.serializer())
        assertEquals(working.messages, ChatHistory.merge(working, working).messages)
    }

    @Test
    fun recentsListEachConversationOnceNewestFirst() {
        val instance = listOf(ConversationSummary("a", "A", "2026-11-28T10:00:00.000Z"), ConversationSummary("b", "B", "2026-11-28T12:00:00.000Z"))
        val phone = listOf(ConversationSummary("a", "A, here", "2026-11-28T11:00:00.000Z"), ConversationSummary("c", "C", "2026-11-27T09:00:00.000Z"))
        val recents = ChatHistory.recents(instance, phone)
        assertEquals(listOf("b", "a", "c"), recents.map { it.id })
        assertEquals("A, here", recents[1].title)
    }

    @Test
    fun aConversationIsKeptPerAccountAndGoesWhenForgotten() = runBlocking {
        val chats = DeviceChats(folder.newFolder("conversations"))
        val conversation = fixture("get_conversation_done", Conversation.serializer())
        val generation = fixture("get_generation", Generation.serializer())
        val personal = chats.scope("usr_1", "personal")
        val workspace = chats.scope("usr_1", "wsp_1")

        personal.keep(KeptChat(conversation, mapOf(generation.id to generation)))
        assertEquals(conversation, personal.read(conversation.id)?.conversation)
        assertEquals(listOf(conversation.id), personal.list().map { it.id })
        assertNull(workspace.read(conversation.id))
        assertTrue(workspace.list().isEmpty())
        assertNull(chats.scope("usr_2", "personal").read(conversation.id))

        personal.delete(conversation.id)
        assertNull(personal.read(conversation.id))

        workspace.keep(KeptChat(conversation))
        chats.removeAll()
        assertNull(workspace.read(conversation.id))
    }

    @Test
    fun onlyFinishedGenerationsAreKept() = runBlocking {
        val chats = DeviceChats(folder.newFolder("conversations"))
        val conversation = fixture("get_conversation_done", Conversation.serializer())
        val rendering = fixture("get_generation", Generation.serializer()).copy(state = GenerationState.Running)
        val scope = chats.scope("usr_1", "personal")
        scope.keep(KeptChat(conversation, mapOf(rendering.id to rendering)))
        assertTrue(scope.read(conversation.id)!!.generations.isEmpty())
    }

    @Test
    fun aTileIsCalledWhatItHolds() {
        val video = fixture("get_generation", Generation.serializer())
        val picture = video.copy(request = video.request.copy(kind = org.livepeer.app.generated.MediaKind.Image), state = GenerationState.Succeeded)
        assertEquals("Queued", org.livepeer.app.chat.tileLabel(null))
        assertEquals("Picture: ${picture.request.prompt}", org.livepeer.app.chat.tileLabel(picture))
        assertEquals("This picture didn't render", org.livepeer.app.chat.tileLabel(picture.copy(state = GenerationState.Failed)))
        assertEquals("Picture, rendering, 40 percent", org.livepeer.app.chat.tileLabel(picture.copy(state = GenerationState.Running, progress = 0.4)))
        assertEquals("Shot: ${video.request.prompt}", org.livepeer.app.chat.tileLabel(video.copy(state = GenerationState.Succeeded)))
    }
}
