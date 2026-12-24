import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Linking, Modal,
  Platform, RefreshControl, ScrollView, StatusBar, StyleSheet, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/store';

const DETAIL_API = 'https://communitybuzzspace.com/agroinquirydetail.php';
const BRAND_GREEN = '#0F7A48';
const CC = '256';

type AppError = { code: string; message: string; hint?: string };
const ERR = {
  NETWORK:      { code: 'ERR_NET_001', message: 'No internet connection', hint: 'Check your network and try again.' } as AppError,
  TIMEOUT:      { code: 'ERR_NET_002', message: 'Request timed out' } as AppError,
  SERVER:       { code: 'ERR_SRV_001', message: 'Server unavailable' } as AppError,
  SERVER_JSON:  { code: 'ERR_SRV_002', message: 'Invalid server response' } as AppError,
  NOT_FOUND:    { code: 'ERR_INQ_404', message: 'Inquiry not found', hint: 'It may have been deleted.' } as AppError,
  MISSING_ID:   { code: 'ERR_INQ_000', message: 'Missing inquiry or listing id', hint: 'Open this chat from a listing or the inquiries list.' } as AppError,
  UNAUTHORIZED: { code: 'ERR_AUTH_401', message: 'Sign in required' } as AppError,
  UNKNOWN:      { code: 'ERR_UNK_000', message: 'Something went wrong' } as AppError,
};
function toAppError(status: number, message?: string): AppError {
  if (status === 0) return ERR.NETWORK;
  if (status === 404) return ERR.NOT_FOUND;
  if (status === 401) return ERR.UNAUTHORIZED;
  if (status >= 500) return ERR.SERVER;
  if (message) return { ...ERR.UNKNOWN, message };
  return ERR.UNKNOWN;
}

function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const hasPlus = s.startsWith('+');
  let digits = s.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith(CC)) return `+${digits}`;
  if (digits.startsWith('0')) return `+${CC}${digits.slice(1)}`;
  if (hasPlus) return `+${digits}`;
  return `+${CC}${digits}`;
}
const normalizeWA = (raw?: string | null) => normalizePhone(raw)?.replace(/^\+/, '') ?? null;

/* ---------- TYPES ---------- */
type InquiryStatus = 'new' | 'read' | 'responded' | 'closed';
type ContactMethod = 'phone' | 'whatsapp' | 'chat';
type SenderRole = 'buyer' | 'farmer' | 'unknown';

type InquiryDetail = {
  id: string; listing_id: string; buyer_id: string; farmer_id: string;
  message: string; quantity: number | null; quantity_unit: string | null;
  contact_method: ContactMethod; status: InquiryStatus;
  created_at: string; updated_at: string;
  listing_title: string | null; listing_description: string | null;
  listing_price: number | null; listing_currency: string | null;
  listing_price_unit: string | null; listing_quantity: number | null;
  listing_quantity_unit: string | null; listing_minimum_quantity: number | null;
  listing_availability: string | null; listing_status: string | null;
  listing_district: string | null; listing_region: string | null;
  listing_country: string | null; listing_subcounty: string | null;
  listing_parish: string | null; listing_village: string | null;
  listing_image: string | null; listing_images: string[];
  product_id: string; product_name: string; product_category: string;
  product_image_url: string | null; product_default_unit: string | null;
  buyer_user_id: string; buyer_first_name: string; buyer_last_name: string | null;
  buyer_profile_photo: string | null; buyer_phone: string | null;
  buyer_alternative_phone: string | null; buyer_email: string | null;
  buyer_district: string | null; buyer_region: string | null;
  buyer_country: string | null; buyer_is_verified: number | string;
  farmer_user_id: string; farmer_first_name: string; farmer_last_name: string | null;
  farmer_profile_photo: string | null; farmer_phone: string | null;
  farmer_alternative_phone: string | null; farmer_email: string | null;
  farmer_farm_name: string | null; farmer_business_name: string | null;
  farmer_district: string | null; farmer_region: string | null;
  farmer_country: string | null; farmer_is_verified: number | string;
};

type Reply = {
  id?: string | null; inquiry_id?: string | null;
  sender_id: string | number; sender_name?: string | null;
  sender_role?: SenderRole | null; profile_photo?: string | null;
  message: string; created_at: string;
};

type ThreadItem = {
  key: string; sender_id: string; sender_name: string;
  sender_role: SenderRole; profile_photo: string | null;
  message: string; created_at: string;
};

/* ---------- HELPERS ---------- */
function pick(...vs: (string | null | undefined)[]): string {
  for (const v of vs) { const s = (v == null ? '' : String(v)).trim(); if (s) return s; }
  return '';
}
const fullName = (f?: string | null, l?: string | null) => `${f ?? ''} ${l ?? ''}`.trim();
function formatUGX(v: string | number | null, cur = 'UGX') {
  if (v == null) return `${cur} —`;
  const n = Number(v);
  if (!isFinite(n)) return `${cur} 0`;
  return `${cur} ${Math.round(n).toLocaleString('en-US')}`;
}
function placeLabel(o: { district?: string | null; region?: string | null; country?: string | null }) {
  return [o.district, o.region].filter(Boolean).join(', ') || o.country || 'Uganda';
}
function statusTone(s: InquiryStatus) {
  switch (s) {
    case 'new':       return { bg: '#FDF3E4', fg: '#D78A22', label: 'New' };
    case 'read':      return { bg: '#E9F0F9', fg: '#2E6DB4', label: 'Read' };
    case 'responded': return { bg: '#EAF6EE', fg: BRAND_GREEN, label: 'Responded' };
    case 'closed':    return { bg: '#F0F5F2', fg: '#4B6156', label: 'Closed' };
  }
}
function contactIcon(m: ContactMethod): keyof typeof Ionicons.glyphMap {
  return m === 'whatsapp' ? 'logo-whatsapp' : m === 'chat' ? 'chatbubble-outline' : 'call-outline';
}
function initialsOf(name: string) {
  return (name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'AG');
}
function dayLabel(iso: string) {
  const d = new Date(iso);
  const t = new Date();
  const y = new Date(); y.setDate(y.getDate() - 1);
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(d, t)) return 'Today';
  if (same(d, y)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/* ---------- THREAD ---------- */
function buildThread(inquiry: InquiryDetail, replies: Reply[]): ThreadItem[] {
  const buyerId = String(inquiry.buyer_id ?? '');
  const farmerId = String(inquiry.farmer_id ?? '');
  const buyerName = pick(fullName(inquiry.buyer_first_name, inquiry.buyer_last_name), 'Buyer');
  const farmerName = pick(inquiry.farmer_farm_name, inquiry.farmer_business_name,
    fullName(inquiry.farmer_first_name, inquiry.farmer_last_name), 'Farmer');

  const resolve = (sidRaw: string | number, oName?: string | null, oPhoto?: string | null, oRole?: SenderRole | null) => {
    const sid = String(sidRaw ?? '');
    let role: SenderRole = oRole ?? 'unknown';
    let name = (oName ?? '').trim();
    let photo: string | null = oPhoto ?? null;
    if (sid && sid === buyerId) {
      role = 'buyer'; if (!name) name = buyerName; if (!photo) photo = inquiry.buyer_profile_photo ?? null;
    } else if (sid && sid === farmerId) {
      role = 'farmer'; if (!name) name = farmerName; if (!photo) photo = inquiry.farmer_profile_photo ?? null;
    }
    if (!name) name = role === 'buyer' ? 'Buyer' : role === 'farmer' ? 'Farmer' : 'User';
    return { sender_id: sid, sender_name: name, sender_role: role, profile_photo: photo };
  };

  const root: ThreadItem = {
    key: 'root',
    ...resolve(buyerId, undefined, inquiry.buyer_profile_photo, 'buyer'),
    message: inquiry.message, created_at: inquiry.created_at,
  };
  const rest: ThreadItem[] = replies.map((r, i) => {
    const idPart = r.id != null && String(r.id) !== '' ? String(r.id) : 'x';
    return {
      key: `r-${idPart}-${i}`,
      ...resolve(r.sender_id, r.sender_name, r.profile_photo, r.sender_role),
      message: r.message, created_at: r.created_at,
    };
  });
  return [root, ...rest];
}

/* =========================================================
   SCREEN
========================================================= */
export default function InquiryDetailScreen() {
  const rawParams = useLocalSearchParams<Record<string, string | string[]>>();

  const inquiryId = Array.isArray(rawParams?.id)
    ? String(rawParams.id[0] ?? '').trim()
    : String(rawParams?.id ?? '').trim();

  const listingId = Array.isArray(rawParams?.listing_id)
    ? String(rawParams.listing_id[0] ?? '').trim()
    : String(rawParams?.listing_id ?? '').trim();

  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [inquiry, setInquiry] = useState<InquiryDetail | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [infoVisible, setInfoVisible] = useState(false);

  const scrollRef = useRef<ScrollView | null>(null);

  /* ---------- FETCH ---------- */
  const load = useCallback(async (silent = false) => {
    if (!user?.id) { setError(ERR.UNAUTHORIZED); setLoading(false); return; }
    if (!inquiryId && !listingId) {
      setError(ERR.MISSING_ID); setLoading(false); setRefreshing(false); return;
    }
    if (!silent) setLoading(true);
    setError(null);

    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 15000);

    try {
      const params = new URLSearchParams();
      if (inquiryId) params.append('id', inquiryId);
      if (listingId) params.append('listing_id', listingId);
      params.append('user_id', String(user.id));

      const res = await fetch(`${DETAIL_API}?${params}`, {
        method: 'GET', headers: { Accept: 'application/json' }, signal: controller.signal,
      });
      clearTimeout(t);
      const text = await res.text();
      let json: any;
      try { json = JSON.parse(text); } catch { setError(ERR.SERVER_JSON); return; }
      if (!res.ok) { setError(toAppError(res.status, json?.message)); return; }
      if (!json?.success || !json?.inquiry) {
        setError(json?.message ? { ...ERR.UNKNOWN, message: json.message } : ERR.NOT_FOUND);
        return;
      }
      setInquiry(json.inquiry as InquiryDetail);
      setReplies(Array.isArray(json.replies) ? (json.replies as Reply[]) : []);
      setError(null);
    } catch (e: any) {
      clearTimeout(t);
      setError(e?.name === 'AbortError' ? ERR.TIMEOUT : ERR.NETWORK);
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  }, [inquiryId, listingId, user?.id]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = () => { setRefreshing(true); load(true); };

  /* ---------- STATUS / REPLY ---------- */
  const changeStatus = async (action: 'mark_read' | 'mark_responded' | 'mark_closed') => {
    if (!user?.id || !inquiry) return;
    try {
      const res = await fetch(DETAIL_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ id: inquiry.id, user_id: String(user.id), action }),
      });
      const json = await res.json();

      if (__DEV__ && json?.notification) {
        console.log('[status] notification:', JSON.stringify(json.notification));
      }

      if (json?.success && json?.inquiry) {
        setInquiry(json.inquiry as InquiryDetail);
        setReplies(Array.isArray(json.replies) ? (json.replies as Reply[]) : []);
      }
    } catch { Alert.alert('Could not update', 'Please try again.'); }
  };

  const sendReply = async () => {
    if (!user?.id || !inquiry) return;
    const trimmed = reply.trim();
    if (!trimmed) return;
    setSending(true);
    try {
      const res = await fetch(DETAIL_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          id: inquiry.id,
          user_id: String(user.id),
          action: 'reply',
          message: trimmed,
        }),
      });
      const json = await res.json();

      /* Dev-only: print the server's push result so you can see
         whether Expo accepted the notification. */
      if (__DEV__ && json?.notification) {
        console.log('[reply] notification:', JSON.stringify(json.notification));
      }

      if (json?.success && json?.inquiry) {
        setInquiry(json.inquiry as InquiryDetail);
        setReplies(Array.isArray(json.replies) ? (json.replies as Reply[]) : []);
        setReply('');
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
      } else {
        Alert.alert('Could not send', json?.message ?? 'Please try again.');
      }
    } catch {
      Alert.alert('Could not send', 'Please try again.');
    } finally {
      setSending(false);
    }
  };

  /* ---------- CONTACT ---------- */
  const openPhone = (raw?: string | null) => {
    const tel = normalizePhone(raw);
    if (!tel) { Alert.alert('No phone number', 'This contact has no phone number.'); return; }
    Linking.openURL(`tel:${tel}`).catch(() => Alert.alert('Cannot open dialer', `Please call ${tel} manually.`));
  };
  const openWhatsApp = (raw?: string | null) => {
    const wa = normalizeWA(raw);
    if (!wa) { Alert.alert('No WhatsApp', 'This contact has no phone number.'); return; }
    const msg = `Hello, this is about the inquiry "${inquiry?.listing_title ?? inquiry?.product_name ?? ''}" on AgroLink.`;
    Linking.openURL(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`).catch(() =>
      Alert.alert('WhatsApp not available', `Please message +${wa} manually.`));
  };

  /* =========================================================
     LOADING
  ========================================================= */
  if (loading) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <View style={[styles.headerBar, { paddingTop: insets.top + 10 }]}>
          <TouchableOpacity style={styles.headerIconBtn} onPress={() => router.back()} activeOpacity={0.85}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.headerCenter}><Text style={styles.headerTitle}>Chat</Text>
            <Text style={styles.headerSub}>Loading…</Text></View>
          <View style={{ width: 42 }} />
        </View>
        <View style={styles.center}><ActivityIndicator color={BRAND_GREEN} />
          <Text style={styles.centerText}>Opening chat…</Text></View>
      </View>
    );
  }

  /* =========================================================
     ERROR
  ========================================================= */
  if (error || !inquiry) {
    const err = error ?? ERR.UNKNOWN;
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <View style={[styles.headerBar, { paddingTop: insets.top + 10 }]}>
          <TouchableOpacity style={styles.headerIconBtn} onPress={() => router.back()} activeOpacity={0.85}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.headerCenter}><Text style={styles.headerTitle}>Chat</Text></View>
          <View style={{ width: 42 }} />
        </View>
        <View style={styles.center}>
          <View style={styles.errorIconCircle}>
            <Ionicons name="cloud-offline-outline" size={40} color="#D45454" />
          </View>
          <Text style={styles.errorCode}>{err.code}</Text>
          <Text style={styles.centerTitle}>{err.message}</Text>
          {err.hint ? <Text style={styles.centerText}>{err.hint}</Text> : null}
          <TouchableOpacity style={styles.retryBtn} onPress={() => load()} activeOpacity={0.85}>
            <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
            <Text style={styles.retryBtnText}>Try again</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryLink} onPress={() => router.back()} activeOpacity={0.85}>
            <Text style={styles.secondaryLinkText}>Go back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* =========================================================
     COMPUTED
  ========================================================= */
  const myId = String(user?.id ?? '');
  const isFarmerMe = myId !== '' && myId === String(inquiry.farmer_id);
  const isBuyerMe = myId !== '' && myId === String(inquiry.buyer_id);

  const myInquiryRole: 'farmer' | 'buyer' | null = isFarmerMe ? 'farmer' : isBuyerMe ? 'buyer' : null;

  const canChat = myInquiryRole !== null && user?.role === myInquiryRole;

  const blockedReason = !myInquiryRole
    ? 'You are not part of this inquiry.'
    : user?.role !== myInquiryRole
      ? 'Only farmers and buyers can chat with each other.'
      : '';

  const buyerName = pick(fullName(inquiry.buyer_first_name, inquiry.buyer_last_name), 'Buyer');
  const farmerName = pick(inquiry.farmer_farm_name, inquiry.farmer_business_name,
    fullName(inquiry.farmer_first_name, inquiry.farmer_last_name), 'Farmer');

  const counterpartName = isFarmerMe ? buyerName : farmerName;
  const counterpartRole = isFarmerMe ? 'Buyer' : 'Farmer';
  const counterpartPhoto = isFarmerMe ? inquiry.buyer_profile_photo : inquiry.farmer_profile_photo;
  const counterpartPhone = isFarmerMe
    ? (inquiry.buyer_phone ?? inquiry.buyer_alternative_phone)
    : (inquiry.farmer_phone ?? inquiry.farmer_alternative_phone);
  const counterpartDistrict = isFarmerMe ? inquiry.buyer_district : inquiry.farmer_district;
  const counterpartRegion = isFarmerMe ? inquiry.buyer_region : inquiry.farmer_region;
  const counterpartCountry = isFarmerMe ? inquiry.buyer_country : inquiry.farmer_country;
  const counterpartVerified = Boolean(Number(isFarmerMe ? inquiry.buyer_is_verified : inquiry.farmer_is_verified));

  const tone = statusTone(inquiry.status);
  const bottomInset = Math.max(insets.bottom, 8);
  const thread = buildThread(inquiry, replies);

  /* =========================================================
     RENDER
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />

      {/* HEADER */}
      <View style={[styles.headerBar, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity style={styles.headerIconBtn} onPress={() => router.back()} activeOpacity={0.85}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.headerProfile} onPress={() => setInfoVisible(true)} activeOpacity={0.85}>
          {counterpartPhoto ? (
            <Image source={{ uri: counterpartPhoto }} style={styles.headerAvatar} />
          ) : (
            <View style={[styles.headerAvatar, styles.headerAvatarFallback]}>
              <Text style={styles.headerAvatarText}>{initialsOf(counterpartName)}</Text>
            </View>
          )}
          <View style={{ flex: 1, marginLeft: 10 }}>
            <View style={styles.headerNameRow}>
              <Text style={styles.headerName} numberOfLines={1}>{counterpartName}</Text>
              {counterpartVerified ? <Ionicons name="shield-checkmark" size={13} color="#8FE3B4" /> : null}
            </View>
            <Text style={styles.headerSubName} numberOfLines={1}>
              {counterpartRole} • {tone.label}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.headerIconBtn} onPress={() => openPhone(counterpartPhone)} activeOpacity={0.85}>
          <Ionicons name="call-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <TouchableOpacity style={[styles.headerIconBtn, styles.headerIconBtnWA]} onPress={() => openWhatsApp(counterpartPhone)} activeOpacity={0.85}>
          <Ionicons name="logo-whatsapp" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* LISTING CONTEXT STRIP */}
      <TouchableOpacity
        style={styles.listingStrip}
        onPress={() => inquiry.listing_id && router.push(`/listing/${inquiry.listing_id}`)}
        activeOpacity={0.85}
      >
        {inquiry.listing_image ? (
          <Image source={{ uri: inquiry.listing_image }} style={styles.stripImage} />
        ) : (
          <View style={[styles.stripImage, styles.stripImageFallback]}>
            <Ionicons name="image-outline" size={18} color="#CFD9D3" />
          </View>
        )}
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.stripTitle} numberOfLines={1}>
            {pick(inquiry.listing_title, inquiry.product_name, 'Listing')}
          </Text>
          <Text style={styles.stripMeta} numberOfLines={1}>
            {inquiry.listing_price != null ? formatUGX(inquiry.listing_price, inquiry.listing_currency ?? 'UGX') : '—'}
            {inquiry.listing_price_unit ? ` / ${inquiry.listing_price_unit}` : ''}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#A0B0A7" />
      </TouchableOpacity>

      {/* CHAT BODY */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.thread}
          contentContainerStyle={[styles.threadContent, { paddingBottom: 20 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BRAND_GREEN} />}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          keyboardShouldPersistTaps="handled"
        >
          {thread.map((item, idx) => {
            const mine = myId !== '' && item.sender_id === myId;
            const prev = idx > 0 ? thread[idx - 1] : null;
            const showDay = !prev || dayLabel(prev.created_at) !== dayLabel(item.created_at);
            return (
              <View key={item.key}>
                {showDay ? (
                  <View style={styles.dayChipWrap}>
                    <View style={styles.dayChip}><Text style={styles.dayChipText}>{dayLabel(item.created_at)}</Text></View>
                  </View>
                ) : null}
                <View style={[styles.msgRow, mine ? styles.msgRowMine : styles.msgRowTheirs]}>
                  {!mine ? (
                    <View style={styles.msgAvatarWrap}>
                      {item.profile_photo ? (
                        <Image source={{ uri: item.profile_photo }} style={styles.msgAvatar} />
                      ) : (
                        <View style={[styles.msgAvatar, styles.msgAvatarFallback]}>
                          <Text style={styles.msgAvatarText}>{initialsOf(item.sender_name)}</Text>
                        </View>
                      )}
                    </View>
                  ) : null}
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                    <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{item.message}</Text>
                    <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>{timeLabel(item.created_at)}</Text>
                  </View>
                </View>
              </View>
            );
          })}

          {thread.length <= 1 ? (
            <View style={styles.startHint}>
              <Ionicons name="chatbubbles-outline" size={26} color="#A0B0A7" />
              <Text style={styles.startHintText}>Say hello to {counterpartName.split(' ')[0]} 👋</Text>
            </View>
          ) : null}
        </ScrollView>

        {/* INPUT BAR OR BLOCKED NOTICE */}
        {canChat ? (
          <View style={[styles.inputBar, { paddingBottom: bottomInset + 6 }]}>
            <TextInput
              style={styles.input}
              placeholder="Type a message…"
              placeholderTextColor="#A0B0A7"
              value={reply}
              onChangeText={setReply}
              multiline
              textAlignVertical="center"
              maxLength={1000}
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!reply.trim() || sending) && styles.sendBtnDisabled]}
              onPress={sendReply}
              disabled={!reply.trim() || sending}
              activeOpacity={0.85}
            >
              {sending ? <ActivityIndicator color="#FFFFFF" size="small" /> :
                <Ionicons name="send" size={18} color="#FFFFFF" />}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={[styles.blockedBar, { paddingBottom: bottomInset + 6 }]}>
            <Ionicons name="lock-closed-outline" size={16} color="#8C6B1F" />
            <Text style={styles.blockedText}>{blockedReason}</Text>
          </View>
        )}
      </KeyboardAvoidingView>

      {/* INFO MODAL */}
      <Modal visible={infoVisible} transparent animationType="slide" onRequestClose={() => setInfoVisible(false)}>
        <View style={styles.modalRoot}>
          <TouchableOpacity style={styles.modalBackdrop} onPress={() => setInfoVisible(false)} activeOpacity={1} />
          <View style={[styles.modalSheet, { paddingBottom: bottomInset + 16 }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Inquiry details</Text>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 480 }}>
              <Text style={styles.infoLabel}>COUNTERPART</Text>
              <View style={styles.infoCard}>
                <InfoRow icon="person-outline" label="Name" value={counterpartName} />
                <InfoRow icon="shield-checkmark-outline" label="Role" value={counterpartRole} />
                <InfoRow icon="location-outline" label="Location"
                  value={placeLabel({ district: counterpartDistrict, region: counterpartRegion, country: counterpartCountry })} />
                {counterpartPhone ? <InfoRow icon="call-outline" label="Phone" value={normalizePhone(counterpartPhone) ?? counterpartPhone} last /> : null}
              </View>

              <Text style={styles.infoLabel}>LISTING</Text>
              <View style={styles.infoCard}>
                <InfoRow icon="pricetag-outline" label="Title" value={pick(inquiry.listing_title, inquiry.product_name, '—')} />
                <InfoRow icon="leaf-outline" label="Product" value={`${inquiry.product_name} • ${inquiry.product_category}`} />
                <InfoRow icon="cash-outline" label="Price"
                  value={`${formatUGX(inquiry.listing_price, inquiry.listing_currency ?? 'UGX')}${inquiry.listing_price_unit ? ` / ${inquiry.listing_price_unit}` : ''}`} />
                <InfoRow icon="location-outline" label="Where"
                  value={placeLabel({ district: inquiry.listing_district, region: inquiry.listing_region, country: inquiry.listing_country })} last />
              </View>

              <Text style={styles.infoLabel}>REQUEST</Text>
              <View style={styles.infoCard}>
                {inquiry.quantity ? (
                  <InfoRow icon="layers-outline" label="Quantity" value={`${inquiry.quantity} ${inquiry.quantity_unit ?? ''}`} />
                ) : null}
                <InfoRow icon={contactIcon(inquiry.contact_method)} label="Preferred contact"
                  value={inquiry.contact_method.charAt(0).toUpperCase() + inquiry.contact_method.slice(1)} />
                <InfoRow icon="information-circle-outline" label="Status" value={tone.label} last />
              </View>

              <Text style={styles.infoLabel}>UPDATE STATUS</Text>
              <View style={styles.statusBtnRow}>
                <TouchableOpacity
                  style={[styles.statusBtn, inquiry.status === 'responded' && styles.statusBtnActive]}
                  onPress={() => changeStatus('mark_responded')} activeOpacity={0.85}
                >
                  <Ionicons name="checkmark-done-outline" size={15}
                    color={inquiry.status === 'responded' ? '#FFFFFF' : BRAND_GREEN} />
                  <Text style={[styles.statusBtnText, inquiry.status === 'responded' && styles.statusBtnTextActive]}>
                    Responded
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.statusBtn, inquiry.status === 'closed' && styles.statusBtnActive]}
                  onPress={() => changeStatus('mark_closed')} activeOpacity={0.85}
                >
                  <Ionicons name="archive-outline" size={15}
                    color={inquiry.status === 'closed' ? '#FFFFFF' : BRAND_GREEN} />
                  <Text style={[styles.statusBtnText, inquiry.status === 'closed' && styles.statusBtnTextActive]}>
                    Closed
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setInfoVisible(false)} activeOpacity={0.85}>
              <Text style={styles.modalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* ---------- SMALL COMPONENTS ---------- */
function InfoRow({
  icon, label, value, last,
}: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.infoRow, last && styles.infoRowLast]}>
      <Ionicons name={icon} size={15} color={BRAND_GREEN} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <Text style={styles.infoRowLabel}>{label}</Text>
        <Text style={styles.infoRowValue}>{value}</Text>
      </View>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ECE5DD' },

  headerBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingBottom: 12,
    backgroundColor: BRAND_GREEN, gap: 8,
  },
  headerIconBtn: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  headerIconBtnWA: { backgroundColor: 'rgba(37,211,102,0.28)' },
  headerProfile: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EAF0EC' },
  headerAvatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.25)' },
  headerAvatarText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  headerNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headerName: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', flexShrink: 1 },
  headerSubName: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600', marginTop: 2 },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  headerSub: { fontSize: 11, color: 'rgba(255,255,255,0.85)', fontWeight: '600', marginTop: 2 },
  headerCenter: { flex: 1, alignItems: 'center' },

  listingStrip: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1, borderBottomColor: '#E4E4E4',
  },
  stripImage: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#EAF0EC' },
  stripImageFallback: { alignItems: 'center', justifyContent: 'center' },
  stripTitle: { fontSize: 13, fontWeight: '800', color: '#1A3326' },
  stripMeta: { fontSize: 11.5, color: BRAND_GREEN, fontWeight: '700', marginTop: 2 },

  thread: { flex: 1, backgroundColor: '#ECE5DD' },
  threadContent: { padding: 14, gap: 8 },

  dayChipWrap: { alignItems: 'center', marginVertical: 8 },
  dayChip: { backgroundColor: 'rgba(255,255,255,0.85)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  dayChipText: { fontSize: 10.5, fontWeight: '700', color: '#54656F', letterSpacing: 0.4 },

  msgRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  msgRowMine: { justifyContent: 'flex-end' },
  msgRowTheirs: { justifyContent: 'flex-start' },
  msgAvatarWrap: { marginBottom: 4 },
  msgAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#EAF0EC' },
  msgAvatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND_GREEN },
  msgAvatarText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },

  bubble: { maxWidth: '78%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  bubbleTheirs: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 3 },
  bubbleMine: { backgroundColor: '#DCF8C6', borderTopRightRadius: 3 },
  bubbleText: { fontSize: 15, lineHeight: 20, color: '#111B21', letterSpacing: 0.1 },
  bubbleTextMine: { color: '#111B21' },
  bubbleTime: { fontSize: 10, color: '#667781', marginTop: 3, fontWeight: '600', textAlign: 'right' },
  bubbleTimeMine: { color: '#54656F' },

  startHint: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  startHintText: { fontSize: 13, color: '#7A8A81', fontWeight: '600' },

  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: 10, paddingTop: 8,
    backgroundColor: '#F0F2F5',
    borderTopWidth: 1, borderTopColor: '#E4E4E4',
  },
  input: {
    flex: 1, minHeight: 44, maxHeight: 120,
    backgroundColor: '#FFFFFF', borderRadius: 22,
    paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10,
    fontSize: 15, color: '#111B21',
  },
  sendBtn: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.5 },

  blockedBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, paddingTop: 12,
    backgroundColor: '#FFF7E6',
    borderTopWidth: 1, borderTopColor: '#F0DFB3',
  },
  blockedText: { flex: 1, color: '#8C6B1F', fontSize: 12.5, fontWeight: '700', lineHeight: 17 },

  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(6,30,18,0.55)' },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: 20, paddingTop: 12,
  },
  modalHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D4DDD8', marginBottom: 12 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#102A1C', marginBottom: 12 },
  modalCloseBtn: { height: 50, borderRadius: 12, backgroundColor: '#F4F9F5', alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  modalCloseText: { color: BRAND_GREEN, fontSize: 14.5, fontWeight: '800' },

  infoLabel: { fontSize: 10.5, fontWeight: '800', color: BRAND_GREEN, letterSpacing: 1, marginTop: 14, marginBottom: 6 },
  infoCard: { backgroundColor: '#F9FCFA', borderWidth: 1, borderColor: '#E8EFEB', borderRadius: 12, paddingHorizontal: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F0F5F2' },
  infoRowLast: { borderBottomWidth: 0 },
  infoRowLabel: { fontSize: 10.5, color: '#8C9A93', fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  infoRowValue: { fontSize: 14, color: '#1A3326', fontWeight: '700', marginTop: 2, lineHeight: 19 },

  statusBtnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  statusBtn: {
    flex: 1, height: 46, borderRadius: 12,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CFE7D6',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  statusBtnActive: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },
  statusBtnText: { color: BRAND_GREEN, fontSize: 13, fontWeight: '800' },
  statusBtnTextActive: { color: '#FFFFFF' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  centerTitle: { fontSize: 16, fontWeight: '800', color: '#1A3326', textAlign: 'center' },
  centerText: { fontSize: 13, color: '#7A8A81', textAlign: 'center', maxWidth: 280, lineHeight: 19 },
  errorIconCircle: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#FBEDED', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  errorCode: {
    fontSize: 11, fontWeight: '800', color: '#D45454', letterSpacing: 1.2,
    backgroundColor: '#FBEDED', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6,
  },
  retryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    height: 50, paddingHorizontal: 24, borderRadius: 12, backgroundColor: BRAND_GREEN, marginTop: 12,
  },
  retryBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800', letterSpacing: 0.3 },
  secondaryLink: { marginTop: 10, paddingVertical: 8, paddingHorizontal: 16 },
  secondaryLinkText: { color: '#7A8A81', fontSize: 13, fontWeight: '700' },
});