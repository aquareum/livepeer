package org.livepeer.app

import org.livepeer.app.api.ApiTransport
import org.livepeer.app.characters.CharacterDraft
import org.livepeer.app.characters.CharactersState
import org.livepeer.app.characters.REPORT_REASONS
import org.livepeer.app.characters.compactCount
import org.livepeer.app.characters.label
import org.livepeer.app.generated.Character
import org.livepeer.app.generated.CharacterBlock
import org.livepeer.app.generated.CharacterPicture
import org.livepeer.app.generated.CharacterVisibility
import org.livepeer.app.generated.CharacterReport
import org.livepeer.app.generated.CharacterReportState
import org.livepeer.app.generated.ReportReason
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.builtins.ListSerializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Characters as the instance sends them, what the list shows, and what a report and a block send back. */
class CharactersTest {
    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    private val all = fixture("list_characters", ListSerializer(Character.serializer()))

    @Test
    fun aGuestHasNoneOfTheirOwnAndSearchNarrowsTheShared() {
        val state = CharactersState(loading = false, all = all.mapIndexed { index, character -> character.copy(mine = index == 0) })
        assertEquals(1, state.mine(signedIn = true).size)
        assertTrue(state.mine(signedIn = false).isEmpty())
        assertEquals(all.size - 1, state.shared.size)
        assertEquals(listOf("Lumen"), state.copy(query = " LIGHTING ").shared.map { it.name })
        assertTrue(state.copy(query = "nobody like this").shared.isEmpty())
    }

    @Test
    fun aCharacterNeedsANameWhoTheyAreAndHowTheyOpen() {
        assertFalse(CharacterDraft(name = "Wren").canSave)
        assertFalse(CharacterDraft(name = "  ", description = "x", greeting = "y").canSave)
        assertTrue(CharacterDraft(name = "Wren", description = "A sound recordist.", greeting = "Quiet on set.").canSave)
    }

    private val wren = CharacterDraft(name = "Wren", description = "A sound recordist.", greeting = "Quiet on set.")
    private fun picture(id: String) = CharacterPicture(id, "/api/media/$id")

    @Test
    fun theFirstPictureAsksForTheRightToUseIt() {
        assertFalse(wren.asksRights)
        val pictured = wren.set(picture("a"), at = 0)
        assertTrue(pictured.asksRights)
        assertFalse(pictured.canSave)
        assertTrue(pictured.copy(rights = true).canSave)
        // With none left the confirmation is forgotten, so the next picture asks again.
        val emptied = pictured.copy(rights = true).removePicture(0)
        assertFalse(emptied.rights)
        assertTrue(emptied.canSave)
        assertFalse(emptied.set(picture("b"), at = 0).canSave)
    }

    @Test
    fun picturesFillSlotsInARowUpToFour() {
        var draft = wren
        for (id in listOf("a", "b", "c", "d")) draft = draft.set(picture(id), at = draft.pictures.size)
        assertEquals(listOf("a", "b", "c", "d"), draft.pictures.map { it.id })
        // A fifth has nowhere to go; one put over another replaces it.
        assertEquals(draft, draft.set(picture("e"), at = 4))
        assertEquals(listOf("a", "e", "c", "d"), draft.set(picture("e"), at = 1).pictures.map { it.id })
        // The same picture twice is one picture.
        assertEquals(listOf("a", "b"), wren.set(picture("a"), 0).set(picture("b"), 1).set(picture("b"), 2).pictures.map { it.id })
        assertEquals(listOf("a", "c", "d"), draft.removePicture(1).pictures.map { it.id })
        assertEquals(draft, draft.removePicture(7))
    }

    @Test
    fun aDraftOpensOnACharacterAsItIs() {
        val mara = all.first().copy(look = "Cropped silver hair.", pictures = listOf(picture("a")))
        val draft = CharacterDraft.editing(mara)
        assertEquals(mara.name, draft.name)
        assertEquals(mara.tagline, draft.tagline)
        assertEquals(mara.description, draft.description)
        assertEquals(mara.greeting, draft.greeting)
        assertEquals("Cropped silver hair.", draft.look)
        assertEquals(mara.visibility == CharacterVisibility.Public, draft.shared)
        // The right to use their pictures was confirmed when they were added, so more pictures don't ask.
        assertFalse(draft.set(picture("b"), at = 1).asksRights)
        assertTrue(draft.canSave)
        // One that came without pictures asks with its first.
        assertTrue(CharacterDraft.editing(mara.copy(pictures = emptyList())).set(picture("b"), at = 0).asksRights)
    }

    @Test
    fun aReportAndABlockDecode() {
        val report = fixture("report_character", CharacterReport.serializer())
        assertEquals(ReportReason.Spam, report.reason)
        assertEquals(CharacterReportState.Open, report.state)
        assertEquals("relay-club", fixture("block_character", CharacterBlock.serializer()).author)
        assertEquals("Mara", fixture("get_character", Character.serializer()).name)
        assertEquals(6, REPORT_REASONS.map { it.label }.toSet().size)
    }

    @Test
    fun countsReadAsPeopleSayThem() {
        assertEquals("940", compactCount(940.0))
        assertEquals("5.4K", compactCount(5_400.0))
        assertEquals("9K", compactCount(9_000.0))
        assertEquals("18K", compactCount(18_400.0))
        assertEquals("1.2M", compactCount(1_200_000.0))
    }
}
