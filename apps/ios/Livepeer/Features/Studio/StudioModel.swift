import SwiftUI

/// One studio draft: the words, the mode, its inputs and the settings for one medium.
struct StudioDraft: Equatable {
    var mode: String
    var prompt = ""
    /// What fills each of the mode's slots, in their order. Each is something in the library.
    var inputs: [MediaItem?] = []
    var aspect: String?
    var durationSeconds: Double?
    var resolution: String?
    var variants = 1

    var canGenerate: Bool { !prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var hasInput: Bool { inputs.contains { $0 != nil } }
}

extension StudioSlot {
    /// Whether something in the library can fill this slot.
    func takes(_ item: MediaItem) -> Bool {
        accepts.contains { $0.rawValue == item.kind.rawValue }
    }

    /// "a picture", "a video" or "a picture or video": what the slot takes, in words.
    var wants: String {
        let kinds = accepts.filter { $0 != .unknown }
        return kinds.count > 1 ? "picture or video" : kinds.first == .video ? "video" : "picture"
    }

    /// The label with its article, as in "Add a first frame".
    var named: String {
        let name = label.lowercased()
        return "\("aeiou".contains(name.prefix(1)) ? "an" : "a") \(name)"
    }
}

extension Generation {
    /// The still a result shows before it has one of its own: what it was changed from, or where it starts.
    var inputStill: String? { inputs.lazy.compactMap(\.image).first }
}

/// The studio: one medium at a time, a draft for each, and what each has made, newest first.
///
/// Which mediums and modes exist, and what each runs, comes from the instance (`list_studio_mediums`),
/// which reads the web's own studio. A mode's inputs are slots the instance describes; each is filled
/// from the library, and a file from the phone joins the library first.
@Observable
final class StudioModel {
    enum Phase { case loading, loaded, failed }

    private(set) var phase = Phase.loading
    private(set) var mediums: [StudioMedium] = []
    var kind: MediaKind = .video
    private(set) var drafts: [MediaKind: StudioDraft] = [:]
    private(set) var made: [MediaKind: [Generation]] = [:]
    /// The instance's price for one result of the current draft, once quoted.
    private(set) var quoted: Quote?
    /// What one result of the current draft costs, once quoted.
    var quote: Double? { quoted?.credits }
    /// False when the instance says the balance doesn't cover one result. Nil until it has said.
    var affordable: Bool? { quoted?.affordable }
    /// What the person may still spend this month, where they have a limit in the workspace.
    var limitLeft: Double? { quoted?.limitLeft }
    private(set) var generating = false
    /// Failed results being made again, so a second tap doesn't start a second job.
    private var retrying: Set<String> = []
    /// Why the last Generate didn't start, in words for the person.
    var error: String?
    /// Goes up at sign-out: an answer to a question the last person asked is dropped.
    private var era = 0
    /// The person's shape and length for a new video. A video draft still at the old ones follows a change.
    var defaults = ComposerDefaults() {
        didSet {
            guard defaults != oldValue, var draft = drafts[.video], !draft.mode.isEmpty else { return }
            let before = starting(for: .video, mode: draft.mode, from: oldValue)
            let after = starting(for: .video, mode: draft.mode, from: defaults)
            if draft.aspect == before.aspect { draft.aspect = after.aspect }
            if draft.durationSeconds == before.durationSeconds { draft.durationSeconds = after.durationSeconds }
            drafts[.video] = draft
        }
    }
    private let api: API

    init(api: API) { self.api = api }

    /// What one person made isn't the next one's to see.
    func signedOut() {
        era += 1
        made = [:]
        generating = false
        retrying = []
        error = nil
    }

    var medium: StudioMedium? { mediums.first { $0.kind == kind } }

    var modes: [StudioMode] { medium?.modes ?? [] }
    /// Which slot a file from the phone is on its way to, while it is.
    private(set) var sending: Int?

    var draft: StudioDraft {
        get { drafts[kind] ?? fresh(for: kind) }
        set { drafts[kind] = newValue }
    }

    var mode: StudioMode? { modes.first { $0.value == draft.mode } ?? modes.first }
    var results: [Generation] { made[kind] ?? [] }

    /// The current mode's slots. One whose purpose this build doesn't know is left out.
    var slots: [StudioSlot] { mode?.inputs.filter { $0.role != .unknown } ?? [] }
    /// The first slot Generate is waiting for.
    var missing: StudioSlot? {
        let inputs = draft.inputs
        return slots.enumerated().first { $0.element.required && (inputs.indices.contains($0.offset) ? inputs[$0.offset] : nil) == nil }?.element
    }
    /// The capability the draft runs: once it has an input, the one that can take it.
    var app: String? { mode.map { draft.hasInput ? ($0.inputApp ?? $0.app) : $0.app } }
    /// A change to a video waits for its price, unless reading it failed: then Generate asks again.
    var ready: Bool { mode?.available == true && draft.canGenerate && missing == nil && sending == nil && !generating && (source == nil || quoted != nil || error != nil) }

    /// The video or picture the draft changes.
    private var source: String? { slots.firstIndex { $0.role == .source }.flatMap { input(at: $0)?.id } }

    func input(at index: Int) -> MediaItem? {
        let inputs = draft.inputs
        return inputs.indices.contains(index) ? inputs[index] : nil
    }

    /// Fills a slot, or empties it with nil.
    func set(_ item: MediaItem?, at index: Int) {
        var draft = self.draft
        var inputs = slots.indices.map { draft.inputs.indices.contains($0) ? draft.inputs[$0] : nil }
        guard inputs.indices.contains(index) else { return }
        inputs[index] = item
        error = nil
        // The last video's price isn't this one's.
        if slots[index].role == .source { quoted = nil }
        draft.inputs = inputs
        self.draft = draft
    }

    /// Sends a file from the phone to the library and puts it in a slot. `upload` answers nil when it didn't arrive.
    func fill(_ index: Int, with upload: () async -> MediaItem?) async {
        guard sending == nil else { return }
        let kind = self.kind
        let mode = draft.mode
        sending = index
        defer { sending = nil }
        guard let item = await upload() else { return }
        // The draft may have moved on while the file was on its way.
        guard self.kind == kind, draft.mode == mode else { return }
        set(item, at: index)
    }
    var cost: Double? { quote.map { $0 * Double(draft.variants) } }

    func load() async {
        do {
            mediums = try await api.listStudioMediums()
            // The operator may have taken a medium out of the studio: open one that's offered.
            if !mediums.contains(where: { $0.kind == kind }), let first = mediums.first { kind = first.kind }
            // A draft opened with words before the studio loaded gets this medium's defaults now.
            for (kind, draft) in drafts where draft.mode.isEmpty {
                var fresh = fresh(for: kind)
                fresh.prompt = draft.prompt
                drafts[kind] = fresh
            }
            phase = .loaded
            await requote()
        } catch {
            if mediums.isEmpty { phase = .failed }
        }
    }

    /// Opens a medium with words to start from, as "Open in Create" does from a conversation.
    func open(_ kind: MediaKind, prompt: String) {
        // Once loaded, a medium the instance doesn't offer keeps the studio on the one it's showing.
        if phase != .loaded || mediums.contains(where: { $0.kind == kind }) { self.kind = kind }
        var draft = self.draft
        draft.prompt = prompt
        self.draft = draft
    }

    /// Changes mode, keeping the words and the shape.
    func choose(mode value: String) {
        guard let next = modes.first(where: { $0.value == value }) else { return }
        var draft = self.draft
        if draft.mode != value { draft.inputs = [] }
        draft.mode = value
        if let durations = next.durations, !durations.contains(draft.durationSeconds ?? -1) { draft.durationSeconds = durations.first }
        if next.durations == nil { draft.durationSeconds = nil }
        self.draft = draft
    }

    /// Reads the price of one result again, after anything that changes it.
    func requote() async {
        guard let app else { quoted = nil; return }
        let draft = self.draft
        // Changing a video costs by how long that video is.
        let source = self.source
        do {
            let quote = try await api.quoteGeneration(kind: kind.rawValue, app: app, durationSeconds: draft.durationSeconds, resolution: draft.resolution, source: source)
            // An answer about a video that has since been changed isn't this one's.
            guard source == self.source else { return }
            quoted = quote
        } catch {
            guard source == self.source else { return }
            quoted = nil
            // A video the model can't change is refused here, before it is paid for.
            if source != nil, !Task.isCancelled { self.error = Self.words(for: error) }
        }
    }

    /// Starts the draft, once per variant. Each result appears at once and renders in place.
    func generate() async -> Bool {
        guard ready, let app else { return false }
        // What a change costs depends on the video, so it never starts before its price has been shown.
        if source != nil, quoted == nil {
            error = nil
            await requote()
            return false
        }
        generating = true
        error = nil
        defer { generating = false }
        let draft = self.draft
        let kind = self.kind
        // Each input goes by its library id, under what its slot is for.
        let filled = slots.enumerated().compactMap { index, slot in input(at: index).map { (slot.role, $0.id) } }
        let ids = { (role: GenerationInputRole) in filled.filter { $0.0 == role }.map(\.1) }
        let references = ids(.reference)
        let (firstFrame, lastFrame, source) = (ids(.firstFrame).first, ids(.lastFrame).first, ids(.source).first)
        let prompt = draft.prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        let asked = era
        // Each variant is its own request: some may start while another is refused.
        let outcomes = await withTaskGroup(of: Result<Generation, Error>.self) { group in
            for _ in 0..<draft.variants {
                group.addTask { [api] in
                    do {
                        return .success(try await api.createGeneration(kind: kind.rawValue, app: app, prompt: prompt, aspect: draft.aspect, durationSeconds: draft.durationSeconds, resolution: draft.resolution, firstFrame: firstFrame, lastFrame: lastFrame, references: references.isEmpty ? nil : references, source: source))
                    } catch {
                        return .failure(error)
                    }
                }
            }
            var all: [Result<Generation, Error>] = []
            for await outcome in group { all.append(outcome) }
            return all
        }
        guard asked == era else { return false }
        let started = outcomes.compactMap { try? $0.get() }
        made[kind, default: []].insert(contentsOf: started, at: 0)
        if let failure = outcomes.lazy.compactMap({ outcome -> Error? in if case .failure(let error) = outcome { error } else { nil } }).first {
            self.error = Self.words(for: failure)
        }
        return !started.isEmpty
    }

    /// Why a generation didn't start. A refusal the instance explains is shown in its own words: not enough
    /// credits, too many in flight, an input it couldn't use.
    static func words(for error: Error) -> String {
        if let refused = error as? APIError, let code = refused.code, refusals.contains(code) || code.hasPrefix("input_") { return refused.message }
        return "That didn’t start. Nothing was charged — try again."
    }

    private static let refusals: Set<String> = ["insufficient_credits", "account_paused", "too_many_in_progress", "busy", "not_available"]

    /// Shows work started before the studio was opened, or while the app was away, so it is followed again.
    func findOpen() async {
        let asked = era
        guard let open = try? await api.listGenerations(open: true), asked == era else { return }
        // Still in flight, so newer than anything finished here: it goes first, in the order the instance lists it.
        for generation in open.reversed() where !made.values.joined().contains(where: { $0.id == generation.id }) {
            made[generation.request.kind, default: []].insert(generation, at: 0)
        }
    }

    /// Cancels one that is still waiting. One a runner took in the meantime is read again, and shows as being made.
    func cancel(_ generation: Generation) async {
        do {
            settle(try await api.cancelGeneration(id: generation.id))
        } catch let refused as APIError where refused.code == "already_started" {
            if let fresh = try? await api.getGeneration(id: generation.id) { settle(fresh) }
        } catch {
            // Still waiting as far as anyone knows: the tile keeps its Cancel.
        }
    }

    /// The same request again as a new job, in the failed one's place. A failed job is never run a second time.
    func retry(_ generation: Generation) async -> Bool {
        guard generation.canRetry, !retrying.contains(generation.id) else { return false }
        retrying.insert(generation.id)
        defer { retrying.remove(generation.id) }
        error = nil
        let request = generation.request
        do {
            let fresh = try await api.createGeneration(kind: request.kind.rawValue, app: request.app, prompt: request.prompt, aspect: request.aspect == .unknown ? nil : request.aspect.rawValue, durationSeconds: request.durationSeconds, resolution: request.resolution.flatMap { $0 == .unknown ? nil : $0.rawValue }, negativePrompt: request.negativePrompt, firstFrame: request.firstFrame, lastFrame: request.lastFrame, references: request.references, source: request.source)
            replace(generation.id, with: fresh)
            return true
        } catch {
            self.error = Self.words(for: error)
            return false
        }
    }

    /// Takes a newer reading of a generation, wherever it is shown.
    private func settle(_ fresh: Generation) { replace(fresh.id, with: fresh) }

    private func replace(_ id: String, with fresh: Generation) {
        for (kind, generations) in made {
            if let index = generations.firstIndex(where: { $0.id == id }) { made[kind]?[index] = fresh }
        }
    }

    /// True while something here is still rendering.
    var rendering: Bool { made.values.joined().contains(where: \.inFlight) }

    /// Follows what is rendering until it finishes: quick at first, then backing off.
    func follow() async {
        let started = ContinuousClock.now
        while !Task.isCancelled, rendering {
            let elapsed = ContinuousClock.now - started
            try? await Task.sleep(for: elapsed < .seconds(10) ? .milliseconds(700) : elapsed < .seconds(30) ? .milliseconds(1500) : elapsed < .seconds(90) ? .seconds(3) : .seconds(5))
            // One that has succeeded or failed is never asked about again.
            for generation in made.values.joined().filter(\.inFlight) {
                if let fresh = try? await api.getGeneration(id: generation.id) { settle(fresh) }
            }
        }
    }

    /// Puts a result's words back in the draft, to change and try again.
    func reuse(_ generation: Generation) {
        var draft = self.draft
        draft.prompt = generation.request.prompt
        self.draft = draft
    }

    private func fresh(for kind: MediaKind) -> StudioDraft {
        let medium = mediums.first { $0.kind == kind }
        let mode = medium?.modes.first
        let start = starting(for: kind, mode: mode?.value, from: defaults)
        return StudioDraft(
            mode: mode?.value ?? "",
            aspect: start.aspect,
            durationSeconds: start.durationSeconds,
            resolution: medium?.resolutions?.first?.rawValue
        )
    }

    /// Where a draft's shape and length start. The person's defaults are about video, so only a video takes
    /// them, and only where the medium lists that shape and the mode that length. Anything else starts at
    /// the first on offer.
    private func starting(for kind: MediaKind, mode value: String?, from defaults: ComposerDefaults) -> (aspect: String?, durationSeconds: Double?) {
        let medium = mediums.first { $0.kind == kind }
        let mode = medium?.modes.first { $0.value == value } ?? medium?.modes.first
        return StudioStart.frame(video: kind == .video, aspects: medium?.aspects?.map(\.rawValue), durations: mode?.durations, defaults: defaults)
    }
}

/// Why Generate is off when the balance is short: what the person has and what the draft needs. When the
/// balance would cover it, the instance has said no for another reason, and no numbers are given. A person's own
/// limit comes first, and a member, who isn't told the workspace's balance, is told who can add to it.
func shortfallWords(credits: Double?, cost: Double?, money: MoneyShown = .credits, limitLeft: Double? = nil, withheldBy workspace: String? = nil) -> String {
    if let limitLeft, let cost, cost > limitLeft {
        return limitLeft > 0 ? "You have \(money.ownerPays ? money.balance(limitLeft) : money.amount(limitLeft)) left of your monthly limit. Ask an owner or admin to raise it." : "You’ve reached your monthly limit. Ask an owner or admin to raise it."
    }
    if let workspace { return "\(workspace) doesn’t have enough left for this. Ask its owner to add more." }
    guard let credits, let cost, cost > credits else { return "Your \(money.ownerPays ? "budget" : "credits") can’t pay for this right now." }
    return "You have \(money.amount(credits)). This needs \(money.figure(cost))."
}

/// The rule for where a studio draft starts, apart from the model so it can be checked on its own.
enum StudioStart {
    static func frame(video: Bool, aspects: [String]?, durations: [Double]?, defaults: ComposerDefaults) -> (aspect: String?, durationSeconds: Double?) {
        (
            aspect: video && aspects?.contains(defaults.aspect) == true ? defaults.aspect : aspects?.first,
            durationSeconds: video && durations?.contains(defaults.durationSeconds) == true ? defaults.durationSeconds : durations?.first
        )
    }
}
