# JNI uses the fully qualified class and method names in the Rust export.
-keep class expo.modules.mkratenativesecurity.MkrateNativeSecurityBridge {
  static native int runPrimitiveProbe();
}
