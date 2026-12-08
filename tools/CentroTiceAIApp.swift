import AppKit
import Foundation

final class ServiceController: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private var window: NSWindow!

    private var rmbgProc: Process?
    private var appleProc: Process?

    private var rmbgDot: NSView!
    private var rmbgStatus: NSTextField!
    private var rmbgToggleBtn: NSButton!
    private var rmbgFreeBtn: NSButton!

    private var appleDot: NSView!
    private var appleStatus: NSTextField!
    private var appleToggleBtn: NSButton!

    private var pollTimer: Timer?
    private let baseDir = (NSHomeDirectory() as NSString).appendingPathComponent("Documents/RMBG")

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        buildMenu()
        buildWindow()
        refreshStatuses()

        pollTimer = Timer.scheduledTimer(withTimeInterval: 3.0, repeats: true) { [weak self] _ in
            self?.refreshStatuses()
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        pollTimer?.invalidate()
        stopProcess(&rmbgProc)
        stopProcess(&appleProc)
    }

    private func buildMenu() {
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Chiudi servizi ed esci", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        NSApp.mainMenu = mainMenu
    }

    private func makeDot() -> NSView {
        let v = NSView(frame: NSRect(x: 0, y: 0, width: 10, height: 10))
        v.translatesAutoresizingMaskIntoConstraints = false
        v.wantsLayer = true
        v.layer?.cornerRadius = 5
        v.layer?.backgroundColor = NSColor.tertiaryLabelColor.cgColor
        NSLayoutConstraint.activate([
            v.widthAnchor.constraint(equalToConstant: 10),
            v.heightAnchor.constraint(equalToConstant: 10)
        ])
        return v
    }

    private func makeCard(title: String, subtitle: String, dot: NSView, statusLabel: NSTextField, buttons: [NSButton]) -> NSBox {
        let box = NSBox()
        box.boxType = .custom
        box.cornerRadius = 10
        box.borderWidth = 1
        box.borderColor = NSColor.separatorColor
        box.fillColor = NSColor.controlBackgroundColor
        box.contentViewMargins = NSSize(width: 14, height: 12)

        let titleLbl = NSTextField(labelWithString: title)
        titleLbl.font = NSFont.systemFont(ofSize: 13.5, weight: .semibold)

        let subLbl = NSTextField(labelWithString: subtitle)
        subLbl.font = NSFont.systemFont(ofSize: 11)
        subLbl.textColor = .secondaryLabelColor

        statusLabel.font = NSFont.systemFont(ofSize: 11.5)
        statusLabel.textColor = .secondaryLabelColor
        statusLabel.lineBreakMode = .byTruncatingTail

        let statusRow = NSStackView(views: [dot, statusLabel])
        statusRow.orientation = .horizontal
        statusRow.alignment = .centerY
        statusRow.spacing = 6

        let leftStack = NSStackView(views: [titleLbl, subLbl, statusRow])
        leftStack.orientation = .vertical
        leftStack.alignment = .leading
        leftStack.spacing = 4

        let rightStack = NSStackView(views: buttons)
        rightStack.orientation = .horizontal
        rightStack.spacing = 8

        let row = NSStackView(views: [leftStack, rightStack])
        row.orientation = .horizontal
        row.alignment = .centerY
        row.distribution = .fill
        row.translatesAutoresizingMaskIntoConstraints = false

        box.contentView = row
        return box
    }

    private func buildWindow() {
        let rect = NSRect(x: 0, y: 0, width: 500, height: 270)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Centro TICE AI"
        window.delegate = self
        window.center()

        rmbgDot = makeDot()
        rmbgStatus = NSTextField(labelWithString: "Spento")
        rmbgToggleBtn = NSButton(title: "Avvia", target: self, action: #selector(toggleRmbg))
        rmbgToggleBtn.bezelStyle = .rounded
        rmbgFreeBtn = NSButton(title: "Libera RAM", target: self, action: #selector(freeRmbgMemory))
        rmbgFreeBtn.bezelStyle = .rounded
        rmbgFreeBtn.isEnabled = false

        let rmbgCard = makeCard(
            title: "Scontorno RMBG-2.0 (CoreML)",
            subtitle: "https://127.0.0.1:7865 - usa la GPU del Mac",
            dot: rmbgDot,
            statusLabel: rmbgStatus,
            buttons: [rmbgFreeBtn, rmbgToggleBtn]
        )

        appleDot = makeDot()
        appleStatus = NSTextField(labelWithString: "Spento")
        appleToggleBtn = NSButton(title: "Avvia", target: self, action: #selector(toggleApple))
        appleToggleBtn.bezelStyle = .rounded

        let appleCard = makeCard(
            title: "Apple Image Playground",
            subtitle: "https://127.0.0.1:8766 - generazione locale",
            dot: appleDot,
            statusLabel: appleStatus,
            buttons: [appleToggleBtn]
        )

        let folderBtn = NSButton(title: "Apri Documenti/RMBG", target: self, action: #selector(openRmbgFolder))
        folderBtn.bezelStyle = .rounded

        let hintLbl = NSTextField(labelWithString: "Quando chiudi questa finestra tutti i servizi si fermano.")
        hintLbl.font = NSFont.systemFont(ofSize: 11)
        hintLbl.textColor = .secondaryLabelColor

        let quitBtn = NSButton(title: "Chiudi tutto ed esci", target: self, action: #selector(quitAll))
        quitBtn.bezelStyle = .rounded

        let footerRow = NSStackView(views: [folderBtn, NSView(), quitBtn])
        footerRow.orientation = .horizontal
        footerRow.alignment = .centerY

        let root = NSStackView(views: [rmbgCard, appleCard, hintLbl, footerRow])
        root.orientation = .vertical
        root.alignment = .width
        root.spacing = 12
        root.edgeInsets = NSEdgeInsets(top: 16, left: 16, bottom: 16, right: 16)
        root.translatesAutoresizingMaskIntoConstraints = false

        window.contentView = root
        window.makeKeyAndOrderFront(nil)
    }

    private func findNodeBinary() -> String? {
        var candidates = [
            "/opt/homebrew/bin/node",
            "/usr/local/bin/node"
        ]
        let nvmDir = (NSHomeDirectory() as NSString).appendingPathComponent(".nvm/versions/node")
        if let versions = try? FileManager.default.contentsOfDirectory(atPath: nvmDir) {
            let sorted = versions.sorted().reversed()
            for v in sorted {
                candidates.insert(((nvmDir as NSString).appendingPathComponent(v) as NSString).appendingPathComponent("bin/node"), at: 0)
            }
        }
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }
    }

    private func stopProcess(_ proc: inout Process?) {
        if let p = proc, p.isRunning {
            p.terminate()
            p.waitUntilExit()
        }
        proc = nil
    }

    @objc private func toggleRmbg() {
        if let p = rmbgProc, p.isRunning {
            stopProcess(&rmbgProc)
            refreshStatuses()
            return
        }

        let script = (baseDir as NSString).appendingPathComponent("rmbg_onnx_server.mjs")
        let cert = (baseDir as NSString).appendingPathComponent("certs/cert.pem")
        let key = (baseDir as NSString).appendingPathComponent("certs/key.pem")
        guard FileManager.default.fileExists(atPath: script) else {
            showAlert("File mancante", "Non trovo \(script). Esegui prima 'Installa RMBG-2.0 Mac.command'.")
            return
        }
        guard let nodeBin = findNodeBinary() else {
            showAlert("Node.js non trovato", "Installalo con Homebrew o esegui prima 'Installa RMBG-2.0 Mac.command'.")
            return
        }

        let p = Process()
        p.executableURL = URL(fileURLWithPath: nodeBin)
        p.arguments = [script]
        var env = ProcessInfo.processInfo.environment
        env["RMBG_MODEL"] = baseDir
        env["RMBG_HOST"] = "127.0.0.1"
        env["RMBG_PORT"] = "7865"
        env["RMBG_IDLE_MIN"] = "10"
        if FileManager.default.fileExists(atPath: cert) && FileManager.default.fileExists(atPath: key) {
            env["RMBG_CERT"] = cert
            env["RMBG_KEY"] = key
        }
        p.environment = env
        let logUrl = URL(fileURLWithPath: (baseDir as NSString).appendingPathComponent("server.log"))
        FileManager.default.createFile(atPath: logUrl.path, contents: nil)
        if let fh = try? FileHandle(forWritingTo: logUrl) {
            fh.seekToEndOfFile()
            p.standardOutput = fh
            p.standardError = fh
        }
        p.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.refreshStatuses() }
        }
        do {
            try p.run()
            rmbgProc = p
        } catch {
            showAlert("Avvio non riuscito", error.localizedDescription)
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
            self?.refreshStatuses()
        }
    }

    @objc private func toggleApple() {
        if let p = appleProc, p.isRunning {
            stopProcess(&appleProc)
            refreshStatuses()
            return
        }

        let bin = (baseDir as NSString).appendingPathComponent("apple_image_server")
        let p12 = (baseDir as NSString).appendingPathComponent("certs/identity.p12")
        guard FileManager.default.isExecutableFile(atPath: bin) else {
            showAlert("Server mancante", "Non trovo \(bin). Esegui prima 'Installa RMBG-2.0 Mac.command'.")
            return
        }

        let p = Process()
        p.executableURL = URL(fileURLWithPath: bin)
        var args = ["--port", "8766"]
        if FileManager.default.fileExists(atPath: p12) {
            args.append(contentsOf: ["--p12", p12, "--p12-pass", "tice"])
        }
        p.arguments = args
        let logUrl = URL(fileURLWithPath: (baseDir as NSString).appendingPathComponent("apple_img.log"))
        FileManager.default.createFile(atPath: logUrl.path, contents: nil)
        if let fh = try? FileHandle(forWritingTo: logUrl) {
            fh.seekToEndOfFile()
            p.standardOutput = fh
            p.standardError = fh
        }
        p.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.refreshStatuses() }
        }
        do {
            try p.run()
            appleProc = p
        } catch {
            showAlert("Avvio non riuscito", error.localizedDescription)
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
            self?.refreshStatuses()
        }
    }

    @objc private func freeRmbgMemory() {
        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self = self else { return }
            _ = self.curlRequest("https://127.0.0.1:7865/unload", method: "POST")
            DispatchQueue.main.async { [weak self] in self?.refreshStatuses() }
        }
    }

    @objc private func openRmbgFolder() {
        try? FileManager.default.createDirectory(atPath: baseDir, withIntermediateDirectories: true)
        NSWorkspace.shared.open(URL(fileURLWithPath: baseDir))
    }

    @objc private func quitAll() {
        NSApp.terminate(nil)
    }

    private func curlRequest(_ url: String, method: String = "GET") -> [String: Any]? {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/curl")
        p.arguments = ["-s", "--max-time", "2", "-X", method, url]
        let pipe = Pipe()
        p.standardOutput = pipe
        p.standardError = Pipe()
        do {
            try p.run()
            p.waitUntilExit()
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            guard !data.isEmpty,
                  let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                return nil
            }
            return json
        } catch {
            return nil
        }
    }

    private func refreshStatuses() {
        let rmbgRunning = (rmbgProc?.isRunning == true)
        let appleRunning = (appleProc?.isRunning == true)

        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let self = self else { return }
            let rmbgJson = self.curlRequest("https://127.0.0.1:7865/health")
            let appleJson = self.curlRequest("https://127.0.0.1:8766/health")

            DispatchQueue.main.async {
                if let j = rmbgJson {
                    let ok = (j["ok"] as? Bool) == true
                    let loaded = (j["loaded"] as? Bool) == true
                    let model = (j["model"] as? String) ?? "RMBG-2.0"
                    self.rmbgDot.layer?.backgroundColor = (ok ? NSColor.systemGreen : NSColor.systemOrange).cgColor
                    self.rmbgStatus.stringValue = ok
                        ? (loaded ? "Attivo - modello in memoria (\(model))" : "Attivo - pronto a richiesta (\(model))")
                        : "Attivo ma manca file .onnx in Documenti/RMBG"
                    self.rmbgToggleBtn.title = rmbgRunning ? "Ferma" : "Attivo (esterno)"
                    self.rmbgToggleBtn.isEnabled = rmbgRunning
                    self.rmbgFreeBtn.isEnabled = ok && loaded
                } else if rmbgRunning {
                    self.rmbgDot.layer?.backgroundColor = NSColor.systemOrange.cgColor
                    self.rmbgStatus.stringValue = "Avvio in corso..."
                    self.rmbgToggleBtn.title = "Ferma"
                    self.rmbgToggleBtn.isEnabled = true
                    self.rmbgFreeBtn.isEnabled = false
                } else {
                    self.rmbgDot.layer?.backgroundColor = NSColor.tertiaryLabelColor.cgColor
                    self.rmbgStatus.stringValue = "Spento"
                    self.rmbgToggleBtn.title = "Avvia"
                    self.rmbgToggleBtn.isEnabled = true
                    self.rmbgFreeBtn.isEnabled = false
                }

                if let j = appleJson {
                    let ok = (j["ok"] as? Bool) == true
                    let err = (j["error"] as? String) ?? "Non disponibile"
                    self.appleDot.layer?.backgroundColor = (ok ? NSColor.systemGreen : NSColor.systemOrange).cgColor
                    self.appleStatus.stringValue = ok ? "Attivo e pronto" : err
                    self.appleToggleBtn.title = appleRunning ? "Ferma" : "Attivo (esterno)"
                    self.appleToggleBtn.isEnabled = appleRunning
                } else if appleRunning {
                    self.appleDot.layer?.backgroundColor = NSColor.systemOrange.cgColor
                    self.appleStatus.stringValue = "Avvio in corso..."
                    self.appleToggleBtn.title = "Ferma"
                    self.appleToggleBtn.isEnabled = true
                } else {
                    self.appleDot.layer?.backgroundColor = NSColor.tertiaryLabelColor.cgColor
                    self.appleStatus.stringValue = "Spento"
                    self.appleToggleBtn.title = "Avvia"
                    self.appleToggleBtn.isEnabled = true
                }
            }
        }
    }

    private func showAlert(_ title: String, _ message: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }
}

let app = NSApplication.shared
let delegate = ServiceController()
app.delegate = delegate
app.run()
