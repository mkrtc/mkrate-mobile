export class BridgeClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BridgeClientError";
  }
}

export class BridgeProtocolError extends BridgeClientError {
  readonly code: string;

  constructor(code: string, message = code) {
    super(message);
    this.name = "BridgeProtocolError";
    this.code = code;
  }
}

export class AmbiguousSendError extends BridgeClientError {
  readonly requestId: string | undefined;
  readonly commandId: string | undefined;

  constructor(message: string, options: { readonly requestId?: string | undefined; readonly commandId?: string | undefined } = {}) {
    super(message);
    this.name = "AmbiguousSendError";
    this.requestId = options.requestId;
    this.commandId = options.commandId;
  }
}

export class CapabilityDeniedError extends BridgeClientError {
  readonly capability: string;

  constructor(capability: string) {
    super(`Capability not granted for this binding: ${capability}`);
    this.name = "CapabilityDeniedError";
    this.capability = capability;
  }
}
