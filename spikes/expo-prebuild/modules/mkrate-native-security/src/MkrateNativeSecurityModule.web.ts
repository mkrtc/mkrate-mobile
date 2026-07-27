import { NativeModule, registerWebModule } from 'expo';
import type { BindingScope, NativeProbeResult, NativeSecurityCapabilities } from './MkrateNativeSecurity.types';

class UnsupportedMkrateNativeSecurityModule extends NativeModule<Record<never, never>> {
  getCapabilities(): NativeSecurityCapabilities {
    return {
      platform: 'unsupported',
      nativeBoundaryLinked: false,
      privateMaterialCrossesJsBridge: false,
      cryptoImplementation: 'blocked:not-selected',
      noiseImplementation: 'blocked:not-implemented',
      vaultImplementation: 'blocked:not-implemented',
      releaseModeEvidence: false,
    };
  }

  async runCryptoPrimitiveConformanceAsync(): Promise<NativeProbeResult> {
    return this.blocked('crypto-primitives');
  }

  async runCryptoConformanceAsync(): Promise<NativeProbeResult> {
    return this.blocked('crypto-noise');
  }

  async runVaultIsolationAsync(_scopeA: BindingScope, _scopeB: BindingScope): Promise<NativeProbeResult> {
    return this.blocked('secure-vault');
  }

  private blocked(probeId: NativeProbeResult['probeId']): NativeProbeResult {
    return {
      probeId,
      status: 'BLOCKED',
      platform: 'unsupported',
      evidenceKind: 'capability-only',
      reason: 'Web cannot produce native Mkrate security evidence',
      secretMaterialIncluded: false,
    };
  }
}

export default registerWebModule(UnsupportedMkrateNativeSecurityModule, 'MkrateNativeSecurity');
