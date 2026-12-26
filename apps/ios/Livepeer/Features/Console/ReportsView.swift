import SwiftUI

/// Reports as a queue: what is waiting, longest first, then what was decided. Who reported is never shown.
struct ReportsView: View {
    let model: ReportsModel
    @Environment(\.palette) private var palette

    var body: some View {
        ScrollView {
            TimelineView(.everyMinute) { timeline in
                LazyVStack(alignment: .leading, spacing: 0) {
                    content(now: timeline.date)
                }
                .padding(.bottom, 16)
            }
        }
        .refreshable { await model.load() }
        .background(palette.background)
        .navigationTitle("Reports")
        .toolbar { ConsoleToolbar() }
        .navigationDestination(for: ReportRoute.self) { ReportDetailView(model: model, id: $0.id) }
        .sensoryFeedback(.success, trigger: model.changes)
    }

    @ViewBuilder
    private func content(now: Date) -> some View {
        switch model.phase {
        case .loading:
            ForEach(0..<4, id: \.self) { _ in
                ReportRow(report: .placeholder, now: now).redacted(reason: .placeholder).breathing()
                rule
            }
            .accessibilityHidden(true)
        case .failed(let message):
            LoadFailure(message: message) { Task { await model.load() } }.padding(.top, 32)
        case .loaded:
            if model.waiting.isEmpty {
                Text("No reports are waiting.")
                    .text(.lead)
                    .foregroundStyle(palette.mutedForeground)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 40)
            } else {
                rows(model.waiting, now: now)
            }
            if !model.decided.isEmpty {
                Text("Decided")
                    .text(.caption, weight: .medium)
                    .foregroundStyle(palette.mutedForeground)
                    .padding(.horizontal, 16)
                    .padding(.top, 24)
                    .padding(.bottom, 4)
                    .accessibilityAddTraits(.isHeader)
                rows(model.decided, now: now)
            }
        }
    }

    private func rows(_ reports: [Report], now: Date) -> some View {
        // A decided report is a different row from the waiting one it was, not the same row moved: the lazy
        // stack otherwise keeps drawing what it drew before.
        ForEach(reports, id: \.rowIdentity) { report in
            NavigationLink(value: ReportRoute(id: report.id)) { ReportRow(report: report, now: now) }
                .buttonStyle(RowPressStyle())
            rule
        }
    }

    private var rule: some View {
        Rectangle().fill(palette.hairline).frame(height: 1).padding(.leading, 36)
    }
}

/// A report's own page, by its id: the page follows the report as it is decided.
struct ReportRoute: Hashable { let id: String }

/// One report: what it is about and when, the reason and what is behind it in mono, then the reporter's own words.
struct ReportRow: View {
    let report: Report
    let now: Date
    @Environment(\.palette) private var palette
    @Environment(\.dynamicTypeSize) private var typeSize

    private var open: Bool { report.open }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            StateDot(tone: open ? .ink : .quiet, lift: 2)
            VStack(alignment: .leading, spacing: 3) {
                if typeSize.isAccessibilitySize {
                    title
                    when
                } else {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        title
                        Spacer(minLength: 0)
                        when
                    }
                }
                (Text(open ? report.reason.label : report.word).foregroundStyle(open ? palette.foreground : palette.mutedForeground)
                    + Text("\(ConsoleFormat.gap)\(report.origin)").foregroundStyle(palette.mutedForeground))
                    .text(.caption, mono: true)
                if open, let note = report.note, !note.isEmpty {
                    Text("“\(note)”")
                        .text(.body)
                        .foregroundStyle(palette.mutedForeground)
                        .lineLimit(typeSize.isAccessibilitySize ? nil : 2)
                        .padding(.top, 2)
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var title: some View {
        Text(report.name).text(.lead, weight: .medium).foregroundStyle(palette.foreground).lineLimit(typeSize.isAccessibilitySize ? nil : 1)
    }

    private var when: some View {
        Text(ConsoleFormat.date(report.createdAt).map { ConsoleFormat.clock($0, now: now) } ?? "").text(.caption, mono: true).foregroundStyle(palette.subtleForeground)
    }
}

extension Report {
    var rowIdentity: String { "\(id) \(word)" }

    /// Stands in for a row while the queue is on its way.
    static let placeholder = Report.character(CharacterReport(id: "", characterSlug: "", characterName: "A character", author: "its-author", reason: .other, note: "What the person who reported it wrote.", createdAt: "2026-01-01T12:00:00Z", state: .open))
}

/// One report, and what an operator can do about it. Each choice opens a tray that says what will happen;
/// nothing changes here until the instance has done it.
struct ReportDetailView: View {
    let model: ReportsModel
    let id: String
    @Environment(InstanceStore.self) private var instance
    @Environment(\.palette) private var palette
    @Environment(\.consoleMayChange) private var mayChange
    @State private var change: ConsoleChange?
    /// The report as it was when the page opened, kept in case the queue no longer lists it.
    @State private var last: Report?

    private var report: Report? { model.report(id) ?? last }

    var body: some View {
        ScrollView {
            if let report {
                VStack(alignment: .leading, spacing: 24) {
                    header(report)
                    if case .result(let result) = report, report.open, mayChange {
                        ReportedThing(result: result, model: model)
                    }
                    if let note = report.note, !note.isEmpty {
                        WordsSection(title: "In their words", words: "“\(note)”")
                    }
                    facts(report)
                    if report.open, !mayChange {
                        ViewerLine(what: "decide a report")
                    } else if report.open {
                        VStack(spacing: 10) {
                            ForEach(ReportsModel.choices(for: report, instance: instance.name), id: \.action) { choice in
                                if choice.destructive {
                                    destructiveButton(choice.action) { change = make(choice, report) }
                                } else {
                                    SecondaryButton(label: choice.action) { change = make(choice, report) }
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
        }
        .background(palette.background)
        .navigationTitle("Report")
        .navigationBarTitleDisplayMode(.inline)
        .changeTray($change)
        .onChange(of: model.report(id), initial: true) { _, current in
            if let current { last = current }
        }
    }

    private func header(_ report: Report) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(report.name)
                .text(.title, weight: .semibold)
                .foregroundStyle(palette.foreground)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 8) {
                StateDot(tone: report.open ? .ink : report.takenAway ? .bad : .quiet)
                Text(report.word).text(.body, weight: .medium).foregroundStyle(palette.foreground)
            }
            .accessibilityElement(children: .combine)
        }
    }

    private func facts(_ report: Report) -> some View {
        ConsoleSection(title: "Report") {
            FactRow(name: "Reason", value: report.reason.label)
            switch report {
            case .character(let character):
                RowRule()
                FactRow(name: "Character", value: character.characterSlug, copies: true)
                RowRule()
                FactRow(name: "Author", value: character.author, copies: true)
            case .result(let result):
                if let app = result.app {
                    RowRule()
                    FactRow(name: "Made with", value: ConsoleFormat.name(ofApp: app))
                }
                if let key = result.sentWith {
                    RowRule()
                    FactRow(name: "Reported through", value: "API key “\(key.name)”")
                    if let owner = key.accountName ?? key.accountId {
                        RowRule()
                        FactRow(name: "Key belongs to", value: owner, copies: true)
                    }
                }
                if let endUser = result.endUser {
                    RowRule()
                    FactRow(name: "Their id for who reported it", value: endUser, copies: true)
                }
            }
            if let reported = ConsoleFormat.date(report.createdAt) {
                RowRule()
                FactRow(name: "Reported", value: ConsoleFormat.moment(reported))
            }
        }
    }

    private func make(_ choice: ReportsModel.Choice, _ report: Report) -> ConsoleChange {
        ConsoleChange(title: choice.title, message: choice.message, action: choice.action, destructive: choice.destructive) {
            try await model.decide(report, choice.outcome, instance: instance.name)
        }
    }

    private func destructiveButton(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .text(.lead, weight: .medium)
                .foregroundStyle(palette.destructive)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background(palette.card, in: RoundedRectangle(cornerRadius: Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Radius.field, style: .continuous).strokeBorder(palette.destructive.opacity(0.4), lineWidth: 1))
                .contentShape(RoundedRectangle(cornerRadius: Radius.field, style: .continuous))
        }
        .buttonStyle(PressStyle())
    }
}

/// What was reported, for as long as it can be opened: a reply's words, or a file that shows only when asked for.
private struct ReportedThing: View {
    let result: ReportedResult
    let model: ReportsModel

    var body: some View {
        if result.there {
            PlainLine(result.isReply ? "It is in a private chat. You can read it, and nothing else said there, until you decide." : "This is private to whoever made it. You can open it until you decide.")
            if let reply = result.reply { WordsSection(title: "The reply", words: reply) }
            if result.hasFile {
                ReportedFileView(result: result, model: model)
            } else if !result.isReply {
                PlainLine("This \(result.thing) has no file that can be shown here. The words it was made from are below.")
            }
            if let prompt = result.prompt { WordsSection(title: result.isReply ? "Answers" : "Made from", words: prompt) }
        } else {
            PlainLine(result.isReply ? "Its words are gone, because whoever reported it has deleted their account." : "Whoever made it has deleted it since, so there is nothing left to open.")
        }
    }
}

/// A reported file. It may be hard to look at, so nothing of it loads until someone asks, and nothing of it is
/// kept on the phone.
private struct ReportedFileView: View {
    let result: ReportedResult
    let model: ReportsModel
    @State private var picture: UIImage?
    /// Where the video or the sound is, once it has been asked for.
    @State private var address: String?
    @State private var opening = false
    @State private var failed = false
    @Environment(\.palette) private var palette

    private static let failure = "It didn't open. Check your connection and try again."
    /// A sample video may have only a still, so what is shown follows the file and not what was reported.
    private var isPicture: Bool { result.image != nil }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.media, style: .continuous)
        if let picture {
            Image(uiImage: picture)
                .resizable()
                .scaledToFit()
                .frame(maxWidth: .infinity, maxHeight: 420)
                .background(palette.muted)
                .clipShape(shape)
                .overlay(shape.strokeBorder(palette.hairline, lineWidth: 1))
                .accessibilityLabel("The reported \(result.thing)")
        } else if let address {
            VideoStage(address: address)
                .aspectRatio(result.audio != nil ? 16 / 7 : 16 / 9, contentMode: .fit)
                .clipShape(shape)
        } else {
            VStack(alignment: .leading, spacing: 8) {
                SecondaryButton(label: opening ? "Opening…" : isPicture ? "Show the \(result.thing)" : "Play the \(result.thing)") {
                    guard !opening else { return }
                    opening = true
                    failed = false
                    Task {
                        await show()
                        opening = false
                        if failed { AccessibilityNotification.Announcement(Self.failure).post() }
                    }
                }
                if failed {
                    Text(Self.failure).text(.caption).foregroundStyle(palette.destructive)
                }
            }
        }
    }

    private func show() async {
        guard let found = await model.open(result.id) else { return failed = true }
        guard isPicture else { return address = found }
        guard let url = mediaURL(found), let (data, _) = try? await URLSession(configuration: .ephemeral).data(from: url), let image = UIImage(data: data) else { return failed = true }
        picture = image
    }
}

private struct WordsSection: View {
    let title: String
    let words: String
    @Environment(\.palette) private var palette

    var body: some View {
        ConsoleSection(title: title) {
            Text(words)
                .text(.lead)
                .foregroundStyle(palette.foreground)
                .fixedSize(horizontal: false, vertical: true)
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct PlainLine: View {
    let words: String
    @Environment(\.palette) private var palette

    init(_ words: String) { self.words = words }

    var body: some View {
        Text(words).text(.body).foregroundStyle(palette.mutedForeground).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 4)
    }
}
