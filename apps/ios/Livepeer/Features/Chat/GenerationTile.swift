import SwiftUI

extension Generation {
    /// Still waiting or being made: the only states worth asking the instance about again.
    var inFlight: Bool { state == .queued || state == .running }

    /// Whether making it again could help. Out of credits and a paused account need something else first.
    var canRetry: Bool {
        guard state == .failed else { return false }
        return failure?.code != .insufficientCredits && failure?.code != .accountPaused
    }
}

/// What a tile says while its job is in flight. Nothing here is made up: the instance says which state it
/// is in, the phone counts the time, and a percentage shows only if whoever runs the job reports one.
struct TileStatus: Equatable {
    /// "Waiting" or "Making it".
    var label: String
    /// The time so far as m:ss, or the percentage when there is one. Nil before the job has been read.
    var reading: String?
    /// The line under it: how long it usually takes, or that cancelling is free.
    var note: String?

    /// Nil once the job has ended.
    static func of(_ generation: Generation?, now: Date, cancellable: Bool) -> TileStatus? {
        guard let generation else { return TileStatus(label: "Waiting") }
        guard generation.inFlight else { return nil }
        let reading = generation.progress.map { "\(Int(($0 * 100).rounded()))%" } ?? clock(elapsed(since: generation.createdAt, now: now))
        if generation.state == .queued {
            return TileStatus(label: "Waiting", reading: reading, note: cancellable ? "Cancelling now costs nothing." : nil)
        }
        let typical = generation.typicalSeconds.map { Int($0.rounded()) }
        return TileStatus(label: "Making it", reading: reading, note: typical.map { "About \($0) \($0 == 1 ? "second" : "seconds"). It can’t be stopped now." })
    }

    /// Whole seconds since the instance took the request, counted on this phone. Never negative, whatever the clocks say.
    static func elapsed(since stamp: String, now: Date) -> Int {
        let made = (try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(stamp)) ?? (try? Date.ISO8601FormatStyle().parse(stamp))
        return made.map { max(0, Int(now.timeIntervalSince($0))) } ?? 0
    }

    static func clock(_ seconds: Int) -> String {
        "\(seconds / 60):\(String(format: "%02d", seconds % 60))"
    }
}

/// A result is one tile from request to finish: present from the start, soft and breathing while it
/// waits and is made, then the same tile sharpens. Finishing is marked once, with a green ring and a tap.
/// One that didn't finish says why, in the instance's words. A finished one can be reported by whoever is signed in.
struct GenerationTile: View {
    /// Nil until the first read of the job: the tile is already there, at the requested shape.
    let generation: Generation?
    let aspect: String
    /// Cancels a job that is still waiting. Left out, a waiting tile has no Cancel.
    var cancel: ((Generation) -> Void)?
    /// Makes it again after it failed. Left out, a failed tile only says why.
    var retry: ((Generation) -> Void)?
    @State private var settled = false
    @State private var ring = false
    @State private var playing = false
    @State private var saving = false
    @State private var saved = false
    /// Why the last save didn't go through, in words for the person.
    @State private var saveError: String?
    /// The result whose report is open.
    @State private var reported: Reportable?
    @Environment(\.resultReporting) private var reporting
    @Environment(\.palette) private var palette
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var rendering: Bool { generation?.inFlight ?? true }
    private var failed: Bool { generation?.state == .failed }
    private var cancellable: Bool { cancel != nil && generation?.state == .queued }
    /// A finished video this instance keeps, and so can play.
    private var video: String? { generation?.state == .succeeded ? generation?.video : nil }
    /// What Save puts in the person's photos: the picture, or the video.
    private var file: String? { generation?.state == .succeeded ? generation?.image ?? generation?.video : nil }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.media, style: .continuous)
        Color.clear
            .aspectRatio(aspect.aspectRatio, contentMode: .fit)
            .overlay {
                if let generation {
                    // Made from an input, it shows that: the source it changes, or the frame it starts from.
                    // A finished video shows its own opening frame.
                    MediaStill(image: generation.image ?? (generation.video == nil ? generation.inputStill : nil), video: generation.video, artwork: generation.artwork)
                        .blur(radius: rendering ? 18 : 0)
                        .saturation(failed ? 0 : 1)
                        .opacity(failed ? 0.2 : 1)
                        .background(palette.card)
                } else {
                    palette.card
                }
            }
            .breathing(rendering)
            .overlay(alignment: .bottom) { caption }
            .clipShape(shape)
            .overlay(shape.strokeBorder(palette.hairline, lineWidth: 1))
            .overlay(shape.strokeBorder(palette.brand, lineWidth: 2).opacity(ring ? 1 : 0))
            .animation(reduceMotion ? .reduced : .easeOut(duration: 0.5), value: rendering)
            .sensoryFeedback(.success, trigger: settled)
            .onChange(of: generation?.state) { old, new in
                guard new == .succeeded, old == .queued || old == .running else { return }
                settled = true
                ring = true
                withAnimation(.easeOut(duration: 1.4)) { ring = false }
            }
            .accessibilityElement()
            .accessibilityLabel(label)
            // The controls sit over the tile and are read on their own, after it.
            .overlay(alignment: .topTrailing) { if cancellable, let generation { cancelButton(generation) } }
            .overlay(alignment: .bottom) { if failed, let generation, generation.canRetry, let retry { retryButton(generation, retry) } }
            .overlay {
                if let video {
                    if playing {
                        VideoStage(address: video) { playing = false }.clipShape(shape)
                    } else {
                        PlayButton { playing = true }
                    }
                }
            }
            // Clear of the player's own controls, which sit along its top while a video plays.
            .overlay(alignment: .topTrailing) { if !playing { finishedControls } }
            .tray(item: $reported, title: \.title) { result in
                if let reporting { ResultReportForm(result: result, reporting: reporting) { reported = nil } }
            }
            .sensoryFeedback(.success, trigger: saved) { _, now in now }
            .alert("Not saved", isPresented: Binding(get: { saveError != nil }, set: { if !$0 { saveError = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(saveError ?? "")
            }
    }

    /// Report, then Save in the corner it has always had.
    private var finishedControls: some View {
        HStack(spacing: 0) {
            if reporting != nil, let result = Reportable(generation) {
                TileButton(symbol: "flag.fill", label: result.title) { reported = result }
            }
            if let file { saveButton(file) }
        }
        .padding(2)
    }

    private func saveButton(_ file: String) -> some View {
        TileButton(symbol: saved ? "checkmark" : "arrow.down.to.line", label: saved ? "Saved to your photos" : "Save to your photos", busy: saving) {
            saving = true
            Task {
                let outcome = await MediaSaver.save(file, video: generation?.image == nil)
                saving = false
                saved = outcome == .saved
                saveError = outcome.message
                if saved { AccessibilityNotification.Announcement("Saved to your photos").post() }
            }
        }
    }

    @ViewBuilder private var caption: some View {
        if failed {
            // Not footage any more: the reason is set in the page's own ink, so it reads in both themes.
            Text(generation?.failure?.message ?? "Didn’t finish")
                .text(.caption, weight: .medium)
                .foregroundStyle(palette.foreground)
                .multilineTextAlignment(.center)
                .minimumScaleFactor(0.85)
                .padding(.horizontal, 14)
                // Room for Try again under the words, when it is offered.
                .padding(.bottom, generation?.canRetry == true && retry != nil ? 44 : 0)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if rendering {
            TimelineView(.periodic(from: .now, by: 1)) { moment in
                if let status = TileStatus.of(generation, now: moment.date, cancellable: cancellable) { progress(status) }
            }
        } else if playing {
            // The player's own controls have the foot of the tile.
            EmptyView()
        } else if let seconds = generation?.request.durationSeconds {
            tag("\(Int(seconds))s").padding(10).frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func progress(_ status: TileStatus) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(status.label).text(.caption, weight: .medium)
                Spacer(minLength: 0)
                if let reading = status.reading {
                    Text(reading).text(.caption, mono: true).monospacedDigit().opacity(0.85).contentTransition(.numericText())
                }
            }
            if let note = status.note {
                Text(note).text(.caption).opacity(0.75).fixedSize(horizontal: false, vertical: true)
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 12)
        .padding(.top, 28)
        .padding(.bottom, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        // The picture under it is soft and may be pale: a shade keeps the words readable.
        .background(LinearGradient(colors: [.black.opacity(0), .black.opacity(0.6)], startPoint: .top, endPoint: .bottom))
    }

    private func cancelButton(_ generation: Generation) -> some View {
        Button { cancel?(generation) } label: {
            Image(systemName: "xmark")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 32, height: 32)
                .background(.black.opacity(0.45), in: Circle())
                .frame(width: 44, height: 44)
                .contentShape(Circle())
        }
        .buttonStyle(PressStyle(round: true))
        .padding(2)
        .accessibilityLabel("Cancel")
        .accessibilityHint("Cancelling now costs nothing")
    }

    private func retryButton(_ generation: Generation, _ retry: @escaping (Generation) -> Void) -> some View {
        Button { retry(generation) } label: {
            Label("Try again", systemImage: "arrow.counterclockwise")
                .labelStyle(.titleAndIcon)
                .text(.caption, weight: .medium)
                .foregroundStyle(palette.foreground)
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(palette.card, in: Capsule())
                .overlay(Capsule().strokeBorder(palette.border, lineWidth: 1))
                .frame(minHeight: 44)
                .contentShape(Capsule())
        }
        .buttonStyle(PressStyle())
        .padding(.bottom, 6)
    }

    private func tag(_ text: String) -> some View {
        Text(text)
            .text(.caption, mono: true)
            .foregroundStyle(.white)
            .padding(.horizontal, 8)
            .frame(height: 24)
            .background(.black.opacity(0.45), in: Capsule())
    }

    private var label: String { Self.spokenLabel(for: generation) }

    /// What a screen reader says for the tile. A video is a shot; a picture and a piece of audio are called
    /// what they are, since the agent makes those too. Before the job has been read, nobody knows which.
    /// A percentage is said only when there is one.
    static func spokenLabel(for generation: Generation?) -> String {
        guard let generation else { return "Waiting" }
        let (name, this) = switch generation.request.kind {
        case .image: ("Picture", "This picture")
        case .audio: ("Audio", "This audio")
        default: ("Shot", "This shot")
        }
        switch generation.state {
        case .succeeded: return "\(name): \(generation.request.prompt)"
        case .failed: return generation.failure.map { "\(this) didn’t finish. \($0.message)" } ?? "\(this) didn’t finish"
        case .queued: return "\(name), waiting"
        default:
            return generation.progress.map { "\(name), being made, \(Int(($0 * 100).rounded())) percent" } ?? "\(name), being made"
        }
    }
}

/// A small round control over a finished tile. It spins while `busy`.
private struct TileButton: View {
    let symbol: String
    let label: String
    var busy = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                if busy {
                    ProgressView().tint(.white).controlSize(.small)
                } else {
                    Image(systemName: symbol)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.white)
                        .contentTransition(.symbolEffect(.replace))
                }
            }
            .frame(width: 32, height: 32)
            .background(.black.opacity(0.45), in: Circle())
            .frame(width: 44, height: 44)
            .contentShape(Circle())
        }
        .buttonStyle(PressStyle(round: true))
        .disabled(busy)
        .accessibilityLabel(label)
    }
}
