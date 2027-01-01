import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.hanamara.shiftday',
  appName: 'ShiftDay',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#020617',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
