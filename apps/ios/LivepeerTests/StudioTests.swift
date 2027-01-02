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

    @Test func aQuoteIsCreditsAndWhetherTheBalanceCoversThem() throws {
        let quote = try fixture("quote_generation", as: Quote.self)
        #expect(quote.credits == 55)
        #expect(quote.affordable && !quote.approximate)
    }

    @Test func aRefusalIsShownInTheInstancesWords() {
        let short = APIError(status: 402, message: "That costs 55 credits and you have 12.", code: "insufficient_credits")
        #expect(StudioModel.words(for: short) == short.message)
        let busy = APIError(status: 429, message: "Four are already being made. Wait for one to finish.", code: "too_many_in_progress")
        #expect(StudioModel.words(for: busy) == busy.message)
        let input = APIError(status: 400, message: "That picture can't be used here.", code: "input_wrong_kind")
        #expect(StudioModel.words(for: input) == input.message)
        // Anything else is not the person's to read.
        #expect(StudioModel.words(for: APIError(status: 500, message: "upstream timeout", code: nil)) == "That didn’t start. Nothing was charged — try again.")
        #expect(StudioModel.words(for: URLError(.notConnectedToInternet)) == "That didn’t start. Nothing was charged — try again.")
    }

    @Test func tryAgainIsOfferedUnlessSomethingElseIsNeededFirst() throws {
        var failed = try fixture("get_generation_failed", as: Generation.self)
        #expect(failed.canRetry)
        #expect(try fixture("cancel_generation", as: Generation.self).canRetry)
        failed.failure?.code = .insufficientCredits
        #expect(!failed.canRetry)
        failed.failure?.code = .accountPaused
        #expect(!failed.canRetry)
        #expect(try !fixture("get_generation", as: Generation.self).canRetry)
    }

    @Test func aShortBalanceIsSaidWithItsNumbers() {
        #expect(shortfallWords(credits: 26, cost: 30) == "You have 26 credits. This needs 30.")
        #expect(shortfallWords(credits: 1.9, cost: 2) == "You have 1 credit. This needs 2.")
        // The balance would cover it and the instance still says no: no numbers.
        #expect(shortfallWords(credits: 26, cost: 2) == "Your credits can’t pay for this right now.")
        // Where the owner pays, the same in dollars.
        let dollars = MoneyShown(creditsPerUsd: 100)
        #expect(shortfallWords(credits: 26, cost: 30, money: dollars) == "You have $0.26. This needs $0.30.")
        #expect(shortfallWords(credits: 26, cost: 2, money: dollars) == "Your budget can’t pay for this right now.")
        #expect(shortfallWords(credits: nil, cost: 2) == "Your credits can’t pay for this right now.")
        // In a workspace: a person's own limit, and a member who isn't told its balance.
        #expect(shortfallWords(credits: nil, cost: 30, money: dollars, limitLeft: 20, withheldBy: "Northlight Studio") == "You have $0.20 left of your monthly limit. Ask an owner or admin to raise it.")
        #expect(shortfallWords(credits: 500, cost: 30, limitLeft: 0) == "You’ve reached your monthly limit. Ask an owner or admin to raise it.")
        #expect(shortfallWords(credits: nil, cost: 30, limitLeft: 50, withheldBy: "Northlight Studio") == "Northlight Studio doesn’t have enough left for this. Ask its owner to add more.")
    }
}
