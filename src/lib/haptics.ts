import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

const native = Capacitor.isNativePlatform()

function vibrate(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* unsupported */
  }
}

export const haptic = {
  light: () => (native ? void Haptics.impact({ style: ImpactStyle.Light }) : vibrate(8)),
  heavy: () => (native ? void Haptics.impact({ style: ImpactStyle.Heavy }) : vibrate(30)),
  success: () => (native ? void Haptics.notification({ type: NotificationType.Success }) : vibrate([20, 40, 20])),
  error: () => (native ? void Haptics.notification({ type: NotificationType.Error }) : vibrate([60, 30, 60])),
}
