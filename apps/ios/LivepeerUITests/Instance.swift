import CryptoKit
import Foundation

/// The mock-only instance the tests run against (`MOCK_ONLY=1`, the dev config), and its real native sign-in.
enum Instance {
    static let url = URL(string: ProcessInfo.processInfo.environment["LIVEPEER_INSTANCE_URL"] ?? "http://localhost:3100")!

    /// Signs in as the instance's test user the way the app does, without the browser: starts the flow with a
    /// PKCE challenge, follows the mock provider back to the app's callback, and redeems the code for a device
    /// session.
    static func signIn() throws -> String {
        let verifier = random(32)
        let state = random(16)
        let challenge = base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        var start = URLComponents(url: url.appending(path: "auth/start"), resolvingAgainstBaseURL: false)!
        start.queryItems = [.init(name: "method", value: "email"), .init(name: "email", value: "adam@example.test"), .init(name: "client", value: "ios"), .init(name: "challenge", value: challenge), .init(name: "state", value: state)]

        // The app's address is read where the redirect to it is refused. The response the request ends with
        // is the same redirect, but about once in five hundred sign-ins URLSession ends it with no response.
        let stop = StopAtApp()
        let session = URLSession(configuration: .ephemeral, delegate: stop, delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        _ = try load(URLRequest(url: start.url!), with: session)
        guard let callback = stop.app.flatMap({ URLComponents(url: $0, resolvingAgainstBaseURL: false) }),
              callback.queryItems?.first(where: { $0.name == "state" })?.value == state,
              let code = callback.queryItems?.first(where: { $0.name == "code" })?.value
        else { throw SignInFailed() }

        var redeem = URLRequest(url: url.appending(path: "api/v1/auth/device"))
        redeem.httpMethod = "POST"
        redeem.setValue("application/json", forHTTPHeaderField: "Content-Type")
        redeem.httpBody = try JSONSerialization.data(withJSONObject: ["code": code, "verifier": verifier, "platform": "ios", "device_name": "UI tests"])
        let (body, _) = try load(redeem, with: .shared)
        guard let token = (try JSONSerialization.jsonObject(with: body) as? [String: Any])?["token"] as? String else { throw SignInFailed() }
        return token
    }

    struct SignInFailed: Error {}

    /// One request, waited for: the tests drive the app step by step.
    private static func load(_ request: URLRequest, with session: URLSession) throws -> (Data, URLResponse?) {
        let done = DispatchSemaphore(value: 0)
        nonisolated(unsafe) var result: (Data?, URLResponse?, Error?)
        session.dataTask(with: request) { data, response, error in
            result = (data, response, error)
            done.signal()
        }.resume()
        done.wait()
        if let error = result.2 { throw error }
        return (result.0 ?? Data(), result.1)
    }

    /// Follows the instance's own redirects and stops at the one to the app's address, which it keeps.
    private final class StopAtApp: NSObject, URLSessionTaskDelegate {
        /// Written before the request ends and read after it: `load` waits in between.
        nonisolated(unsafe) var app: URL?

        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            guard request.url?.scheme?.hasPrefix("http") == true else {
                app = request.url
                return completionHandler(nil)
            }
            // A production build marks the flow's cookie Secure, which URLSession won't send back to
            // http://localhost, so it's carried by hand.
            var next = request
            if let cookie = response.value(forHTTPHeaderField: "Set-Cookie")?.split(separator: ";").first {
                next.setValue(String(cookie), forHTTPHeaderField: "Cookie")
            }
            completionHandler(next)
        }
    }

    private static func random(_ bytes: Int) -> String {
        base64URL(Data((0..<bytes).map { _ in UInt8.random(in: 0...255) }))
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
