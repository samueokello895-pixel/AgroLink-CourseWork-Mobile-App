// app/profile/verify.tsx — seller activation (farmer) / become a farmer (buyer)
// Pull-to-refresh re-checks status against /agropayments.php; server
// sends a throttled reminder push (≥12h) while the submission is pending.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Platform,
  RefreshControl,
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
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useAuth } from '../../lib/store';
import { GreenHeader, BRAND_GREEN } from '../../components/GreenHeader';

const API = 'https://communitybuzzspace.com/agropayments.php';

const MERCHANT_NAME  = 'Buzzspace Service Limited';
const MERCHANT_CODE  = '841443';
const SELLER_FEE_UGX = 100000;

const AGROPOST_WA    = '256777638095';
const AGROPOST_PHONE = '+256771963183';
const AGROPOST_EMAIL = 'farmer@communitybuzzspace.com';

const MAX_UPLOAD_EDGE = 1200;
const UPLOAD_QUALITY  = 0.7;
const PICKER_QUALITY  = 0.5;

type ServerErrorCode =
  | 'ERR_PAY_001' | 'ERR_PAY_002' | 'ERR_PAY_003'
  | 'ERR_PAY_004' | 'ERR_PAY_005' | 'ERR_PAY_006'
  | 'ERR_PAY_007' | 'ERR_PAY_008' | 'ERR_PAY_009'
  | 'ERR_PAY_010' | 'ERR_PAY_011' | 'ERR_PAY_012'
  | 'ERR_PAY_013' | 'ERR_PAY_014' | 'ERR_PAY_015'
  | 'ERR_NET_001' | 'ERR_NET_002' | 'ERR_SRV_001';

const ERR_MESSAGES: Record<string, { title: string; body: string }> = {
  ERR_PAY_001: { title: 'Sign-in required',    body: 'We could not identify your account. Please sign out and sign in again.' },
  ERR_PAY_002: { title: 'Server unavailable',  body: 'AgroLink could not reach its database. Try again shortly.' },
  ERR_PAY_003: { title: 'Server misconfigured',body: 'A required table is missing. Please contact support.' },
  ERR_PAY_004: { title: 'Account not found',   body: 'We could not find your account. Please sign out and sign in again.' },
  ERR_PAY_005: { title: 'Farmer account required', body: 'Only farmer accounts can complete seller activation.' },
  ERR_PAY_006: { title: 'Account inactive',    body: 'Your account is not active. Contact support to reactivate it.' },
  ERR_PAY_007: { title: 'Unexpected request',  body: 'The server did not recognise this action. Please try again.' },
  ERR_PAY_008: { title: 'Missing reference',   body: 'Enter the transaction reference from your MTN confirmation SMS.' },
  ERR_PAY_009: { title: 'Already verified',    body: 'Your account is already verified — nothing more to submit.' },
  ERR_PAY_010: { title: 'Upload failed',       body: 'We could not receive the proof image. Please try again.' },
  ERR_PAY_011: { title: 'Image too large',     body: 'Proof image is too large. Try a smaller screenshot or lower quality.' },
  ERR_PAY_012: { title: 'Unsupported image',   body: 'Proof must be JPG, PNG or WEBP.' },
  ERR_PAY_013: { title: 'Storage error',       body: 'We could not save your proof on the server. Try again shortly.' },
  ERR_PAY_014: { title: 'Could not save',      body: 'Your submission could not be recorded. Please try again.' },
  ERR_PAY_015: { title: 'Server error',        body: 'Something went wrong on our side. Please try again.' },
  ERR_NET_001: { title: 'No connection',       body: 'Check your internet and try again.' },
  ERR_NET_002: { title: 'Request timed out',   body: 'The server took too long to respond.' },
  ERR_SRV_001: { title: 'Invalid response',    body: 'The server returned an unexpected payload.' },
};

function showError(json: any, fallbackCode: string = 'ERR_PAY_015', fallbackBody?: string) {
  const code = (json?.error_code ?? fallbackCode) as ServerErrorCode;
  const known = ERR_MESSAGES[code];
  if (known) { Alert.alert(known.title, known.body); return; }
  Alert.alert('Could not submit', json?.message ?? fallbackBody ?? 'Please try again.');
}

type PaymentStatus = 'none' | 'pending' | 'approved' | 'rejected';
type SubmitAction  = 'submit' | 'whatsapp';

type Payment = {
  id: string; user_id: string; amount: number; currency: string;
  provider: 'mtn'; merchant_name: string; merchant_code: string;
  transaction_ref: string | null; payer_phone: string | null;
  paid_at: string | null;
  proof_url: string | null;
  proof_thumbnail: string | null;
  status: PaymentStatus; notes: string | null;
  reviewed_at: string | null; created_at: string; updated_at: string;
};

type UserBlock = {
  id: string; first_name: string; last_name: string | null;
  role: 'farmer' | 'buyer';
  is_verified: boolean;
  verification_status: 'pending' | 'verified' | 'rejected';
};

export default function VerifyScreen() {
  const { user } = useAuth();
  const isFarmer = user?.role === 'farmer';
  if (!isFarmer) return <BecomeFarmerScreen />;
  return <SellerActivationScreen />;
}

function formatDay(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}
function formatTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/* =========================================================
   FARMER — seller activation
========================================================= */
function SellerActivationScreen() {
  const { user, updateUser } = useAuth() as any;
  const insets = useSafeAreaInsets();

  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payment, setPayment]       = useState<Payment | null>(null);
  const [ref, setRef]               = useState('');
  const [payerPhone, setPayerPhone] = useState(user?.phone ?? '');
  const [proofUri, setProofUri]     = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [preparing, setPreparing]   = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const applyUser = useCallback(
    (u?: UserBlock | null) => {
      if (!u || !updateUser) return;
      updateUser({
        isVerified: u.is_verified,
        verificationStatus: u.verification_status,
      });
    },
    [updateUser],
  );

  const load = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetch(
        `${API}?user_id=${encodeURIComponent(String(user.id))}`,
        { headers: { Accept: 'application/json' } },
      );
      const json = safeJson(await res.text());
      if (json?.success) {
        setPayment(json.payment ?? null);
        if (json.payment?.transaction_ref) setRef(json.payment.transaction_ref);
        if (json.payment?.payer_phone)     setPayerPhone(json.payment.payer_phone);
        if (json.payment?.proof_url)       setProofUri(json.payment.proof_url);
        applyUser(json.user as UserBlock);
      }
    } catch { /* silent */ }
    finally {
      setLoading(false);
      setLastCheckedAt(Date.now());
    }
  }, [user?.id, applyUser]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const status: PaymentStatus = user?.isVerified
    ? 'approved'
    : payment?.status ?? 'none';

  const pickProof = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed',
          'Allow photo access to attach your proof of payment.');
        return;
      }

      const mediaTypes: any =
        (ImagePicker as any).MediaType?.Images ??
        (ImagePicker as any).MediaTypeOptions?.Images ??
        'images';

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes, quality: PICKER_QUALITY, allowsEditing: false, exif: false,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      setPreparing(true);

      try {
        const srcW = asset.width ?? 0;
        const srcH = asset.height ?? 0;
        const longEdge = Math.max(srcW, srcH);

        const actions: ImageManipulator.Action[] = [];
        if (longEdge > MAX_UPLOAD_EDGE && srcW > 0 && srcH > 0) {
          const scale = MAX_UPLOAD_EDGE / longEdge;
          actions.push({
            resize: {
              width: Math.round(srcW * scale),
              height: Math.round(srcH * scale),
            },
          });
        }

        const prepared = await ImageManipulator.manipulateAsync(
          asset.uri, actions,
          { compress: UPLOAD_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
        );
        setProofUri(prepared.uri);
      } catch {
        setProofUri(asset.uri);
      } finally {
        setPreparing(false);
      }
    } catch {
      Alert.alert('Could not open gallery', 'Please try again.');
    }
  };

  const submitProof = async (
    action: SubmitAction = 'submit',
    silent = false,
  ): Promise<Payment | null> => {
    if (!user?.id) return null;
    if (!ref.trim()) {
      if (!silent) Alert.alert('Missing reference',
        'Enter the transaction reference from your MTN message.');
      return null;
    }

    setSubmitting(true);
    try {
      const isLocalFile = !!proofUri && proofUri.startsWith('file://');
      let res: Response;

      if (isLocalFile) {
        const form = new FormData();
        form.append('user_id', String(user.id));
        form.append('action', action);
        form.append('transaction_ref', ref.trim());
        if (payerPhone.trim()) form.append('payer_phone', payerPhone.trim());
        form.append('proof', {
          uri: proofUri, name: 'proof.jpg', type: 'image/jpeg',
        } as any);

        res = await fetch(API, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: form,
        });
      } else {
        const body: Record<string, any> = {
          user_id: String(user.id),
          action,
          transaction_ref: ref.trim(),
          payer_phone: payerPhone.trim() || null,
        };
        if (proofUri && /^https?:\/\//i.test(proofUri)) body.proof_url = proofUri;

        res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body),
        });
      }

      const json = safeJson(await res.text());
      if (!json) {
        if (!silent) showError(null, 'ERR_SRV_001');
        return null;
      }

      if (json.success) {
        const fresh = json.payment as Payment;
        setPayment(fresh);
        if (fresh?.proof_url) setProofUri(fresh.proof_url);
        applyUser(json.user as UserBlock);
        return fresh;
      } else {
        if (!silent) showError(json);
        return null;
      }
    } catch {
      if (!silent) showError(null, 'ERR_NET_001');
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const submitAndShare = async () => {
    if (!ref.trim()) {
      Alert.alert('Missing reference',
        'Enter the transaction reference from your MTN message.');
      return;
    }

    const fresh = await submitProof('whatsapp', true);
    if (!fresh) {
      Alert.alert('Could not submit',
        'Please check the reference and try again.');
      return;
    }

    const lines = [
      '*AgroLink seller activation*',
      '',
      `Name:     ${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim(),
      `Phone:    ${payerPhone || user?.phone || ''}`,
      `Merchant: ${MERCHANT_NAME} (${MERCHANT_CODE})`,
      `Amount:   UGX ${SELLER_FEE_UGX.toLocaleString()}`,
      fresh.transaction_ref ? `Ref:      ${fresh.transaction_ref}` : '',
      '',
      fresh.proof_url
        ? `Proof of payment: ${fresh.proof_url}`
        : 'I will send the screenshot manually below.',
      '',
      'Please review and activate my seller account.',
    ].filter(Boolean).join('\n');

    const url = `https://wa.me/${AGROPOST_WA}?text=${encodeURIComponent(lines)}`;
    try {
      await Linking.openURL(url);
      Alert.alert(
        'Shared with AgroPost',
        'Your submission is queued for review. WhatsApp is open with the proof link — tap send to notify AgroPost.',
      );
    } catch {
      Alert.alert(
        'WhatsApp not available',
        'Your submission was saved. Please install WhatsApp to notify AgroPost.',
      );
    }
  };

  const submitOnly = async () => {
    const fresh = await submitProof('submit', false);
    if (fresh) Alert.alert('Queued for review',
      'We’ll verify your payment within 2 business days. You’ll see the badge on your profile once approved.');
  };

  const hero = farmerHeroFor(status, payment);

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={BRAND_GREEN}
      colors={[BRAND_GREEN]}
      progressBackgroundColor="#FFFFFF"
    />
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader title="Seller activation" />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={BRAND_GREEN} />
          <Text style={styles.centerText}>Loading…</Text>
        </View>
      ) : status === 'approved' ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: 40 + Math.max(insets.bottom, 12) },
          ]}
        >
          <VerifiedHero
            userName={`${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim()}
            merchantCode={payment?.merchant_code ?? MERCHANT_CODE}
            merchantName={payment?.merchant_name ?? MERCHANT_NAME}
            approvedAt={payment?.reviewed_at ?? payment?.updated_at ?? null}
          />

          <Section title="What you unlocked">
            <Benefit
              icon="checkmark-circle-outline"
              title="Post unlimited listings"
              text="Share products, livestock, seeds and equipment straight to the market."
            />
            <Benefit
              icon="shield-checkmark-outline"
              title="Verified farmer badge"
              text="Buyers see a green checkmark next to your name on every listing."
            />
            <Benefit
              icon="chatbubbles-outline"
              title="Receive inquiries directly"
              text="Buyers message, call or WhatsApp you — no middlemen, no fees per sale."
            />
            <Benefit
              icon="trending-up-outline"
              title="Rank higher in searches"
              text="Verified listings are shown before unverified ones on the market feed."
              last
            />
          </Section>

          <Section title="Quick actions">
            <QuickAction
              icon="add-circle-outline"
              label="Post a new product"
              subtitle="Add a listing and reach buyers today"
              accent={BRAND_GREEN}
              onPress={() => router.push('/post' as any)}
            />
            <QuickAction
              icon="cube-outline"
              label="Manage my listings"
              subtitle="Edit price, photos, and availability"
              accent="#2E6DB4"
              onPress={() => router.push('/profile/listings' as any)}
            />
            <QuickAction
              icon="chatbubble-ellipses-outline"
              label="Check inquiries"
              subtitle="Reply fast — buyers expect quick answers"
              accent="#7B4FB5"
              onPress={() => router.push('/inquiries' as any)}
              last
            />
          </Section>

          {payment ? <StatusCard payment={payment} /> : null}

          <TouchableOpacity
            style={styles.helpLink}
            onPress={() => router.push('/profile/support' as any)}
            activeOpacity={0.85}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={16} color={BRAND_GREEN} />
            <Text style={styles.helpLinkText}>Need help? Contact support</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
            contentContainerStyle={[
              styles.scroll,
              { paddingBottom: 130 + Math.max(insets.bottom, 12) },
            ]}
          >
            <View style={[styles.heroCard, { backgroundColor: hero.bg }]}>
              <View style={[styles.heroIcon, { backgroundColor: hero.fg }]}>
                <Ionicons name={hero.icon} size={32} color="#FFFFFF" />
              </View>
              <Text style={[styles.heroTitle, { color: hero.fg }]}>{hero.title}</Text>
              <Text style={styles.heroText}>{hero.text}</Text>
            </View>

            <PublishingLockNotice />
            {status === 'pending' ? <QueueIndicator /> : null}

            <Section title="Pay with MTN MoMo">
              <Row icon="storefront-outline" label="Merchant name" value={MERCHANT_NAME} />
              <Row icon="keypad-outline" label="Merchant code"
                value={MERCHANT_CODE} valueBold mono />
              <Row icon="cash-outline" label="Amount"
                value={`UGX ${SELLER_FEE_UGX.toLocaleString()}`} valueBold />
              <Row icon="information-circle-outline" label="Reference"
                value="Your full name" last />
            </Section>

            <Section title="How to pay">
              <Step n={1} text="Dial *165# on your MTN line" />
              <Step n={2} text={`Choose Merchant → enter code ${MERCHANT_CODE}`} />
              <Step n={3} text={`Enter amount UGX ${SELLER_FEE_UGX.toLocaleString()}`} />
              <Step n={4} text="Use your full name as the reference" />
              <Step n={5} text="Save the MTN confirmation SMS" last />
            </Section>

            <Section title="Submit proof">
              <Field label="Transaction reference" value={ref}
                onChangeText={setRef} placeholder="e.g. 1234567890" />
              <Field label="Phone used to pay" value={payerPhone}
                onChangeText={setPayerPhone}
                placeholder="+256 7XX XXX XXX" keyboardType="phone-pad" />

              <TouchableOpacity
                style={styles.uploadRow}
                onPress={pickProof}
                activeOpacity={0.85}
                disabled={preparing}
              >
                <View style={styles.uploadIcon}>
                  {preparing ? (
                    <ActivityIndicator color={BRAND_GREEN} />
                  ) : (
                    <Ionicons
                      name={proofUri ? 'image' : 'cloud-upload-outline'}
                      size={18} color={BRAND_GREEN}
                    />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.uploadTitle}>
                    {proofUri ? 'Proof attached' : 'Attach screenshot'}
                  </Text>
                  <Text style={styles.uploadHint} numberOfLines={1}>
                    {proofUri
                      ? 'Tap to replace'
                      : 'Screenshot of your MTN confirmation'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#A0B0A7" />
              </TouchableOpacity>

              {proofUri ? (
                <View style={styles.attachWrap}>
                  <Image
                    source={{ uri: proofUri }}
                    style={styles.attachImage}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    transition={150}
                  />
                  <View style={styles.attachBadge}>
                    <Ionicons name="flash" size={10} color="#FFFFFF" />
                    <Text style={styles.attachBadgeText}>Compressed</Text>
                  </View>
                </View>
              ) : null}
            </Section>

            {payment ? <StatusCard payment={payment} /> : null}

            <TouchableOpacity
              style={[styles.waBtn, submitting && { opacity: 0.6 }]}
              onPress={submitAndShare}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
                  <Text style={styles.waBtnText}>Submit & share on WhatsApp</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.primaryBtn, submitting && { opacity: 0.6 }]}
              onPress={submitOnly}
              disabled={submitting}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark-done-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryText}>
                {status === 'pending' ? 'Update submission' : 'Submit for review'}
              </Text>
            </TouchableOpacity>

            {lastCheckedAt ? (
              <Text style={styles.lastChecked}>
                Last checked {formatTime(new Date(lastCheckedAt).toISOString())}
                {' · '}
                Pull down to refresh
              </Text>
            ) : null}

            <TouchableOpacity
              style={styles.helpLink}
              onPress={() => router.push('/profile/support' as any)}
              activeOpacity={0.85}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={16} color={BRAND_GREEN} />
              <Text style={styles.helpLinkText}>Need help? Contact support</Text>
            </TouchableOpacity>
          </ScrollView>

          <View style={[styles.lockBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.lockBarIcon}>
              <Ionicons name="lock-closed" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.lockBarTitle}>Publishing disabled</Text>
              <Text style={styles.lockBarText}>
                {status === 'rejected'
                  ? 'Fix your submission to unlock posting.'
                  : 'You can post products once verification completes.'}
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

/* =========================================================
   VERIFIED HERO
========================================================= */
function VerifiedHero({
  userName, merchantCode, merchantName, approvedAt,
}: {
  userName: string;
  merchantCode: string;
  merchantName: string;
  approvedAt: string | null;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  const ring  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1300, useNativeDriver: true, easing: Easing.inOut(Easing.quad) }),
        Animated.timing(pulse, { toValue: 0, duration: 1300, useNativeDriver: true, easing: Easing.inOut(Easing.quad) }),
      ]),
    ).start();

    Animated.loop(
      Animated.timing(ring, {
        toValue: 1, duration: 2200, useNativeDriver: true, easing: Easing.out(Easing.cubic),
      }),
    ).start();
  }, [pulse, ring]);

  const ringScale   = ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.35, 0.12, 0] });
  const pulseScale  = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });

  return (
    <View style={styles.verifiedHero}>
      <View style={styles.verifiedBadgeWrap}>
        <Animated.View
          style={[
            styles.verifiedRing,
            { opacity: ringOpacity, transform: [{ scale: ringScale }] },
          ]}
        />
        <Animated.View style={[styles.verifiedBadge, { transform: [{ scale: pulseScale }] }]}>
          <Ionicons name="shield-checkmark" size={42} color="#FFFFFF" />
        </Animated.View>
      </View>

      <Text style={styles.verifiedEyebrow}>SELLER ACTIVATION COMPLETE</Text>
      <Text style={styles.verifiedTitle}>You are a verified seller</Text>
      {userName ? (
        <Text style={styles.verifiedSubtitle} numberOfLines={1}>
          {userName}
        </Text>
      ) : null}

      <View style={styles.verifiedMetaRow}>
        <View style={styles.verifiedMetaChip}>
          <Ionicons name="checkmark-circle" size={12} color={BRAND_GREEN} />
          <Text style={styles.verifiedMetaText}>Verified farmer</Text>
        </View>
        {approvedAt ? (
          <View style={styles.verifiedMetaChip}>
            <Ionicons name="calendar-outline" size={12} color={BRAND_GREEN} />
            <Text style={styles.verifiedMetaText}>{formatDay(approvedAt)}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.verifiedReceipt}>
        <View style={styles.receiptRow}>
          <Text style={styles.receiptLabel}>Paid to</Text>
          <Text style={styles.receiptValue} numberOfLines={1}>{merchantName}</Text>
        </View>
        <View style={styles.receiptRow}>
          <Text style={styles.receiptLabel}>Merchant code</Text>
          <Text style={styles.receiptValueMono}>{merchantCode}</Text>
        </View>
        <View style={styles.receiptRow}>
          <Text style={styles.receiptLabel}>Amount</Text>
          <Text style={styles.receiptValueBold}>
            UGX {SELLER_FEE_UGX.toLocaleString()}
          </Text>
        </View>
      </View>
    </View>
  );
}

function QuickAction({
  icon, label, subtitle, accent, onPress, last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  subtitle: string;
  accent: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.qaRow, last && styles.qaRowLast]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={[styles.qaIcon, { backgroundColor: accent + '14' }]}>
        <Ionicons name={icon} size={20} color={accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.qaLabel}>{label}</Text>
        <Text style={styles.qaSubtitle} numberOfLines={1}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#A0B0A7" />
    </TouchableOpacity>
  );
}

function PublishingLockNotice() {
  return (
    <View style={styles.lockCard}>
      <View style={styles.lockCardHeader}>
        <View style={styles.lockCardIcon}>
          <Ionicons name="lock-closed-outline" size={20} color="#D78A22" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.lockCardTitle}>You cannot post yet</Text>
          <Text style={styles.lockCardSub}>
            Listings are locked until verification is complete
          </Text>
        </View>
      </View>

      <View style={styles.lockCardDivider} />

      <LockBullet text="You cannot publish any product, post or listing at this time." />
      <LockBullet text="Once approved, the lock is removed automatically." />
      <LockBullet text="You will still be able to browse, save and message while you wait." last />
    </View>
  );
}

function LockBullet({ text, last }: { text: string; last?: boolean }) {
  return (
    <View style={[styles.lockBulletRow, last && { marginBottom: 0 }]}>
      <View style={styles.lockBulletDot} />
      <Text style={styles.lockBulletText}>{text}</Text>
    </View>
  );
}

function QueueIndicator() {
  const pulse = useRef(new Animated.Value(0)).current;
  const spin  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true, easing: Easing.inOut(Easing.quad) }),
        Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: true, easing: Easing.inOut(Easing.quad) }),
      ]),
    ).start();

    Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 1400, useNativeDriver: true, easing: Easing.linear }),
    ).start();
  }, [pulse, spin]);

  const scale  = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] });
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View style={styles.queueCard}>
      <Animated.View style={[styles.queueSpinner, { transform: [{ rotate }] }]}>
        <Ionicons name="sync-outline" size={26} color="#D78A22" />
      </Animated.View>

      <View style={{ flex: 1 }}>
        <Text style={styles.queueTitle}>Waiting in queue</Text>
        <Text style={styles.queueText}>
          Our team is reviewing your submission. This usually takes up to
          2 business days. You’ll be notified here once it’s approved.
        </Text>

        <View style={styles.queueDots}>
          {[0, 1, 2].map((i) => (
            <Animated.View
              key={i}
              style={[
                styles.queueDot,
                {
                  opacity: pulse.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange:
                      i === 0 ? [1, 0.4, 1]
                    : i === 1 ? [0.4, 1, 0.4]
                    :         [0.6, 0.6, 0.6],
                  }),
                  transform: [{ scale }],
                },
              ]}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

function StatusCard({ payment }: { payment: Payment }) {
  const tone = statusTone(payment.status);
  const thumb = payment.proof_thumbnail || payment.proof_url;

  return (
    <View style={styles.statusCard}>
      <View style={styles.statusHeaderRow}>
        <Text style={styles.statusLabel}>Submission</Text>
        <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
          <View style={[styles.statusPillDot, { backgroundColor: tone.fg }]} />
          <Text style={[styles.statusPillText, { color: tone.fg }]}>{tone.label}</Text>
        </View>
      </View>

      <View style={styles.statusDivider} />

      <DetailRow
        icon="calendar-outline"
        label="Submitted on"
        value={formatDay(payment.created_at)}
        sub={formatTime(payment.created_at)}
      />

      {payment.transaction_ref ? (
        <DetailRow
          icon="pricetag-outline"
          label="Transaction reference"
          value={payment.transaction_ref}
          mono
        />
      ) : null}

      {payment.payer_phone ? (
        <DetailRow
          icon="call-outline"
          label="Paid from"
          value={payment.payer_phone}
        />
      ) : null}

      {payment.reviewed_at ? (
        <DetailRow
          icon="checkmark-circle-outline"
          label="Reviewed on"
          value={formatDay(payment.reviewed_at)}
          sub={formatTime(payment.reviewed_at)}
        />
      ) : null}

      {thumb ? (
        <>
          <View style={styles.statusDivider} />
          <Text style={styles.statusLabel}>Proof of payment</Text>
          <View style={styles.proofThumbWrap}>
            <Image
              source={{ uri: thumb }}
              style={styles.proofThumb}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={150}
            />
            <View style={styles.proofThumbBadge}>
              <Ionicons name="checkmark-circle" size={14} color="#FFFFFF" />
              <Text style={styles.proofThumbBadgeText}>Attached</Text>
            </View>
          </View>
        </>
      ) : null}

      {payment.status === 'rejected' && payment.notes ? (
        <>
          <View style={styles.statusDivider} />
          <View style={styles.reasonBox}>
            <Ionicons name="information-circle-outline" size={16} color="#D45454" />
            <Text style={styles.reasonText}>{payment.notes}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

function DetailRow({
  icon, label, value, sub, mono,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={14} color={BRAND_GREEN} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={[styles.detailValue, mono && styles.detailValueMono]}
          numberOfLines={1}>
          {value}
        </Text>
        {sub ? <Text style={styles.detailSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

function statusTone(status: PaymentStatus) {
  switch (status) {
    case 'pending':  return { bg: '#FDF3E4', fg: '#D78A22', label: 'In queue' };
    case 'approved': return { bg: '#EAF6EE', fg: BRAND_GREEN, label: 'Approved' };
    case 'rejected': return { bg: '#FBEDED', fg: '#D45454', label: 'Rejected' };
    default:         return { bg: '#F0F5F2', fg: '#4B6156', label: 'Not submitted' };
  }
}

/* =========================================================
   BUYER — become a farmer
========================================================= */
function BecomeFarmerScreen() {
  const insets = useSafeAreaInsets();

  const openWhatsApp = () => {
    const msg = encodeURIComponent(
      `Hello AgroPost, I’d like to become a farmer on AgroLink. Please guide me through the process.`,
    );
    Linking.openURL(`https://wa.me/${AGROPOST_WA}?text=${msg}`)
      .catch(() => Alert.alert('WhatsApp not available', 'Please install WhatsApp.'));
  };
  const callAgroPost = () => {
    Linking.openURL(`tel:${AGROPOST_PHONE}`)
      .catch(() => Alert.alert('Cannot open dialer', `Please call ${AGROPOST_PHONE}.`));
  };
  const emailAgroPost = () => {
    const subject = encodeURIComponent('Become a farmer on AgroLink');
    Linking.openURL(`mailto:${AGROPOST_EMAIL}?subject=${subject}`)
      .catch(() => Alert.alert('Cannot open email', `Please email ${AGROPOST_EMAIL}.`));
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader title="Become a farmer" />

      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll,
          { paddingBottom: 40 + Math.max(insets.bottom, 12) }]}>

        <View style={[styles.heroCard, { backgroundColor: '#EAF6EE' }]}>
          <View style={[styles.heroIcon, { backgroundColor: BRAND_GREEN }]}>
            <Ionicons name="leaf-outline" size={32} color="#FFFFFF" />
          </View>
          <Text style={[styles.heroTitle, { color: BRAND_GREEN }]}>Sell on AgroLink</Text>
          <Text style={styles.heroText}>
            Turn your harvest into sales. Register as a farmer and reach buyers
            across Uganda — produce, livestock, seeds, and more.
          </Text>
        </View>

        <Section title="Why become a farmer">
          <Benefit icon="trending-up-outline" title="Reach more buyers"
            text="Your listings are shown to buyers searching across the country." />
          <Benefit icon="chatbubbles-outline" title="Direct inquiries"
            text="Buyers message, call, or WhatsApp you directly — no middlemen." />
          <Benefit icon="pricetags-outline" title="You set the price"
            text="List at your own rate, in any unit — kg, bunch, sack, or litre." />
          <Benefit icon="shield-checkmark-outline" title="Verified badge"
            text="Once activated, your profile shows a green verified badge." last />
        </Section>

        <Section title="How to get started">
          <Step n={1} text="Complete your profile details" />
          <Step n={2} text="Contact AgroPost to register as a farmer" />
          <Step n={3} text={`Pay the one-time activation fee of UGX ${SELLER_FEE_UGX.toLocaleString()} via MTN MoMo`} />
          <Step n={4} text="Get verified within 2 business days" />
          <Step n={5} text="Post your first product and start selling" last />
        </Section>

        <Section title="What you'll need">
          <Row icon="card-outline" label="National ID" value="For identity verification" />
          <Row icon="call-outline" label="Active phone number" value="Registered in your name" />
          <Row icon="location-outline" label="Farm location" value="District and village" />
          <Row icon="cash-outline" label="MTN MoMo line"
            value={`For the UGX ${SELLER_FEE_UGX.toLocaleString()} fee`} last />
        </Section>

        <View style={styles.contactCard}>
          <View style={styles.contactHeader}>
            <View style={styles.contactIcon}>
              <Ionicons name="people-outline" size={20} color={BRAND_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactTitle}>Contact AgroPost</Text>
              <Text style={styles.contactSub}>
                Our team will guide you through registration step by step.
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.waBtnInline} onPress={openWhatsApp} activeOpacity={0.85}>
            <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
            <Text style={styles.waBtnText}>Chat on WhatsApp</Text>
          </TouchableOpacity>

          <View style={styles.contactRow}>
            <TouchableOpacity style={styles.contactBtn} onPress={callAgroPost} activeOpacity={0.85}>
              <Ionicons name="call-outline" size={16} color={BRAND_GREEN} />
              <Text style={styles.contactBtnText}>Call</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.contactBtn, styles.contactBtnEmail]}
              onPress={emailAgroPost} activeOpacity={0.85}>
              <Ionicons name="mail-outline" size={16} color={BRAND_GREEN} />
              <Text style={styles.contactBtnText}>Email</Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity style={styles.helpLink}
          onPress={() => router.push('/profile/support' as any)} activeOpacity={0.85}>
          <Ionicons name="chatbubble-ellipses-outline" size={16} color={BRAND_GREEN} />
          <Text style={styles.helpLinkText}>More ways to reach us</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function safeJson(text: string): any | null {
  if (!text) return null;
  try { return JSON.parse(text); } catch {
    try { return JSON.parse(text.replace(/^\uFEFF/, '').trim()); } catch { return null; }
  }
}

function farmerHeroFor(status: PaymentStatus, payment: Payment | null) {
  switch (status) {
    case 'approved':
      return { bg: '#EAF6EE', fg: BRAND_GREEN, icon: 'shield-checkmark' as const,
        title: 'Verified seller',
        text: 'Your account is verified. Buyers can see the badge and you can post unlimited listings.' };
    case 'pending':
      return { bg: '#FDF3E4', fg: '#D78A22', icon: 'time-outline' as const,
        title: 'Verification in process',
        text: 'We’ve received your payment proof. Our team reviews submissions within 2 business days — you’ll be notified once approved.' };
    case 'rejected':
      return { bg: '#FBEDED', fg: '#D45454', icon: 'close-circle' as const,
        title: 'Payment could not be verified',
        text: payment?.notes ?? 'We could not match your transaction. Please re-check the reference and submit again, or send the proof on WhatsApp.' };
    default:
      return { bg: '#EAF6EE', fg: BRAND_GREEN, icon: 'rocket-outline' as const,
        title: 'Unlock selling',
        text: `Pay a one-time activation fee of UGX ${SELLER_FEE_UGX.toLocaleString()} via MTN MoMo to start posting listings on AgroLink.` };
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 22 }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.block}>{children}</View>
    </View>
  );
}

function Row({ icon, label, value, valueBold, mono, last }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; value: string;
  valueBold?: boolean; mono?: boolean; last?: boolean;
}) {
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.iconWrap}>
        <Ionicons name={icon} size={16} color={BRAND_GREEN} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={[styles.rowValue, valueBold && styles.rowValueBold, mono && styles.rowValueMono]}>
          {value}
        </Text>
      </View>
    </View>
  );
}

function Step({ n, text, last }: { n: number; text: string; last?: boolean }) {
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={[styles.iconWrap, styles.stepIcon]}>
        <Text style={styles.stepNum}>{n}</Text>
      </View>
      <Text style={styles.rowText}>{text}</Text>
    </View>
  );
}

function Benefit({ icon, title, text, last }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; text: string; last?: boolean;
}) {
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.iconWrap}>
        <Ionicons name={icon} size={16} color={BRAND_GREEN} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.benefitTitle}>{title}</Text>
        <Text style={styles.benefitText}>{text}</Text>
      </View>
    </View>
  );
}

function Field({ label, value, onChangeText, placeholder, keyboardType }: {
  label: string; value: string; onChangeText: (s: string) => void;
  placeholder?: string; keyboardType?: any;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput style={styles.fieldInput} value={value}
        onChangeText={onChangeText} placeholder={placeholder}
        placeholderTextColor="#A0B0A7" keyboardType={keyboardType}
        autoCapitalize="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },
  scroll: { paddingHorizontal: 20, paddingTop: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  centerText: { fontSize: 13, color: '#7A8A81', fontWeight: '600' },

  heroCard: { borderRadius: 18, padding: 22, alignItems: 'center' },
  heroIcon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center',
    justifyContent: 'center', marginBottom: 12 },
  heroTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  heroText: { fontSize: 13, color: '#4B6156', textAlign: 'center',
    marginTop: 8, lineHeight: 19 },

  verifiedHero: {
    backgroundColor: '#EAF6EE',
    borderRadius: 22,
    paddingVertical: 26,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  verifiedBadgeWrap: {
    width: 110, height: 110,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  verifiedRing: {
    position: 'absolute',
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: BRAND_GREEN,
  },
  verifiedBadge: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 4, borderColor: '#FFFFFF',
    shadowColor: BRAND_GREEN,
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  verifiedEyebrow: {
    fontSize: 10.5, fontWeight: '800', color: BRAND_GREEN,
    letterSpacing: 1.4, textTransform: 'uppercase',
    marginBottom: 8,
  },
  verifiedTitle: {
    fontSize: 20, fontWeight: '800', color: '#102A1C',
    letterSpacing: -0.3, textAlign: 'center',
  },
  verifiedSubtitle: {
    fontSize: 13, color: '#4B6156', fontWeight: '700',
    marginTop: 6, textAlign: 'center',
  },
  verifiedMetaRow: {
    flexDirection: 'row', flexWrap: 'wrap',
    gap: 6, marginTop: 14, justifyContent: 'center',
  },
  verifiedMetaChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  verifiedMetaText: {
    color: BRAND_GREEN, fontSize: 11, fontWeight: '800', letterSpacing: 0.2,
  },
  verifiedReceipt: {
    width: '100%',
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1, borderColor: '#E2EAE5',
    padding: 14,
    gap: 10,
  },
  receiptRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 12,
  },
  receiptLabel: {
    fontSize: 11, color: '#8C9A93', fontWeight: '700',
    letterSpacing: 0.4, textTransform: 'uppercase',
  },
  receiptValue: {
    flexShrink: 1, fontSize: 12.5, color: '#102A1C', fontWeight: '700',
    textAlign: 'right',
  },
  receiptValueMono: {
    fontSize: 13, color: BRAND_GREEN, fontWeight: '800', letterSpacing: 1.2,
  },
  receiptValueBold: {
    fontSize: 14, color: BRAND_GREEN, fontWeight: '800',
  },

  qaRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#F0F5F2',
  },
  qaRowLast: { borderBottomWidth: 0 },
  qaIcon: {
    width: 44, height: 44, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  qaLabel: { fontSize: 14, fontWeight: '800', color: '#102A1C' },
  qaSubtitle: {
    fontSize: 11.5, color: '#7A8A81', marginTop: 3, fontWeight: '600',
  },

  lockCard: {
    marginTop: 18,
    backgroundColor: '#FFF9EE',
    borderRadius: 16,
    borderWidth: 1, borderColor: '#F0DFC2',
    padding: 16,
  },
  lockCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lockCardIcon: {
    width: 44, height: 44, borderRadius: 12,
    backgroundColor: '#FDF3E4',
    alignItems: 'center', justifyContent: 'center',
  },
  lockCardTitle: { fontSize: 14.5, fontWeight: '800', color: '#1A3326' },
  lockCardSub: { fontSize: 12, color: '#7A8A81', fontWeight: '600', marginTop: 2 },
  lockCardDivider: { height: 1, backgroundColor: '#F0DFC2', marginVertical: 14 },
  lockBulletRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10,
  },
  lockBulletDot: {
    width: 6, height: 6, borderRadius: 3,
    backgroundColor: '#D78A22', marginTop: 7,
  },
  lockBulletText: {
    flex: 1, fontSize: 12.5, color: '#4B6156', fontWeight: '600', lineHeight: 18,
  },

  queueCard: {
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1, borderColor: '#F0DFC2',
    padding: 16,
    flexDirection: 'row', alignItems: 'center', gap: 14,
  },
  queueSpinner: {
    width: 52, height: 52, borderRadius: 16,
    backgroundColor: '#FDF3E4',
    alignItems: 'center', justifyContent: 'center',
  },
  queueTitle: { fontSize: 14, fontWeight: '800', color: '#1A3326' },
  queueText: { fontSize: 12, color: '#7A8A81', marginTop: 3, lineHeight: 17 },
  queueDots: { flexDirection: 'row', gap: 6, marginTop: 10 },
  queueDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#D78A22' },

  sectionTitle: { fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 8, marginLeft: 4 },
  block: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1,
    borderColor: '#E8EFEB', paddingHorizontal: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F0F5F2' },
  rowLast: { borderBottomWidth: 0 },
  iconWrap: { width: 36, height: 36, borderRadius: 11,
    backgroundColor: '#EAF6EE', alignItems: 'center', justifyContent: 'center' },
  stepIcon: { backgroundColor: BRAND_GREEN },
  stepNum: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  rowLabel: { fontSize: 11, color: '#8C9A93', fontWeight: '600' },
  rowValue: { fontSize: 13.5, color: '#1A3326', fontWeight: '700', marginTop: 2 },
  rowValueBold: { fontSize: 15, color: BRAND_GREEN, fontWeight: '800' },
  rowValueMono: { letterSpacing: 1.2 },
  rowText: { flex: 1, fontSize: 13.5, color: '#1A3326', fontWeight: '700' },

  benefitTitle: { fontSize: 13.5, fontWeight: '800', color: '#1A3326' },
  benefitText: { fontSize: 12, color: '#7A8A81', marginTop: 3, lineHeight: 17 },

  field: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F0F5F2' },
  fieldLabel: { fontSize: 11, color: '#8C9A93', fontWeight: '600' },
  fieldInput: { fontSize: 14.5, color: '#1A3326', fontWeight: '600',
    marginTop: 4, padding: 0 },

  uploadRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  uploadIcon: { width: 36, height: 36, borderRadius: 11,
    backgroundColor: '#EAF6EE', alignItems: 'center', justifyContent: 'center' },
  uploadTitle: { fontSize: 13.5, fontWeight: '800', color: '#1A3326' },
  uploadHint: { fontSize: 11.5, color: '#7A8A81', marginTop: 2 },
  attachWrap: { marginBottom: 14, borderRadius: 12, overflow: 'hidden',
    backgroundColor: '#EAF0EC' },
  attachImage: { width: '100%', height: 180 },
  attachBadge: {
    position: 'absolute', top: 10, left: 10,
    flexDirection: 'row', alignItems: 'center', gap: 3,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999,
    backgroundColor: 'rgba(11,122,67,0.9)',
  },
  attachBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },

  statusCard: {
    marginTop: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1, borderColor: '#E8EFEB',
    padding: 16,
  },
  statusHeaderRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusLabel: { fontSize: 11, color: '#8C9A93', fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 0.7 },
  statusPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
  },
  statusPillDot: { width: 6, height: 6, borderRadius: 3 },
  statusPillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  statusDivider: { height: 1, backgroundColor: '#F0F5F2', marginVertical: 14 },

  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  detailIcon: { width: 32, height: 32, borderRadius: 10,
    backgroundColor: '#EAF6EE', alignItems: 'center', justifyContent: 'center' },
  detailLabel: { fontSize: 11, color: '#8C9A93', fontWeight: '600' },
  detailValue: { fontSize: 13.5, color: '#1A3326', fontWeight: '800', marginTop: 2 },
  detailValueMono: { letterSpacing: 1 },
  detailSub: { fontSize: 11.5, color: '#7A8A81', marginTop: 1, fontWeight: '600' },

  proofThumbWrap: {
    marginTop: 10, borderRadius: 14, overflow: 'hidden',
    backgroundColor: '#EAF0EC',
  },
  proofThumb: { width: '100%', height: 180 },
  proofThumbBadge: {
    position: 'absolute', top: 10, right: 10,
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999,
    backgroundColor: BRAND_GREEN,
  },
  proofThumbBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800',
    letterSpacing: 0.3 },

  reasonBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: '#FBEDED', borderRadius: 12, padding: 12,
  },
  reasonText: { flex: 1, fontSize: 12.5, color: '#D45454', fontWeight: '600',
    lineHeight: 18 },

  lockBar: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingTop: 14,
    backgroundColor: '#D78A22',
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 }, elevation: 12,
  },
  lockBarIcon: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center', justifyContent: 'center',
  },
  lockBarTitle: {
    color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: -0.1,
  },
  lockBarText: {
    color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: '600',
    marginTop: 2, lineHeight: 16,
  },

  lastChecked: {
    fontSize: 11.5,
    color: '#8C9A93',
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 14,
  },

  contactCard: { marginTop: 22, backgroundColor: '#FFFFFF', borderRadius: 16,
    borderWidth: 1, borderColor: '#E8EFEB', padding: 16 },
  contactHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  contactIcon: { width: 44, height: 44, borderRadius: 12,
    backgroundColor: '#EAF6EE', alignItems: 'center', justifyContent: 'center' },
  contactTitle: { fontSize: 15, fontWeight: '800', color: '#1A3326' },
  contactSub: { fontSize: 12, color: '#7A8A81', fontWeight: '600',
    marginTop: 2, lineHeight: 17 },
  contactRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  contactBtn: { flex: 1, height: 48, borderRadius: 12, backgroundColor: '#EAF6EE',
    borderWidth: 1, borderColor: '#CFE7D6', flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 6 },
  contactBtnEmail: { backgroundColor: '#E9F0F9', borderColor: '#CFDCEF' },
  contactBtnText: { color: BRAND_GREEN, fontSize: 13, fontWeight: '800' },

  waBtn: { marginTop: 18, height: 54, borderRadius: 14, backgroundColor: '#25D366',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  waBtnInline: { height: 54, borderRadius: 14, backgroundColor: '#25D366',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  waBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  primaryBtn: { marginTop: 12, height: 54, borderRadius: 14,
    backgroundColor: BRAND_GREEN, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  helpLink: { marginTop: 16, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 6, paddingVertical: 10 },
  helpLinkText: { color: BRAND_GREEN, fontSize: 13, fontWeight: '800' },
});