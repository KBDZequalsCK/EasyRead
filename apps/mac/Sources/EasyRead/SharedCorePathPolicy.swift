//
//  SharedCorePathPolicy.swift
//  EasyRead macOS client
//
//  The shared kernel (packages/core) reaches the file system and the network
//  through the native operations of `SharedCoreRuntime`. Those operations used
//  to accept any absolute path and any URL, which is fine as long as the
//  bundled kernel is trusted — but a replaced, tampered or buggy kernel would
//  then be able to overwrite or delete the user's shelf and cache.
//
//  This file is the gate that decides which paths and which hosts a kernel
//  call may touch:
//
//    * writes (and directory creation) are limited to the app's own support
//      directory (`~/Library/Application Support/IntelReader`) and to the
//      temporary directory;
//    * reads are limited to the same two roots plus the book paths the
//      caller declared for the current operation;
//    * HTTP requests are limited to `http`/`https` and to the hosts the
//      caller declared for the current operation.
//
//  A refused operation returns a structured error; it never crashes the app.
//

import Foundation

/// The paths and hosts one kernel call may use.
///
/// A scope is created by the caller (the parser bridge, the sync bridge) and
/// is only valid while that call runs. It carries the book paths the caller
/// already validated and the WebDAV host the account points at.
public struct SharedCorePathScope: Sendable {
    /// Absolute paths the kernel may read.
    public var readPaths: [String]
    /// Absolute paths the kernel may write.
    public var writePaths: [String]
    /// Host names (lower case) the kernel may talk to.
    public var httpHosts: [String]

    public init(readPaths: [String] = [], writePaths: [String] = [], httpHosts: [String] = []) {
        self.readPaths = readPaths
        self.writePaths = writePaths
        self.httpHosts = httpHosts
    }
}

/// Decides which paths and hosts the shared kernel may reach.
public final class SharedCorePathPolicy: @unchecked Sendable {

    // MARK: Roots

    /// The directories the kernel may read from and write to.
    ///
    /// The default is the app's support directory (the shelf, the book cache
    /// and the text model cache) plus the temporary directory, which the
    /// importer uses for its working copies.
    public var readRoots: [URL]
    public var writeRoots: [URL]

    /// The default roots: `~/Library/Application Support/IntelReader` and the
    /// temporary directory.
    public static func defaultRoots() -> (read: [URL], write: [URL]) {
        let support = FileManager.default
            .urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("IntelReader", isDirectory: true)
        let temporary = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        return ([support, temporary], [support, temporary])
    }

    public init(readRoots: [URL]? = nil, writeRoots: [URL]? = nil) {
        let defaults = SharedCorePathPolicy.defaultRoots()
        self.readRoots = readRoots ?? defaults.read
        self.writeRoots = writeRoots ?? defaults.write
    }

    // MARK: Scopes

    private let lock = NSLock()
    private var scopes: [SharedCorePathScope] = []

    /// Pushes a scope and returns the token that removes it again.
    ///
    /// The runtime calls this on its own serial queue, so the innermost scope
    /// always belongs to the call that is running right now.
    func begin(_ scope: SharedCorePathScope?) -> Int {
        lock.lock()
        defer { lock.unlock() }
        guard let scope else { return -1 }
        scopes.append(scope)
        return scopes.count - 1
    }

    /// Removes the scope a `begin` token refers to.
    func end(_ token: Int) {
        guard token >= 0 else { return }
        lock.lock()
        defer { lock.unlock() }
        if token < scopes.count {
            scopes.removeSubrange(token..<scopes.count)
        }
    }

    private var currentScope: SharedCorePathScope? {
        lock.lock()
        defer { lock.unlock() }
        return scopes.last
    }

    // MARK: Decisions

    /// Whether the kernel may read the file at `path`.
    public func allowsRead(_ path: String) -> Bool {
        guard let resolved = SharedCorePathPolicy.resolve(path) else { return false }
        if isInside(resolved, roots: readRoots) { return true }
        let scope = currentScope
        guard let scope else { return false }
        return scope.readPaths.contains { SharedCorePathPolicy.resolve($0) == resolved }
    }

    /// Whether the kernel may write the file at `path`.
    public func allowsWrite(_ path: String) -> Bool {
        guard let resolved = SharedCorePathPolicy.resolve(path) else { return false }
        if isInside(resolved, roots: writeRoots) { return true }
        let scope = currentScope
        guard let scope else { return false }
        return scope.writePaths.contains { SharedCorePathPolicy.resolve($0) == resolved }
    }

    /// Whether the kernel may talk to `url`.
    public func allowsHTTP(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https" else { return false }
        guard let host = url.host?.lowercased(), !host.isEmpty else { return false }
        let scope = currentScope
        guard let scope else { return false }
        return scope.httpHosts.contains { $0.lowercased() == host }
    }

    /// The host of a server URL, or nil when the URL has none.
    public static func host(of server: String) -> String? {
        guard let url = URL(string: server.trimmingCharacters(in: .whitespacesAndNewlines)),
              let host = url.host?.lowercased(), !host.isEmpty else { return nil }
        return host
    }

    // MARK: Path helpers

    /// The canonical form of an absolute path, or nil when the path is not
    /// absolute. Symlinks are resolved so a link inside an allowed directory
    /// cannot point outside it.
    ///
    /// The path is not trimmed: the operation that follows uses the path as
    /// it was given, so the gate has to judge the very same path.
    static func resolve(_ path: String) -> String? {
        guard !path.isEmpty, path.hasPrefix("/") else { return nil }
        let url = URL(fileURLWithPath: path)
        return url.standardizedFileURL.resolvingSymlinksInPath().path
    }

    private func isInside(_ path: String, roots: [URL]) -> Bool {
        for root in roots {
            let resolvedRoot = root.standardizedFileURL.resolvingSymlinksInPath().path
            if path == resolvedRoot { return true }
            if path.hasPrefix(resolvedRoot.hasSuffix("/") ? resolvedRoot : resolvedRoot + "/") {
                return true
            }
        }
        return false
    }
}
