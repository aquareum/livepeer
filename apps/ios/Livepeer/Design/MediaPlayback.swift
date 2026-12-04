import AVKit
import Photos
import SwiftUI

/// The instance's address for a file, made whole against the instance this build belongs to.
nonisolated func mediaURL(_ address: String?) -> URL? {
    address.flatMap { URL(string: $0, relativeTo: BuildConfig.instanceURL)?.absoluteURL }
}

/// A video's opening frame, for a tile that has no still of it. Only the start of the file is read. Each
/// frame is kept while the app runs, so a grid doesn't read the same file twice.
struct VideoFrame: View {
    let address: String
    @State private var frame: UIImage?

    private static let kept = NSCache<NSString, UIImage>()

    var body: some View {
        ZStack {
            if let frame { Image(uiImage: frame).resizable().scaledToFill().transition(.opacity) }
        }
        .task(id: address) {
            if let known = Self.kept.object(forKey: address as NSString) {
                frame = known
                return
            }
            guard let url = mediaURL(address) else { return }
            let reader = AVAssetImageGenerator(asset: AVURLAsset(url: url))
            reader.appliesPreferredTrackTransform = true
            // A phone's tile is never wider than this, at any scale.
            reader.maximumSize = CGSize(width: 1280, height: 1280)
            guard let image = try? await reader.image(at: CMTime(seconds: 0.1, preferredTimescale: 600)).image else { return }
            let picture = UIImage(cgImage: image)
            Self.kept.setObject(picture, forKey: address as NSString)
            withAnimation(.enter) { frame = picture }
        }
        .accessibilityHidden(true)
    }
}

/// A video played where it sits, with the system's controls. It starts by itself, since it only appears
/// once someone has pressed Play, and stops when it leaves the screen.
struct VideoStage: View {
    let address: String
    /// Called when it has played to the end.
    var ended: () -> Void = {}
    @State private var player: AVPlayer?

    var body: some View {
        ZStack {
            Color.black
            if let player { VideoPlayer(player: player) }
        }
        .task(id: address) {
            guard let url = mediaURL(address) else { return }
            let player = AVPlayer(url: url)
            self.player = player
            player.play()
            for await _ in NotificationCenter.default.notifications(named: AVPlayerItem.didPlayToEndTimeNotification, object: player.currentItem) {
                ended()
            }
        }
        .onDisappear { player?.pause() }
    }
}

/// The round button that starts a video, set on a shade so it reads over footage of any brightness.
struct PlayButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "play.fill")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(.white)
                .offset(x: 1)
                .frame(width: 48, height: 48)
                .background(.black.opacity(0.45), in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(PressStyle(round: true))
        .accessibilityLabel("Play")
    }
}

/// Puts a picture or a video someone made into their photos. It asks only to add, never to read. Nothing here
/// belongs to the main thread: Photos runs the change on a queue of its own.
nonisolated enum MediaSaver {
    enum Outcome: Equatable, Sendable {
        case saved
        /// The person has said no to adding photos; only Settings can change that.
        case refused
        case failed

        /// What to tell the person when it didn't save.
        var message: String? {
            switch self {
            case .saved: nil
            case .refused: "This app isn’t allowed to add to your photos. You can change that in Settings."
            case .failed: "That didn’t save. Check your connection and try again."
            }
        }
    }

    static func save(_ address: String, video: Bool) async -> Outcome {
        guard let url = mediaURL(address) else { return .failed }
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else { return .refused }
        do {
            let (fetched, response) = try await URLSession.shared.download(from: url)
            guard (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? false else { return .failed }
            // Photos reads the kind of file from its name.
            let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension(fileExtension(response.mimeType, video: video))
            try FileManager.default.moveItem(at: fetched, to: file)
            defer { try? FileManager.default.removeItem(at: file) }
            try await PHPhotoLibrary.shared().performChanges { @Sendable in
                PHAssetCreationRequest.forAsset().addResource(with: video ? .video : .photo, fileURL: file, options: nil)
            }
            return .saved
        } catch {
            return .failed
        }
    }

    /// The file's ending, from what the server says it is, or the usual one for its kind.
    static func fileExtension(_ mimeType: String?, video: Bool) -> String {
        switch mimeType?.lowercased() {
        case "image/jpeg": "jpg"
        case "image/png": "png"
        case "image/webp": "webp"
        case "image/heic": "heic"
        case "video/quicktime": "mov"
        case "video/mp4": "mp4"
        default: video ? "mp4" : "png"
        }
    }
}
