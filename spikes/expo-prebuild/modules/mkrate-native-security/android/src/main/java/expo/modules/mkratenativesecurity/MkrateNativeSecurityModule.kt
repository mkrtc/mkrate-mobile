package expo.modules.mkratenativesecurity

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MkrateNativeSecurityModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MkrateNativeSecurity")

    Function("getCapabilities") {
      capabilities()
    }

    AsyncFunction("runCryptoPrimitiveConformanceAsync") { _: String ->
      runPrimitiveConformance()
    }

    AsyncFunction("runCryptoConformanceAsync") { _: String ->
      blocked(
        probeId = "crypto-noise",
        reason = "Rust primitive self-test is separate; opaque Noise state and release-mode Android conformance remain blocked",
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
    "cryptoImplementation" to "rust-primitives:jni-self-test-required",
    "noiseImplementation" to "blocked:not-implemented",
    "vaultImplementation" to "blocked:not-implemented",
    "releaseModeEvidence" to false,
  )

  private fun runPrimitiveConformance(): Map<String, Any> = try {
    if (MkrateNativeSecurityBridge.runPrimitiveProbe() == 1) {
      mapOf(
        "probeId" to "crypto-primitives",
        "status" to "PASS",
        "platform" to "android",
        "evidenceKind" to "native-runtime-self-test",
        "reason" to "All canonical Rust primitive checks passed inside the JNI boundary",
        "secretMaterialIncluded" to false,
      )
    } else {
      mapOf(
        "probeId" to "crypto-primitives",
        "status" to "FAIL",
        "platform" to "android",
        "evidenceKind" to "native-runtime-self-test",
        "reason" to "One or more canonical Rust primitive checks failed",
        "secretMaterialIncluded" to false,
      )
    }
  } catch (_: LinkageError) {
    mapOf(
      "probeId" to "crypto-primitives",
      "status" to "FAIL",
      "platform" to "android",
      "evidenceKind" to "native-runtime-self-test",
      "reason" to "Application-owned Rust JNI library failed to load",
      "secretMaterialIncluded" to false,
    )
  }

  private fun blocked(probeId: String, reason: String): Map<String, Any> = mapOf(
    "probeId" to probeId,
    "status" to "BLOCKED",
    "platform" to "android",
    "evidenceKind" to "capability-only",
    "reason" to reason,
    "secretMaterialIncluded" to false,
  )
}
