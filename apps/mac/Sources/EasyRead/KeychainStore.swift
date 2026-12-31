import Foundation
import Security

enum KeychainStore {
    private static let interactionLock = NSLock()

    /// True when this executable is unsigned or ad-hoc signed. Ad-hoc cdhash
    /// changes on every rebuild, which would break keychain partitions and
    /// trigger prompts; Developer ID and other non-ad-hoc signatures return
    /// false and receive the restricted self-only ACL.
    private static let buildIsAdHocOrUnsigned: Bool = detectAdHocOrUnsigned()

    static func detectAdHocOrUnsigned() -> Bool {
        var code: SecCode?
        guard SecCodeCopySelf(SecCSFlags(rawValue: 0), &code) == errSecSuccess, let code else {
            return true
        }
        let staticCode = unsafeBitCast(code, to: SecStaticCode.self)
        var info: CFDictionary?
        guard SecCodeCopySigningInformation(
            staticCode,
            SecCSFlags(rawValue: kSecCSSigningInformation),
            &info
        ) == errSecSuccess, let dict = info as? [String: Any] else {
            return true
        }
        guard let flags = (dict[kSecCodeInfoFlags as String] as? NSNumber)?.intValue else {
            // No CodeDirectory flags means the binary has no ad-hoc CodeDirectory
            // signature of its own (unsigned executable).
            return true
        }
        // kSecCodeSignatureAdhoc == 0x2 (constant not exported to Swift on all SDKs).
        let kSecCodeSignatureAdhoc = 0x2
        return (flags & kSecCodeSignatureAdhoc) != 0
    }

    static func usesOpenAccessACL() -> Bool {
        buildIsAdHocOrUnsigned
    }

    /// Reads the password with keychain UI disabled. It never shows a system
    /// authorization dialog: if this build is not trusted by the item, the lookup
    /// fails and the caller asks the user in EasyRead's own settings window.
    static func readSilently(service: String, account: String) -> String? {
        interactionLock.lock()
        defer { interactionLock.unlock() }
        return withoutInteraction {
            readWithoutInteractionLock(service: service, account: account)
        }
    }

    private static func readWithoutInteractionLock(service: String, account: String) -> String? {
        var passwordLength: UInt32 = 0
        var passwordData: UnsafeMutableRawPointer?
        let status = service.withCString { servicePointer in
            account.withCString { accountPointer in
                SecKeychainFindGenericPassword(
                    nil,
                    UInt32(service.utf8.count), servicePointer,
                    UInt32(account.utf8.count), accountPointer,
                    &passwordLength, &passwordData, nil
                )
            }
        }
        guard status == errSecSuccess, let passwordData else { return nil }
        defer { SecKeychainItemFreeContent(nil, passwordData) }
        let data = Data(bytes: passwordData, count: Int(passwordLength))
        return String(data: data, encoding: .utf8)
    }

    /// Saves the WebDAV password and verifies both the stored ACL policy and an
    /// actual read-back. Formal (non-ad-hoc) builds get a restricted ACL that
    /// trusts this application only; ad-hoc/unsigned local development builds
    /// use the open ACL because their cdhash partition changes every rebuild.
    @discardableResult
    static func save(
        _ value: String,
        service: String,
        account: String,
        openACL: Bool? = nil
    ) -> Bool {
        let useOpen = openACL ?? buildIsAdHocOrUnsigned
        interactionLock.lock()
        defer { interactionLock.unlock() }
        return withoutInteraction {
            saveWithoutInteractionLock(value, service: service, account: account, useOpenACL: useOpen)
        }
    }

    private static func saveWithoutInteractionLock(
        _ value: String,
        service: String,
        account: String,
        useOpenACL: Bool
    ) -> Bool {
        guard let access = useOpenACL
            ? makeOpenAccess(descriptor: "EasyRead · WebDAV 密码")
            : makeRestrictedAccess(descriptor: "EasyRead · WebDAV 密码") else {
            return false
        }

        let createStatus = createItem(
            value,
            service: service,
            account: account,
            access: access,
            requiresOpenACL: useOpenACL
        )
        if createStatus == errSecSuccess {
            return readWithoutInteractionLock(service: service, account: account) == value
        }
        guard createStatus == errSecDuplicateItem,
              let item = itemReference(service: service, account: account) else {
            return false
        }

        if itemHasExpectedAccess(item, requiresOpenACL: useOpenACL) {
            // Same ACL policy: update value only, keeping ACL untouched.
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service,
                kSecAttrAccount as String: account
            ]
            let attributes: [String: Any] = [
                kSecValueData as String: Data(value.utf8)
            ]
            guard SecItemUpdate(query as CFDictionary, attributes as CFDictionary) == errSecSuccess else {
                return false
            }
            return readWithoutInteractionLock(service: service, account: account) == value
        }

        // ACL policy changed (for example an ad-hoc dev item with an open ACL
        // upgraded to a Developer ID build requiring the restricted ACL).
        // SecKeychainItemSetAccess leaves stale ACL entries and can trigger
        // out-of-process SecurityAgent prompts; recreating with our verified
        // SecAccess replaces every ACL cleanly without UI. The password value
        // is already in memory and re-created atomically in this locked scope.
        guard SecKeychainItemDelete(item) == errSecSuccess else { return false }
        let recreateStatus = createItem(
            value,
            service: service,
            account: account,
            access: access,
            requiresOpenACL: useOpenACL
        )
        guard recreateStatus == errSecSuccess else { return false }
        return readWithoutInteractionLock(service: service, account: account) == value
    }

    /// Creates the item through the legacy Keychain API so the supplied
    /// `SecAccess` is honoured (SecItemAdd ignored `kSecAttrAccess` on macOS 13).
    private static func createItem(
        _ value: String,
        service: String,
        account: String,
        access: SecAccess,
        requiresOpenACL: Bool
    ) -> OSStatus {
        var item: SecKeychainItem?
        let status = service.withCString { servicePointer in
            account.withCString { accountPointer in
                value.withCString { passwordPointer in
                    var attributes = [
                        SecKeychainAttribute(
                            tag: 0x73766365, // 'svce'
                            length: UInt32(service.utf8.count),
                            data: UnsafeMutableRawPointer(mutating: servicePointer)
                        ),
                        SecKeychainAttribute(
                            tag: 0x61636374, // 'acct'
                            length: UInt32(account.utf8.count),
                            data: UnsafeMutableRawPointer(mutating: accountPointer)
                        )
                    ]
                    return attributes.withUnsafeMutableBufferPointer { buffer in
                        var attributeList = SecKeychainAttributeList(
                            count: UInt32(buffer.count),
                            attr: buffer.baseAddress
                        )
                        return SecKeychainItemCreateFromContent(
                            SecItemClass(rawValue: 0x67656e70)!, // 'genp'
                            &attributeList,
                            UInt32(value.utf8.count),
                            passwordPointer,
                            nil,
                            access,
                            &item
                        )
                    }
                }
            }
        }
        guard status == errSecSuccess, let item else { return status }
        guard ensureExpectedAccess(item: item, access: access, requiresOpenACL: requiresOpenACL) else {
            // Never leave an item behind with the wrong ACL policy.
            SecKeychainItemDelete(item)
            return errSecAuthFailed
        }
        return status
    }

    private static func itemReference(service: String, account: String) -> SecKeychainItem? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnRef as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let result else {
            return nil
        }
        return unsafeBitCast(result, to: SecKeychainItem.self)
    }

    private static func ensureExpectedAccess(
        item: SecKeychainItem,
        access: SecAccess,
        requiresOpenACL: Bool
    ) -> Bool {
        _ = access
        return itemHasExpectedAccess(item, requiresOpenACL: requiresOpenACL)
    }

    private static func itemHasExpectedAccess(
        _ item: SecKeychainItem,
        requiresOpenACL: Bool
    ) -> Bool {
        var storedAccess: SecAccess?
        guard SecKeychainItemCopyAccess(item, &storedAccess) == errSecSuccess,
              let storedAccess else {
            return false
        }
        if requiresOpenACL {
            return accessIsOpen(storedAccess)
        }
        return accessIsRestrictedToSelf(storedAccess)
    }

    private static func accessIsOpen(_ access: SecAccess) -> Bool {
        var aclList: CFArray?
        guard SecAccessCopyACLList(access, &aclList) == errSecSuccess,
              let aclList,
              CFArrayGetCount(aclList) > 0 else {
            return false
        }
        for index in 0..<CFArrayGetCount(aclList) {
            let acl = unsafeBitCast(CFArrayGetValueAtIndex(aclList, index), to: SecACL.self)
            var applications: CFArray?
            var description: CFString?
            var prompt = SecKeychainPromptSelector()
            guard SecACLCopyContents(acl, &applications, &description, &prompt) == errSecSuccess else {
                return false
            }
            if let applications, CFArrayGetCount(applications) > 0 { return false }
            if prompt.contains(.requirePassphase) { return false }
        }
        return true
    }

    /// Restricted ACLs list this app in `applications` (non-empty) without a
    /// passphrase prompt; macOS adds internal operation ACLs with nil apps, so
    /// only ACLs carrying an explicit trusted list must have one and not be open.
    private static func accessIsRestrictedToSelf(_ access: SecAccess) -> Bool {
        var aclList: CFArray?
        guard SecAccessCopyACLList(access, &aclList) == errSecSuccess,
              let aclList,
              CFArrayGetCount(aclList) > 0 else {
            return false
        }
        var foundTrustedList = false
        for index in 0..<CFArrayGetCount(aclList) {
            let acl = unsafeBitCast(CFArrayGetValueAtIndex(aclList, index), to: SecACL.self)
            var applications: CFArray?
            var description: CFString?
            var prompt = SecKeychainPromptSelector()
            guard SecACLCopyContents(acl, &applications, &description, &prompt) == errSecSuccess else {
                return false
            }
            if let applications, CFArrayGetCount(applications) > 0 {
                foundTrustedList = true
                if prompt.contains(.requirePassphase) { return false }
            }
        }
        return foundTrustedList && !accessIsOpen(access)
    }

    private static func withoutInteraction<T>(_ body: () -> T) -> T {
        var previousState = DarwinBoolean(false)
        let hadPreviousState = SecKeychainGetUserInteractionAllowed(&previousState) == errSecSuccess
        SecKeychainSetUserInteractionAllowed(false)
        defer {
            SecKeychainSetUserInteractionAllowed(hadPreviousState ? previousState.boolValue : true)
        }
        return body()
    }

    static func delete(service: String, account: String) {
        interactionLock.lock()
        defer { interactionLock.unlock() }
        withoutInteraction {
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service,
                kSecAttrAccount as String: account
            ]
            SecItemDelete(query as CFDictionary)
        }
    }

    /// Open ACL ("allow all applications") used ONLY for local ad-hoc/unsigned
    /// development builds, whose cdhash partition changes on every rebuild.
    private static func makeOpenAccess(descriptor: String) -> SecAccess? {
        var access: SecAccess?
        let name = descriptor as CFString
        guard SecAccessCreate(name, nil, &access) == errSecSuccess, let access else {
            return nil
        }
        var aclList: CFArray?
        guard SecAccessCopyACLList(access, &aclList) == errSecSuccess, let aclList else {
            return access
        }
        for index in 0..<CFArrayGetCount(aclList) {
            let acl = unsafeBitCast(CFArrayGetValueAtIndex(aclList, index), to: SecACL.self)
            var applicationList: CFArray?
            var description: CFString?
            var promptSelector = SecKeychainPromptSelector()
            guard SecACLCopyContents(acl, &applicationList, &description, &promptSelector) == errSecSuccess else {
                continue
            }
            promptSelector = SecKeychainPromptSelector(
                rawValue: promptSelector.rawValue & ~SecKeychainPromptSelector.requirePassphase.rawValue
            )
            _ = SecACLSetContents(acl, nil, description ?? name, promptSelector)
        }
        return access
    }

    /// Restricted ACL trusting this application only (no "any app can read" on
    /// signed release builds). `requirePassphase` is cleared on the simple ACLs
    /// so silent `readSilently` works without a modal password prompt, while
    /// other applications must still obtain user authorization.
    private static func makeRestrictedAccess(descriptor: String) -> SecAccess? {
        let executablePath = (Bundle.main.executableURL?.path ?? CommandLine.arguments[0])
            .standardizedFilePathForKeychain()
        var trustedApp: SecTrustedApplication?
        guard SecTrustedApplicationCreateFromPath(executablePath, &trustedApp) == errSecSuccess,
              let trustedApp else {
            return nil
        }
        let trustedList = [trustedApp] as CFArray
        let name = descriptor as CFString
        var access: SecAccess?
        guard SecAccessCreate(name, trustedList, &access) == errSecSuccess, let access else {
            return nil
        }
        var aclList: CFArray?
        guard SecAccessCopyACLList(access, &aclList) == errSecSuccess, let aclList else {
            return access
        }
        for index in 0..<CFArrayGetCount(aclList) {
            let acl = unsafeBitCast(CFArrayGetValueAtIndex(aclList, index), to: SecACL.self)
            var ignoredApps: CFArray?
            var description: CFString?
            var promptSelector = SecKeychainPromptSelector()
            guard SecACLCopyContents(acl, &ignoredApps, &description, &promptSelector) == errSecSuccess else {
                continue
            }
            let cleanPrompt = SecKeychainPromptSelector(
                rawValue: promptSelector.rawValue & ~SecKeychainPromptSelector.requirePassphase.rawValue
            )
            guard SecACLSetContents(acl, trustedList, description ?? name, cleanPrompt) == errSecSuccess else {
                return nil
            }
        }
        return access
    }
}

private extension String {
    func standardizedFilePathForKeychain() -> String {
        URL(fileURLWithPath: self).standardizedFileURL.path
    }
}
