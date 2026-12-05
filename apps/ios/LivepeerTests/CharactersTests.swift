import Foundation
import Testing
@testable import Livepeer

/// Characters as the instance sends them, what a new one needs, and what a report and a block send back.
struct CharactersTests {
    private func fixture<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
        let fixtures = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../docs/mobile/fixtures").standardizedFileURL
        return try JSONDecoder().decode(type, from: Data(contentsOf: fixtures.appending(path: "\(name).json")))
    }

    @Test func aCharacterNeedsANameWhoTheyAreAndHowTheyOpen() {
        #expect(!CharacterDraft(name: "Wren").canCreate)
        #expect(!CharacterDraft(name: "  ", description: "x", greeting: "y").canCreate)
        #expect(CharacterDraft(name: "Wren", description: "A sound recordist.", greeting: "Quiet on set.").canCreate)
    }

    @Test func theFirstPictureAsksForTheRightToUseIt() {
        var draft = CharacterDraft(name: "Wren", description: "A sound recordist.", greeting: "Quiet on set.")
        #expect(!draft.asksRights)
        draft.set(CharacterPicture(id: "med_1", url: "/api/media/med_1"), at: 0)
        #expect(draft.asksRights)
        #expect(!draft.canCreate)
        draft.rights = true
        #expect(draft.canCreate)
        // With no pictures left the confirmation goes too, so the next picture asks again.
        draft.removePicture(at: 0)
        #expect(!draft.rights)
        #expect(!draft.asksRights)
    }

    @Test func picturesFillTheirSlotsUpToFour() {
        var draft = CharacterDraft()
        for n in 1...5 { draft.set(CharacterPicture(id: "med_\(n)", url: "/api/media/med_\(n)"), at: draft.pictures.count) }
        #expect(draft.pictures.map(\.id) == ["med_1", "med_2", "med_3", "med_4"])
        // A picture put over another replaces it, and one already there moves rather than repeats.
        draft.set(CharacterPicture(id: "med_9", url: "/api/media/med_9"), at: 0)
        #expect(draft.pictures.first?.id == "med_9")
        draft.set(CharacterPicture(id: "med_4", url: "/api/media/med_4"), at: 0)
        #expect(draft.pictures.map(\.id) == ["med_4", "med_2", "med_3"])
    }

    @Test func editingACharacterWithPicturesDoesNotAskAgain() throws {
        var character = try fixture("get_character", as: Character.self)
        character.pictures = [CharacterPicture(id: "med_1", url: "/api/media/med_1")]
        var draft = CharacterDraft(editing: character)
        #expect(draft.name == character.name)
        #expect(draft.shared == (character.visibility == .public))
        draft.set(CharacterPicture(id: "med_2", url: "/api/media/med_2"), at: 1)
        #expect(!draft.asksRights)
        #expect(draft.canCreate)
    }

    @Test func aReportAndABlockDecode() throws {
        let report = try fixture("report_character", as: CharacterReport.self)
        #expect(report.reason == .spam)
        #expect(report.state == .open)
        #expect(try fixture("block_character", as: CharacterBlock.self).author == "relay-club")
        #expect(try fixture("get_character", as: Character.self).name == "Mara")
    }

    @Test func everyReasonHasItsOwnWords() {
        #expect(Set(ReportReason.offered.map(\.label)).count == ReportReason.offered.count)
        #expect(ReportReason.offered.count == ReportReason.allCases.count - 1)
    }
}
