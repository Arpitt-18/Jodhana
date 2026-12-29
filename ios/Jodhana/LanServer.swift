import Foundation
import Darwin
import Network

/// The LAN relay for iOS: serves the bundled site (`www/`) and the two API
/// calls the game needs. Same protocol as `android/.../LanServer.java` and
/// `scripts/lan-server.mjs`.
final class LanServer {
    private let queue = DispatchQueue(label: "jodhana.lan.server")
    private let root: URL
    private var listener: NWListener?
    private var rooms: [String: [[String: Any]]] = [:]
    private(set) var port: UInt16 = 8080

    init(root: URL) {
        self.root = root
    }

    /// Try 8080 first, then the next ports, until one can be listened on.
    func start() {
        listen(on: 8080)
    }

    func stop() {
        listener?.cancel()
        listener = nil
    }

    private func listen(on candidate: UInt16) {
        guard candidate <= 8092, let nwPort = NWEndpoint.Port(rawValue: candidate) else { return }
        do {
            let listener = try NWListener(using: .tcp, on: nwPort)
            listener.newConnectionHandler = { [weak self] connection in
                self?.accept(connection)
            }
            listener.stateUpdateHandler = { [weak self, weak listener] state in
                switch state {
                case .ready:
                    self?.port = candidate
                case .failed:
                    listener?.cancel()
                    self?.listen(on: candidate + 1)
                default:
                    break
                }
            }
            listener.start(queue: queue)
            self.listener = listener
            self.port = candidate
        } catch {
            listen(on: candidate + 1)
        }
    }

    // ------------------------------------------------------------ connections

    private func accept(_ connection: NWConnection) {
        connection.start(queue: queue)
        receive(connection, buffer: Data())
    }

    private func receive(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self = self else {
                connection.cancel()
                return
            }
            var buffer = buffer
            if let data = data, !data.isEmpty {
                buffer.append(data)
            }
            if let response = self.response(for: buffer) {
                connection.send(content: response, completion: .contentProcessed { _ in
                    connection.cancel()
                })
                return
            }
            if isComplete || error != nil {
                connection.cancel()
                return
            }
            self.receive(connection, buffer: buffer)
        }
    }

    /// nil means "not enough of the request has arrived yet".
    private func response(for buffer: Data) -> Data? {
        let separator = Data("\r\n\r\n".utf8)
        guard let headerRange = buffer.range(of: separator) else { return nil }

        let head = String(decoding: buffer[buffer.startIndex..<headerRange.lowerBound], as: UTF8.self)
        let lines = head.components(separatedBy: "\r\n")
        guard let requestLine = lines.first else { return nil }
        let parts = requestLine.split(separator: " ")
        guard parts.count >= 2 else { return nil }
        let method = String(parts[0])
        let target = String(parts[1])

        var contentLength = 0
        for line in lines.dropFirst() {
            let lower = line.lowercased()
            if lower.hasPrefix("content-length:") {
                let value = line.dropFirst("content-length:".count)
                    .trimmingCharacters(in: .whitespaces)
                contentLength = Int(value) ?? 0
            }
        }

        let bodyStart = headerRange.upperBound
        let available = buffer.distance(from: bodyStart, to: buffer.endIndex)
        if available < contentLength { return nil }
        let bodyEnd = buffer.index(bodyStart, offsetBy: contentLength)
        let body = String(decoding: buffer[bodyStart..<bodyEnd], as: UTF8.self)

        var path = target
        if let query = path.firstIndex(of: "?") {
            path = String(path[..<query])
        }

        if path.hasPrefix("/api/") {
            return api(method: method, path: path, body: body)
        }
        return staticFile(path: path)
    }

    // ------------------------------------------------------------------ api

    private func api(method: String, path: String, body: String) -> Data {
        if path == "/api/ping" {
            return json(["ok": true, "url": "http://\(LanServer.lanAddress()):\(port)"])
        }
        guard path.hasPrefix("/api/rooms/") else {
            return json(["error": "not found"], status: 404)
        }

        var rest = String(path.dropFirst("/api/rooms/".count))
        let isEvents = rest.hasSuffix("/events")
        if isEvents {
            rest = String(rest.dropLast("/events".count))
        }
        let code = rest.uppercased()
        let valid = code.count >= 4 && code.count <= 8
            && code.allSatisfy { ($0.isASCII && $0.isLetter) || ($0.isASCII && $0.isNumber) }
        guard valid else {
            return json(["error": "bad room"], status: 404)
        }

        if !isEvents && method == "GET" {
            return json(["exists": rooms[code] != nil])
        }

        if isEvents && method == "GET" {
            return json(["events": rooms[code] ?? []])
        }

        if isEvents && method == "POST" {
            guard
                let data = body.data(using: .utf8),
                let parsed = try? JSONSerialization.jsonObject(with: data),
                let incoming = parsed as? [String: Any],
                let type = incoming["type"] as? String,
                !type.isEmpty
            else {
                return json(["error": "bad event"], status: 400)
            }

            let actorUid = incoming["actorUid"] as? String ?? ""
            let clientSeq = incoming["clientSeq"] as? Int ?? 0
            let payload = incoming["payload"] as? [String: Any] ?? [:]

            let event: [String: Any] = [
                "id": actorUid + "-" + String(format: "%08d", clientSeq),
                "type": type,
                "payload": payload,
                "actorUid": actorUid,
                "clientSeq": clientSeq,
                "createdAtMillis": Int(Date().timeIntervalSince1970 * 1000),
                "schemaVersion": 1,
                "reducerVersion": 1
            ]
            rooms[code, default: []].append(event)
            return json(["ok": true])
        }

        return json(["error": "method not allowed"], status: 405)
    }

    private func json(_ object: [String: Any], status: Int = 200) -> Data {
        let body = (try? JSONSerialization.data(withJSONObject: object)) ?? Data("{}".utf8)
        return response(status: status, contentType: "application/json; charset=utf-8", body: body)
    }

    private func response(status: Int, contentType: String, body: Data) -> Data {
        let head = "HTTP/1.1 \(status) \(status == 200 ? "OK" : "Error")\r\n"
            + "Content-Type: \(contentType)\r\n"
            + "Content-Length: \(body.count)\r\n"
            + "Cache-Control: no-store\r\n"
            + "Connection: close\r\n\r\n"
        var out = Data(head.utf8)
        out.append(body)
        return out
    }

    // --------------------------------------------------------------- static

    private func staticFile(path: String) -> Data {
        var clean = path
        while clean.hasPrefix("/") {
            clean.removeFirst()
        }
        if clean.isEmpty {
            clean = "index.html"
        }
        if clean.contains("..") {
            return response(status: 404, contentType: "text/plain; charset=utf-8", body: Data("not found".utf8))
        }

        for candidate in [clean, clean + ".html", clean + "/index.html"] {
            let file = root.appendingPathComponent(candidate)
            if let data = try? Data(contentsOf: file) {
                return response(status: 200, contentType: LanServer.mime(candidate), body: data)
            }
        }

        let fallback = root.appendingPathComponent("404.html")
        if let data = try? Data(contentsOf: fallback) {
            return response(status: 200, contentType: "text/html; charset=utf-8", body: data)
        }

        return response(status: 404, contentType: "text/plain; charset=utf-8", body: Data("not found".utf8))
    }

    private static func mime(_ path: String) -> String {
        let lower = path.lowercased()
        if lower.hasSuffix(".html") { return "text/html; charset=utf-8" }
        if lower.hasSuffix(".js") { return "text/javascript; charset=utf-8" }
        if lower.hasSuffix(".css") { return "text/css; charset=utf-8" }
        if lower.hasSuffix(".json") { return "application/json; charset=utf-8" }
        if lower.hasSuffix(".webmanifest") { return "application/manifest+json" }
        if lower.hasSuffix(".svg") { return "image/svg+xml" }
        if lower.hasSuffix(".webp") { return "image/webp" }
        if lower.hasSuffix(".png") { return "image/png" }
        if lower.hasSuffix(".mp3") { return "audio/mpeg" }
        if lower.hasSuffix(".wav") { return "audio/wav" }
        return "application/octet-stream"
    }

    // ------------------------------------------------------------------- ip

    /// The phone's WiFi address, so the others know what to type.
    static func lanAddress() -> String {
        var address = "127.0.0.1"
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let first = ifaddr else { return address }
        defer { freeifaddrs(ifaddr) }

        var pointer: UnsafeMutablePointer<ifaddrs>? = first
        while let current = pointer {
            let interface = current.pointee
            if let addr = interface.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET) {
                let name = String(cString: interface.ifa_name)
                if name != "lo0" {
                    var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                    if getnameinfo(
                        addr,
                        socklen_t(addr.pointee.sa_len),
                        &host,
                        socklen_t(host.count),
                        nil,
                        0,
                        NI_NUMERICHOST
                    ) == 0 {
                        let text = String(cString: host)
                        if !text.isEmpty {
                            address = text
                        }
                    }
                }
            }
            pointer = interface.ifa_next
        }
        return address
    }
}
