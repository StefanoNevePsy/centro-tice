import Foundation
import Network
import Security
import AppKit
import ImagePlayground

// Server HTTP locale per generare immagini su Mac con Apple ImageCreator (Image Playground).
// Avvio consigliato: tramite "tools/Avvia Apple Immagini Mac.command" oppure compilando con swiftc.

@available(macOS 15.4, *)
func styleFromString(_ name: String, available: [ImagePlaygroundStyle]) -> (ImagePlaygroundStyle, String) {
    let norm = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let allowed: [(String, ImagePlaygroundStyle)] = [
        ("illustration", .illustration),
        ("animation", .animation),
        ("sketch", .sketch)
    ]
    let validPairs = allowed.filter { pair in
        available.isEmpty || available.contains(where: { $0.id == pair.1.id || $0 == pair.1 })
    }
    let pool = validPairs.isEmpty ? allowed : validPairs
    if norm == "random" || norm.isEmpty {
        let pick = pool.randomElement()!
        return (pick.1, pick.0)
    }
    if let match = pool.first(where: { $0.0 == norm || $0.1.id.lowercased() == norm }) {
        return (match.1, match.0)
    }
    return (.illustration, "illustration")
}

@available(macOS 15.4, *)
func cgImageToJpegDataUrl(_ cgImage: CGImage) -> String? {
    let rep = NSBitmapImageRep(cgImage: cgImage)
    guard let data = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.9]) else {
        return nil
    }
    return "data:image/jpeg;base64," + data.base64EncodedString()
}

func jsonResponse(_ status: Int, _ reason: String, _ obj: [String: Any]) -> Data {
    let body = (try? JSONSerialization.data(withJSONObject: obj)) ?? Data("{\"ok\":false}".utf8)
    let headers = [
        "HTTP/1.1 \(status) \(reason)",
        "Content-Type: application/json; charset=utf-8",
        "Content-Length: \(body.count)",
        "Access-Control-Allow-Origin: *",
        "Access-Control-Allow-Methods: GET, POST, OPTIONS",
        "Access-Control-Allow-Headers: Content-Type",
        "Access-Control-Allow-Private-Network: true",
        "Connection: close",
        "",
        ""
    ].joined(separator: "\r\n")
    var out = Data(headers.utf8)
    out.append(body)
    return out
}

func emptyCors204() -> Data {
    let headers = [
        "HTTP/1.1 204 No Content",
        "Access-Control-Allow-Origin: *",
        "Access-Control-Allow-Methods: GET, POST, OPTIONS",
        "Access-Control-Allow-Headers: Content-Type",
        "Access-Control-Allow-Private-Network: true",
        "Content-Length: 0",
        "Connection: close",
        "",
        ""
    ].joined(separator: "\r\n")
    return Data(headers.utf8)
}

func parseHttpRequest(_ data: Data) -> (method: String, path: String, body: Data, complete: Bool) {
    let sep = Data("\r\n\r\n".utf8)
    guard let range = data.range(of: sep) else {
        return ("", "", Data(), false)
    }
    let headStr = String(data: data.subdata(in: 0..<range.lowerBound), encoding: .utf8) ?? ""
    let lines = headStr.components(separatedBy: "\r\n")
    let first = (lines.first ?? "").split(separator: " ")
    let method = first.count > 0 ? String(first[0]).uppercased() : "GET"
    let rawPath = first.count > 1 ? String(first[1]) : "/"
    let path = rawPath.split(separator: "?").first.map(String.init) ?? "/"

    var contentLength = 0
    for line in lines.dropFirst() {
        let parts = line.split(separator: ":", maxSplits: 1)
        if parts.count == 2 && parts[0].trimmingCharacters(in: .whitespaces).lowercased() == "content-length" {
            contentLength = Int(parts[1].trimmingCharacters(in: .whitespaces)) ?? 0
        }
    }
    let bodyStart = range.upperBound
    let body = data.subdata(in: bodyStart..<data.count)
    return (method, path, body, body.count >= contentLength)
}

func sendAndClose(_ conn: NWConnection, _ data: Data) {
    conn.send(content: data, completion: .contentProcessed { _ in
        conn.cancel()
    })
}

func loadP12Identity(path: String, password: String) -> SecIdentity? {
    guard let data = try? Data(contentsOf: URL(fileURLWithPath: path)) else {
        return nil
    }
    var items: CFArray?
    let options: NSDictionary = [kSecImportExportPassphrase as String: password]
    let status = SecPKCS12Import(data as CFData, options, &items)
    guard status == errSecSuccess,
          let array = items as? [[String: Any]],
          let first = array.first,
          let identityRef = first[kSecImportItemIdentity as String] else {
        return nil
    }
    return (identityRef as! SecIdentity)
}

@available(macOS 15.4, *)
func handleRequest(method: String, path: String, body: Data) async -> Data {
    if method == "OPTIONS" {
        return emptyCors204()
    }
    if method == "GET" && path == "/health" {
        do {
            let creator = try await ImageCreator()
            let styles = creator.availableStyles.map { $0.id }
            return jsonResponse(200, "OK", [
                "ok": true,
                "service": "apple-image-creator",
                "styles": styles
            ])
        } catch {
            return jsonResponse(503, "Service Unavailable", [
                "ok": false,
                "error": "Apple ImageCreator non disponibile: \(error.localizedDescription)"
            ])
        }
    }
    if method == "POST" && path == "/generate" {
        guard let json = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any],
              let rawPrompt = json["prompt"] as? String else {
            return jsonResponse(400, "Bad Request", ["ok": false, "error": "Manca il campo prompt."])
        }
        let prompt = rawPrompt.trimmingCharacters(in: .whitespacesAndNewlines)
        if prompt.isEmpty {
            return jsonResponse(400, "Bad Request", ["ok": false, "error": "Prompt vuoto."])
        }
        let reqStyle = (json["style"] as? String) ?? "random"
        do {
            let creator = try await ImageCreator()
            let (style, styleName) = styleFromString(reqStyle, available: creator.availableStyles)
            let seq = creator.images(for: [.text(prompt)], style: style, limit: 1)
            for try await created in seq {
                if let dataUrl = cgImageToJpegDataUrl(created.cgImage) {
                    return jsonResponse(200, "OK", [
                        "ok": true,
                        "image": dataUrl,
                        "style": styleName
                    ])
                }
            }
            return jsonResponse(500, "Internal Server Error", ["ok": false, "error": "Nessuna immagine restituita da Apple ImageCreator."])
        } catch {
            return jsonResponse(400, "Bad Request", [
                "ok": false,
                "error": "Apple ImageCreator ha rifiutato o interrotto la generazione: \(error.localizedDescription)"
            ])
        }
    }
    return jsonResponse(404, "Not Found", ["ok": false, "error": "Endpoint non trovato."])
}

func receiveFullRequest(_ conn: NWConnection, buffer: Data = Data()) {
    conn.receive(minimumIncompleteLength: 1, maximumLength: 262144) { chunk, _, isComplete, error in
        var next = buffer
        if let chunk = chunk { next.append(chunk) }
        let parsed = parseHttpRequest(next)
        if parsed.complete || isComplete || error != nil {
            Task {
                let resp: Data
                if #available(macOS 15.4, *) {
                    resp = await handleRequest(method: parsed.method, path: parsed.path, body: parsed.body)
                } else {
                    resp = jsonResponse(501, "Not Implemented", ["ok": false, "error": "Serve macOS 15.4 o successivo."])
                }
                sendAndClose(conn, resp)
            }
            return
        }
        receiveFullRequest(conn, buffer: next)
    }
}

var portNum: UInt16 = 8766
if let idx = CommandLine.arguments.firstIndex(of: "--port"), idx + 1 < CommandLine.arguments.count,
   let p = UInt16(CommandLine.arguments[idx + 1]) {
    portNum = p
}

var p12Path: String? = nil
if let idx = CommandLine.arguments.firstIndex(of: "--p12"), idx + 1 < CommandLine.arguments.count {
    p12Path = CommandLine.arguments[idx + 1]
}
var p12Pass = "tice"
if let idx = CommandLine.arguments.firstIndex(of: "--p12-pass"), idx + 1 < CommandLine.arguments.count {
    p12Pass = CommandLine.arguments[idx + 1]
}

var params = NWParameters.tcp
var useTls = false
if let p12 = p12Path, !p12.isEmpty {
    guard let identity = loadP12Identity(path: p12, password: p12Pass),
          let secIdentity = sec_identity_create(identity) else {
        fputs("Errore: impossibile caricare il certificato PKCS12 da \(p12)\n", stderr)
        exit(1)
    }
    let tlsOptions = NWProtocolTLS.Options()
    sec_protocol_options_set_local_identity(tlsOptions.securityProtocolOptions, secIdentity)
    params = NWParameters(tls: tlsOptions)
    useTls = true
}

let port = NWEndpoint.Port(rawValue: portNum)!
let listener = try NWListener(using: params, on: port)

listener.stateUpdateHandler = { st in
    switch st {
    case .ready:
        let scheme = useTls ? "https" : "http"
        print("Apple ImageCreator server attivo su \(scheme)://127.0.0.1:\(portNum)")
        fflush(stdout)
    case .failed(let err):
        fputs("Errore listener: \(err)\n", stderr)
        exit(1)
    default:
        break
    }
}

listener.newConnectionHandler = { conn in
    conn.start(queue: .global(qos: .userInitiated))
    receiveFullRequest(conn)
}

listener.start(queue: .main)
dispatchMain()
