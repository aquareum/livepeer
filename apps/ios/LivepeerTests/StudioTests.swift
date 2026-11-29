import Foundation
import Testing
@testable import Livepeer

/// The studio as the instance describes it, and its quotes.
struct StudioTests {
    private func fixture<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
        let fixtures = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../docs/mobile/fixtures").standardizedFileURL
        return try JSONDecoder().decode(type, from: Data(contentsOf: fixtures.appending(path: "\(name).json")))
    }

    @Test func mediumsDecodeWithTheirModes() throws {
        let mediums = try fixture("list_studio_mediums", as: [StudioMedium].self)
        #expect(mediums.map(\.kind) == [.video, .image, .audio])
        let video = try #require(mediums.first)
        #expect(video.modes.map(\.value) == ["frames", "references", "edit"])
        #expect(mediums[1].maxVariants == 4)
    }

    @Test func aModeSaysWhatItTakes() throws {
        let video = try #require(try fixture("list_studio_mediums", as: [StudioMedium].self).first)
        let frames = try #require(video.modes.first { $0.value == "frames" })
        // Frames works from words alone, and runs another capability once it has a frame.
        #expect(frames.inputs.map(\.role) == [.firstFrame, .lastFrame])
        #expect(frames.inputApp == "image-to-video" && frames.app == "text-to-video")
        #expect(!frames.needsInput && frames.inputs.allSatisfy { !$0.required })
        let references = try #require(video.modes.first { $0.value == "references" })
        #expect(references.inputs.map(\.required) == [true, false, false])
        let edit = try #require(video.modes.first { $0.value == "edit" })
        #expect(edit.inputs.first?.accepts == [.video] && edit.inputs.first?.named == "a source video")
        #expect(edit.inputs.last?.wants == "picture")
    }

    @Test func aGenerationCarriesWhatItWasMadeFrom() throws {
        let made = try fixture("get_generation_with_inputs", as: Generation.self)
        #expect(made.request.references?.count == 2)
        #expect(made.inputs.map(\.role) == [.reference, .reference])
        #expect(made.inputStill == "/showcase/poster.webp")
        #expect(try fixture("get_generation", as: Generation.self).inputs.isEmpty)
    }

    @Test func aQuoteIsCredits() throws {
        #expect(try fixture("quote_generation", as: Quote.self).credits == 55)
    }
}
