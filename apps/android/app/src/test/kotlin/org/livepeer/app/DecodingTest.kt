package org.livepeer.app

import org.livepeer.app.api.ApiTransport
import org.livepeer.app.chat.canRetry
import org.livepeer.app.chat.inFlight
import org.livepeer.app.generated.AgentMessageState
import org.livepeer.app.generated.AgentModel
import org.livepeer.app.generated.CapabilityLabel
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationFailure
import org.livepeer.app.generated.GenerationFailureCode
import org.livepeer.app.generated.GenerationState
import org.livepeer.app.generated.InstanceDescription
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Message
import org.livepeer.app.generated.Offering
import org.livepeer.app.generated.PromptStarter
import org.livepeer.app.generated.ShowcaseItem
import org.livepeer.app.generated.SignInMethodName
import org.livepeer.app.studio.inputStill
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.builtins.ListSerializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The generated models against responses captured from a mock-only instance (docs/mobile/fixtures). */
class DecodingTest {
    // Unit tests run with the module directory (apps/android/app) as the working directory.
    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    @Test
    fun instanceDescription() {
        val instance = fixture("get_instance", InstanceDescription.serializer())
        assertEquals("1", instance.apiVersion)
        assertTrue(instance.name.isNotEmpty())
        assertTrue(SignInMethodName.Email in instance.signIn.methods)
    }

    @Test
    fun homeLists() {
        assertTrue(fixture("list_prompt_starters", ListSerializer(PromptStarter.serializer())).isNotEmpty())
        assertTrue(fixture("list_showcase", ListSerializer(ShowcaseItem.serializer())).isNotEmpty())
        assertTrue(fixture("list_agent_models", ListSerializer(AgentModel.serializer())).isNotEmpty())
        assertTrue(fixture("list_capability_labels", ListSerializer(CapabilityLabel.serializer())).isNotEmpty())
        assertTrue(fixture("list_capabilities", ListSerializer(Offering.serializer())).isNotEmpty())
    }

    @Test
    fun conversationTellsUserAndAgentMessagesApart() {
        for (name in listOf("create_conversation", "get_conversation_working", "get_conversation_done")) {
            val conversation = fixture(name, Conversation.serializer())
            val sent = conversation.messages.first() as Message.User
            val turn = conversation.messages.last() as Message.Agent
            assertTrue(name, sent.value.text.isNotEmpty())
            assertNotEquals(name, AgentMessageState.Unknown, turn.value.state)
        }
    }

    @Test
    fun generation() {
        val generation = fixture("get_generation", Generation.serializer())
        assertNotEquals(GenerationState.Unknown, generation.state)
        assertEquals(3, generation.artwork.hues.size)
        // The engine reports no percentage, and the price is the quote until the job ends.
        assertNull(generation.progress)
        assertEquals(9.0, generation.typicalSeconds!!, 0.0)
        assertFalse(generation.creditsFinal)
        assertNull(generation.failure)
        assertNull(generation.mediaId)
    }

    /** A live instance's answer for a picture it made. The fixtures come from a mock-only one, which keeps no files. */
    @Test
    fun aPictureThatWasMadeCarriesItsAddress() {
        val made = ApiTransport.json.decodeFromString(
            Generation.serializer(),
            """{"id":"gen_a","state":"succeeded","progress":null,"typical_seconds":null,"request":{"app":"text-to-image","kind":"image","aspect":"1:1","prompt":"A risograph poster with a bold geometric sun","resolution":null,"duration_seconds":null},"inputs":[],"credits_charged":2,"credits_final":false,"failure":null,"media_id":"med_a","image":"/api/media/med_a","created_at":"2026-11-30T03:23:13.113Z","artwork":{"hues":[197,299,41],"seed":38}}""",
        )
        assertEquals(GenerationState.Succeeded, made.state)
        assertFalse(made.inFlight)
        assertEquals("/api/media/med_a", made.image)
        assertEquals("med_a", made.mediaId)
        // It is the still the tile shows: there is no input to fall back on.
        assertNull(made.inputStill)
        // An answer without one, as an older instance gives, still decodes.
        assertNull(fixture("get_generation", Generation.serializer()).image)
    }

    @Test
    fun aGenerationThatFailedSaysWhy() {
        val failed = fixture("get_generation_failed", Generation.serializer())
        assertEquals(GenerationState.Failed, failed.state)
        assertNull(failed.progress)
        assertEquals(GenerationFailure(GenerationFailureCode.Failed, "It didn’t work. Nothing was charged."), failed.failure)
        assertTrue(failed.creditsFinal)
        assertEquals(0.0, failed.creditsCharged, 0.0)
        assertTrue(failed.canRetry)
        assertFalse(failed.inFlight)
    }

    @Test
    fun aCancelledGenerationIsAFailedOne() {
        val cancelled = fixture("cancel_generation", Generation.serializer())
        assertEquals(GenerationState.Failed, cancelled.state)
        assertEquals(GenerationFailureCode.Cancelled, cancelled.failure?.code)
        assertNull(cancelled.progress)
        assertEquals(0.0, cancelled.creditsCharged, 0.0)
    }

    @Test
    fun openWorkListsWhatIsStillInFlight() {
        val open = fixture("list_generations_open", ListSerializer(Generation.serializer()))
        assertEquals(4, open.size)
        assertTrue(open.all { it.inFlight })
        assertEquals(setOf(MediaKind.Video, MediaKind.Image), open.map { it.request.kind }.toSet())
    }

    @Test
    fun aFailureCodeFromANewerInstanceDecodesAsUnknown() {
        val failure = ApiTransport.json.decodeFromString(GenerationFailure.serializer(), """{"code":"held_for_review","message":"Held."}""")
        assertEquals(GenerationFailureCode.Unknown, failure.code)
    }

    @Test
    fun aValueFromANewerInstanceDecodesAsUnknown() {
        assertEquals(GenerationState.Unknown, ApiTransport.json.decodeFromString(GenerationState.serializer(), "\"paused\""))
    }

    @Test
    fun aFieldFromANewerInstanceIsIgnored() {
        val starter = ApiTransport.json.decodeFromString(PromptStarter.serializer(), """{"id":"a","label":"A","app":"chat","examples":[],"added_later":true}""")
        assertEquals("a", starter.id)
    }
}
