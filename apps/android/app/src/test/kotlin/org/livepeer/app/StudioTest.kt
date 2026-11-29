package org.livepeer.app

import org.livepeer.app.api.ApiTransport
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationInputRole
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Quote
import org.livepeer.app.generated.StudioMedium
import org.livepeer.app.studio.StudioState
import org.livepeer.app.studio.inputStill
import org.livepeer.app.studio.named
import org.livepeer.app.studio.takes
import org.livepeer.app.studio.wants
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.builtins.ListSerializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The studio as the instance describes it, what the phone offers of it, and its quotes. */
class StudioTest {
    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    private val mediums get() = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer()))
    private fun item(id: String, kind: MediaKind) = fixture("search_library", ListSerializer(MediaItem.serializer())).first().copy(id = id, kind = kind)

    @Test
    fun thePhoneOffersEveryModeTheInstanceDoes() {
        assertEquals(listOf(MediaKind.Video, MediaKind.Image, MediaKind.Audio), mediums.map { it.kind })
        val video = StudioState(loading = false, mediums = mediums)
        assertEquals(listOf("frames", "references", "edit"), video.modes.map { it.value })
        assertEquals(StudioState(loading = false, mediums = mediums, kind = MediaKind.Audio).modes.map { it.value }, listOf("music", "voice"))
    }

    @Test
    fun aModeSaysWhatItTakes() {
        val state = StudioState(loading = false, mediums = mediums)
        // Frames works from words alone, and runs another capability once it has a frame.
        assertEquals(listOf(GenerationInputRole.FirstFrame, GenerationInputRole.LastFrame), state.slots.map { it.role })
        assertEquals(null, state.missing)
        assertEquals("text-to-video", state.app)
        val picture = item("med_a", MediaKind.Image)
        val framed = state.copy(drafts = mapOf(MediaKind.Video to state.withInput(1, picture)))
        assertEquals("image-to-video", framed.app)
        assertEquals(listOf(null, picture), framed.draft.inputs)
        assertEquals("text-to-video", framed.copy(drafts = mapOf(MediaKind.Video to framed.withInput(1, null))).app)
    }

    @Test
    fun aModeThatNeedsAnInputWaitsForIt() {
        val start = StudioState(loading = false, mediums = mediums)
        val edit = start.copy(drafts = mapOf(MediaKind.Video to start.fresh(MediaKind.Video).copy(mode = "edit", prompt = "Make it night")))
        assertEquals("a source video", edit.missing?.named)
        assertEquals("video", edit.slots.first().wants)
        assertFalse(edit.slots.first().takes(item("med_a", MediaKind.Image)))
        assertTrue(edit.slots.first().takes(item("med_b", MediaKind.Video)))
        val filled = edit.copy(drafts = mapOf(MediaKind.Video to edit.withInput(0, item("med_b", MediaKind.Video))))
        assertEquals(null, filled.missing)
        // A file on its way holds Generate too.
        assertFalse(filled.copy(sending = 1).ready)
        // A slot the mode doesn't have changes nothing.
        assertEquals(filled.draft, filled.withInput(5, item("med_c", MediaKind.Image)))
    }

    @Test
    fun aGenerationCarriesWhatItWasMadeFrom() {
        val made = fixture("get_generation_with_inputs", Generation.serializer())
        assertEquals(2, made.request.references?.size)
        assertEquals(listOf(GenerationInputRole.Reference, GenerationInputRole.Reference), made.inputs.map { it.role })
        assertEquals("/showcase/poster.webp", made.inputStill)
        assertEquals(null, fixture("get_generation", Generation.serializer()).inputStill)
    }

    @Test
    fun aFreshDraftTakesEachMediumsFirstSettings() {
        val state = StudioState(loading = false, mediums = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer())))
        val video = state.fresh(MediaKind.Video)
        assertEquals("16:9", video.aspect)
        assertEquals(5.0, video.durationSeconds)
        assertEquals("720p", video.resolution)
        assertEquals(null, state.fresh(MediaKind.Image).durationSeconds)
    }

    @Test
    fun wordsOpenedBeforeTheStudioLoadsGetItsDefaults() {
        val early = StudioState().let { it.copy(drafts = mapOf(MediaKind.Video to it.fresh(MediaKind.Video).copy(prompt = "A paper boat"))) }
        assertEquals("", early.draft.mode)
        val loaded = early.copy(loading = false, mediums = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer()))).settled()
        assertEquals("frames", loaded.draft.mode)
        assertEquals(5.0, loaded.draft.durationSeconds)
        assertEquals("A paper boat", loaded.draft.prompt)
    }

    @Test
    fun aMediumTheInstanceDoesntOfferOpensOneItDoes() {
        val mediums = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer())).filter { it.kind != MediaKind.Video }
        val loaded = StudioState().loaded(mediums)
        assertEquals(MediaKind.Image, loaded.kind)
        assertEquals("create", loaded.draft.mode)
        assertEquals(MediaKind.Audio, StudioState(kind = MediaKind.Audio).loaded(mediums).kind)
    }

    @Test
    fun aQuoteIsCredits() = assertEquals(55.0, fixture("quote_generation", Quote.serializer()).credits, 0.0)
}
