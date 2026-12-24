// lib/session.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AgroUser } from './types';

/* =========================================================
   Long-lived session storage.

   - Saved on login / profile update via store.setUser(user)
   - Rehydrated on app boot by AppProvider
   - Cleared ONLY on explicit signOut() or "Use another account"

   No expiry on purpose: the session lasts until the user
   forcefully logs out.
========================================================= */

const USER_KEY = 'agrolink.session.user.v1';

// In-memory mirror — lets the UI read the user synchronously after
// the first hydration and avoids a "logged out" flash on boot.
let memoryUser: AgroUser | null = null;
let hydrated = false;

/* ---------------------------------------------------------
   SAVE
--------------------------------------------------------- */
export async function saveSession(user: AgroUser): Promise<void> {
  memoryUser = user;
  hydrated = true;
  try {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // best-effort — memory copy still keeps the session alive
  }
}

/* ---------------------------------------------------------
   LOAD  (first call hits disk, later calls hit memory)
--------------------------------------------------------- */
export async function loadSession(): Promise<AgroUser | null> {
  if (hydrated) return memoryUser;

  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    memoryUser = raw ? (JSON.parse(raw) as AgroUser) : null;
  } catch {
    memoryUser = null;
  }

  hydrated = true;
  return memoryUser;
}

/* ---------------------------------------------------------
   CLEAR  (only for explicit logout)
--------------------------------------------------------- */
export async function clearSession(): Promise<void> {
  memoryUser = null;
  hydrated = true;
  try {
    await AsyncStorage.removeItem(USER_KEY);
  } catch {
    // silent
  }
}

/* ---------------------------------------------------------
   SYNC ACCESSOR  (safe after bootLoading === false)
--------------------------------------------------------- */
export function getCachedUser(): AgroUser | null {
  return memoryUser;
}

/* ---------------------------------------------------------
   INITIALS
--------------------------------------------------------- */
export function initialsOf(user: AgroUser): string {
  const a = user.firstName?.[0] ?? '';
  const b = user.lastName?.[0] ?? '';
  const s = `${a}${b}`.toUpperCase();
  return s || 'AG';
}