// components/UpdateChecker.tsx — standard in-app update gate
// • compares installed versionCode with a remote version.json
// • shows a popup when a newer version is available on Play Store
// • supports force-update (no "Later" button)
// • gracefully falls back to react-native-check-version
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Constants from "expo-constants";
import { checkVersion } from "react-native-check-version";

/* =========================================================
   CONFIG
========================================================= */
const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.agrolink.app";

/* Your own endpoint. Return JSON as described at the bottom of this file. */
const VERSION_API = "https://communitybuzzspace.com/agroversion.php";

/* ---------- runtime version info from the installed build ---------- */
const CURRENT_VERSION: string =
  (Constants.expoConfig?.version as string) ??
  (Constants.manifest2 as any)?.extra?.expoClient?.version ??
  "1.0.0";

const CURRENT_VERSION_CODE: number =
  Number(
    (Constants.expoConfig as any)?.android?.versionCode ??
      (Constants.expoConfig as any)?.ios?.buildNumber ??
      0,
  ) || 0;

/* =========================================================
   TYPES
========================================================= */
type RemoteVersion = {
  success?: boolean;
  latest_version?: string;
  latest_version_code?: number;
  force_update?: boolean;
  changelog?: string;
  message?: string;
  apk_url?: string;
};

type UpdateInfo = {
  required: boolean;       // true → popup is shown
  forced: boolean;         // true → no "Later" button
  latestVersion: string;
  changelog: string;
  message: string;
  storeUrl: string;
};

/* =========================================================
   COMPONENT
========================================================= */
export default function UpdateChecker() {
  const [checking, setChecking] = useState(true);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [retrying, setRetrying] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /* ---------- remote check ---------- */
  const fetchRemote = useCallback(async (): Promise<UpdateInfo | null> => {
    const res = await fetch(`${VERSION_API}?t=${Date.now()}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as RemoteVersion;
    if (!json?.success) return null;

    const serverCode = Number(json.latest_version_code ?? 0);
    if (!Number.isFinite(serverCode) || serverCode <= CURRENT_VERSION_CODE) {
      return null; // we're already up to date
    }

    return {
      required: true,
      forced: Boolean(json.force_update),
      latestVersion: json.latest_version ?? "New version",
      changelog: (json.changelog ?? "").trim(),
      message:
        (json.message ?? "").trim() ||
        "A new version of AgroLink is available with fixes and improvements.",
      storeUrl: json.apk_url || PLAY_STORE_URL,
    };
  }, []);

  /* ---------- fallback check ---------- */
  const fetchFallback = useCallback(async (): Promise<UpdateInfo | null> => {
    if (Platform.OS !== "android") return null;
    const result = await checkVersion({ bundleId: "com.agrolink.app" });
    if (!result?.needsUpdate) return null;
    return {
      required: true,
      forced: false,
      latestVersion: result.version ?? "New version",
      changelog: "",
      message: "A new version of AgroLink is available on the Play Store.",
      storeUrl: result.url || PLAY_STORE_URL,
    };
  }, []);

  /* ---------- orchestrator ---------- */
  const checkForUpdate = useCallback(
    async (isRetry = false) => {
      if (isRetry) setRetrying(true);
      try {
        let info: UpdateInfo | null = null;
        try {
          info = await fetchRemote();
        } catch (e) {
          console.log("[UpdateChecker] remote check failed, using fallback", e);
          info = await fetchFallback();
        }
        if (mounted.current) setUpdate(info);
      } catch (e) {
        console.log("[UpdateChecker] update check failed:", e);
      } finally {
        if (mounted.current) {
          setChecking(false);
          setRetrying(false);
        }
      }
    },
    [fetchRemote, fetchFallback],
  );

  useEffect(() => {
    checkForUpdate(false);
  }, [checkForUpdate]);

  /* ---------- actions ---------- */
  const openStore = async () => {
    try {
      const url = update?.storeUrl || PLAY_STORE_URL;
      const supported = await Linking.canOpenURL(url);
      if (supported) await Linking.openURL(url);
      else await Linking.openURL(PLAY_STORE_URL);
    } catch (e) {
      console.log("[UpdateChecker] could not open store:", e);
    }
  };

  const dismiss = () => {
    if (update?.forced) return; // forced update — cannot dismiss
    setUpdate(null);
  };

  /* ---------- splash while first check runs ---------- */
  if (checking) {
    return (
      <View style={styles.checkingScreen}>
        <View style={styles.logoCircle}>
          <Text style={styles.logoText}>A</Text>
        </View>
        <Text style={styles.appName}>AgroLink</Text>
        <ActivityIndicator size="large" color="#0F7A48" />
        <Text style={styles.checkingText}>Checking for updates…</Text>
      </View>
    );
  }

  /* ---------- update popup ---------- */
  return (
    <Modal
      visible={!!update?.required}
      transparent
      animationType="fade"
      onRequestClose={() => {
        // Block back button unless user is allowed to dismiss
        if (update && !update.forced) setUpdate(null);
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Text style={styles.iconText}>↑</Text>
          </View>

          <Text style={styles.title}>Update Available</Text>

          <Text style={styles.message}>
            {update?.message ??
              "A new version of AgroLink is available with fixes and improvements."}
          </Text>

          <View style={styles.versionRow}>
            <View style={styles.versionPill}>
              <Text style={styles.versionPillLabel}>CURRENT</Text>
              <Text style={styles.versionPillValue}>{CURRENT_VERSION}</Text>
            </View>
            <Text style={styles.versionArrow}>→</Text>
            <View style={[styles.versionPill, styles.versionPillNew]}>
              <Text style={styles.versionPillLabelNew}>NEW</Text>
              <Text style={styles.versionPillValueNew}>
                {update?.latestVersion ?? "Latest"}
              </Text>
            </View>
          </View>

          {update?.changelog ? (
            <View style={styles.changelogWrap}>
              <Text style={styles.changelogTitle}>WHAT'S NEW</Text>
              <ScrollView
                style={styles.changelogScroll}
                contentContainerStyle={{ paddingBottom: 4 }}
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.changelogText}>{update.changelog}</Text>
              </ScrollView>
            </View>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.updateBtn,
              pressed && { opacity: 0.9 },
            ]}
            onPress={openStore}
          >
            <Text style={styles.updateBtnText}>UPDATE NOW</Text>
          </Pressable>

          {!update?.forced ? (
            <Pressable
              style={({ pressed }) => [
                styles.laterBtn,
                pressed && { opacity: 0.85 },
              ]}
              onPress={dismiss}
            >
              <Text style={styles.laterBtnText}>Later</Text>
            </Pressable>
          ) : (
            <Text style={styles.forcedNote}>
              This update is required to keep using AgroLink.
            </Text>
          )}

          <Pressable
            style={styles.retryBtn}
            onPress={() => checkForUpdate(true)}
            disabled={retrying}
            hitSlop={8}
          >
            {retrying ? (
              <ActivityIndicator size="small" color="#0F7A48" />
            ) : (
              <Text style={styles.retryText}>Check again</Text>
            )}
          </Pressable>

          <Text style={styles.footer}>
            AgroLink · Connecting farmers and buyers
          </Text>
        </View>
      </View>
    </Modal>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  /* ---- initial splash while checking ---- */
  checkingScreen: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 99999,
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#0F7A48",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  logoText: { color: "#FFFFFF", fontSize: 36, fontWeight: "800" },
  appName: {
    fontSize: 26,
    fontWeight: "700",
    color: "#1B1B1B",
    marginBottom: 28,
  },
  checkingText: { marginTop: 14, fontSize: 15, color: "#666666" },

  /* ---- popup ---- */
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(6,30,18,0.6)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#EAF6EE",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  iconText: { fontSize: 36, fontWeight: "800", color: "#0F7A48" },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: "#1A3326",
    textAlign: "center",
    letterSpacing: -0.3,
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    color: "#4B6156",
    textAlign: "center",
    marginTop: 8,
  },

  /* ---- version pills ---- */
  versionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 18,
    marginBottom: 6,
  },
  versionPill: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "#F4F9F5",
    borderWidth: 1,
    borderColor: "#E2EAE5",
    alignItems: "center",
  },
  versionPillNew: {
    backgroundColor: "#EAF6EE",
    borderColor: "#CFE7D6",
  },
  versionPillLabel: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: "#8C9A93",
  },
  versionPillLabelNew: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: "#0F7A48",
  },
  versionPillValue: {
    marginTop: 2,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#1A3326",
  },
  versionPillValueNew: {
    marginTop: 2,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#0F7A48",
  },
  versionArrow: {
    fontSize: 16,
    fontWeight: "800",
    color: "#A0B0A7",
  },

  /* ---- changelog ---- */
  changelogWrap: {
    width: "100%",
    marginTop: 14,
    backgroundColor: "#F7FAF8",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E8EFEB",
    padding: 12,
  },
  changelogTitle: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 1,
    color: "#8C9A93",
    marginBottom: 6,
  },
  changelogScroll: { maxHeight: 100 },
  changelogText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: "#2A4034",
    fontWeight: "600",
  },

  /* ---- buttons ---- */
  updateBtn: {
    width: "100%",
    height: 52,
    backgroundColor: "#0F7A48",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
  },
  updateBtnText: {
    color: "#FFFFFF",
    fontSize: 15.5,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  laterBtn: {
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    paddingHorizontal: 20,
  },
  laterBtnText: { color: "#0F7A48", fontSize: 14.5, fontWeight: "700" },
  forcedNote: {
    marginTop: 10,
    fontSize: 11.5,
    color: "#A0B0A7",
    fontWeight: "600",
    textAlign: "center",
  },
  retryBtn: {
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  retryText: { color: "#8C9A93", fontSize: 12.5, fontWeight: "700" },
  footer: {
    marginTop: 6,
    color: "#A0B0A7",
    fontSize: 11,
    fontWeight: "600",
  },
});