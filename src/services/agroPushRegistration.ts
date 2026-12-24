// app/services/agroPushRegistration.ts
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';

/* ---------------------------------------------------------
   Where the PHP endpoint lives. Change once, used everywhere.
   --------------------------------------------------------- */
const API_BASE = 'https://communitybuzzspace.com';
const REGISTER_ENDPOINT = `${API_BASE}/agroregisterpush.php`;

/* ---------------------------------------------------------
   Show notifications while the app is foregrounded.
   Without this handler, foreground notifications are silent.
   --------------------------------------------------------- */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/* ---------------------------------------------------------
   Android needs an explicit channel or popups won't show.
   --------------------------------------------------------- */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'AgroLink',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#2E7D32',
    sound: 'default',
  });
}

/* ---------------------------------------------------------
   Get the Expo token for this device. Returns null on any
   failure so callers can just `if (token)`.
   --------------------------------------------------------- */
export async function getExpoPushToken(): Promise<string | null> {
  if (!Device.isDevice) {
    console.warn('[push] Must use a physical device for push notifications.');
    return null;
  }

  await ensureAndroidChannel();

  const { status: existing } = await Notifications.getPermissionsAsync();
  let status = existing;

  if (status !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    status = req.status;
  }

  if (status !== 'granted') {
    console.warn('[push] Permission not granted.');
    return null;
  }

  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId;

  if (!projectId) {
    console.warn('[push] Missing EAS projectId in app config.');
    return null;
  }

  try {
    const token = (
      await Notifications.getExpoPushTokenAsync({ projectId })
    ).data;
    return token;
  } catch (err: any) {
    console.warn('[push] getExpoPushTokenAsync failed:', err?.message ?? err);
    return null;
  }
}

/* ---------------------------------------------------------
   Register this device with the backend.
   --------------------------------------------------------- */
export async function registerForPushNotifications(
  userId: string
): Promise<string | null> {
  const token = await getExpoPushToken();
  if (!token) return null;

  const platform: 'android' | 'ios' =
    Platform.OS === 'ios' ? 'ios' : 'android';

  const deviceName =
    Device.deviceName ??
    [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') ??
    undefined;

  try {
    const res = await fetch(REGISTER_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        user_id: userId,
        expo_push_token: token,
        platform,
        device_name: deviceName,
        action: 'register',
      }),
    });

    const json = await res.json().catch(() => null);

    if (!res.ok || !json?.success) {
      console.warn(
        '[push] Backend rejected token:',
        json?.message ?? `HTTP ${res.status}`
      );
      return token;
    }

    return token;
  } catch (err: any) {
    console.warn('[push] Could not POST token to backend:', err?.message ?? err);
    return token;
  }
}

/* ---------------------------------------------------------
   Call on logout so this device stops receiving pushes
   for the user who just logged out.
   --------------------------------------------------------- */
export async function unregisterForPushNotifications(
  userId: string
): Promise<void> {
  const token = await getExpoPushToken();
  if (!token) return;

  try {
    await fetch(REGISTER_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        user_id: userId,
        expo_push_token: token,
        action: 'unregister',
      }),
    });
  } catch {
    // Best-effort — logout shouldn't fail because the
    // network is down.
  }
}