package org.livepeer.app.characters

import org.livepeer.app.generated.Api
import org.livepeer.app.api.ApiError
import org.livepeer.app.generated.Character
import org.livepeer.app.generated.CharacterPicture
import org.livepeer.app.generated.CharacterVisibility
import org.livepeer.app.generated.ReportReason
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update

data class CharactersState(
    val loading: Boolean = true,
    val failed: Boolean = false,
    val all: List<Character> = emptyList(),
    /** Narrows the shared characters by name, role or subject. */
    val query: String = "",
) {
    /** The person's own. A guest has none. */
    fun mine(signedIn: Boolean): List<Character> = if (signedIn) all.filter { it.mine } else emptyList()

    /** Everyone else's, as the search narrows them. */
    val shared: List<Character>
        get() {
            val others = all.filterNot { it.mine }
            val needle = query.trim().lowercase()
            if (needle.isEmpty()) return others
            return others.filter { character -> (listOf(character.name, character.tagline) + character.tags).any { needle in it.lowercase() } }
        }
}

/** A character, new or being changed, as the form holds it. */
data class CharacterDraft(
    val name: String = "",
    val tagline: String = "",
    val description: String = "",
    val greeting: String = "",
    val shared: Boolean = false,
    val look: String = "",
    /** Their pictures, the portrait first. */
    val pictures: List<CharacterPicture> = emptyList(),
    /** The person says they may use the pictures and that anyone shown agreed. */
    val rights: Boolean = false,
    /** The character came with pictures, so the right to use them was already confirmed. */
    val hadPictures: Boolean = false,
) {
    /** The confirmation is asked for with the first picture, and not again while there are pictures. */
    val asksRights: Boolean get() = pictures.isNotEmpty() && !hadPictures
    val written: Boolean get() = name.isNotBlank() && description.isNotBlank() && greeting.isNotBlank()
    val canSave: Boolean get() = written && (!asksRights || rights)

    /** Puts a picture in a slot: over the one there, or after the last. */
    fun set(picture: CharacterPicture, at: Int): CharacterDraft {
        val rest = pictures.filterNot { it.id == picture.id }
        return when {
            at in rest.indices -> copy(pictures = rest.toMutableList().also { it[at] = picture })
            rest.size < MAX_PICTURES -> copy(pictures = rest + picture)
            else -> this
        }
    }

    fun removePicture(at: Int): CharacterDraft {
        if (at !in pictures.indices) return this
        val left = pictures.filterIndexed { index, _ -> index != at }
        return copy(pictures = left, rights = rights && left.isNotEmpty())
    }

    companion object {
        const val NAME = 40
        const val TAGLINE = 80
        const val LOOK = 400
        const val DESCRIPTION = 2000
        const val GREETING = 300
        const val MAX_PICTURES = 4

        /** The form as it opens on a character that exists. */
        fun editing(character: Character) = CharacterDraft(
            name = character.name,
            tagline = character.tagline,
            description = character.description,
            greeting = character.greeting,
            shared = character.visibility == CharacterVisibility.Public,
            look = character.look,
            pictures = character.pictures,
            hadPictures = character.pictures.isNotEmpty(),
        )
    }
}

/** How saving a character went: it is kept, or it was turned away with the reason to show. */
sealed interface CharacterSaved {
    data class Kept(val character: Character) : CharacterSaved
    data class Refused(val message: String) : CharacterSaved
}

/** The person's own characters and those shared on the instance, and what can be done with them. */
class CharactersModel(private val api: Api) {
    private val _state = MutableStateFlow(CharactersState())
    val state: StateFlow<CharactersState> = _state

    suspend fun load() {
        try {
            val all = api.listCharacters()
            _state.update { it.copy(loading = false, failed = false, all = all) }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            _state.update { it.copy(loading = false, failed = it.all.isEmpty()) }
        }
    }

    fun setQuery(query: String) = _state.update { it.copy(query = query) }

    fun find(slug: String): Character? = _state.value.all.firstOrNull { it.slug == slug }

    /** Makes a character and puts it first among the person's own. */
    suspend fun create(draft: CharacterDraft): CharacterSaved = save {
        api.createCharacter(
            name = draft.name.trim(),
            description = draft.description.trim(),
            greeting = draft.greeting.trim(),
            tagline = draft.tagline.trim(),
            look = draft.look.trim(),
            visibility = if (draft.shared) "public" else "private",
            pictureIds = draft.pictures.map { it.id }.ifEmpty { null },
            rightsConfirmed = if (draft.asksRights) draft.rights else null,
        ).also { made -> _state.update { it.copy(all = listOf(made) + it.all) } }
    }

    /** Changes one of the person's own characters, and shows it as it now is wherever it is listed. */
    suspend fun update(character: Character, draft: CharacterDraft): CharacterSaved = save {
        api.updateCharacter(
            slug = character.slug,
            name = draft.name.trim(),
            tagline = draft.tagline.trim(),
            description = draft.description.trim(),
            greeting = draft.greeting.trim(),
            look = draft.look.trim(),
            visibility = if (draft.shared) "public" else "private",
            pictureIds = draft.pictures.map { it.id },
            rightsConfirmed = if (draft.asksRights) draft.rights else null,
        ).also { changed -> _state.update { state -> state.copy(all = state.all.map { if (it.slug == changed.slug) changed else it }) } }
    }

    /** Deletes one of the person's own characters. True once it's gone. */
    suspend fun remove(character: Character): Boolean = attempt { api.deleteCharacter(character.slug) }.also { gone ->
        if (gone) _state.update { state -> state.copy(all = state.all.filterNot { it.slug == character.slug }) }
    }

    /** A rule that turned the character away comes with the instance's own words for it. */
    private suspend fun save(call: suspend () -> Character): CharacterSaved = try {
        CharacterSaved.Kept(call())
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        CharacterSaved.Refused(if (error is ApiError && (error.status == 400 || error.status == 409)) error.message else "That didn't save. Try again.")
    }

    /** Sends a report to the instance's operator. True once it's received. */
    suspend fun report(character: Character, reason: ReportReason, note: String): Boolean = attempt {
        api.reportCharacter(character.slug, reason.value, note.trim().ifEmpty { null })
    }

    /** Blocks a character. It, and everything else by its author, leaves the list at once. */
    suspend fun block(character: Character): Boolean = attempt { api.blockCharacter(character.slug) }.also { blocked ->
        // An empty author names nobody: the instance knows who made it, so the list is read again.
        if (blocked) _state.update { state -> state.copy(all = state.all.filter { it.mine || (it.slug != character.slug && (character.author.isEmpty() || it.author != character.author)) }) }
        if (blocked && character.author.isEmpty()) load()
    }

    /** Forgets the person's own characters once they sign out. */
    fun signedOut() = _state.update { state -> state.copy(all = state.all.filterNot { it.mine }) }

    private suspend fun attempt(call: suspend () -> Unit): Boolean = try {
        call()
        true
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        false
    }
}

/** The reasons a person can choose, in the order the report tray lists them. */
val REPORT_REASONS = listOf(ReportReason.Sexual, ReportReason.Hateful, ReportReason.Violent, ReportReason.Impersonation, ReportReason.Spam, ReportReason.Other)

val ReportReason.label: String
    get() = when (this) {
        ReportReason.Sexual -> "Sexual content"
        ReportReason.Hateful -> "Hateful or harassing"
        ReportReason.Violent -> "Violent or dangerous"
        ReportReason.Impersonation -> "Pretends to be a real person"
        ReportReason.Spam -> "Spam or a scam"
        ReportReason.Other, ReportReason.Unknown -> "Something else"
    }

/** A count as people say it, to two figures: 940, 5.4K, 18K, 1.2M. */
fun compactCount(count: Double): String {
    val (scaled, unit) = when {
        count >= 1_000_000 -> count / 1_000_000 to "M"
        count >= 1_000 -> count / 1_000 to "K"
        else -> return count.toLong().toString()
    }
    val figures = if (scaled < 10) "%.1f".format(java.util.Locale.ENGLISH, scaled).removeSuffix(".0") else Math.round(scaled).toString()
    return figures + unit
}
