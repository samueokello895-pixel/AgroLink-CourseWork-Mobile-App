// app/profile/password.tsx — Reset password
// • Step 1: verify phone (scan animation with the user's profile photo)
// • Step 2: new password fields appear after verification
// • Custom styled success card (no native alerts for success states)
// • Fixed bottom button, safe-area padded
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/store';
import { GreenHeader, BRAND_GREEN } from '../../components/GreenHeader';

/* ---------- API ---------- */
const RESET_API = 'https://communitybuzzspace.com/agroresetpassword.php';

/* ---------- password strength ---------- */
type Strength = { score: 0 | 1 | 2 | 3 | 4; label: string; color: string };
function scorePassword(pw: string): Strength {
  let s = 0;
  if (pw.length >= 6) s++;
  if (pw.length >= 10) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  const score = Math.min(4, s) as Strength['score'];
  const map: Record<number, { label: string; color: string }> = {
    0: { label: 'Too short', color: '#D45454' },
    1: { label: 'Weak',      color: '#D45454' },
    2: { label: 'Fair',      color: '#D78A22' },
    3: { label: 'Good',      color: BRAND_GREEN },
    4: { label: 'Strong',    color: BRAND_GREEN },
  };
  return { score, ...map[score] };
}

/* =========================================================
   MAIN
========================================================= */
export default function ResetPasswordScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [step, setStep]               = useState<'verify' | 'reset'>('verify');
  const [phone, setPhone]             = useState(user?.phone ?? '');
  const [verifying, setVerifying]     = useState(false);
  const [verified, setVerified]       = useState(false);
  const [profile, setProfile]         = useState<{
    firstName: string;
    lastName: string;
    maskedPhone: string;
    photo: string | null;
  } | null>(null);

  const [next, setNext]               = useState('');
  const [confirm, setConfirm]         = useState('');
  const [showNext, setShowNext]       = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving]           = useState(false);

  /* success card */
  const [successVisible, setSuccessVisible] = useState(false);
  const [successTitle, setSuccessTitle]     = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [successAction, setSuccessAction]   = useState<'continue' | 'done'>('continue');

  const strength = useMemo(() => scorePassword(next), [next]);
  const matchOk  = confirm.length > 0 && next === confirm;
  const matchBad = confirm.length > 0 && next !== confirm;

  /* ---------- scan animation ---------- */
  const spin  = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!verifying) return;
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1, duration: 1400,
        easing: Easing.linear, useNativeDriver: true,
      })
    );
    const p = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start(); p.start();
    return () => { loop.stop(); p.stop(); spin.setValue(0); pulse.setValue(0); };
  }, [verifying, spin, pulse]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const scale  = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });

  /* ---------- verify phone ---------- */
  const onVerify = useCallback(async () => {
    const p = phone.trim();
    if (!p) {
      Alert.alert('Phone required', 'Enter the phone number you signed up with.');
      return;
    }
    if (p.replace(/\D/g, '').length < 9) {
      Alert.alert('Invalid phone', 'Please enter a valid phone number.');
      return;
    }

    setVerifying(true);
    setVerified(false);
    setProfile(null);

    try {
      const res = await fetch(RESET_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'verify_phone', phone: p }),
      });
      const json = await res.json();

      if (!json?.success) {
        setVerifying(false);
        Alert.alert('Verification failed', json?.message ?? 'Please try again.');
        return;
      }

      const u = json?.user ?? {};
      const summary = {
        firstName: u.first_name ?? '',
        lastName:  u.last_name  ?? '',
        maskedPhone: u.masked_phone ?? '',
        photo: u.profile_photo ?? null,
      };
      setProfile(summary);

      /* hold briefly so the ring settles before we show the card */
      setTimeout(() => {
        setVerified(true);
        setVerifying(false);

        setSuccessTitle('Verified successfully');
        setSuccessMessage(
          `We found your account${summary.firstName ? `, ${summary.firstName}` : ''}. ` +
          `Now choose a new password.`
        );
        setSuccessAction('continue');
        setSuccessVisible(true);
      }, 700);
    } catch (e: any) {
      setVerifying(false);
      Alert.alert('Network error', e?.message ?? 'Please try again.');
    }
  }, [phone]);

  /* ---------- submit new password ---------- */
  const onSubmit = useCallback(async () => {
    if (next.length < 6) {
      Alert.alert('Weak password', 'New password must be at least 6 characters.');
      return;
    }
    if (next !== confirm) {
      Alert.alert('Passwords do not match', 'Confirm the new password again.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(RESET_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          phone: phone.trim(),
          new_password: next,
        }),
      });
      const json = await res.json();

      if (!json?.success) {
        Alert.alert('Could not reset', json?.message ?? 'Please try again.');
        return;
      }

      setNext(''); setConfirm('');

      setSuccessTitle('Password updated');
      setSuccessMessage(json?.message ?? 'You can now sign in with your new password.');
      setSuccessAction('done');
      setSuccessVisible(true);
    } catch (e: any) {
      Alert.alert('Network error', e?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  }, [next, confirm, phone]);

  /* ---------- close success card ---------- */
  const dismissSuccess = () => {
    setSuccessVisible(false);
    if (successAction === 'continue') {
      setStep('reset');
    } else {
      if (user) router.back();
      else router.replace('/login' as any);
    }
  };

  /* ---------- primary button ---------- */
  const onPressPrimary = step === 'verify' ? onVerify : onSubmit;
  const primaryDisabled =
    (step === 'verify' && verifying) ||
    (step === 'reset' && saving);
  const primaryLabel = step === 'verify' ? 'Verify phone number' : 'Reset password';

  /* ---------- render ---------- */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader title="Reset password" />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 12) + 120,
          }}
        >
          {/* INTRO */}
          <View style={styles.intro}>
            <View style={styles.introIcon}>
              <Ionicons name="key-outline" size={22} color={BRAND_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.introTitle}>Reset your password</Text>
              <Text style={styles.introText}>
                {step === 'verify'
                  ? 'Confirm your registered phone number to continue.'
                  : 'Great — now choose a new password for your account.'}
              </Text>
            </View>
          </View>

          {/* PHONE INPUT */}
          <Text style={styles.sectionTitle}>Registered phone</Text>
          <View style={styles.block}>
            <View style={styles.fieldRow}>
              <Ionicons name="call-outline" size={18} color="#8C9A93" />
              <TextInput
                style={[styles.input, step === 'reset' && { color: '#8C9A93' }]}
                value={phone}
                onChangeText={setPhone}
                editable={step === 'verify' && !verifying}
                placeholder="e.g. +256 700 000 000"
                placeholderTextColor="#A0B0A7"
                keyboardType="phone-pad"
                autoCapitalize="none"
              />
              {verified ? (
                <Ionicons name="checkmark-circle" size={20} color={BRAND_GREEN} />
              ) : null}
            </View>
          </View>

          {/* SCAN — step 1 */}
          {step === 'verify' ? (
            <View style={styles.scanWrap}>
              <Animated.View style={[styles.scanOuter, { transform: [{ scale }] }]}>
                {verifying ? (
                  <Animated.View
                    style={[styles.scanRing, { transform: [{ rotate }] }]}
                  />
                ) : (
                  <View style={[styles.scanRing, styles.scanRingIdle]} />
                )}

                {/* Avatar or icon in the middle */}
                {profile?.photo ? (
                  <Image
                    source={{ uri: profile.photo }}
                    style={styles.scanAvatar}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    transition={150}
                  />
                ) : (
                  <View style={styles.scanCenter}>
                    <Ionicons
                      name={verifying ? 'scan-outline' : 'phone-portrait-outline'}
                      size={34}
                      color={BRAND_GREEN}
                    />
                  </View>
                )}
              </Animated.View>

              <Text style={styles.scanLabel}>
                {verifying
                  ? 'Verifying your phone number…'
                  : profile
                  ? `Ready, ${profile.firstName || 'user'}`
                  : 'Ready to verify'}
              </Text>
              <Text style={styles.scanHint}>
                {verifying
                  ? 'Please wait a moment'
                  : profile?.maskedPhone
                  ? `We'll match: ${profile.maskedPhone}`
                  : 'Tap the button below to confirm your phone'}
              </Text>
            </View>
          ) : (
            /* VERIFIED BANNER — step 2 */
            <View style={styles.verifiedBanner}>
              {profile?.photo ? (
                <Image
                  source={{ uri: profile.photo }}
                  style={styles.verifiedAvatar}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={150}
                />
              ) : (
                <View style={styles.verifiedAvatarFallback}>
                  <Text style={styles.verifiedAvatarInitial}>
                    {(profile?.firstName?.[0] ?? '').toUpperCase() || 'U'}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <View style={styles.verifiedTitleRow}>
                  <Ionicons name="checkmark-circle" size={14} color={BRAND_GREEN} />
                  <Text style={styles.verifiedTitle}>
                    Verified{profile?.firstName ? `, ${profile.firstName}` : ''}
                  </Text>
                </View>
                <Text style={styles.verifiedSub} numberOfLines={1}>
                  {profile?.maskedPhone || phone}
                </Text>
              </View>
            </View>
          )}

          {/* NEW PASSWORD — step 2 */}
          {step === 'reset' ? (
            <>
              <Text style={styles.sectionTitle}>New password</Text>
              <View style={styles.block}>
                <View style={styles.fieldRow}>
                  <Ionicons name="lock-closed-outline" size={18} color="#8C9A93" />
                  <TextInput
                    style={styles.input}
                    value={next}
                    onChangeText={setNext}
                    placeholder="At least 6 characters"
                    placeholderTextColor="#A0B0A7"
                    secureTextEntry={!showNext}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowNext((s) => !s)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons
                      name={showNext ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color="#8C9A93"
                    />
                  </TouchableOpacity>
                </View>

                {next.length > 0 ? (
                  <View style={styles.strengthWrap}>
                    <View style={styles.strengthBars}>
                      {[0, 1, 2, 3].map((i) => (
                        <View
                          key={i}
                          style={[
                            styles.strengthBar,
                            {
                              backgroundColor:
                                i < strength.score ? strength.color : '#EAF0EC',
                            },
                          ]}
                        />
                      ))}
                    </View>
                    <Text style={[styles.strengthLabel, { color: strength.color }]}>
                      {strength.label}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.sectionTitle}>Confirm password</Text>
              <View style={styles.block}>
                <View style={styles.fieldRow}>
                  <Ionicons name="shield-checkmark-outline" size={18} color="#8C9A93" />
                  <TextInput
                    style={styles.input}
                    value={confirm}
                    onChangeText={setConfirm}
                    placeholder="Re-enter the new password"
                    placeholderTextColor="#A0B0A7"
                    secureTextEntry={!showConfirm}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowConfirm((s) => !s)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons
                      name={showConfirm ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color="#8C9A93"
                    />
                  </TouchableOpacity>
                </View>

                {matchOk || matchBad ? (
                  <View style={styles.hintRow}>
                    <Ionicons
                      name={matchOk ? 'checkmark-circle' : 'close-circle'}
                      size={14}
                      color={matchOk ? BRAND_GREEN : '#D45454'}
                    />
                    <Text
                      style={[
                        styles.hintText,
                        { color: matchOk ? BRAND_GREEN : '#D45454' },
                      ]}
                    >
                      {matchOk ? 'Passwords match' : 'Passwords do not match'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </>
          ) : null}

          {/* TIPS */}
          <View style={styles.tips}>
            <Text style={styles.tipsTitle}>Password tips</Text>
            <Tip text="At least 8 characters" ok={next.length >= 8} />
            <Tip
              text="Mix uppercase and lowercase"
              ok={/[A-Z]/.test(next) && /[a-z]/.test(next)}
            />
            <Tip text="Include a number" ok={/\d/.test(next)} />
            <Tip text="Add a symbol for extra strength" ok={/[^A-Za-z0-9]/.test(next)} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* FIXED BOTTOM CTA */}
      <View style={[styles.cta, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity
          style={[styles.saveBtn, primaryDisabled && { opacity: 0.6 }]}
          onPress={onPressPrimary}
          disabled={primaryDisabled}
          activeOpacity={0.85}
        >
          {primaryDisabled ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons
                name={step === 'verify' ? 'shield-checkmark-outline' : 'key-outline'}
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.saveText}>{primaryLabel}</Text>
            </>
          )}
        </TouchableOpacity>

        {step === 'reset' ? (
          <TouchableOpacity
            style={styles.secondary}
            onPress={() => {
              setStep('verify');
              setVerified(false);
              setProfile(null);
              setNext('');
              setConfirm('');
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryText}>Use a different phone</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.secondary}
            onPress={() => {
              if (user) router.back();
              else router.replace('/login' as any);
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryText}>Back to sign in</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* SUCCESS CARD MODAL */}
      <Modal
        visible={successVisible}
        transparent
        animationType="fade"
        onRequestClose={dismissSuccess}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={dismissSuccess} />
          <View style={[styles.modalCard, { marginBottom: insets.bottom + 24 }]}>
            <View style={styles.modalCheckWrap}>
              <View style={styles.modalCheckRing}>
                <Ionicons name="checkmark" size={40} color="#FFFFFF" />
              </View>
            </View>

            <Text style={styles.modalTitle}>{successTitle}</Text>
            <Text style={styles.modalMessage}>{successMessage}</Text>

            {successAction === 'continue' && profile?.photo ? (
              <View style={styles.modalUserRow}>
                <Image
                  source={{ uri: profile.photo }}
                  style={styles.modalUserAvatar}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalUserName} numberOfLines={1}>
                    {profile.firstName} {profile.lastName}
                  </Text>
                  <Text style={styles.modalUserPhone} numberOfLines={1}>
                    {profile.maskedPhone}
                  </Text>
                </View>
              </View>
            ) : null}

            <TouchableOpacity
              style={styles.modalBtn}
              onPress={dismissSuccess}
              activeOpacity={0.9}
            >
              <Text style={styles.modalBtnText}>
                {successAction === 'continue' ? 'Continue' : 'Back to sign in'}
              </Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* =========================================================
   SUB-COMPONENTS
========================================================= */
function Tip({ text, ok }: { text: string; ok: boolean }) {
  const icon = ok ? 'checkmark-circle' : 'ellipse-outline';
  const color = ok ? BRAND_GREEN : '#C7D2CB';
  return (
    <View style={styles.tipRow}>
      <Ionicons name={icon as any} size={14} color={color} />
      <Text style={styles.tipText}>{text}</Text>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  /* Intro */
  intro: {
    flexDirection: 'row', gap: 12,
    backgroundColor: '#EAF6EE',
    borderBottomWidth: 1, borderBottomColor: '#CFE7D6',
    paddingHorizontal: 20, paddingVertical: 16,
  },
  introIcon: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  introTitle: { color: '#102A1C', fontSize: 15, fontWeight: '800' },
  introText: { color: '#4B6156', fontSize: 12.5, lineHeight: 18, marginTop: 3 },

  /* Section label */
  sectionTitle: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    letterSpacing: 0.8, textTransform: 'uppercase',
    paddingHorizontal: 20, marginTop: 22, marginBottom: 8,
  },

  /* Blocks */
  block: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E8EFEB',
    paddingHorizontal: 20,
  },
  fieldRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    minHeight: 56,
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    color: '#1A3326',
    fontWeight: '600',
    paddingVertical: 14,
    padding: 0,
  },
  eyeBtn: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },

  /* Scan */
  scanWrap: {
    alignItems: 'center', justifyContent: 'center',
    paddingTop: 26, paddingBottom: 6, gap: 12,
  },
  scanOuter: {
    width: 148, height: 148, borderRadius: 74,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#EAF6EE',
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  scanRing: {
    position: 'absolute',
    width: 148, height: 148, borderRadius: 74,
    borderWidth: 4,
    borderColor: 'transparent',
    borderTopColor: BRAND_GREEN,
    borderRightColor: '#8FE3B4',
  },
  scanRingIdle: {
    borderTopColor: '#CFE7D6',
    borderRightColor: '#CFE7D6',
  },
  scanCenter: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  scanAvatar: {
    width: 96, height: 96, borderRadius: 48,
    borderWidth: 3, borderColor: '#FFFFFF',
    backgroundColor: '#EAF0EC',
  },
  scanLabel: { color: '#1A3326', fontSize: 14.5, fontWeight: '800' },
  scanHint: { color: '#7A8A81', fontSize: 12, fontWeight: '600' },

  /* Verified banner — step 2 */
  verifiedBanner: {
    flexDirection: 'row', gap: 12, alignItems: 'center',
    backgroundColor: '#EAF6EE',
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#CFE7D6',
    paddingHorizontal: 20, paddingVertical: 14,
    marginTop: 18,
  },
  verifiedAvatar: {
    width: 46, height: 46, borderRadius: 23,
    borderWidth: 2, borderColor: '#FFFFFF',
    backgroundColor: '#EAF0EC',
  },
  verifiedAvatarFallback: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
  },
  verifiedAvatarInitial: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  verifiedTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verifiedTitle: { color: '#102A1C', fontSize: 14, fontWeight: '800' },
  verifiedSub: { color: '#4B6156', fontSize: 12, marginTop: 2, fontWeight: '600' },

  /* Strength */
  strengthWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingBottom: 14,
  },
  strengthBars: { flexDirection: 'row', gap: 4, flex: 1 },
  strengthBar: { flex: 1, height: 5, borderRadius: 3 },
  strengthLabel: { fontSize: 11, fontWeight: '800', minWidth: 52, textAlign: 'right' },

  /* Hint */
  hintRow: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingBottom: 12,
  },
  hintText: { fontSize: 11.5, fontWeight: '700' },

  /* Tips */
  tips: {
    marginHorizontal: 20, marginTop: 22,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1, borderColor: '#E8EFEB',
    padding: 16, gap: 10,
  },
  tipsTitle: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    letterSpacing: 0.8, textTransform: 'uppercase',
    marginBottom: 2,
  },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipText: { fontSize: 13, color: '#4B6156', fontWeight: '600', flex: 1 },

  /* Fixed CTA */
  cta: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    paddingHorizontal: 20, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: '#E8EFEB',
    backgroundColor: '#FFFFFF',
  },
  saveBtn: {
    height: 54, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8,
  },
  saveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
  secondary: {
    alignSelf: 'center',
    marginTop: 8, paddingVertical: 8, paddingHorizontal: 16,
  },
  secondaryText: { color: BRAND_GREEN, fontSize: 13, fontWeight: '800' },

  /* Success card modal */
  modalRoot: {
    flex: 1,
    alignItems: 'center', justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6,30,18,0.55)',
  },
  modalCard: {
    width: '92%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 22, paddingTop: 26, paddingBottom: 22,
    alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  modalCheckWrap: { alignItems: 'center', justifyContent: 'center' },
  modalCheckRing: {
    width: 78, height: 78, borderRadius: 39,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: BRAND_GREEN, shadowOpacity: 0.35, shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  modalTitle: {
    marginTop: 18,
    color: '#102A1C', fontSize: 18, fontWeight: '800', letterSpacing: -0.2,
    textAlign: 'center',
  },
  modalMessage: {
    marginTop: 8,
    color: '#4B6156', fontSize: 13.5, lineHeight: 19, textAlign: 'center',
  },

  modalUserRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    alignSelf: 'stretch',
    marginTop: 16, padding: 12,
    backgroundColor: '#F4F9F5',
    borderWidth: 1, borderColor: '#E2EAE5',
    borderRadius: 14,
  },
  modalUserAvatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: '#EAF0EC',
  },
  modalUserName: { color: '#1A3326', fontSize: 13.5, fontWeight: '800' },
  modalUserPhone: { color: '#7A8A81', fontSize: 11.5, fontWeight: '600', marginTop: 2 },

  modalBtn: {
    marginTop: 20, alignSelf: 'stretch',
    height: 52, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8,
  },
  modalBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
});