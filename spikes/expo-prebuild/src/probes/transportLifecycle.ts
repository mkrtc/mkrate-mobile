export type DeliveryState = 'awaiting-desktop' | 'desktop-acknowledged';

export type TransportState = Readonly<{
  phase: 'background' | 'disconnected' | 'connecting' | 'reconciling' | 'ready';
  nextSequence: number | null;
  deliveries: Readonly<Record<string, DeliveryState>>;
  resyncReason: string | null;
}>;

export type TransportEvent =
  | { type: 'APP_BACKGROUND' }
  | { type: 'APP_FOREGROUND' }
  | { type: 'SOCKET_OPEN' }
  | { type: 'SOCKET_CLOSED' }
  | { type: 'RECONCILED'; latestSequence: number }
  | { type: 'DESKTOP_FRAME'; sequence: number }
  | { type: 'SEND_COMMAND'; commandId: string }
  | { type: 'DESKTOP_ACK'; commandId: string };

export const initialTransportState: TransportState = Object.freeze({
  phase: 'disconnected',
  nextSequence: null,
  deliveries: Object.freeze({}),
  resyncReason: null,
});

export function reduceTransport(state: TransportState, event: TransportEvent): TransportState {
  switch (event.type) {
    case 'APP_BACKGROUND':
      return { ...state, phase: 'background', nextSequence: null, resyncReason: null };
    case 'APP_FOREGROUND':
      return { ...state, phase: 'connecting', nextSequence: null, resyncReason: null };
    case 'SOCKET_OPEN':
      return { ...state, phase: 'reconciling', nextSequence: null, resyncReason: null };
    case 'SOCKET_CLOSED':
      return { ...state, phase: 'disconnected', nextSequence: null };
    case 'RECONCILED':
      if (state.phase !== 'reconciling' || !Number.isSafeInteger(event.latestSequence) || event.latestSequence < -1) throw new Error('Invalid authoritative reconciliation');
      return { ...state, phase: 'ready', nextSequence: event.latestSequence + 1, resyncReason: null };
    case 'DESKTOP_FRAME':
      if (state.phase !== 'ready' || state.nextSequence === null) throw new Error('Frame received outside a reconciled stream');
      if (event.sequence !== state.nextSequence) {
        return { ...state, phase: 'reconciling', nextSequence: null, resyncReason: `expected-${state.nextSequence}-received-${event.sequence}` };
      }
      return { ...state, nextSequence: state.nextSequence + 1 };
    case 'SEND_COMMAND':
      if (state.phase !== 'ready') throw new Error('Offline/background command queueing is forbidden');
      if (state.deliveries[event.commandId]) throw new Error('Duplicate command identifier');
      return { ...state, deliveries: { ...state.deliveries, [event.commandId]: 'awaiting-desktop' } };
    case 'DESKTOP_ACK':
      if (state.deliveries[event.commandId] !== 'awaiting-desktop') throw new Error('Unknown or duplicate desktop acknowledgment');
      return { ...state, deliveries: { ...state.deliveries, [event.commandId]: 'desktop-acknowledged' } };
  }
}
