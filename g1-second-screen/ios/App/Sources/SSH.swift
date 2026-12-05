import Citadel
import CryptoKit
import Foundation
import NIOCore
import NIOSSH

/// A computer the phone reaches over SSH (Citadel, SwiftNIO SSH).
struct Server: Codable, Hashable, Identifiable {
    var id = UUID()
    var name = "Laptop"
    var host = ""
    var port = 22
    var user = ""
    /// Typed after login: tmux keeps the session across reconnections.
    var command = "tmux new -A -s main"
}

/// The phone's own SSH key (Ed25519, made on first use, kept in the Keychain) and the hosts' keys,
/// trusted on first use and checked after.
enum SSHKeys {
    private static let account = "g1.ssh.ed25519"

    static var privateKey: Curve25519.Signing.PrivateKey {
        if let raw = Keychain.read(account), let key = try? Curve25519.Signing.PrivateKey(rawRepresentation: raw) {
            return key
        }
        let key = Curve25519.Signing.PrivateKey()
        Keychain.write(account, key.rawRepresentation)
        return key
    }

    /// For the server's ~/.ssh/authorized_keys.
    static var publicKeyLine: String {
        func field(_ d: Data) -> Data { withUnsafeBytes(of: UInt32(d.count).bigEndian) { Data($0) } + d }
        let blob = field(Data("ssh-ed25519".utf8)) + field(privateKey.publicKey.rawRepresentation)
        return "ssh-ed25519 \(blob.base64EncodedString()) g1-second-screen"
    }

    /// Trust on first use: the first key a host shows is kept; a different one later is refused.
    final class TrustOnFirstUse: NIOSSHClientServerAuthenticationDelegate {
        let host: String
        init(host: String) { self.host = host }
        func validateHostKey(hostKey: NIOSSHPublicKey, validationCompletePromise: EventLoopPromise<Void>) {
            let key = "g1.hostkey.\(host)", seen = String(openSSHPublicKey: hostKey)
            if let known = UserDefaults.standard.string(forKey: key), known != seen {
                validationCompletePromise.fail(SSHError.hostKeyChanged(host))
            } else {
                UserDefaults.standard.set(seen, forKey: key)
                validationCompletePromise.succeed(())
            }
        }
    }

    static func connect(_ s: Server) async throws -> SSHClient {
        try await SSHClient.connect(
            host: s.host, port: s.port,
            authenticationMethod: .ed25519(username: s.user, privateKey: privateKey),
            hostKeyValidator: .custom(TrustOnFirstUse(host: "\(s.host):\(s.port)")),
            reconnect: .never)
    }
}

enum SSHError: LocalizedError {
    case hostKeyChanged(String)
    var errorDescription: String? {
        switch self {
        case .hostKeyChanged(let h): "\(h)'s host key changed: forget it in Settings only if you expected this"
        }
    }
}

enum Keychain {
    static func read(_ account: String) -> Data? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrAccount as String: account,
                                kSecReturnData as String: true]
        var out: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
    }

    static func write(_ account: String, _ data: Data) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrAccount as String: account]
        SecItemDelete(q as CFDictionary)
        var add = q
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
}
