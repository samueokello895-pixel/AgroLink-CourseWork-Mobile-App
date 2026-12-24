// app/_layout.tsx
import { useEffect, useRef } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';

import { AppProvider, useAuth } from '../lib/store';
import { registerForPushNotifications } from '../src/services/agroPushRegistration';

/* =========================================================
   FOREGROUND NOTIFICATION BEHAVIOR
   Module scope — must be set before any notification arrives.
   ========================================================= */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList:   true,
    shouldPlaySound:  true,
    shouldSetBadge:   false,
  }),
});

/* =========================================================
   NOTIFICATION → ROUTE MAP
   Real routes in this project:
     app/post.tsx
     app/inquiries/[id].tsx
     app/listing/[id].tsx
   Keep `screen` values in sync with what agro_push.php sends.
   ========================================================= */
function routeFromNotification(
  data: Record<string, unknown> | undefined | null
): string | null {
  if (!data) return null;

  const screen = typeof data.screen === 'string' ? data.screen : null;
  const id     = typeof data.id     === 'string' ? data.id     : null;

  switch (screen) {
    case 'listing':
    case 'listing_created':
      return id ? `/listing/${id}` : '/post';

    case 'inquiry':
      return id ? `/inquiries/${id}` : '/post';

    case 'verification':
      // No dedicated verification route — land the user
      // where they can act on the result.
      return '/post';

    default:
      return null;
  }
}

/* =========================================================
   INNER COMPONENT
   Uses the real useAuth() hook from lib/store.
   ========================================================= */
function RootLayoutInner() {
  const router = useRouter();
  const { user, bootLoading } = useAuth();

  const userId = user?.id ?? null;

  const notificationListener  = useRef<Notifications.Subscription | null>(null);
  const responseListener      = useRef<Notifications.Subscription | null>(null);
  const lastRegisteredUserRef = useRef<string | null>(null);

  /* --- 1) Register this device once session is rehydrated --- */
  useEffect(() => {
    if (bootLoading) return;   // wait for AsyncStorage rehydrate
    if (!userId) return;       // nobody logged in
    if (lastRegisteredUserRef.current === userId) return;

    lastRegisteredUserRef.current = userId;

    registerForPushNotifications(userId).catch((err) => {
      console.warn('[push] registration failed:', err?.message ?? err);
    });
  }, [bootLoading, userId]);

  /* --- 2) Foreground arrivals (banner shown by handler above) --- */
  useEffect(() => {
    notificationListener.current =
      Notifications.addNotificationReceivedListener((notification) => {
        console.log(
          '[push] received in foreground:',
          notification.request.content.title
        );
      });

    return () => {
      notificationListener.current?.remove();
      notificationListener.current = null;
    };
  }, []);

  /* --- 3) Tap on notification → route --- */
  useEffect(() => {
    responseListener.current =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content
          .data as Record<string, unknown>;
        const target = routeFromNotification(data);
        if (target) {
          router.push(target as never);
        }
      });

    return () => {
      responseListener.current?.remove();
      responseListener.current = null;
    };
  }, [router]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
        }}
      />
    </>
  );
}

/* =========================================================
   ROOT
   ========================================================= */
export default function RootLayout() {
  return (
    <AppProvider>
      <RootLayoutInner />
    </AppProvider>
  );
}