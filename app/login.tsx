// app/login.tsx
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../lib/store';
import {
  clearSession,
  initialsOf,
  loadSession,
  saveSession,
} from '../lib/session';
import type { AgroUser, UserRole } from '../lib/types';

/* =========================================================
   API
========================================================= */
const LOGIN_URL = 'https://communitybuzzspace.com/agrologin.php';

const { width: SCREEN_W } = Dimensions.get('window');
const HERO_HEIGHT = Math.round(SCREEN_W * 0.62);

/* =========================================================
   PRODUCTION ERROR CODES
   Keep the codes stable — the app UI/logs can match on these.
========================================================= */
type ErrorCode =
  | 'AUTH_001' // invalid phone format
  | 'AUTH_002' // password too short
  | 'AUTH_003' // invalid credentials (server)
  | 'NET_001'  // network unreachable
  | 'SRV_001'  // malformed / unexpected server response
  | 'SRV_002'  // account suspended / blocked
  | 'UNK_999'; // unknown

type AppError = { code: ErrorCode; message: string };

const ERROR_LABEL: Record<ErrorCode, string> = {
  AUTH_001: 'Invalid phone',
  AUTH_002: 'Weak password',
  AUTH_003: 'Sign-in failed',
  NET_001: 'Network error',
  SRV_001: 'Server error',
  SRV_002: 'Account blocked',
  UNK_999: 'Error',
};

function makeError(code: ErrorCode, message: string): AppError {
  return { code, message };
}

/* =========================================================
   HERO CROPS (fresh food background)
   Tomato • Cassava leaves • Maize
========================================================= */
const HERO_CROPS = [
  {
    key: 'tomato',
    label: 'Red Tomatoes',
    uri: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=900&q=80&auto=format&fit=crop',
  },
  {
    key: 'cassava',
    label: 'Cassava Leaves',
    uri: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=900&q=80&auto=format&fit=crop',
  },
  {
    key: 'maize',
    label: 'Fresh Maize',
    uri: 'https://images.unsplash.com/photo-1551754655-cd27e38d2076?w=900&q=80&auto=format&fit=crop',
  },
];

/* =========================================================
   RAW USER (what PHP returns — snake_case)
========================================================= */
type RawUser = {
  id: string;
  phone: string;
  email: string | null;
  first_name: string;
  last_name: string | null;
  profile_photo: string | null;
  role: UserRole;
  business_name: string | null;
  farm_name: string | null;
  farm_description: string | null;
  alternative_phone: string | null;
  country: string;
  region: string | null;
  district: string | null;
  county: string | null;
  subcounty: string | null;
  parish: string | null;
  village: string | null;
  address: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  gender: string | null;
  date_of_birth: string | null;
  is_verified: number | string;
  verification_status: 'pending' | 'verified' | 'rejected';
  status: 'active' | 'suspended' | 'blocked';
  phone_verified: number | string;
  email_verified: number | string;
  last_login_at?: string | null;
  created_at: string;
};

function mapUser(raw: RawUser): AgroUser {
  return {
    id: raw.id,
    phone: raw.phone,
    email: raw.email ?? null,
    firstName: raw.first_name,
    lastName: raw.last_name ?? null,
    profilePhoto: raw.profile_photo ?? null,
    role: raw.role,
    businessName: raw.business_name ?? null,
    farmName: raw.farm_name ?? null,
    farmDescription: raw.farm_description ?? null,
    alternativePhone: raw.alternative_phone ?? null,
    country: raw.country ?? 'Uganda',
    region: raw.region ?? null,
    district: raw.district ?? null,
    county: raw.county ?? null,
    subcounty: raw.subcounty ?? null,
    parish: raw.parish ?? null,
    village: raw.village ?? null,
    address: raw.address ?? null,
    latitude: raw.latitude != null ? Number(raw.latitude) : null,
    longitude: raw.longitude != null ? Number(raw.longitude) : null,
    gender: raw.gender ?? null,
    dateOfBirth: raw.date_of_birth ?? null,
    isVerified: Boolean(Number(raw.is_verified)),
    verificationStatus: raw.verification_status,
    status: raw.status,
    phoneVerified: Boolean(Number(raw.phone_verified)),
    emailVerified: Boolean(Number(raw.email_verified)),
    lastLoginAt: raw.last_login_at ?? null,
    createdAt: raw.created_at,
  };
}

/* =========================================================
   ANIMATED HERO — crossfading crop images
   No colour veil on the image — only a subtle dark fade at
   the very bottom so the wordmark stays legible on any photo.
========================================================= */
function HeroCrops() {
  const [index, setIndex] = useState(0);

  const fade = useRef(new Animated.Value(1)).current;
  const drift = useRef(new Animated.Value(0)).current;

  /* Crossfade between crop images every ~3.6s */
  useEffect(() => {
    const id = setInterval(() => {
      Animated.timing(fade, {
        toValue: 0,
        duration: 500,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        setIndex((i) => (i + 1) % HERO_CROPS.length);
        Animated.timing(fade, {
          toValue: 1,
          duration: 600,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }).start();
      });
    }, 3600);
    return () => clearInterval(id);
  }, [fade]);

  /* Slow Ken-Burns drift on the image */
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 6500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 6500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [drift]);

  const crop = HERO_CROPS[index];

  const scale = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [1.04, 1.12],
  });
  const translateY = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -8],
  });

  return (
    <View style={styles.hero}>
      {/* Clean crop image — no tint, no green veil */}
      <Animated.Image
        source={{ uri: crop.uri }}
        style={[
          StyleSheet.absoluteFill,
          { opacity: fade, transform: [{ scale }, { translateY }] },
        ]}
        resizeMode="cover"
      />

      {/* Subtle dark fade only at the bottom for text legibility.
          Not green — this is the standard hero pattern. */}
      <LinearGradient
        colors={[
          'rgba(0,0,0,0)',
          'rgba(0,0,0,0)',
          'rgba(0,0,0,0.25)',
          'rgba(0,0,0,0.55)',
        ]}
        locations={[0, 0.5, 0.78, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Brand block */}
      <View style={styles.heroContent} pointerEvents="none">
        <View style={styles.heroLogoRow}>
          <View style={styles.heroLogo}>
            <Ionicons name="leaf" size={26} color="#0B7A43" />
          </View>
          <Text style={styles.heroBrand}>AgroLink</Text>
        </View>

        <Text style={styles.heroTag}>Fresh from the farm, straight to you</Text>

        {/* Crop dots */}
        <View style={styles.heroDots}>
          {HERO_CROPS.map((c, i) => (
            <View
              key={c.key}
              style={[styles.heroDot, i === index && styles.heroDotActive]}
            />
          ))}
        </View>

        <Text style={styles.heroCropLabel}>{crop.label}</Text>
      </View>
    </View>
  );
}

/* =========================================================
   LOGIN PROGRESS OVERLAY
   Production-style full-screen loader with:
     • rotating brand spinner
     • "Logging you in / Please wait" copy
     • animated progress bar (indeterminate → fills to ~92%)
   The bar is intentionally capped at 92% so it never sits at
   100% while the request is still in flight — a classic,
   trustworthy production pattern.
========================================================= */
function LoginProgressOverlay({ visible }: { visible: boolean }) {
  const progress = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      progress.setValue(0);
      rotate.setValue(0);
      pulse.setValue(0);
      return;
    }

    // Progress bar eases up towards 92% across ~3.2s
    Animated.timing(progress, {
      toValue: 0.92,
      duration: 3200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // width interpolation is not native-drivable
    }).start();

    // Spinner rotation loop
    const spinLoop = Animated.loop(
      Animated.timing(rotate, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    spinLoop.start();

    // Subtle glow pulse on the brand badge
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    pulseLoop.start();

    return () => {
      spinLoop.stop();
      pulseLoop.stop();
    };
  }, [visible, progress, rotate, pulse]);

  const widthInterp = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['4%', '100%'],
  });
  const rot = rotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const glowScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.12],
  });
  const glowOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.25, 0.55],
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <View style={styles.overlayRoot}>
        <View style={styles.overlayCard}>
          {/* Brand badge + rotating spinner */}
          <View style={styles.overlayBadgeWrap}>
            <Animated.View
              style={[
                styles.overlayGlow,
                {
                  opacity: glowOpacity,
                  transform: [{ scale: glowScale }],
                },
              ]}
              pointerEvents="none"
            />
            <View style={styles.overlayBadge}>
              <Animated.View style={{ transform: [{ rotate: rot }] }}>
                <Ionicons name="sync" size={28} color="#FFFFFF" />
              </Animated.View>
            </View>
          </View>

          <Text style={styles.overlayTitle}>Logging you in</Text>
          <Text style={styles.overlaySub}>
            Please wait while we verify your account…
          </Text>

          {/* Progress track */}
          <View style={styles.progressTrack}>
            <Animated.View
              style={[styles.progressFill, { width: widthInterp }]}
            />
          </View>

          <View style={styles.overlayFootRow}>
            <View style={styles.overlayFootDot} />
            <Text style={styles.overlayFootText}>
              Securing session • AgroLink
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* =========================================================
   SCREEN
========================================================= */
export default function LoginScreen() {
  const { setUser } = useAuth();

  const [bootLoading, setBootLoading] = useState(true);
  const [savedUser, setSavedUser] = useState<AgroUser | null>(null);
  const [useAnother, setUseAnother] = useState(false);

  // form
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(false);

  const scrollRef = useRef<ScrollView>(null);

  /* Content entrance */
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (bootLoading) return;
    Animated.timing(enter, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [bootLoading, enter]);

  const enterStyle = {
    opacity: enter,
    transform: [
      {
        translateY: enter.interpolate({
          inputRange: [0, 1],
          outputRange: [18, 0],
        }),
      },
    ],
  };

  /* Load saved session on mount.
     This is the key piece: the saved user (profile + phone) is
     persisted independently of the active session, so logging
     out never wipes their details. Only "Forget this account"
     clears them. */
  useEffect(() => {
    (async () => {
      const u = await loadSession();
      setSavedUser(u);
      setBootLoading(false);
    })();
  }, []);

  /* Keep the active input visible when the keyboard opens */
  const scrollToForm = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  };

  /* ---------- core login call ---------- */
  const doLogin = async (loginPhone: string, loginPassword: string) => {
    setError(null);

    const cleanedPhone = loginPhone.trim().replace(/\s+/g, '');

    if (cleanedPhone.length < 9) {
      setError(makeError('AUTH_001', 'Enter a valid phone number.'));
      return;
    }
    if (loginPassword.length < 6) {
      setError(makeError('AUTH_002', 'Password must be at least 6 characters.'));
      return;
    }

    setLoading(true);

    try {
      // form-encoded POST → matches $_POST on the PHP side
      const body = new URLSearchParams({
        phone: cleanedPhone,
        password: loginPassword,
      }).toString();

      const res = await fetch(LOGIN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
      });

      const text = await res.text();
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        setLoading(false);
        setError(
          makeError('SRV_001', 'Unexpected server response. Please try again.'),
        );
        return;
      }

      if (!json?.success || !json?.user) {
        setLoading(false);
        const msg: string = json?.message ?? 'Invalid phone number or password.';
        const lowered = msg.toLowerCase();

        if (lowered.includes('suspend') || lowered.includes('block')) {
          setError(makeError('SRV_002', msg));
        } else {
          setError(makeError('AUTH_003', msg));
        }
        return;
      }

      const user = mapUser(json.user as RawUser);

      // Guard: refuse suspended / blocked accounts if the API returns a user
      if (user.status && user.status !== 'active') {
        setLoading(false);
        setError(
          makeError(
            'SRV_002',
            'This account is not active. Please contact support.',
          ),
        );
        return;
      }

      // Persist so the next launch (or logout) still offers quick sign-in
      await saveSession(user);
      setUser(user);

      // Small pause so the progress overlay completes its visual arc,
      // then hand off to the home screen. Keeps the transition smooth.
      setTimeout(() => {
        router.replace('/home');
      }, 320);
    } catch (err: any) {
      setLoading(false);
      setError(
        makeError(
          'NET_001',
          err?.message ?? 'Network error. Check your connection and try again.',
        ),
      );
    }
  };

  const handleContinueAsSaved = () => {
    if (!savedUser) return;
    doLogin(savedUser.phone, password);
  };

  const handleFreshLogin = () => doLogin(phone, password);

  /* Switch to fresh-login form WITHOUT wiping the saved account.
     The saved account stays so the user can come back to it. */
  const handleUseAnother = () => {
    setUseAnother(true);
    setPassword('');
    setPhone('');
    setError(null);
  };

  const handleBackToSaved = () => {
    setUseAnother(false);
    setPassword('');
    setPhone('');
    setError(null);
  };

  /* Explicit "forget this account" — the only path that clears storage */
  const handleForgetAccount = async () => {
    await clearSession();
    setSavedUser(null);
    setUseAnother(true);
    setPassword('');
    setPhone('');
    setError(null);
  };

  const handleForgotPassword = () => {
    // Route to the password reset screen at app/profile/password.tsx
    router.push('/profile/password');
  };

  /* =========================================================
     RENDER
  ========================================================= */
  const showSavedView = !bootLoading && !!savedUser && !useAnother;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ============ ANIMATED CROP HERO ============ */}
        <HeroCrops />

        {/* Floating back button over the hero */}
        <TouchableOpacity
          style={styles.back}
          onPress={() => router.back()}
          activeOpacity={0.85}
        >
          <Ionicons name="arrow-back" size={22} color="#0B7A43" />
        </TouchableOpacity>

        <View style={styles.body}>
          {/* LOADING (boot) */}
          {bootLoading ? (
            <View style={styles.bootWrap}>
              <ActivityIndicator color="#0B7A43" />
              <Text style={styles.bootText}>Loading your session…</Text>
            </View>
          ) : showSavedView && savedUser ? (
            /* ============================================
               SAVED ACCOUNT VIEW
               → profile + phone shown, only password asked
            ============================================ */
            <Animated.View style={enterStyle}>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>
                Sign in to continue as {savedUser.firstName}.
              </Text>

              <View style={styles.savedCard}>
                {savedUser.profilePhoto ? (
                  <Image
                    source={{ uri: savedUser.profilePhoto }}
                    style={styles.savedAvatar}
                  />
                ) : (
                  <View style={styles.savedAvatarFallback}>
                    <Text style={styles.savedAvatarText}>
                      {initialsOf(savedUser)}
                    </Text>
                  </View>
                )}

                <View style={styles.savedInfo}>
                  <Text style={styles.savedName} numberOfLines={1}>
                    {savedUser.firstName} {savedUser.lastName ?? ''}
                  </Text>
                  <Text style={styles.savedPhone} numberOfLines={1}>
                    {savedUser.phone}
                  </Text>
                  <View style={styles.savedRoleRow}>
                    <View style={styles.savedRoleDot} />
                    <Text style={styles.savedRoleText}>
                      {savedUser.role === 'farmer' ? 'Farmer' : 'Buyer'}
                      {savedUser.district ? ` • ${savedUser.district}` : ''}
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.label}>Password</Text>
              <View style={styles.inputContainer}>
                <Ionicons
                  name="lock-closed-outline"
                  size={19}
                  color="#6D8175"
                />
                <TextInput
                  style={styles.input}
                  placeholder="Enter your password"
                  placeholderTextColor="#9AA9A0"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  returnKeyType="go"
                  onSubmitEditing={handleContinueAsSaved}
                  onFocus={scrollToForm}
                  editable={!loading}
                />
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)}>
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#6D8175"
                  />
                </TouchableOpacity>
              </View>

              {error ? (
                <View style={styles.errorRow}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={15}
                    color="#D45454"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.errorText}>{error.message}</Text>
                    <Text style={styles.errorCode}>{error.code}</Text>
                  </View>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.forgotInline}
                onPress={handleForgotPassword}
                disabled={loading}
              >
                <Text style={styles.forgotText}>Forgot password?</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.disabled]}
                onPress={handleContinueAsSaved}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryBtnText}>Continue</Text>
                    <Ionicons name="arrow-forward" size={19} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.switchRow}
                onPress={handleUseAnother}
                disabled={loading}
              >
                <Ionicons name="swap-horizontal" size={16} color="#0B7A43" />
                <Text style={styles.switchText}>Use another account</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.forgetRow}
                onPress={handleForgetAccount}
                disabled={loading}
              >
                <Text style={styles.forgetText}>Forget this account</Text>
              </TouchableOpacity>
            </Animated.View>
          ) : (
            /* ============================================
               FRESH LOGIN FORM (standard original)
            ============================================ */
            <Animated.View style={enterStyle}>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>
                Sign in with your phone number to continue.
              </Text>

              <Text style={styles.label}>Phone Number</Text>
              <View style={styles.inputContainer}>
                <Ionicons name="call-outline" size={19} color="#6D8175" />
                <TextInput
                  style={styles.input}
                  placeholder="0770 000 000"
                  placeholderTextColor="#9AA9A0"
                  keyboardType="phone-pad"
                  autoCapitalize="none"
                  value={phone}
                  onChangeText={setPhone}
                  onFocus={scrollToForm}
                  editable={!loading}
                />
              </View>

              <Text style={styles.label}>Password</Text>
              <View style={styles.inputContainer}>
                <Ionicons
                  name="lock-closed-outline"
                  size={19}
                  color="#6D8175"
                />
                <TextInput
                  style={styles.input}
                  placeholder="Enter your password"
                  placeholderTextColor="#9AA9A0"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  returnKeyType="go"
                  onSubmitEditing={handleFreshLogin}
                  onFocus={scrollToForm}
                  editable={!loading}
                />
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)}>
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#6D8175"
                  />
                </TouchableOpacity>
              </View>

              {error ? (
                <View style={styles.errorRow}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={15}
                    color="#D45454"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.errorText}>{error.message}</Text>
                    <Text style={styles.errorCode}>
                      {ERROR_LABEL[error.code]} • {error.code}
                    </Text>
                  </View>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.forgotInline}
                onPress={handleForgotPassword}
                disabled={loading}
              >
                <Text style={styles.forgotText}>Forgot password?</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.disabled]}
                onPress={handleFreshLogin}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryBtnText}>Login</Text>
                    <Ionicons name="arrow-forward" size={19} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>

              {savedUser ? (
                <TouchableOpacity
                  style={styles.switchRow}
                  onPress={handleBackToSaved}
                  disabled={loading}
                >
                  <Ionicons
                    name="arrow-undo-outline"
                    size={16}
                    color="#0B7A43"
                  />
                  <Text style={styles.switchText}>
                    Back to {savedUser.firstName}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <View style={styles.registerRow}>
                <Text style={styles.registerText}>Don't have an account?</Text>
                <TouchableOpacity onPress={() => router.push('/createuser')}>
                  <Text style={styles.registerLink}> Register</Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}
        </View>
      </ScrollView>

      {/* ============ PRODUCTION LOGIN PROGRESS OVERLAY ============ */}
      <LoginProgressOverlay visible={loading} />
    </KeyboardAvoidingView>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FBF9' },
  scroll: { flexGrow: 1, paddingBottom: 35 },

  /* ============ HERO ============ */
  hero: {
    width: '100%',
    height: HERO_HEIGHT,
    backgroundColor: '#0B7A43',
    overflow: 'hidden',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 22,
    paddingHorizontal: 24,
  },
  heroLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroLogo: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  heroBrand: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  heroTag: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 8,
    letterSpacing: 0.2,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  heroDots: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
  },
  heroDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  heroDotActive: {
    width: 20,
    backgroundColor: '#FFFFFF',
  },
  heroCropLabel: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 10,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },

  /* floating back button */
  back: {
    position: 'absolute',
    top: 55,
    left: 20,
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },

  /* ============ BODY ============ */
  body: {
    paddingHorizontal: 24,
    marginTop: -22, // overlaps the hero slightly for a card-lift feel
    backgroundColor: '#F8FBF9',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 26,
  },

  bootWrap: { alignItems: 'center', marginTop: 40, gap: 12 },
  bootText: { color: '#728077', fontSize: 13 },

  title: {
    color: '#102A1C',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: '#728077',
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 8,
    maxWidth: 340,
  },

  /* saved account card */
  savedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    borderRadius: 18,
    padding: 16,
    marginTop: 22,
    shadowColor: '#0B7A43',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  savedAvatar: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: '#EAF6EE',
  },
  savedAvatarFallback: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: '#0B7A43',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedAvatarText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  savedInfo: { flex: 1 },
  savedName: {
    color: '#102A1C',
    fontSize: 16,
    fontWeight: '800',
  },
  savedPhone: {
    color: '#728077',
    fontSize: 13,
    marginTop: 2,
  },
  savedRoleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  savedRoleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0B7A43',
  },
  savedRoleText: {
    color: '#0B7A43',
    fontSize: 12,
    fontWeight: '700',
  },

  /* form */
  label: {
    color: '#263D31',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 9,
    marginTop: 22,
  },
  inputContainer: {
    height: 56,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 11,
  },
  input: { flex: 1, color: '#163225', fontSize: 15 },

  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 14,
    padding: 12,
    backgroundColor: '#FBEDED',
    borderWidth: 1,
    borderColor: '#F4D4D4',
    borderRadius: 12,
  },
  errorText: { color: '#D45454', fontSize: 13, fontWeight: '600' },
  errorCode: {
    color: '#B58080',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 3,
    letterSpacing: 0.6,
  },

  forgotInline: { alignSelf: 'flex-end', marginTop: 13, paddingVertical: 4 },
  forgotText: { color: '#0B7A43', fontSize: 13, fontWeight: '700' },

  primaryBtn: {
    height: 57,
    borderRadius: 16,
    backgroundColor: '#0B7A43',
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#0B7A43',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  disabled: { opacity: 0.6 },

  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    paddingVertical: 8,
  },
  switchText: { color: '#0B7A43', fontSize: 14, fontWeight: '700' },

  forgetRow: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 2,
  },
  forgetText: {
    color: '#9AA9A0',
    fontSize: 12.5,
    fontWeight: '600',
  },

  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 26,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: '#EAF0EC',
  },
  registerText: { color: '#77847C', fontSize: 14 },
  registerLink: { color: '#0B7A43', fontSize: 14, fontWeight: '800' },

  /* ============ LOGIN PROGRESS OVERLAY ============ */
  overlayRoot: {
    flex: 1,
    backgroundColor: 'rgba(6, 30, 18, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  overlayCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 26,
    paddingTop: 32,
    paddingBottom: 26,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  overlayBadgeWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  overlayGlow: {
    position: 'absolute',
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: '#0B7A43',
  },
  overlayBadge: {
    width: 66,
    height: 66,
    borderRadius: 22,
    backgroundColor: '#0B7A43',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B7A43',
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  overlayTitle: {
    color: '#102A1C',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  overlaySub: {
    color: '#728077',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    maxWidth: 260,
  },

  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EAF0EC',
    marginTop: 22,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#0B7A43',
  },

  overlayFootRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
  },
  overlayFootDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0B7A43',
  },
  overlayFootText: {
    color: '#9AA9A0',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
});