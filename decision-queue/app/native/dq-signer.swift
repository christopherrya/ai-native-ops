// dq-signer: signs decision-queue answers with a Secure Enclave key that
// needs Touch ID for every signature. Called by the Mac app's main process.
//
//   dq-signer status --blob <file>
//   dq-signer create --blob <file>            prints {"public_key_spki": ...}
//   dq-signer sign   --blob <file> --reason <text> --message <base64url>
//                                              prints {"signature": ...}
//
// The private key is made inside the Secure Enclave and never leaves it. The
// blob file holds the Enclave's wrapped handle, which only this Mac's Enclave
// can use, and only after Touch ID. Access control: biometryCurrentSet, so
// no password fallback, and enrolling a new finger voids the key.
// Every call uses a new LAContext with no reuse window, so every signature
// asks for a fresh Touch ID.
import CryptoKit
import Foundation
import LocalAuthentication
import Security

struct Fail: Error { let message: String }

func out(_ obj: [String: Any]) {
    let data = try! JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys])
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}

func b64u(_ d: Data) -> String {
    d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
}

func unb64u(_ s: String) throws -> Data {
    var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while t.count % 4 != 0 { t += "=" }
    guard let d = Data(base64Encoded: t) else { throw Fail(message: "bad base64url") }
    return d
}

func arg(_ name: String) -> String? {
    let a = CommandLine.arguments
    guard let i = a.firstIndex(of: name), i + 1 < a.count else { return nil }
    return a[i + 1]
}

func freshContext(reason: String) -> LAContext {
    let ctx = LAContext()
    ctx.touchIDAuthenticationAllowableReuseDuration = 0
    ctx.localizedReason = reason
    ctx.localizedCancelTitle = "Cancel"
    return ctx
}

func biometryAvailable() -> (Bool, String?) {
    let ctx = LAContext()
    var err: NSError?
    let ok = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
    return (ok, err?.localizedDescription)
}

func run() throws {
    let cmd = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ""
    guard let blobPath = arg("--blob") else { throw Fail(message: "--blob is required") }
    let blobURL = URL(fileURLWithPath: blobPath)

    switch cmd {
    case "status":
        let (bio, why) = biometryAvailable()
        var o: [String: Any] = [
            "secure_enclave": SecureEnclave.isAvailable,
            "biometry": bio,
            "key": FileManager.default.fileExists(atPath: blobPath),
        ]
        if let why = why { o["biometry_error"] = why }
        // The public half needs no Touch ID. The app checks it against the
        // key the server shows, so a swapped candidate file is caught.
        if let blob = try? Data(contentsOf: blobURL),
           let key = try? SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: blob) {
            o["public_key_spki"] = b64u(key.publicKey.derRepresentation)
        }
        out(o)

    case "create":
        guard SecureEnclave.isAvailable else { throw Fail(message: "this Mac has no Secure Enclave") }
        guard biometryAvailable().0 else { throw Fail(message: "Touch ID is not set up on this Mac") }
        if FileManager.default.fileExists(atPath: blobPath) { throw Fail(message: "a key already exists at " + blobPath) }
        var cfErr: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(
            kCFAllocatorDefault, kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            [.privateKeyUsage, .biometryCurrentSet], &cfErr
        ) else { throw Fail(message: "access control: \(cfErr!.takeRetainedValue())") }
        let key = try SecureEnclave.P256.Signing.PrivateKey(accessControl: access)
        try FileManager.default.createDirectory(at: blobURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try key.dataRepresentation.write(to: blobURL, options: [.withoutOverwriting])
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: blobPath)
        out(["public_key_spki": b64u(key.publicKey.derRepresentation), "access": "biometryCurrentSet"])

    case "sign":
        guard let reason = arg("--reason"), !reason.isEmpty else { throw Fail(message: "--reason is required") }
        guard let msg = arg("--message") else { throw Fail(message: "--message is required") }
        let message = try unb64u(msg)
        guard message.count > 0 && message.count <= 4096 else { throw Fail(message: "message size") }
        let blob = try Data(contentsOf: blobURL)
        let key = try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: blob, authenticationContext: freshContext(reason: reason))
        let sig = try key.signature(for: message)
        out(["signature": b64u(sig.derRepresentation), "public_key_spki": b64u(key.publicKey.derRepresentation)])

    default:
        throw Fail(message: "usage: dq-signer status|create|sign --blob <file>")
    }
}

do {
    try run()
} catch let f as Fail {
    out(["error": f.message])
    exit(1)
} catch {
    let ns = error as NSError
    // LAError.userCancel and friends come through as CryptoKit errors wrapping LA codes.
    let cancelled = ns.domain == LAErrorDomain && [LAError.userCancel.rawValue, LAError.appCancel.rawValue, LAError.systemCancel.rawValue].contains(ns.code)
    out(["error": cancelled ? "cancelled" : String(describing: error)])
    exit(cancelled ? 2 : 1)
}
