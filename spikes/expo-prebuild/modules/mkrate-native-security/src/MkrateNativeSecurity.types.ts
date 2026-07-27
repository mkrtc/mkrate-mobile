export type NativeProbeStatus = 'PASS' | 'FAIL' | 'BLOCKED';

export type NativeSecurityCapabilities = {
  platform: 'ios' | 'android' | 'unsupported';
  nativeBoundaryLinked: boolean;
  privateMaterialCrossesJsBridge: false;
  cryptoImplementation: 'blocked:not-selected';
  vaultImplementation: 'blocked:not-implemented';
  releaseModeEvidence: false;
};

export type NativeProbeResult = {
  probeId: 'crypto-noise' | 'secure-vault';
  status: NativeProbeStatus;
  platform: 'ios' | 'android' | 'unsupported';
  evidenceKind: 'native-release' | 'native-debug' | 'capability-only';
  reason: string;
  secretMaterialIncluded: false;
};

export type BindingScope = {
  deviceId: string;
  desktopInstanceId: string;
  bindingId: string;
};
