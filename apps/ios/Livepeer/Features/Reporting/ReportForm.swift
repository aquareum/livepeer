import SwiftUI

/// Why someone is reporting something, and anything they want to add: the same for a character and for a result.
/// It sits in a tray.
struct ReportForm: View {
    /// What the person is told before anything is sent.
    var note: String?
    /// What they are told once it has been.
    let thanks: String
    /// Sends the report. True once the instance has it.
    let send: (ReportReason, String) async -> Bool
    let close: () -> Void
    @State private var reason: ReportReason?
    @State private var words = ""
    @State private var sending = false
    @State private var sent = false
    @State private var failed = false
    @Environment(\.palette) private var palette

    private static let failure = "That didn't send. Check your connection and try again."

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
                TextField("Anything to add (optional)", text: $words, axis: .vertical)
                    .lineLimit(2...4)
                    .text(.body)
                    .padding(12)
                    .background(palette.muted, in: RoundedRectangle(cornerRadius: Radius.field, style: .continuous))
                    .onChange(of: words) { _, value in if value.count > ReportReason.noteLimit { words = String(value.prefix(ReportReason.noteLimit)) } }
                if failed {
                    Text(Self.failure).text(.caption).foregroundStyle(palette.destructive)
                }
                PrimaryButton(label: "Send report", busy: sending) {
                    guard let reason else { return }
                    sending = true
                    failed = false
                    Task {
                        sent = await send(reason, words)
                        failed = !sent
                        sending = false
                        AccessibilityNotification.Announcement(sent ? thanks : Self.failure).post()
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
