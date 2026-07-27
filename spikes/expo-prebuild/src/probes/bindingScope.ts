import { fingerprintIdSchema, opaqueIdSchema } from '@mkrate/relay-protocol';

export type BindingScope = Readonly<{
  deviceId: string;
  desktopInstanceId: string;
  bindingId: string;
}>;

export function bindingStorageNamespace(scope: BindingScope): string {
  const deviceId = opaqueIdSchema.parse(scope.deviceId);
  const desktopInstanceId = fingerprintIdSchema.parse(scope.desktopInstanceId);
  const bindingId = fingerprintIdSchema.parse(scope.bindingId);
  return `mkrate.binding.v1/${deviceId}/${desktopInstanceId}/${bindingId}`;
}
