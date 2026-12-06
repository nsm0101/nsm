import Citadel
import CryptoKit
import Foundation
import Network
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

    /// Where the laptop helpers live (`g1-screen`, `g1-input`, `g1-notify`), whatever the login shell's PATH.
    static let path = "PATH=$HOME/.local/bin:$HOME/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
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

    /// Signs in once with the computer's password and adds this phone's key to ~/.ssh/authorized_keys,
    /// so the password is never needed again. The password is used for this one login and not kept.
    static func authorize(_ s: Server, password: String) async throws {
        let client = try await SSHClient.connect(
            host: s.host, port: s.port,
            authenticationMethod: .passwordBased(username: s.user, password: password),
            hostKeyValidator: .custom(TrustOnFirstUse(host: "\(s.host):\(s.port)")),
            reconnect: .never)
        let line = publicKeyLine
        do {
            _ = try await client.executeCommand(
                "umask 077; mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys && "
                + "(grep -qxF '\(line)' ~/.ssh/authorized_keys || echo '\(line)' >> ~/.ssh/authorized_keys)")
        } catch {
            try? await client.close()
            throw error
        }
        try? await client.close()
    }

    static func connect(_ s: Server) async throws -> SSHClient {
        try await SSHClient.connect(
            host: s.host, port: s.port,
            authenticationMethod: .ed25519(username: s.user, privateKey: privateKey),
            hostKeyValidator: .custom(TrustOnFirstUse(host: "\(s.host):\(s.port)")),
            reconnect: .never)
    }
}

/// One SSH connection per computer, shared by the terminal, the screen and alerts (each on its own
/// channel), so switching sources needs no new login. When the network changes (Wi-Fi to cellular,
/// a new Wi-Fi), every connection is dropped and `networkChanged` is posted, so sessions come back
/// at once on the new path rather than waiting for a dead TCP connection to time out.
/// With Tailscale on the phone and the computer, the computer's Tailscale name works on any network.
actor SSHHub {
    static let shared = SSHHub()
    static let networkChanged = Notification.Name("g1.networkChanged")

    private var clients: [Server: Task<SSHClient, Error>] = [:]
    private let monitor = NWPathMonitor()
    private var lastPath: String?

    private init() {
        monitor.pathUpdateHandler = { path in
            let key = path.status == .satisfied ? path.availableInterfaces.map(\.name).joined(separator: ",") : "none"
            Task { await SSHHub.shared.pathChanged(to: key) }
        }
        monitor.start(queue: DispatchQueue(label: "g1.network"))
    }

    /// The live connection to `s`, or a new one. Callers that ask at the same time share one login.
    func client(for s: Server) async throws -> SSHClient {
        if let t = clients[s], let c = try? await t.value, c.isConnected { return c }
        let t = Task { try await SSHKeys.connect(s) }
        clients[s] = t
        do { return try await t.value } catch { clients[s] = nil; throw error }
    }

    /// Closes every connection: their channels end, and the sources reconnect.
    func dropAll() async {
        let old = clients.values
        clients = [:]
        for t in old { if let c = try? await t.value { try? await c.close() } }
    }

    private func pathChanged(to key: String) async {
        defer { lastPath = key }
        guard let last = lastPath, last != key else { return }
        await dropAll()
        if key != "none" { await MainActor.run { NotificationCenter.default.post(name: Self.networkChanged, object: nil) } }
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
