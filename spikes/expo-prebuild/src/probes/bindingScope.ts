export type BindingScope = Readonly<{
  deviceId: string;
  desktopInstanceId: string;
  bindingId: string;
}>;

const SAFE_ID = /^[A-Za-z0-9_-]{16,128}$/u;

export function bindingStorageNamespace(scope: BindingScope): string {
  for (const [name, value] of Object.entries(scope)) {
    if (!SAFE_ID.test(value)) throw new Error(`Invalid ${name}`);
  }
  return `mkrate.binding.v1/${scope.deviceId}/${scope.desktopInstanceId}/${scope.bindingId}`;
}
