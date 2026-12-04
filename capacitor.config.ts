import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.amirali.penaltyduel',
  appName: 'Penalty Duel',
  webDir: 'dist',
  backgroundColor: '#05130c',
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#05130c',
      showSpinner: false,
    },
  },
}

export default config
