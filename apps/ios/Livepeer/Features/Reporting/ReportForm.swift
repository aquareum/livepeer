import SwiftUI

/// Why someone is reporting something, and anything they want to add: the same for a character and for a result.
/// It sits in a tray.
struct ReportForm: View {
    /// What the person is told before anything is sent.
    var note: String?
    /// What they are told once it has been.
    let thanks: String
    /// Sends the report. Nil once the instance has it, or what the person is told instead.
    let send: (ReportReason, String) async -> String?
    let close: () -> Void
    @State private var reason: ReportReason?
    @State private var words = ""
    @State private var sending = false
    @State private var sent = false
    @State private var failure: String?
    @Environment(\.palette) private var palette

    static let didntSend = "That didn't send. Check your connection and try again."

    var body: some View {
        if sent {
            VStack(alignment: .leading, spacing: 16) {
                Text(thanks).text(.body).foregroundStyle(palette.foreground).fixedSize(horizontal: false, vertical: true)
                PrimaryButton(label: "Done", action: close)
            }
        } else {
            VStack(alignment: .leading, spacing: 14) {
                if let note {
                    Text(note).text(.body).foregroundStyle(palette.mutedForeground).fixedSize(horizontal: false, vertical: true)
                }
                reasons
                // The field's own placeholder cuts off at one line. This one wraps, at any text size.
                ZStack(alignment: .topLeading) {
                    if words.isEmpty {
                        Text("Anything to add (optional)")
                            .text(.body)
                            .foregroundStyle(palette.subtleForeground)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityHidden(true)
                    }
                    TextField("", text: $words, axis: .vertical)
                        .lineLimit(2...4)
                        .text(.body)
                        .accessibilityLabel("Anything to add (optional)")
                        .onChange(of: words) { _, value in if value.count > ReportReason.noteLimit { words = String(value.prefix(ReportReason.noteLimit)) } }
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)
                .padding(12)
                .background(palette.muted, in: RoundedRectangle(cornerRadius: Radius.field, style: .continuous))
                if let failure {
                    Text(failure).text(.caption).foregroundStyle(palette.destructive).fixedSize(horizontal: false, vertical: true)
                }
                PrimaryButton(label: "Send report", busy: sending) {
                    guard let reason else { return }
                    sending = true
                    failure = nil
                    Task {
                        failure = await send(reason, words)
                        sent = failure == nil
                        sending = false
                        AccessibilityNotification.Announcement(failure ?? thanks).post()
                    }
                }
                .disabled(reason == nil || sending)
            }
        }
    }

    private var reasons: some View {
        VStack(spacing: 0) {
            ForEach(ReportReason.offered, id: \.self) { option in
                Button { reason = option } label: {
                    HStack {
                        Text(option.label).text(.body).foregroundStyle(palette.foreground)
                        Spacer()
                        Image(systemName: reason == option ? "largecircle.fill.circle" : "circle")
                            .foregroundStyle(reason == option ? palette.foreground : palette.subtleForeground)
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(reason == option ? .isSelected : [])
                if option != ReportReason.offered.last { Divider().overlay(palette.hairline) }
            }
        }
    }
}
