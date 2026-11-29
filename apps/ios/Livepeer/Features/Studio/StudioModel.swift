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
    /// What one result of the current draft costs, once quoted.
    private(set) var quote: Int?
    private(set) var generating = false
    /// Why the last Generate didn't start, in words for the person.
    var error: String?
    private let api: API

    init(api: API) { self.api = api }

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
    var ready: Bool { mode?.available == true && draft.canGenerate && missing == nil && sending == nil && !generating }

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
    var cost: Int? { quote.map { $0 * draft.variants } }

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

    /// Opens a medium with words to start from, as "Open in the studio" does from a conversation.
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
        guard let app else { quote = nil; return }
        let draft = self.draft
        quote = (try? await api.quoteGeneration(kind: kind.rawValue, app: app, durationSeconds: draft.durationSeconds, resolution: draft.resolution)).map { Int($0.credits) }
    }

    /// Starts the draft, once per variant. Each result appears at once and renders in place.
    func generate() async -> Bool {
        guard ready, let app else { return false }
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
        do {
            let started = try await withThrowingTaskGroup(of: Generation.self) { group in
                for _ in 0..<draft.variants {
                    group.addTask { [api] in
                        try await api.createGeneration(kind: kind.rawValue, app: app, prompt: draft.prompt.trimmingCharacters(in: .whitespacesAndNewlines), aspect: draft.aspect, durationSeconds: draft.durationSeconds, resolution: draft.resolution, firstFrame: firstFrame, lastFrame: lastFrame, references: references.isEmpty ? nil : references, source: source)
                    }
                }
                var all: [Generation] = []
                for try await generation in group { all.append(generation) }
                return all
            }
            made[kind, default: []].insert(contentsOf: started, at: 0)
            return true
        } catch let refused as APIError where refused.code?.hasPrefix("input_") == true {
            // The instance says which input it couldn't use, in words for the person.
            self.error = refused.message
            return false
        } catch {
            self.error = "That didn’t start. Nothing was charged — try again."
            return false
        }
    }

    /// True while something here is still rendering.
    var rendering: Bool { made.values.joined().contains { $0.state == .queued || $0.state == .running } }

    /// Follows what is rendering until it finishes: quick at first, then backing off.
    func follow() async {
        let started = ContinuousClock.now
        while !Task.isCancelled, rendering {
            let elapsed = ContinuousClock.now - started
            try? await Task.sleep(for: elapsed < .seconds(10) ? .milliseconds(700) : elapsed < .seconds(30) ? .milliseconds(1500) : elapsed < .seconds(90) ? .seconds(3) : .seconds(5))
            for (kind, generations) in made {
                for (index, generation) in generations.enumerated() where generation.state == .queued || generation.state == .running {
                    if let fresh = try? await api.getGeneration(id: generation.id) { made[kind]?[index] = fresh }
                }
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
        return StudioDraft(
            mode: mode?.value ?? "",
            aspect: medium?.aspects?.first?.rawValue,
            durationSeconds: mode?.durations?.first,
            resolution: medium?.resolutions?.first?.rawValue
        )
    }
}
