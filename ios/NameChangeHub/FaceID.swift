import Foundation
import LocalAuthentication
import Security

/// Face ID / Touch ID unlock. The vault password is kept in the iPhone's Keychain, readable only after
/// a successful Face ID or Touch ID check, only on this device, and only while a passcode is set.
/// Adding or removing a face or fingerprint deletes it (`.biometryCurrentSet`), so the password must be typed again.
final class FaceID {
    struct Failure: Error { let message: String }

    private let service = "app.namechange.hub.unlock"
    private let account = "vault-password"
    private let flag = "biometricEnabled"

    /// "Face ID" or "Touch ID", for the app's wording.
    var label: String {
        let ctx = LAContext()
        _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        return ctx.biometryType == .touchID ? "Touch ID" : "Face ID"
    }

    /// Same shape as Android's biometricStatus(), plus the label.
    func statusJSON() -> String {
        let ctx = LAContext()
        var error: NSError?
        let enrolled = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        let notEnrolled = error?.code == LAError.biometryNotEnrolled.rawValue
        let available = enrolled || notEnrolled || ctx.biometryType != .none
        let status: [String: Any] = [
            "available": available,
            "enrolled": enrolled,
            "enabled": enrolled && UserDefaults.standard.bool(forKey: flag),
            "label": ctx.biometryType == .touchID ? "Touch ID" : "Face ID",
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: status),
              let json = String(data: data, encoding: .utf8) else { return "{}" }
        return json
    }

    func enable(password: String, done: @escaping (Result<String, Failure>) -> Void) {
        let name = label
        let ctx = LAContext()
        ctx.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Turn on \(name) unlock for Name Change Hub") { ok, error in
            DispatchQueue.main.async {
                guard ok else { return done(.failure(Self.failure(error, name))) }
                var cfError: Unmanaged<CFError>?
                guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
                                                                   .biometryCurrentSet, &cfError) else {
                    return done(.failure(Failure(message: "Couldn't set up \(name) on this phone.")))
                }
                self.deleteItem()
                let item: [String: Any] = [
                    kSecClass as String: kSecClassGenericPassword,
                    kSecAttrService as String: self.service,
                    kSecAttrAccount as String: self.account,
                    kSecValueData as String: Data(password.utf8),
                    kSecAttrAccessControl as String: access,
                    kSecUseAuthenticationContext as String: ctx,
                ]
                let status = SecItemAdd(item as CFDictionary, nil)
                guard status == errSecSuccess else {
                    return done(.failure(Failure(message: "Couldn't save the password for \(name) (error \(status)).")))
                }
                UserDefaults.standard.set(true, forKey: self.flag)
                done(.success(""))
            }
        }
    }

    /// Shows the Face ID prompt and hands back the stored password.
    func unlock(done: @escaping (Result<String, Failure>) -> Void) {
        let name = label
        let ctx = LAContext()
        ctx.localizedReason = "Unlock Name Change Hub"
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
            kSecUseAuthenticationContext as String: ctx,
        ]
        DispatchQueue.global(qos: .userInitiated).async {
            var result: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &result)
            DispatchQueue.main.async {
                switch status {
                case errSecSuccess:
                    if let data = result as? Data, let password = String(data: data, encoding: .utf8) {
                        done(.success(password))
                    } else {
                        done(.failure(Failure(message: "\(name) unlock failed. Use your password.")))
                    }
                case errSecUserCanceled:
                    done(.failure(Failure(message: "cancelled")))
                case errSecItemNotFound:
                    self.disable()
                    done(.failure(Failure(message: "The faces or fingerprints on this phone changed, so \(name) unlock was switched off. Use your password, then turn it back on in Settings.")))
                case errSecAuthFailed:
                    done(.failure(Failure(message: "\(name) didn't recognise you. Use your password.")))
                default:
                    done(.failure(Failure(message: "\(name) unlock failed (error \(status)). Use your password.")))
                }
            }
        }
    }

    func disable() {
        deleteItem()
        UserDefaults.standard.set(false, forKey: flag)
    }

    private func deleteItem() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }

    private static func failure(_ error: Error?, _ name: String) -> Failure {
        if let code = (error as? LAError)?.code, [.userCancel, .appCancel, .systemCancel, .userFallback].contains(code) {
            return Failure(message: "cancelled")
        }
        return Failure(message: error?.localizedDescription ?? "\(name) didn't work. Use your password.")
    }
}
