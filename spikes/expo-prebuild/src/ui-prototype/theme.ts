import { useColorScheme } from 'react-native';

export type PrototypePalette = {
  canvas: string;
  surface: string;
  illustrationSurface: string;
  text: string;
  primary: string;
  primaryPressed: string;
  accentText: string;
  violet: string;
  muted: string;
  border: string;
  stage: string;
  companionSurface: string;
  secondaryPressed: string;
  trustSurface: string;
  onPrimary: string;
  danger: string;
  dangerSurface: string;
  success: string;
  successSurface: string;
};

const lightColors: PrototypePalette = {
  canvas: '#F6F7FB',
  surface: '#FFFFFF',
  illustrationSurface: '#FFFFFF',
  text: '#0A0F1F',
  primary: '#2452FF',
  primaryPressed: '#173FD8',
  accentText: '#2452FF',
  violet: '#7C5CFF',
  muted: '#657087',
  border: '#E2E6EF',
  stage: '#0A0F1F',
  companionSurface: '#E9EDFF',
  secondaryPressed: '#EDF0F7',
  trustSurface: '#E9EDFF',
  onPrimary: '#FFFFFF',
  danger: '#B42318',
  dangerSurface: '#FEECEB',
  success: '#067647',
  successSurface: '#E7F6EC',
};

const darkColors: PrototypePalette = {
  canvas: '#080C16',
  surface: '#141A29',
  illustrationSurface: '#FFFFFF',
  text: '#F7F8FC',
  primary: '#3F60F2',
  primaryPressed: '#3150D7',
  accentText: '#8EA5FF',
  violet: '#8B70FF',
  muted: '#AAB3C5',
  border: '#2A3242',
  stage: '#11182A',
  companionSurface: '#182348',
  secondaryPressed: '#1D2536',
  trustSurface: '#182348',
  onPrimary: '#FFFFFF',
  danger: '#FFB4AB',
  dangerSurface: '#3A1D22',
  success: '#74D6A0',
  successSurface: '#143126',
};

export function usePrototypeTheme() {
  const scheme = useColorScheme();
  return {
    scheme,
    colors: scheme === 'dark' ? darkColors : lightColors,
  } as const;
}
