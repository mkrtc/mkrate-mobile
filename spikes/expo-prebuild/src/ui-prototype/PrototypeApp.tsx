import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import ConnectDesktopScreen from './ConnectDesktopScreen';
import QrScannerScreen from './QrScannerScreen';

type PrototypeScreen = 'connect' | 'qr-scanner';

export default function PrototypeApp() {
  const [screen, setScreen] = useState<PrototypeScreen>('connect');

  useEffect(() => {
    if (screen !== 'qr-scanner') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('connect');
      return true;
    });
    return () => subscription.remove();
  }, [screen]);

  if (screen === 'qr-scanner') {
    return <QrScannerScreen onBack={() => setScreen('connect')} />;
  }

  return <ConnectDesktopScreen onScanQr={() => setScreen('qr-scanner')} />;
}
