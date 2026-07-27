import { NativeModule, requireNativeModule } from 'expo';
import type { BindingScope, NativeProbeResult, NativeSecurityCapabilities } from './MkrateNativeSecurity.types';

declare class MkrateNativeSecurityModule extends NativeModule<Record<never, never>> {
  getCapabilities(): NativeSecurityCapabilities;
  runCryptoConformanceAsync(fixtureSetDigestSha256: string): Promise<NativeProbeResult>;
  runVaultIsolationAsync(scopeA: BindingScope, scopeB: BindingScope): Promise<NativeProbeResult>;
}

export default requireNativeModule<MkrateNativeSecurityModule>('MkrateNativeSecurity');
