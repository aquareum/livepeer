import PhotosUI
import SwiftUI

/// A mode's inputs: one tile for each slot the instance describes, in a row above the words. An empty
/// tile opens a tray to fill it from the phone's photos or from the library; a filled one shows what
/// was chosen, and can be emptied or replaced.
struct SlotRow: View {
    @State private var picking: Pick?
    @Environment(StudioModel.self) private var studio
    @Environment(ComposerSupport.self) private var support
    @Environment(Account.self) private var account
    @Environment(\.palette) private var palette

    private struct Pick: Identifiable { let id: Int }

    var body: some View {
        let slots = studio.slots
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                ForEach(Array(slots.enumerated()), id: \.offset) { index, slot in
                    SlotTile(slot: slot, item: studio.input(at: index), sending: studio.sending == index) {
                        Task {
                            // A guest signs in here and carries on: the draft stays as it is.
                            guard await account.requireSignIn("Sign in to add \(slot.named). Your draft stays here.") else { return }
                            support.clearUploadError()
                            picking = Pick(id: index)
                        }
                    } remove: {
                        studio.set(nil, at: index)
                    }
                    .disabled(studio.sending != nil)
                }
            }
            if let error = support.uploadError {
                Text(error).text(.caption).foregroundStyle(palette.destructive)
            }
        }
        .sensoryFeedback(.selection, trigger: studio.draft.inputs)
        .tray(item: $picking, title: { slots.indices.contains($0.id) ? "Add \(slots[$0.id].named)" : "Add an input" }) { pick in
            if slots.indices.contains(pick.id) {
                InputTray(slot: slots[pick.id], chosen: studio.input(at: pick.id)) { item in
                    studio.set(item, at: pick.id)
                    picking = nil
                } upload: { picked in
                    picking = nil
                    Task { await studio.fill(pick.id) { await support.upload(picked) } }
                }
            }
        }
    }
}

/// One slot: what it is for while it is empty, what fills it once something does.
private struct SlotTile: View {
    let slot: StudioSlot
    let item: MediaItem?
    let sending: Bool
    let open: () -> Void
    let remove: () -> Void
    @Environment(\.palette) private var palette

    private var symbol: String {
        switch slot.role {
        case .source where slot.accepts.contains(.video): "film"
        case .reference: "photo.on.rectangle"
        default: "photo.badge.plus"
        }
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.media, style: .continuous)
        Button(action: open) {
            ZStack {
                palette.muted
                if sending {
                    ProgressView().tint(palette.foreground)
                } else if let item {
                    MediaStill(image: item.image, artwork: item.artwork)
                    if item.kind == .video {
                        Image(systemName: "play.fill").font(.system(size: 13)).foregroundStyle(.white)
                            .frame(width: 28, height: 28).background(.black.opacity(0.45), in: Circle())
                    }
                } else {
                    VStack(spacing: 5) {
                        Image(systemName: symbol).imageScale(.medium)
                        Text(slot.label).text(.caption, weight: .medium).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    .foregroundStyle(palette.mutedForeground)
                    .padding(.horizontal, 6)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 76, maxHeight: 76)
            .clipShape(shape)
            .overlay(shape.strokeBorder(item == nil ? palette.input : palette.hairline, style: StrokeStyle(lineWidth: 1, dash: item == nil && !sending ? [5, 4] : [])))
            .contentShape(shape)
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(sending ? "Uploading \(slot.label.lowercased())" : item.map { "\(slot.label): \($0.title). Double tap to replace." } ?? "Add \(slot.named)\(slot.required ? ", needed to generate" : "")")
        .overlay(alignment: .topTrailing) {
            if item != nil, !sending {
                Button(action: remove) {
                    Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 22, height: 22).background(.black.opacity(0.55), in: Circle())
                        // A larger target than the mark.
                        .padding(6).contentShape(Rectangle())
                }
                .buttonStyle(PressStyle())
                .accessibilityLabel("Remove \(slot.label.lowercased())")
            }
        }
    }
}

/// Something to fill a slot with: a photo or video from the phone, which goes to the library first, or
/// something already there. Choosing closes the tray.
private struct InputTray: View {
    let slot: StudioSlot
    let chosen: MediaItem?
    let choose: (MediaItem) -> Void
    let upload: (PhotosPickerItem) -> Void
    @State private var picked: PhotosPickerItem?
    @Environment(ComposerSupport.self) private var support
    @Environment(\.palette) private var palette

    private var matching: PHPickerFilter {
        let kinds = slot.accepts
        return kinds.contains(.image) && kinds.contains(.video) ? .any(of: [.images, .videos]) : kinds.contains(.video) ? .videos : .images
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("A \(slot.wants) from your photos joins your library first, so you can use it again.").text(.body).foregroundStyle(palette.mutedForeground)
            // The system's own picker: it runs outside the app, so no access to the photo library is asked for.
            PhotosPicker(selection: $picked, matching: matching, preferredItemEncoding: .compatible) {
                UploadLabel(uploading: false)
            }
            .buttonStyle(PressStyle())
            .onChange(of: picked) { _, item in
                guard let item else { return }
                picked = nil
                upload(item)
            }
            Text("From your library").text(.caption, weight: .medium).foregroundStyle(palette.mutedForeground).padding(.top, 4)
            switch support.library {
            case .idle, .loading: PickerSkeleton(aspect: 16 / 9)
            case .failed: LoadFailure(message: "Your library didn't load.") { Task { await support.loadLibrary() } }
            case .loaded(let all):
                let items = all.filter(slot.takes)
                if items.isEmpty {
                    Text("No \(slot.wants)s in your library yet. Upload one, or make one in the studio.").text(.body).foregroundStyle(palette.mutedForeground)
                } else {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                        ForEach(items, id: \.id) { item in
                            let selected = chosen?.id == item.id
                            Button { choose(item) } label: {
                                Color.clear
                                    .aspectRatio(16 / 9, contentMode: .fit)
                                    .overlay { MediaStill(image: item.image, artwork: item.artwork) }
                                    .clipShape(RoundedRectangle(cornerRadius: Radius.field, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: Radius.field, style: .continuous).strokeBorder(selected ? palette.foreground : palette.hairline, lineWidth: selected ? 2 : 1))
                            }
                            .buttonStyle(PressStyle())
                            .accessibilityLabel(item.title)
                            .accessibilityAddTraits(selected ? .isSelected : [])
                        }
                    }
                }
            }
        }
        .task { await support.loadLibrary() }
    }
}
