import ExpoModulesCore

public class MkrateNativeSecurityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MkrateNativeSecurity")

    Function("getCapabilities") {
      return capabilities()
    }

    AsyncFunction("runCryptoPrimitiveConformanceAsync") { (_: String) in
      return blocked(
        probeId: "crypto-primitives",
        reason: "Application-owned Rust primitive core is not linked or tested in an iOS release build"
      )
    }

    AsyncFunction("runCryptoConformanceAsync") { (_: String) in
      return blocked(
        probeId: "crypto-noise",
        reason: "Application-owned native crypto/Noise implementation has not passed release-mode iOS conformance"
      )
    }

    AsyncFunction("runVaultIsolationAsync") { (_: [String: String], _: [String: String]) in
      return blocked(
        probeId: "secure-vault",
        reason: "Keychain namespace, reinstall purge, backup, lock-state, and two-binding isolation are not yet proven on an iOS device"
      )
    }
  }

  private func capabilities() -> [String: Any] {
    return [
      "platform": "ios",
      "nativeBoundaryLinked": true,
      "privateMaterialCrossesJsBridge": false,
      "cryptoImplementation": "blocked:not-selected",
      "noiseImplementation": "blocked:not-implemented",
      "vaultImplementation": "blocked:not-implemented",
      "releaseModeEvidence": false,
    ]
  }

  private func blocked(probeId: String, reason: String) -> [String: Any] {
    return [
      "probeId": probeId,
      "status": "BLOCKED",
      "platform": "ios",
      "evidenceKind": "capability-only",
      "reason": reason,
      "secretMaterialIncluded": false,
    ]
  }
}
