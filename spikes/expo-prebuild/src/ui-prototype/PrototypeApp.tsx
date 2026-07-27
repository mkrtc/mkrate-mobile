import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import ConnectDesktopScreen from './ConnectDesktopScreen';
import ManualCodeScreen from './ManualCodeScreen';
import QrScannerScreen from './QrScannerScreen';

type PrototypeScreen = 'connect' | 'qr-scanner' | 'manual-code';

export default function PrototypeApp() {
  const [screen, setScreen] = useState<PrototypeScreen>('connect');

  useEffect(() => {
    if (screen === 'connect') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('connect');
      return true;
    });
    return () => subscription.remove();
  }, [screen]);

  if (screen === 'qr-scanner') {
    return <QrScannerScreen onBack={() => setScreen('connect')} />;
  }

  if (screen === 'manual-code') {
    return <ManualCodeScreen onBack={() => setScreen('connect')} />;
  }

  return (
    <ConnectDesktopScreen
      onEnterManualCode={() => setScreen('manual-code')}
      onScanQr={() => setScreen('qr-scanner')}
    />
  );
}
