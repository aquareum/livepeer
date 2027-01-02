import SwiftUI

/// The person's own characters and those shared on the instance, and what can be done with them.
@Observable
final class CharactersModel {
    enum Phase: Equatable { case loading, loaded, failed }

    private(set) var phase = Phase.loading
    private(set) var all: [Character] = []
    /// Narrows the shared characters by name, role or subject.
    var query = ""
    private let api: API

    init(api: API) { self.api = api }

    /// The person's own, newest first. A guest has none.
    func mine(signedIn: Bool) -> [Character] { signedIn ? all.filter(\.mine) : [] }

    /// Everyone else's, as the search narrows them.
    var shared: [Character] {
        let others = all.filter { !$0.mine }
        let needle = query.trimmingCharacters(in: .whitespaces).lowercased()
        guard !needle.isEmpty else { return others }
        return others.filter { ([$0.name, $0.tagline] + $0.tags).contains { $0.lowercased().contains(needle) } }
    }

    func load() async {
        do {
            all = try await api.listCharacters()
            phase = .loaded
        } catch {
            if all.isEmpty { phase = .failed }
        }
    }

    /// Makes a character and puts it first among the person's own.
    func create(_ draft: CharacterDraft) async throws -> Character {
        let made = try await api.createCharacter(
            name: draft.name.trimmed,
            description: draft.description.trimmed,
            greeting: draft.greeting.trimmed,
            tagline: draft.tagline.trimmed,
            look: draft.look.trimmed,
            visibility: draft.reach == .instance ? "public" : "private",
            shared: draft.reach == .workspace ? true : nil,
            pictureIds: draft.pictures.isEmpty ? nil : draft.pictures.map(\.id),
            rightsConfirmed: draft.asksRights ? draft.rights : nil
        )
        all.insert(made, at: 0)
        return made
    }

    /// Changes one of the person's own characters, and shows it as it now is wherever it is listed.
    func update(_ character: Character, to draft: CharacterDraft) async throws -> Character {
        let changed = try await api.updateCharacter(
            slug: character.slug,
            name: draft.name.trimmed,
            tagline: draft.tagline.trimmed,
            description: draft.description.trimmed,
            greeting: draft.greeting.trimmed,
            look: draft.look.trimmed,
            visibility: draft.reach == .instance ? "public" : "private",
            // Said only where it was or is so: an instance of an earlier version doesn't know the word.
            shared: draft.reach == .workspace ? true : character.shared == true ? false : nil,
            pictureIds: draft.pictures.map(\.id),
            rightsConfirmed: draft.asksRights ? draft.rights : nil
        )
        if let index = all.firstIndex(where: { $0.slug == character.slug }) { all[index] = changed }
        return changed
    }

    /// The character as the list now has it: one that was changed on another screen shows its changes.
    func current(_ character: Character) -> Character { all.first { $0.slug == character.slug } ?? character }

    /// Deletes one of the person's own characters. True once it's gone.
    func remove(_ character: Character) async -> Bool {
        guard (try? await api.deleteCharacter(slug: character.slug)) != nil else { return false }
        all.removeAll { $0.slug == character.slug }
        return true
    }

    /// Sends a report to the instance's operator. True once it's received.
    func report(_ character: Character, reason: ReportReason, note: String) async -> Bool {
        let note = note.trimmed
        return (try? await api.reportCharacter(slug: character.slug, reason: reason.rawValue, note: note.isEmpty ? nil : note)) != nil
    }

    /// Blocks a character. It, and everything else by its author, leaves the list at once.
    func block(_ character: Character) async -> Bool {
        guard (try? await api.blockCharacter(slug: character.slug)) != nil else { return false }
        // An empty author names nobody: the instance knows who made it, so the list is read again.
        all.removeAll { !$0.mine && ($0.slug == character.slug || (!character.author.isEmpty && $0.author == character.author)) }
        if character.author.isEmpty { await load() }
        return true
    }

    /// Forgets the person's own characters once they sign out.
    func signedOut() { all.removeAll(where: \.mine) }
}

/// A character, new or being changed, as the form holds it.
struct CharacterDraft: Equatable {
    /// Who can use them: their maker, everyone in the workspace, or everyone on the instance.
    enum Reach: CaseIterable { case me, workspace, instance }

    var name = ""
    var tagline = ""
    var look = ""
    var description = ""
    var greeting = ""
    var reach = Reach.me
    /// Their pictures, the portrait first.
    var pictures: [CharacterPicture] = []
    /// The person says they may use the pictures and that anyone shown agreed.
    var rights = false
    /// The character came with pictures, so the right to use them was already confirmed.
    var hadPictures = false

    static let limits = (name: 40, tagline: 80, look: 400, description: 2000, greeting: 300)
    static let maxPictures = 4

    init(name: String = "", tagline: String = "", look: String = "", description: String = "", greeting: String = "", reach: Reach = .me) {
        self.name = name
        self.tagline = tagline
        self.look = look
        self.description = description
        self.greeting = greeting
        self.reach = reach
    }

    /// The form as it opens on a character that exists.
    init(editing character: Character) {
        self.init(name: character.name, tagline: character.tagline, look: character.look, description: character.description, greeting: character.greeting, reach: character.visibility == .public ? .instance : character.shared == true ? .workspace : .me)
        pictures = character.pictures
        hadPictures = !character.pictures.isEmpty
    }

    /// The confirmation is asked for with the first picture, and not again while there are pictures.
    var asksRights: Bool { !pictures.isEmpty && !hadPictures }
    var written: Bool { !name.trimmed.isEmpty && !description.trimmed.isEmpty && !greeting.trimmed.isEmpty }
    var canCreate: Bool { written && (!asksRights || rights) }

    /// Puts a picture in a slot: over the one there, or after the last.
    mutating func set(_ picture: CharacterPicture, at index: Int) {
        pictures.removeAll { $0.id == picture.id }
        if pictures.indices.contains(index) { pictures[index] = picture } else if pictures.count < Self.maxPictures { pictures.append(picture) }
    }

    mutating func removePicture(at index: Int) {
        guard pictures.indices.contains(index) else { return }
        pictures.remove(at: index)
        if pictures.isEmpty { rights = false }
    }
}

extension Character {
    /// Only its maker can use it.
    var isPrivate: Bool { visibility == .private && shared != true }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
