import Foundation
import Testing
@testable import Livepeer

/// Reporting something made here: what can be reported, what the person is told first, and what is sent.
@Suite(.serialized) @MainActor
struct ReportingTests {
    private func data(_ name: String) throws -> Data {
        let fixtures = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../docs/mobile/fixtures").standardizedFileURL
        return try Data(contentsOf: fixtures.appending(path: "\(name).json"))
    }

    private func fixture<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
        try JSONDecoder().decode(type, from: data(name))
    }

    private var reporting: ResultReporting {
        ResultReporting(api: API(transport: APITransport(baseURL: URL(string: "http://instance.test")!, token: { "aqd_token" }, session: Wire.session)), instanceName: "Livepeer")
    }

    private func item(source: MediaItemSource = .generation, kind: MediaKind = .video) throws -> MediaItem {
        var item = try #require(try fixture("search_library", as: [MediaItem].self).first)
        item.id = "med_1"
        item.source = source
        item.kind = kind
        return item
    }

    @Test func onlySomethingMadeHereCanBeReported() throws {
        #expect(Reportable(try item())?.id == "med_1")
        #expect(Reportable(try item(source: .upload)) == nil)

        var generation = try fixture("get_generation", as: Generation.self)
        generation.state = .succeeded
        generation.mediaId = "med_2"
        #expect(Reportable(generation)?.id == "med_2")
        generation.mediaId = nil
        #expect(Reportable(generation) == nil)
        generation.mediaId = "med_2"
        generation.state = .running
        #expect(Reportable(generation) == nil)
        #expect(Reportable(nil) == nil)
    }

    @Test func thePersonIsToldWhoCanOpenItAndForHowLong() throws {
        let clip = try #require(Reportable(try item(kind: .audio)))
        #expect(reporting.note(for: clip) == "The people who run Livepeer will be able to open this audio clip and read the words it was made from, until they've decided. Your name isn't shown.")
        #expect(Reportable(try item(kind: .image))?.title == "Report this picture")
        #expect(Reportable(try item())?.title == "Report this video")
    }

    @Test func aReportNamesTheResultAndTheReason() async throws {
        let result = try #require(Reportable(try item()))
        Wire.answer = (200, try data("report_result"))
        #expect(await reporting.report(result, reason: .spam, note: "  Pushes the same shop.  ") == nil)
        #expect(Wire.asked == "POST http://instance.test/api/v1/library/med_1/report")
        #expect(Wire.sent == ["reason": "spam", "note": "Pushes the same shop."])

        // A note with nothing in it isn't sent.
        #expect(await reporting.report(result, reason: .other, note: "   ") == nil)
        #expect(Wire.sent == ["reason": "other"])
    }

    @Test func aReportThatDidntArriveIsNotSaidToHave() async throws {
        let result = try #require(Reportable(try item()))
        Wire.answer = nil
        #expect(await reporting.report(result, reason: .spam, note: "") == ReportForm.didntSend)
        Wire.answer = (404, Data(#"{"error":{"status":404,"message":"Result not found.","code":"not_found"}}"#.utf8))
        #expect(await reporting.report(result, reason: .spam, note: "") == ReportForm.didntSend)
        // Turned away by a rule: the instance's own words.
        Wire.answer = (409, Data(#"{"error":{"status":409,"message":"You have 20 reports waiting for a decision.","code":"too_many"}}"#.utf8))
        #expect(await reporting.report(result, reason: .spam, note: "") == "You have 20 reports waiting for a decision.")
    }

    @Test func aReplyIsReportedWithItsWordsAndWhatItAnswers() async throws {
        let conversation = try fixture("get_conversation_done", as: Conversation.self)
        let turns = conversation.messages.compactMap { message -> AgentMessage? in if case .agent(let turn) = message { turn } else { nil } }
        var turn = try #require(turns.first)
        let reply = try #require(ReplyToReport(turn, in: conversation))
        #expect(reply.asked == "A slow push along a fishing harbour at first light, mist lifting off the water")

        Wire.answer = (200, try data("report_reply"))
        #expect(await reporting.report(reply, reason: .hateful, note: " ") == nil)
        #expect(Wire.asked == "POST http://instance.test/api/v1/conversations/\(conversation.id)/messages/\(turn.id)/report")
        #expect(Wire.sent == ["reason": "hateful", "text": reply.text, "asked": reply.asked])
        #expect(try fixture("report_reply", as: ResultReport.self).kind == .reply)

        // Nothing to report while it is being written, or when it says nothing.
        turn.state = .working
        #expect(ReplyToReport(turn, in: conversation) == nil)
        turn.state = .done
        turn.text = nil
        #expect(ReplyToReport(turn, in: conversation) == nil)
    }

    @Test func theAnswerDecodesAndEveryReasonHasItsOwnWords() throws {
        let report = try fixture("report_result", as: ResultReport.self)
        #expect(report.kind == .video)
        #expect(report.reason == .spam)
        #expect(report.state == .open)
        #expect(Set(ReportReason.offered.map(\.label)).count == ReportReason.offered.count)
        #expect(ReportReason.offered.count == ReportReason.allCases.count - 1)
    }
}

/// An instance that gives one answer, or none at all when `answer` is nil. It keeps what it was asked.
private nonisolated final class Wire: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var answer: (status: Int, body: Data)?
    nonisolated(unsafe) static var asked = ""
    nonisolated(unsafe) static var sent: [String: String] = [:]

    static var session: URLSession {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [Wire.self]
        return URLSession(configuration: configuration)
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        Self.asked = "\(request.httpMethod ?? "") \(request.url?.absoluteString ?? "")"
        Self.sent = Self.body(of: request)
        guard let (status, body) = Self.answer else {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            return
        }
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: body)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}

    /// URLSession hands a protocol the body as a stream.
    private static func body(of request: URLRequest) -> [String: String] {
        guard let stream = request.httpBodyStream else { return [:] }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 1024)
        while case let count = stream.read(&buffer, maxLength: buffer.count), count > 0 { data.append(contentsOf: buffer[..<count]) }
        return (try? JSONDecoder().decode([String: String].self, from: data)) ?? [:]
    }
}
