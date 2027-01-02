import PhotosUI
import SwiftUI

/// A character's pictures and words: a new one, or one of the person's own being changed.
struct CharacterFormView: View {
    let model: CharactersModel
    /// The character being changed. Nil makes a new one.
    let editing: Character?
    let saved: (Character) -> Void
    @State private var draft: CharacterDraft
    @State private var opened: CharacterDraft
    @State private var saving = false
    @State private var error: String?
    @State private var picking: PictureSlot?
    @State private var sending: Int?
    @Environment(Account.self) private var account
    @Environment(ComposerSupport.self) private var support
    @Environment(\.dismiss) private var dismiss
    @Environment(\.palette) private var palette

    init(model: CharactersModel, editing: Character? = nil, saved: @escaping (Character) -> Void) {
        self.model = model
        self.editing = editing
        self.saved = saved
        let draft = editing.map(CharacterDraft.init(editing:)) ?? CharacterDraft()
        _draft = State(initialValue: draft)
        _opened = State(initialValue: draft)
    }

    /// Why Save is off when the words are all there: the pictures are at the top of a long form.
    private var waiting: String? {
        if sending != nil { return "You can save when the upload finishes." }
        if draft.asksRights && !draft.rights { return "Confirm above that you can use these pictures to save." }
        return nil
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    PictureRow(pictures: draft.pictures, sending: sending) { index in
                        support.clearUploadError()
                        picking = PictureSlot(id: index)
                    } remove: { index in
                        draft.removePicture(at: index)
                    }
                    .listRowInsets(EdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12))
                    .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                    if draft.asksRights {
                        Toggle(isOn: $draft.rights) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("I have the right to use these pictures")
                                Text("And anyone shown in them has agreed to it.").text(.caption).foregroundStyle(palette.mutedForeground)
                            }
                        }
                    }
                    if let problem = support.uploadError {
                        Text(problem).text(.caption).foregroundStyle(palette.destructive)
                    }
                } header: {
                    Text("Pictures")
                } footer: {
                    Text("Up to four. The first is their portrait. A photo you upload stays private to you, so a character shared with everyone here can only use pictures made here.")
                }
                Section("Name") {
                    field("Name", text: $draft.name, limit: CharacterDraft.limits.name, prompt: "Mara")
                }
                Section {
                    field("One line about them", text: $draft.tagline, limit: CharacterDraft.limits.tagline, prompt: "A film director who thinks in shots.")
                } header: {
                    Text("One line about them")
                } footer: {
                    Text("Shown under their name.")
                }
                Section {
                    field("How they look", text: $draft.look, limit: CharacterDraft.limits.look, prompt: "A woman in her fifties with cropped silver hair and round glasses, in a charcoal work jacket.", lines: 3...6)
                } header: {
                    Text("How they look")
                } footer: {
                    Text("Face, hair, build and what they wear. This is what's drawn each time you cast them.")
                }
                Section {
                    field("Who they are", text: $draft.description, limit: CharacterDraft.limits.description, prompt: "How they move and speak, and what they care about", lines: 5...12)
                } header: {
                    Text("Who they are")
                } footer: {
                    Text("With no look written above, they are drawn from this.")
                }
                Section {
                    field("How they open", text: $draft.greeting, limit: CharacterDraft.limits.greeting, prompt: "Tell me what the audience should feel in the last frame.", lines: 2...5)
                } header: {
                    Text("How they open")
                } footer: {
                    Text("The first thing they say.")
                }
                if let workspace = account.sharing {
                    Section("Who can use them") {
                        Picker("Who can use them", selection: $draft.reach) {
                            Text("Only you").tag(CharacterDraft.Reach.me)
                            Text("Everyone in \(workspace.name)").tag(CharacterDraft.Reach.workspace)
                            Text("Everyone on this service").tag(CharacterDraft.Reach.instance)
                        }
                        .pickerStyle(.inline)
                        .labelsHidden()
                    }
                } else {
                    Section {
                        Toggle("Share with everyone here", isOn: Binding(get: { draft.reach == .instance }, set: { draft.reach = $0 ? .instance : .me }))
                    } footer: {
                        Text("Off keeps the character private to you.")
                    }
                }
                if let error {
                    Text(error).foregroundStyle(palette.destructive)
                } else if draft.written, let waiting {
                    Text(waiting).text(.caption).foregroundStyle(palette.mutedForeground)
                }
            }
            .scrollContentBackground(.hidden)
            .background(palette.background)
            .navigationTitle(editing.map { "Edit \($0.name)" } ?? "New character")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving {
                        ProgressView()
                    } else {
                        Button(editing == nil ? "Create" : "Save", action: save)
                            .disabled(!draft.canCreate || sending != nil)
                    }
                }
            }
            .tray(item: $picking, title: { $0.id == 0 ? "Add a portrait" : "Add a picture" }) { slot in
                PictureTray(chosen: draft.pictures.indices.contains(slot.id) ? draft.pictures[slot.id] : nil) { picture in
                    draft.set(picture, at: slot.id)
                    picking = nil
                } upload: { picked in
                    picking = nil
                    sending = slot.id
                    Task {
                        if let item = await support.upload(picked, forCharacter: true), let url = item.image {
                            draft.set(CharacterPicture(id: item.id, url: url), at: slot.id)
                        }
                        sending = nil
                    }
                }
            }
        }
        .tint(palette.foreground)
        .interactiveDismissDisabled(draft != opened)
        .onDisappear { support.clearUploadError() }
    }

    private func save() {
        saving = true
        error = nil
        Task {
            do {
                if let editing { saved(try await model.update(editing, to: draft)) } else { saved(try await model.create(draft)) }
            } catch let refused as APIError where refused.status == 400 || refused.status == 409 {
                // A rule turned it away, and the instance says which.
                error = refused.message
            } catch {
                self.error = "That didn't save. Try again."
            }
            saving = false
        }
    }

    private func field(_ label: String, text: Binding<String>, limit: Int, prompt: String, lines: ClosedRange<Int> = 1...2) -> some View {
        TextField(label, text: text, prompt: Text(prompt), axis: .vertical)
            .lineLimit(lines)
            .accessibilityLabel(label)
            .onChange(of: text.wrappedValue) { _, value in if value.count > limit { text.wrappedValue = String(value.prefix(limit)) } }
    }
}

/// Which of a character's four pictures is being chosen.
private struct PictureSlot: Identifiable { let id: Int }

/// A character's pictures as four tiles, the portrait first. An empty tile opens the tray; a filled one
/// can be replaced or emptied. Only the first empty tile is open, so pictures stay in a row with no gaps.
private struct PictureRow: View {
    let pictures: [CharacterPicture]
    let sending: Int?
    let open: (Int) -> Void
    let remove: (Int) -> Void
    @Environment(\.palette) private var palette

    var body: some View {
        HStack(spacing: 8) {
            ForEach(0..<CharacterDraft.maxPictures, id: \.self) { index in
                let picture = pictures.indices.contains(index) ? pictures[index] : nil
                let label = index == 0 ? "Portrait" : "Picture"
                let shape = RoundedRectangle(cornerRadius: Radius.media, style: .continuous)
                Button { open(min(index, pictures.count)) } label: {
                    ZStack {
                        palette.muted
                        if sending == index {
                            ProgressView().tint(palette.foreground)
                        } else if let picture, let url = URL(string: picture.url, relativeTo: BuildConfig.instanceURL) {
                            // Over a clear fill, so a wide photo is cropped to the tile and can't widen it.
                            Color.clear.overlay {
                                AsyncImage(url: url, transaction: Transaction(animation: .enter)) { phase in
                                    if let image = phase.image { image.resizable().scaledToFill() }
                                }
                            }
                        } else {
                            VStack(spacing: 5) {
                                Image(systemName: index == 0 ? "person.crop.square" : "photo.badge.plus").imageScale(.medium)
                                Text(label).text(.caption, weight: .medium).lineLimit(1).minimumScaleFactor(0.85)
                            }
                            .foregroundStyle(palette.mutedForeground)
                        }
                    }
                    .frame(maxWidth: .infinity, minHeight: 76, maxHeight: 76)
                    .clipShape(shape)
                    .overlay(shape.strokeBorder(picture == nil ? palette.input : palette.hairline, style: StrokeStyle(lineWidth: 1, dash: picture == nil && sending != index ? [5, 4] : [])))
                    .contentShape(shape)
                }
                .buttonStyle(PressStyle())
                .disabled(sending != nil)
                .accessibilityLabel(sending == index ? "Uploading \(label.lowercased())" : picture == nil ? "Add a \(label.lowercased())" : "\(label) \(index + 1). Double tap to replace.")
                .overlay(alignment: .topTrailing) {
                    if picture != nil, sending == nil {
                        Button { remove(index) } label: {
                            Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).foregroundStyle(.white)
                                .frame(width: 22, height: 22).background(.black.opacity(0.55), in: Circle())
                                // A larger target than the mark.
                                .padding(6).contentShape(Rectangle())
                        }
                        .buttonStyle(PressStyle())
                        .accessibilityLabel("Remove \(label.lowercased()) \(index + 1)")
                    }
                }
            }
        }
        .sensoryFeedback(.selection, trigger: pictures)
    }
}

/// A picture for a character: a photo from the phone, which is kept with the character, or a picture
/// already in the library. Choosing closes the tray.
private struct PictureTray: View {
    let chosen: CharacterPicture?
    let choose: (CharacterPicture) -> Void
    let upload: (PhotosPickerItem) -> Void
    @State private var picked: PhotosPickerItem?
    @Environment(ComposerSupport.self) private var support
    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("A photo from your phone is kept with the character, not in your library, and stays private to you.").text(.body).foregroundStyle(palette.mutedForeground)
            // The system's own picker: it runs outside the app, so no access to the photo library is asked for.
            PhotosPicker(selection: $picked, matching: .images, preferredItemEncoding: .compatible) {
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
                let items = all.filter { $0.kind == .image && $0.image != nil }
                if items.isEmpty {
                    Text("No pictures in your library yet. Upload one, or make one in Create.").text(.body).foregroundStyle(palette.mutedForeground)
                } else {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                        ForEach(items, id: \.id) { item in
                            let selected = chosen?.id == item.id
                            Button {
                                if let url = item.image { choose(CharacterPicture(id: item.id, url: url)) }
                            } label: {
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
