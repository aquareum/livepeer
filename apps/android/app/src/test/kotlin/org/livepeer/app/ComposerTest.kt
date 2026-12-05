package org.livepeer.app

import org.livepeer.app.api.ApiTransport
import org.livepeer.app.generated.AgentModelEntry
import org.livepeer.app.generated.Character
import org.livepeer.app.generated.CharacterCast
import org.livepeer.app.generated.ChatAvailability
import org.livepeer.app.design.mediaFileExtension
import org.livepeer.app.generated.ConversationSummary
import org.livepeer.app.composer.ComposerDefaults
import org.livepeer.app.composer.PickedFile
import org.livepeer.app.composer.StudioStart
import org.livepeer.app.composer.draft
import org.livepeer.app.composer.studioStart
import org.livepeer.app.composer.taking
import org.livepeer.app.generated.Preferences
import org.livepeer.app.generated.PreferencesDefaultAspect
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.UploadTicket
import org.livepeer.app.home.Draft
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.builtins.ListSerializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.util.Locale

/** What the composer sends, and the responses its menus and trays read. */
class ComposerTest {
    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    @Test
    fun anAttachmentAloneAsksForASummary() {
        val video = fixture("search_library", ListSerializer(MediaItem.serializer())).first()
        assertFalse(Draft().canSend)
        val attached = Draft(attachments = listOf(video))
        assertTrue(attached.canSend)
        assertEquals("Summarise this and list the key moments.", attached.text)
        assertEquals("Make it slower", attached.copy(prompt = "  Make it slower ").text)
    }

    @Test
    fun onlyWordsAloneNeedALanguageModel() {
        val video = fixture("search_library", ListSerializer(MediaItem.serializer())).first()
        assertTrue(Draft().needsModel)
        assertTrue(Draft(prompt = "A harbour at first light").needsModel)
        assertFalse(Draft(prompt = "Make this slower", attachments = listOf(video)).needsModel)
        assertFalse(Draft(prompt = "What happens in https://example.test/clip.mp4 ?").needsModel)
        assertTrue(fixture("get_chat_availability", ChatAvailability.serializer()).available)
    }

    @Test
    fun aSavedFileIsNamedForWhatItIs() {
        assertEquals("jpg", mediaFileExtension("image/jpeg", video = false))
        assertEquals("mp4", mediaFileExtension("video/mp4; codecs=avc1", video = true))
        assertEquals("mp4", mediaFileExtension(null, video = true))
        assertEquals("png", mediaFileExtension("application/octet-stream", video = false))
    }

    @Test
    fun aPictureAloneAsksToBeBroughtToLife() {
        val picture = fixture("search_library", ListSerializer(MediaItem.serializer())).first().copy(kind = MediaKind.Image)
        assertEquals("Bring this picture to life.", Draft(attachments = listOf(picture)).text)
    }

    @Test
    fun aPickedPhotoGetsTheNearestShapeAndAName() {
        assertEquals("16:9", PickedFile.shape(4032, 3024))
        assertEquals("9:16", PickedFile.shape(3024, 4032))
        assertEquals("1:1", PickedFile.shape(1080, 1080))
        assertNull(PickedFile.shape(0, 10))
        assertEquals("Photo, 23 Nov", PickedFile.name("image", LocalDate.of(2026, 11, 23), Locale.UK))
        assertEquals("Video, 23 Nov", PickedFile.name("video", LocalDate.of(2026, 11, 23), Locale.UK))
        val ticket = fixture("request_upload", UploadTicket.serializer())
        assertEquals("PUT", ticket.method)
        assertEquals("image/png", ticket.headers["Content-Type"])
        // An address on the instance is resolved against it; one on a storage service is used as it is.
        val instance = "http://10.0.2.2:3100/api/v1"
        assertTrue(ApiTransport.uploadUrl(ticket.url, instance).toString().startsWith("http://10.0.2.2:3100/api/storage/uploads/upl_"))
        assertEquals("media.example.com", ApiTransport.uploadUrl("https://media.example.com/bucket/uploads/upl_1?X-Amz-Signature=abc", instance)?.host)
        assertNull(ApiTransport.uploadUrl("file:///etc/hosts", instance))
        assertNull(ApiTransport.uploadUrl("javascript:alert(1)", instance))
    }

    @Test
    fun theModelAndTheCastCarryOn() {
        val cast = CharacterCast("mara", "Mara", null)
        val carried = Draft(prompt = "On a rooftop", app = "image-to-video", cast = cast, model = "northlight/chat/gemma-3-27b").carriedOn(ComposerDefaults())
        assertEquals("", carried.prompt)
        assertEquals(cast, carried.cast)
        assertEquals("northlight/chat/gemma-3-27b", carried.model)
        assertEquals("image-to-video", carried.app)
        assertNull(Draft(app = "text-to-video").carriedOn(ComposerDefaults()).app)
    }

    @Test
    fun aComposerStartsAtThePersonsShapeAndLength() {
        val preferences = fixture("get_preferences", Preferences.serializer()).copy(defaultAspect = PreferencesDefaultAspect.V9x16, defaultDuration = 10.0)
        val mine = ComposerDefaults.from(preferences)
        assertEquals(ComposerDefaults("9:16", 10), mine)
        assertEquals("9:16", mine.draft().aspect)
        assertEquals(10, mine.draft().durationSeconds)
        // After a send the composer goes back to them, keeping who is cast and the model.
        val sent = Draft(prompt = "Slower", aspect = "1:1", durationSeconds = 15, model = "auto-fast")
        assertEquals(Draft(aspect = "9:16", durationSeconds = 10, model = "auto-fast"), sent.carriedOn(mine))
    }

    @Test
    fun aComposerStartsAtSixteenByNineAndFiveSecondsWithoutPreferences() {
        assertEquals(ComposerDefaults("16:9", 5), ComposerDefaults())
        assertEquals(Draft(), ComposerDefaults().draft())
        // A shape from a newer instance that this build doesn't know leaves the shape where it starts.
        val newer = fixture("get_preferences", Preferences.serializer()).copy(defaultAspect = PreferencesDefaultAspect.Unknown)
        assertEquals("16:9", ComposerDefaults.from(newer).aspect)
    }

    @Test
    fun aChangeOfDefaultsLeavesWhatThePersonChose() {
        val old = ComposerDefaults()
        val new = ComposerDefaults("9:16", 10)
        assertEquals(Draft(aspect = "9:16", durationSeconds = 10), old.draft().taking(new, replacing = old))
        assertEquals(Draft(aspect = "1:1", durationSeconds = 15), Draft(aspect = "1:1", durationSeconds = 15).taking(new, replacing = old))
    }

    @Test
    fun theStudioTakesTheDefaultsOnlyForAVideoThatListsThem() {
        val mine = ComposerDefaults("9:16", 10)
        assertEquals(StudioStart("9:16", 10.0), studioStart(true, listOf("16:9", "9:16", "1:1"), listOf(5.0, 10.0, 15.0), mine))
        assertEquals(StudioStart("16:9", 5.0), studioStart(true, listOf("16:9", "1:1"), listOf(5.0, 15.0), mine))
        assertEquals(StudioStart("1:1", null), studioStart(false, listOf("1:1", "16:9", "9:16"), null, mine))
    }

    @Test
    fun menusAndTraysDecode() {
        val menu = fixture("list_agent_model_menu", ListSerializer(AgentModelEntry.serializer()))
        assertTrue(menu.size >= 2 && menu.all { it.name.isNotEmpty() && it.description.isNotEmpty() })
        assertTrue(fixture("list_characters", ListSerializer(Character.serializer())).isNotEmpty())
        assertTrue(fixture("list_conversations", ListSerializer(ConversationSummary.serializer())).isNotEmpty())
        assertTrue(fixture("search_library", ListSerializer(MediaItem.serializer())).all { it.kind.value == "video" })
    }
}
