package expo.modules.mkratenativesecurity;

final class MkrateNativeSecurityBridge {
  static {
    System.loadLibrary("mkrate_native_security");
  }

  private MkrateNativeSecurityBridge() {}

  static native int runPrimitiveProbe();
}
