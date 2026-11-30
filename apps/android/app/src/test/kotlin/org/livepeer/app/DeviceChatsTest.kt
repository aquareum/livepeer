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
import org.livepeer.app.chat.TileStatus
import org.livepeer.app.chat.tileLabel
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.ConversationSummary
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationFailure
import org.livepeer.app.generated.GenerationFailureCode
import org.livepeer.app.generated.GenerationState
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Message
import java.io.File
import java.time.Instant
import java.time.OffsetDateTime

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
        val picture = video.copy(request = video.request.copy(kind = MediaKind.Image), state = GenerationState.Succeeded)
        assertEquals("Waiting", tileLabel(null))
        assertEquals("Picture: ${picture.request.prompt}", tileLabel(picture))
        assertEquals("Shot: ${video.request.prompt}", tileLabel(video.copy(state = GenerationState.Succeeded)))
        val failed = picture.copy(state = GenerationState.Failed)
        assertEquals("This picture didn’t finish", tileLabel(failed))
        assertEquals(
            "This picture didn’t finish. It didn’t work. Nothing was charged.",
            tileLabel(failed.copy(failure = GenerationFailure(GenerationFailureCode.Failed, "It didn’t work. Nothing was charged."))),
        )
        assertEquals("Picture, waiting", tileLabel(picture.copy(state = GenerationState.Queued)))
        // No percentage is said unless whoever runs the job reports one.
        val running = picture.copy(state = GenerationState.Running)
        assertNull(running.progress)
        assertEquals("Picture, being made", tileLabel(running))
        assertEquals("Picture, being made, 40 percent", tileLabel(running.copy(progress = 0.4)))
    }

    @Test
    fun aTileSaysWhereItsJobIsAndCountsTheTime() {
        val job = fixture("get_generation", Generation.serializer())
        val now = OffsetDateTime.parse(job.createdAt).toInstant().plusMillis(67_400)
        // Before the first read there is only the tile.
        assertEquals(TileStatus("Waiting"), TileStatus.of(null, now, cancellable = true))

        val queued = job.copy(state = GenerationState.Queued)
        assertEquals(TileStatus("Waiting", "1:07", "Cancelling now costs nothing."), TileStatus.of(queued, now, cancellable = true))
        assertEquals(TileStatus("Waiting", "1:07"), TileStatus.of(queued, now, cancellable = false))

        val running = job.copy(state = GenerationState.Running)
        assertEquals(TileStatus("Making it", "1:07", "About 9 seconds. It can’t be stopped now."), TileStatus.of(running, now, cancellable = true))
        assertEquals("About 1 second. It can’t be stopped now.", TileStatus.of(running.copy(typicalSeconds = 1.0), now, cancellable = true)?.note)
        assertEquals(TileStatus("Making it", "1:07"), TileStatus.of(running.copy(typicalSeconds = null), now, cancellable = true))

        // A percentage shows only when the instance sends one.
        assertEquals("43%", TileStatus.of(running.copy(progress = 0.426), now, cancellable = true)?.reading)

        assertNull(TileStatus.of(job.copy(state = GenerationState.Succeeded), now, cancellable = true))
        assertNull(TileStatus.of(job.copy(state = GenerationState.Failed), now, cancellable = true))
    }

    @Test
    fun theTimeSoFarIsNeverNegativeAndReadsAsMinutesAndSeconds() {
        val now = Instant.ofEpochSecond(1_800_000_000)
        // The phone's clock may be behind the instance's.
        assertEquals(0, TileStatus.elapsed(now.plusSeconds(30).toString(), now))
        assertEquals(5, TileStatus.elapsed(now.minusSeconds(5).toString(), now))
        assertEquals(0, TileStatus.elapsed("not a date", now))
        assertEquals("0:00", TileStatus.clock(0))
        assertEquals("0:09", TileStatus.clock(9))
        assertEquals("12:34", TileStatus.clock(754))
    }
}
