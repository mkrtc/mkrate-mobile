package expo.modules.mkratenativesecurity

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MkrateNativeSecurityModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MkrateNativeSecurity")

    Function("getCapabilities") {
      capabilities()
    }

    AsyncFunction("runCryptoConformanceAsync") { _: String ->
      blocked(
        probeId = "crypto-noise",
        reason = "Application-owned native crypto/Noise implementation has not passed release-mode Android conformance",
      )
    }

    AsyncFunction("runVaultIsolationAsync") { _: Map<String, String>, _: Map<String, String> ->
      blocked(
        probeId = "secure-vault",
        reason = "Android Keystore wrapping, security-level reporting, backup exclusion, recovery, and two-binding isolation are not yet proven on devices",
      )
    }
  }

  private fun capabilities(): Map<String, Any> = mapOf(
    "platform" to "android",
    "nativeBoundaryLinked" to true,
    "privateMaterialCrossesJsBridge" to false,
    "cryptoImplementation" to "blocked:not-selected",
    "vaultImplementation" to "blocked:not-implemented",
    "releaseModeEvidence" to false,
  )

  private fun blocked(probeId: String, reason: String): Map<String, Any> = mapOf(
    "probeId" to probeId,
    "status" to "BLOCKED",
    "platform" to "android",
    "evidenceKind" to "capability-only",
    "reason" to reason,
    "secretMaterialIncluded" to false,
  )
}
