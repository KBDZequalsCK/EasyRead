//
//  main.swift
//  EasyRead macOS — reader snapshot tool
//
//  Renders an HTML document (or a URL) in a WKWebView and writes a PNG of
//  what WebKit really drew.
//
//  `cacheDisplay(in:to:)` cannot capture the remote rendering layer of a
//  WKWebView: it produces a blank page, which makes a broken reader page
//  look fine. `WKWebView.takeSnapshot(with:)` captures the real output, so
//  this is the tool to use when a reader page has to be checked (AGENTS §7.9).
//
//  Build and run:
//    swiftc -O -framework WebKit -framework AppKit \
//      apps/mac/tools/reader-snapshot/main.swift -o /tmp/reader-snapshot
//    /tmp/reader-snapshot page.html /tmp/page.png --width 900 --height 1200
//
//  The tool only reads the file it is given and writes the PNG it is asked
//  for; it never touches the user's library or the network beyond the URL
//  that was passed in.
//

import AppKit
import Foundation
import WebKit

// MARK: - Arguments

struct Options {
    var source = ""
    var output = ""
    var width: CGFloat = 900
    var height: CGFloat = 1200
    var waitMilliseconds: Int = 600
    var scale: CGFloat = 2

    init() {
        var values: [String: String] = [:]
        let list = Array(CommandLine.arguments.dropFirst())
        var index = 0
        while index < list.count {
            let key = list[index]
            guard key.hasPrefix("--"), index + 1 < list.count else {
                index += 1
                continue
            }
            values[String(key.dropFirst(2))] = list[index + 1]
            index += 2
        }
        let positional = list.filter { !$0.hasPrefix("--") }
        source = values["source"] ?? (positional.count > 0 ? positional[0] : "")
        output = values["output"] ?? (positional.count > 1 ? positional[1] : "")
        if let raw = values["width"], let parsed = Double(raw) { width = CGFloat(parsed) }
        if let raw = values["height"], let parsed = Double(raw) { height = CGFloat(parsed) }
        if let raw = values["wait-ms"], let parsed = Int(raw) { waitMilliseconds = parsed }
        if let raw = values["scale"], let parsed = Double(raw), parsed > 0 { scale = CGFloat(parsed) }
    }

    /// Whether the source is a URL instead of a path.
    var sourceIsURL: Bool {
        let lower = source.lowercased()
        return lower.hasPrefix("http://") || lower.hasPrefix("https://")
            || lower.hasPrefix("file://")
    }
}

// MARK: - The tool

final class Snapshotter: NSObject, WKNavigationDelegate {

    private let webView: WKWebView
    private let outputURL: URL
    private let waitMilliseconds: Int
    private let source: String
    private let sourceIsURL: Bool
    private var finished = false

    init(options: Options, outputURL: URL) {
        let configuration = WKWebViewConfiguration()
        configuration.suppressesIncrementalRendering = false
        let frame = NSRect(x: 0, y: 0, width: options.width, height: options.height)
        self.webView = WKWebView(frame: frame, configuration: configuration)
        self.outputURL = outputURL
        self.waitMilliseconds = options.waitMilliseconds
        self.source = options.source
        self.sourceIsURL = options.sourceIsURL
        super.init()
        webView.navigationDelegate = self
    }

    /// Loads the page and returns the URL that was opened.
    func load() -> URL? {
        let url: URL
        if sourceIsURL {
            guard let parsed = URL(string: source) else { return nil }
            url = parsed
        } else {
            url = URL(fileURLWithPath: source)
        }
        webView.load(URLRequest(url: url))
        return url
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // The page still needs a moment to lay out its fonts and images.
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(waitMilliseconds)) {
            self.takeSnapshot()
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fail("the page did not load: \(error)")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail("the page did not load: \(error)")
    }

    private func fail(_ message: String) {
        guard !finished else { return }
        finished = true
        FileHandle.standardError.write(Data((message + "\n").utf8))
        NSApp.terminate(nil)
    }

    private func takeSnapshot() {
        guard !finished else { return }
        let configuration = WKSnapshotConfiguration()
        configuration.rect = webView.bounds
        webView.takeSnapshot(with: configuration) { snapshot, error in
            if let error {
                self.fail("the snapshot failed: \(error)")
                return
            }
            guard let snapshot,
                  let tiff = snapshot.tiffRepresentation,
                  let bitmap = NSBitmapImageRep(data: tiff),
                  let png = bitmap.representation(using: .png, properties: [:]) else {
                self.fail("no snapshot was produced")
                return
            }
            do {
                try png.write(to: self.outputURL, options: .atomic)
            } catch {
                self.fail("cannot write the snapshot: \(error)")
                return
            }
            self.finished = true
            print("wrote \(self.outputURL.path) (\(png.count) bytes)")
            NSApp.terminate(nil)
        }
    }
}

let options = Options()
guard !options.source.isEmpty, !options.output.isEmpty else {
    print("usage: reader-snapshot <html-file-or-url> <output.png> "
          + "[--width N] [--height N] [--wait-ms N] [--scale N]")
    exit(2)
}

let application = NSApplication.shared
application.setActivationPolicy(.prohibited)

let snapshotter = Snapshotter(options: options, outputURL: URL(fileURLWithPath: options.output))
guard snapshotter.load() != nil else {
    FileHandle.standardError.write(Data("the source is not a path or a URL\n".utf8))
    exit(2)
}

// The event loop has to run: the WebKit callbacks and the snapshot itself
// are delivered on the main run loop.
application.run()
