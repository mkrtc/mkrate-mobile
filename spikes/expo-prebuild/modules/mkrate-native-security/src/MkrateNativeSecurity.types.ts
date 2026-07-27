export type NativeProbeStatus = 'PASS' | 'FAIL' | 'BLOCKED';

export type NativeSecurityCapabilities = {
  platform: 'ios' | 'android' | 'unsupported';
  nativeBoundaryLinked: boolean;
  privateMaterialCrossesJsBridge: false;
  cryptoImplementation: 'blocked:not-selected' | 'rust-primitives:jni-self-test-required';
  noiseImplementation: 'blocked:not-implemented';
  vaultImplementation: 'blocked:not-implemented';
  releaseModeEvidence: false;
};

export type NativeProbeResult = {
  probeId: 'crypto-primitives' | 'crypto-noise' | 'secure-vault';
  status: NativeProbeStatus;
  platform: 'ios' | 'android' | 'unsupported';
  evidenceKind: 'native-release' | 'native-debug' | 'native-runtime-self-test' | 'capability-only';
  reason: string;
  secretMaterialIncluded: false;
};

export type BindingScope = {
  deviceId: string;
  desktopInstanceId: string;
  bindingId: string;
};
