import CryptoKit
import Foundation

/// A conversation as this phone keeps it, with the finished generations it shows, so they appear without
/// asking the instance again.
struct KeptChat: Codable, Equatable {
    var conversation: Conversation
    var generations: [String: Generation]
}

/// Conversations kept on this phone. An instance that doesn't keep chats holds a conversation only for an hour
/// after its last message; this is where the rest of it lives, as the browser's copy is on the web.
///
/// One file a conversation, in the app's own storage: readable only after the phone's first unlock, and left
/// out of backups, so a conversation an instance was asked not to keep doesn't turn up in iCloud instead.
struct DeviceChats {
    let root: URL

    init(root: URL = URL.applicationSupportDirectory.appending(path: "Conversations", directoryHint: .isDirectory)) {
        self.root = root
    }

    /// The conversations of one person in one account. Two accounts on one phone never see each other's.
    func scope(person: String, account: String) -> Scope {
        Scope(folder: root.appending(path: Self.name(person), directoryHint: .isDirectory).appending(path: Self.name(account), directoryHint: .isDirectory), root: root)
    }

    /// Forgets every conversation on this phone: the person signed out, was signed out, or deleted their account.
    func removeAll() {
        try? FileManager.default.removeItem(at: root)
    }

    /// Ids come from the instance; a file is named by a digest of one, so nothing in an id can reach outside the folder.
    fileprivate static func name(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    struct Scope {
        fileprivate let folder: URL
        fileprivate let root: URL

        private func file(_ id: String) -> URL { folder.appending(path: DeviceChats.name(id) + ".json") }

        /// Keeps a conversation with the finished generations it shows.
        func keep(_ conversation: Conversation, generations: [String: Generation]) {
            let finished = generations.filter { $0.value.state == .succeeded || $0.value.state == .failed }
            guard let data = try? JSONEncoder().encode(KeptChat(conversation: conversation, generations: finished)) else { return }
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var kept = root
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? kept.setResourceValues(values)
            try? data.write(to: file(conversation.id), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }

        func read(_ id: String) -> KeptChat? {
            (try? Data(contentsOf: file(id))).flatMap { try? JSONDecoder().decode(KeptChat.self, from: $0) }
        }

        func delete(_ id: String) {
            try? FileManager.default.removeItem(at: file(id))
        }

        /// This account's conversations on this phone, newest first.
        func list() async -> [ConversationSummary] {
            await Self.contents(of: folder)
                .compactMap { try? JSONDecoder().decode(KeptChat.self, from: $0).conversation }
                .map { ConversationSummary(id: $0.id, title: $0.title, updatedAt: $0.updatedAt) }
                .sorted { $0.updatedAt > $1.updatedAt }
        }

        /// The files are read off the main actor: a long history is many small reads.
        @concurrent private nonisolated static func contents(of folder: URL) async -> [Data] {
            let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
            return files.filter { $0.pathExtension == "json" }.compactMap { try? Data(contentsOf: $0) }
        }
    }
}
