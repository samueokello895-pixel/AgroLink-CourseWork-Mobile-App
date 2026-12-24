// app/inquiries.tsx — Inquiries list (chat history)
// • View-only screen for received/sent inquiries.
// • No manual "Send Inquiry" button — that action lives on /listing/[id]
//   and is only enabled for BUYERS.
// • Farmers see only received inquiries; buyers see only sent.
// • The SendInquirySheet still exists as the deep-link target from
//   /listing/[id]?action=new, but it hard-blocks farmers.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../lib/store';

const INQUIRIES_API = 'https://communitybuzzspace.com/agroinquiries.php';
const BRAND_GREEN   = '#0F7A48';

/* =========================================================
   ERROR CODES
========================================================= */
type AppError = { code: string; message: string; hint?: string };

const ERR = {
  NETWORK: {
    code: 'ERR_NET_001',
    message: 'No internet connection',
    hint: 'Check your network and try again.',
  } as AppError,
  TIMEOUT: {
    code: 'ERR_NET_002',
    message: 'Request timed out',
    hint: 'The server took too long to respond.',
  } as AppError,
  SERVER: {
    code: 'ERR_SRV_001',
    message: 'Server unavailable',
    hint: 'AgroLink is temporarily unavailable.',
  } as AppError,
  SERVER_JSON: {
    code: 'ERR_SRV_002',
    message: 'Invalid server response',
    hint: 'Please try again.',
  } as AppError,
  UNAUTHORIZED: {
    code: 'ERR_AUTH_401',
    message: 'Sign in required',
    hint: 'Please sign in to view your inquiries.',
  } as AppError,
  UNKNOWN: {
    code: 'ERR_UNK_000',
    message: 'Something went wrong',
    hint: 'Please try again.',
  } as AppError,
};

function toAppError(status: number, message?: string): AppError {
  if (status === 0) return ERR.NETWORK;
  if (status === 401) return ERR.UNAUTHORIZED;
  if (status >= 500) return ERR.SERVER;
  if (message) return { ...ERR.UNKNOWN, message };
  return ERR.UNKNOWN;
}

/* =========================================================
   TYPES
========================================================= */
type InquiryStatus = 'new' | 'read' | 'responded' | 'closed';
type ContactMethod = 'phone' | 'whatsapp' | 'chat';
type Box = 'all' | 'received' | 'sent';

type InquiryRow = {
  id: string;
  listing_id: string;
  buyer_id: string;
  farmer_id: string;
  message: string;
  quantity: number | null;
  quantity_unit: string | null;
  contact_method: ContactMethod;
  status: InquiryStatus;
  created_at: string;
  updated_at: string;

  listing_title: string | null;
  listing_image: string | null;
  listing_price: number | null;
  listing_currency: string | null;
  listing_price_unit: string | null;
  listing_quantity_unit: string | null;
  listing_district: string | null;
  listing_region: string | null;
  listing_country: string | null;
  listing_availability: string | null;
  listing_status: string | null;

  product_id: string;
  product_name: string;
  product_category: string;
  product_image_url: string | null;
  product_default_unit: string | null;

  buyer_user_id: string;
  buyer_first_name: string;
  buyer_last_name: string | null;
  buyer_profile_photo: string | null;
  buyer_phone: string | null;
  buyer_district: string | null;
  buyer_region: string | null;
  buyer_country: string | null;
  buyer_is_verified: number | string;

  farmer_user_id: string;
  farmer_first_name: string;
  farmer_last_name: string | null;
  farmer_profile_photo: string | null;
  farmer_phone: string | null;
  farmer_farm_name: string | null;
  farmer_business_name: string | null;
  farmer_district: string | null;
  farmer_region: string | null;
  farmer_country: string | null;
  farmer_is_verified: number | string;
};

type Tagged = InquiryRow & { __box: 'received' | 'sent' };

type SendDefaults = {
  listing_id?: string;
  listing_title?: string;
  listing_image?: string;
  listing_price?: string;
  listing_currency?: string;
  listing_price_unit?: string;
  quantity_unit?: string;
  product_name?: string;
  farmer_id?: string;
  farmer_name?: string;
};

/* =========================================================
   HELPERS
========================================================= */
function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

function statusTone(status: InquiryStatus) {
  switch (status) {
    case 'new':       return { bg: '#FDF3E4', fg: '#D78A22', label: 'New' };
    case 'read':      return { bg: '#E9F0F9', fg: '#2E6DB4', label: 'Read' };
    case 'responded': return { bg: '#EAF6EE', fg: BRAND_GREEN, label: 'Responded' };
    case 'closed':    return { bg: '#F0F5F2', fg: '#4B6156', label: 'Closed' };
  }
}

function contactIcon(m: ContactMethod): keyof typeof Ionicons.glyphMap {
  switch (m) {
    case 'whatsapp': return 'logo-whatsapp';
    case 'chat':     return 'chatbubble-outline';
    default:         return 'call-outline';
  }
}

function initialsOf(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/* =========================================================
   SCREEN
========================================================= */
export default function InquiriesScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    action?: string;
    listing_id?: string;
    listing_title?: string;
    listing_image?: string;
    listing_price?: string;
    listing_currency?: string;
    listing_price_unit?: string;
    listing_quantity_unit?: string;
    product_name?: string;
    farmer_id?: string;
    farmer_name?: string;
  }>();

  /* ---------- ROLE ---------- */
  const rawRole = String(
    (user as any)?.role ??
      (user as any)?.user_type ??
      (user as any)?.account_type ??
      '',
  ).toLowerCase();

  const hasFarmer  = /farmer|seller/.test(rawRole);
  const hasBuyer   = /buyer|customer/.test(rawRole) || !hasFarmer;
  const bothRoles  = hasFarmer && hasBuyer;
  const farmerOnly = hasFarmer && !hasBuyer;
  const buyerOnly  = hasBuyer  && !hasFarmer;

  /* ---------- STATE ---------- */
  const [box, setBox]         = useState<Box>(
    farmerOnly ? 'received' : buyerOnly ? 'sent' : 'all',
  );
  const [search, setSearch]   = useState('');

  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]           = useState<AppError | null>(null);

  const [received, setReceived] = useState<InquiryRow[]>([]);
  const [sent, setSent]         = useState<InquiryRow[]>([]);

  /* ---------- SEND SHEET (deep-link only) ---------- */
  const [showForm, setShowForm]         = useState(false);
  const [formDefaults, setFormDefaults] = useState<SendDefaults>({});

  /** Guard so we don't re-open the same listing on every render */
  const lastAutoListingIdRef = useRef<string | null>(null);

  /**
   * DEEP-LINK AUTO-OPEN
   * Only buyers may reach this path — /listing/[id] only routes buyers
   * here when they tap "Send Inquiry". Farmers are blocked upstream.
   * We double-guard here in case of a stale link.
   */
  useEffect(() => {
    const action = params.action;
    const listingId = params.listing_id;

    if (action !== 'new' || !listingId) return;
    if (lastAutoListingIdRef.current === listingId) return;

    // Hard guard — farmers cannot open the send sheet.
    if (farmerOnly) {
      lastAutoListingIdRef.current = listingId;
      Alert.alert(
        'Buyers only',
        'In-app chat is only available to buyers. You can still call or WhatsApp farmers directly from a listing.',
      );
      return;
    }

    lastAutoListingIdRef.current = listingId;

    setFormDefaults({
      listing_id:          listingId,
      listing_title:       params.listing_title ?? '',
      listing_image:       params.listing_image ?? '',
      listing_price:       params.listing_price ?? '',
      listing_currency:    params.listing_currency ?? 'UGX',
      listing_price_unit:  params.listing_price_unit ?? '',
      quantity_unit:       params.listing_quantity_unit ?? '',
      product_name:        params.product_name ?? '',
      farmer_id:           params.farmer_id ?? '',
      farmer_name:         params.farmer_name ?? '',
    });
    setShowForm(true);
  }, [
    farmerOnly,
    params.action,
    params.listing_id,
    params.listing_title,
    params.listing_image,
    params.listing_price,
    params.listing_currency,
    params.listing_price_unit,
    params.listing_quantity_unit,
    params.product_name,
    params.farmer_id,
    params.farmer_name,
  ]);

  const closeForm = () => {
    setShowForm(false);
    setFormDefaults({});
    lastAutoListingIdRef.current = null;
  };

  /* ---------- LOAD ---------- */
  const load = useCallback(
    async (silent = false) => {
      if (!user?.id) {
        setError(ERR.UNAUTHORIZED);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!silent) setLoading(true);
      setError(null);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      try {
        const qs = new URLSearchParams();
        qs.append('user_id', String(user.id));
        qs.append('box', 'all');
        if (search.trim()) qs.append('q', search.trim());

        const res = await fetch(`${INQUIRIES_API}?${qs.toString()}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        clearTimeout(timeout);

        const text = await res.text();

        let json: any;
        try {
          json = JSON.parse(text);
        } catch {
          setError(ERR.SERVER_JSON);
          return;
        }

        if (!res.ok) {
          setError(toAppError(res.status, json?.message));
          return;
        }

        if (!json?.success) {
          setError(
            json?.message
              ? { ...ERR.UNKNOWN, message: json.message }
              : ERR.UNKNOWN,
          );
          return;
        }

        setReceived(json.received ?? []);
        setSent(json.sent ?? []);
        setError(null);
      } catch (e: any) {
        clearTimeout(timeout);
        setError(e?.name === 'AbortError' ? ERR.TIMEOUT : ERR.NETWORK);
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id, search],
  );

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load(true);
  };

  /* ---------- COMBINED LIST (role-filtered) ---------- */
  const combined = useMemo<Tagged[]>(() => {
    const taggedReceived: Tagged[] = received.map((r) => ({ ...r, __box: 'received' }));
    const taggedSent: Tagged[]     = sent.map((r) => ({ ...r, __box: 'sent' }));

    let merged: Tagged[];
    if (farmerOnly)      merged = taggedReceived;
    else if (buyerOnly)  merged = taggedSent;
    else                 merged =
      box === 'received' ? taggedReceived
      : box === 'sent'   ? taggedSent
      : [...taggedReceived, ...taggedSent];

    return merged.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [received, sent, box, farmerOnly, buyerOnly]);

  /* ---------- OPEN DETAIL ---------- */
  const openInquiry = (item: InquiryRow) => {
    router.push({ pathname: '/inquiries/[id]', params: { id: item.id } });
  };

  /* ---------- LIST COUNTS ---------- */
  const tabCount = (b: Box) =>
    b === 'all' ? received.length + sent.length
    : b === 'received' ? received.length
    : sent.length;

  /* ---------- EMPTY COPY ---------- */
  const emptyTitle = search
    ? 'No matches'
    : farmerOnly
    ? 'No inquiries received yet'
    : buyerOnly
    ? 'No inquiries sent yet'
    : 'No inquiries yet';

  const emptyText = search
    ? 'Try a different name, product, or message.'
    : farmerOnly
    ? 'Buyer inquiries about your listings will appear here.'
    : buyerOnly
    ? 'Open any listing and tap "Send Inquiry" to start a conversation.'
    : 'Your farmer and buyer inquiries will appear here.';

  /* =========================================================
     RENDER: card
  ========================================================= */
  const renderCard = ({ item }: { item: Tagged }) => {
    const isReceived = item.__box === 'received';

    const counterpartName = isReceived
      ? `${item.buyer_first_name} ${item.buyer_last_name ?? ''}`.trim()
      : item.farmer_farm_name ??
        item.farmer_business_name ??
        `${item.farmer_first_name} ${item.farmer_last_name ?? ''}`.trim();

    const counterpartPhoto = isReceived
      ? item.buyer_profile_photo
      : item.farmer_profile_photo;

    const counterpartDistrict = isReceived ? item.buyer_district : item.farmer_district;
    const counterpartRegion   = isReceived ? item.buyer_region   : item.farmer_region;
    const counterpartVerified = Boolean(
      Number(isReceived ? item.buyer_is_verified : item.farmer_is_verified),
    );

    const tone = statusTone(item.status);
    const location = [counterpartDistrict, counterpartRegion].filter(Boolean).join(', ');

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => openInquiry(item)}
        activeOpacity={0.85}
      >
        {/* Top row */}
        <View style={styles.cardTop}>
          {counterpartPhoto ? (
            <Image source={{ uri: counterpartPhoto }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarText}>
                {initialsOf(counterpartName) || 'AG'}
              </Text>
            </View>
          )}

          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={styles.nameRow}>
              <Text style={styles.personName} numberOfLines={1}>
                {counterpartName}
              </Text>
              {counterpartVerified ? (
                <Ionicons name="shield-checkmark" size={13} color={BRAND_GREEN} />
              ) : null}
            </View>
            <View style={styles.metaRow}>
              {bothRoles ? (
                <View
                  style={[
                    styles.directionChip,
                    isReceived ? styles.directionIn : styles.directionOut,
                  ]}
                >
                  <Ionicons
                    name={isReceived ? 'arrow-down' : 'arrow-up'}
                    size={10}
                    color={isReceived ? BRAND_GREEN : '#D78A22'}
                  />
                  <Text
                    style={[
                      styles.directionText,
                      { color: isReceived ? BRAND_GREEN : '#D78A22' },
                    ]}
                  >
                    {isReceived ? 'RECEIVED' : 'SENT'}
                  </Text>
                </View>
              ) : null}
              {location ? (
                <Text style={styles.locationText} numberOfLines={1}>
                  • {location}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
            <Text style={[styles.statusChipText, { color: tone.fg }]}>
              {tone.label}
            </Text>
          </View>
        </View>

        {/* Listing row */}
        <View style={styles.listingRow}>
          {item.listing_image ? (
            <Image source={{ uri: item.listing_image }} style={styles.listingImage} />
          ) : (
            <View style={[styles.listingImage, styles.listingFallback]}>
              <Ionicons name="image-outline" size={20} color="#CFD9D3" />
            </View>
          )}

          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.listingTitle} numberOfLines={1}>
              {item.listing_title ?? item.product_name}
            </Text>
            <Text style={styles.listingMeta} numberOfLines={1}>
              {item.product_name} • {item.product_category}
            </Text>
          </View>

          <Text style={styles.timeText}>{timeAgo(item.created_at)}</Text>
        </View>

        {/* Message */}
        <Text style={styles.message} numberOfLines={2}>
          {item.message}
        </Text>

        {/* Footer */}
        <View style={styles.cardBottom}>
          {item.quantity ? (
            <View style={styles.footerItem}>
              <Ionicons name="layers-outline" size={12} color="#7A8A81" />
              <Text style={styles.footerText}>
                {item.quantity} {item.quantity_unit ?? ''}
              </Text>
            </View>
          ) : null}

          <View style={styles.footerItem}>
            <Ionicons
              name={contactIcon(item.contact_method)}
              size={12}
              color="#7A8A81"
            />
            <Text style={styles.footerText}>
              {item.contact_method.charAt(0).toUpperCase() +
                item.contact_method.slice(1)}
            </Text>
          </View>

          <View style={{ flex: 1 }} />

          <Text style={styles.viewText}>View</Text>
          <Ionicons name="chevron-forward" size={14} color={BRAND_GREEN} />
        </View>
      </TouchableOpacity>
    );
  };

  /* =========================================================
     RENDER
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />

      {/* ============ GREEN HEADER ============ */}
      <View style={[styles.headerBar, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity
          style={styles.headerIconBtn}
          onPress={() => router.back()}
          activeOpacity={0.85}
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Inquiries</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {loading
              ? 'Loading…'
              : farmerOnly
              ? `${received.length} received`
              : buyerOnly
              ? `${sent.length} sent`
              : `${combined.length} ${
                  combined.length === 1 ? 'message' : 'messages'
                }`}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.headerIconBtn}
          onPress={() => load()}
          activeOpacity={0.85}
        >
          <Ionicons name="refresh-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* ============ SCROLL ============ */}
      <View style={{ flex: 1 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={BRAND_GREEN}
            />
          }
        >
          {/* Search */}
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color="#8C9A93" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search inquiries..."
              placeholderTextColor="#A0B0A7"
              value={search}
              onChangeText={setSearch}
              returnKeyType="search"
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={18} color="#8C9A93" />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Tabs — only shown when the user has both roles */}
          {bothRoles ? (
            <View style={styles.tabs}>
              {(['all', 'received', 'sent'] as Box[]).map((b) => {
                const active = box === b;
                return (
                  <TouchableOpacity
                    key={b}
                    style={[styles.tab, active && styles.tabActive]}
                    onPress={() => setBox(b)}
                    activeOpacity={0.85}
                  >
                    <Text
                      style={[styles.tabText, active && styles.tabTextActive]}
                    >
                      {b === 'all' ? 'All' : b === 'received' ? 'Received' : 'Sent'}
                    </Text>
                    <View
                      style={[styles.tabCount, active && styles.tabCountActive]}
                    >
                      <Text
                        style={[
                          styles.tabCountText,
                          active && styles.tabCountTextActive,
                        ]}
                      >
                        {tabCount(b)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            /* Single-role banner */
            <View style={styles.roleBanner}>
              <Ionicons
                name={farmerOnly ? 'leaf-outline' : 'cart-outline'}
                size={15}
                color={BRAND_GREEN}
              />
              <Text style={styles.roleBannerText}>
                {farmerOnly
                  ? 'You are signed in as a farmer — only inquiries you receive are shown.'
                  : 'You are signed in as a buyer — only inquiries you sent are shown.'}
              </Text>
            </View>
          )}

          {/* Error */}
          {error ? (
            <View style={styles.errorBox}>
              <View style={styles.errorIconCircle}>
                <Ionicons name="cloud-offline-outline" size={28} color="#D45454" />
              </View>
              <Text style={styles.errorCode}>{error.code}</Text>
              <Text style={styles.errorTitle}>{error.message}</Text>
              {error.hint ? (
                <Text style={styles.errorHint}>{error.hint}</Text>
              ) : null}
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => load()}
                activeOpacity={0.85}
              >
                <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
                <Text style={styles.retryText}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Loading */}
          {loading && !error ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator color={BRAND_GREEN} />
              <Text style={styles.loadingText}>Loading inquiries…</Text>
            </View>
          ) : null}

          {/* List */}
          {!loading && !error ? (
            combined.length === 0 ? (
              <View style={styles.emptyWrap}>
                <View style={styles.emptyIcon}>
                  <Ionicons
                    name="chatbubbles-outline"
                    size={38}
                    color={BRAND_GREEN}
                  />
                </View>
                <Text style={styles.emptyTitle}>{emptyTitle}</Text>
                <Text style={styles.emptyText}>{emptyText}</Text>

                {!farmerOnly ? (
                  <TouchableOpacity
                    style={styles.emptyBtn}
                    onPress={() => router.push('/market')}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="storefront-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.emptyBtnText}>Browse market</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              <FlatList
                data={combined as any}
                keyExtractor={(item) => item.id}
                renderItem={renderCard as any}
                scrollEnabled={false}
                contentContainerStyle={styles.list}
              />
            )
          ) : null}

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>

      {/* =========================================================
          SEND INQUIRY SHEET — deep-link only (from /listing/[id])
          Buyers only. Farmers are blocked both upstream and here.
         ========================================================= */}
      <SendInquirySheet
        visible={showForm}
        onClose={closeForm}
        onSent={() => {
          closeForm();
          load(true);
        }}
        userId={String(user?.id ?? '')}
        defaults={formDefaults}
      />
    </View>
  );
}

/* =========================================================
   SEND INQUIRY SHEET — auto-fills from the viewed listing
   Deep-link target only; not opened by any button on this screen.
========================================================= */
function SendInquirySheet({
  visible,
  onClose,
  onSent,
  userId,
  defaults,
}: {
  visible: boolean;
  onClose: () => void;
  onSent: () => void;
  userId: string;
  defaults: SendDefaults;
}) {
  const insets = useSafeAreaInsets();

  const [listingId, setListingId]       = useState(defaults.listing_id ?? '');
  const [quantity, setQuantity]         = useState('');
  const [unit, setUnit]                 = useState(defaults.quantity_unit ?? '');
  const [method, setMethod]             = useState<ContactMethod>('chat');
  const [message, setMessage]           = useState('');
  const [sending, setSending]           = useState(false);
  const [errorMsg, setErrorMsg]         = useState<string | null>(null);
  const [successMsg, setSuccessMsg]     = useState<string | null>(null);

  /* Reset every time the sheet is opened with a fresh listing context */
  useEffect(() => {
    if (!visible) return;

    setListingId(defaults.listing_id ?? '');
    setUnit(defaults.quantity_unit ?? '');
    setQuantity('');
    setMethod('chat');
    setErrorMsg(null);
    setSuccessMsg(null);

    const title =
      defaults.listing_title || defaults.product_name || 'your listing';
    setMessage(`Hi, I'm interested in "${title}". Is it still available?`);
  }, [
    visible,
    defaults.listing_id,
    defaults.listing_title,
    defaults.product_name,
    defaults.quantity_unit,
  ]);

  const send = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!userId) {
      setErrorMsg('Please sign in to send an inquiry.');
      return;
    }
    if (!listingId.trim()) {
      setErrorMsg('A listing is required. Open this from a listing to auto-fill it.');
      return;
    }
    if (!message.trim() || message.trim().length < 5) {
      setErrorMsg('Please write a short message (at least 5 characters).');
      return;
    }

    setSending(true);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const body = {
        action: 'create',
        listing_id: listingId.trim(),
        buyer_id: userId,
        message: message.trim(),
        quantity: quantity.trim() || null,
        quantity_unit: unit.trim() || null,
        contact_method: method,
      };

      const res = await fetch(INQUIRIES_API, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      const text = await res.text();
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        setErrorMsg('Invalid response from server.');
        return;
      }

      if (!res.ok || !json?.success) {
        setErrorMsg(json?.message || 'Could not send inquiry.');
        return;
      }

      setSuccessMsg(
        json.duplicate
          ? 'You already sent an inquiry for this listing.'
          : 'Inquiry sent successfully.',
      );

      setTimeout(() => {
        onSent();
      }, 900);
    } catch (e: any) {
      clearTimeout(timeout);
      setErrorMsg(
        e?.name === 'AbortError'
          ? 'Request timed out. Please try again.'
          : 'Network error. Check your connection.',
      );
    } finally {
      setSending(false);
    }
  };

  const hasListing = Boolean(defaults.listing_id);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: 'flex-end' }}
        >
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}
          >
            {/* Sheet header */}
            <View style={styles.sheetHandle} />

            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTitle}>Send Inquiry</Text>
                <Text style={styles.sheetSub}>
                  {hasListing
                    ? 'Listing details auto-filled'
                    : 'Enter the listing ID to send an inquiry'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.sheetCloseBtn}
                onPress={onClose}
                activeOpacity={0.85}
              >
                <Ionicons name="close" size={20} color="#4B6156" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              {/* Auto-filled listing card */}
              {hasListing ? (
                <View style={styles.autoCard}>
                  {defaults.listing_image ? (
                    <Image
                      source={{ uri: defaults.listing_image }}
                      style={styles.autoImage}
                    />
                  ) : (
                    <View style={[styles.autoImage, styles.listingFallback]}>
                      <Ionicons name="image-outline" size={20} color="#CFD9D3" />
                    </View>
                  )}

                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.autoTitle} numberOfLines={1}>
                      {defaults.listing_title || defaults.product_name || 'Listing'}
                    </Text>
                    <View style={styles.autoMetaRow}>
                      {defaults.farmer_name ? (
                        <Text style={styles.autoMeta} numberOfLines={1}>
                          {defaults.farmer_name}
                        </Text>
                      ) : null}
                      {defaults.listing_price ? (
                        <Text style={styles.autoPrice}>
                          {defaults.listing_currency ?? ''}{' '}
                          {defaults.listing_price}
                          {defaults.listing_price_unit
                            ? ` / ${defaults.listing_price_unit}`
                            : ''}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.autoChip}>
                      <Ionicons name="lock-closed-outline" size={10} color={BRAND_GREEN} />
                      <Text style={styles.autoChipText}>
                        AUTO-FILLED · #{defaults.listing_id}
                      </Text>
                    </View>
                  </View>
                </View>
              ) : (
                /* Manual listing ID */
                <View style={styles.fieldBlock}>
                  <Text style={styles.fieldLabel}>Listing ID *</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={listingId}
                    onChangeText={setListingId}
                    placeholder="e.g. 1024"
                    placeholderTextColor="#A0B0A7"
                    autoCapitalize="none"
                    keyboardType="default"
                  />
                  <Text style={styles.fieldHint}>
                    Tip: open this form from a listing to auto-fill everything.
                  </Text>
                </View>
              )}

              {/* Quantity + unit */}
              <View style={styles.rowFields}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Quantity</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={quantity}
                    onChangeText={setQuantity}
                    placeholder="e.g. 10"
                    placeholderTextColor="#A0B0A7"
                    keyboardType="numeric"
                  />
                </View>
                <View style={{ width: 12 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Unit</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={unit}
                    onChangeText={setUnit}
                    placeholder="kg / bags"
                    placeholderTextColor="#A0B0A7"
                    autoCapitalize="none"
                  />
                </View>
              </View>

              {/* Contact method */}
              <Text style={[styles.fieldLabel, { marginTop: 14 }]}>
                Contact method
              </Text>
              <View style={styles.methodRow}>
                {(['chat', 'phone', 'whatsapp'] as ContactMethod[]).map((m) => {
                  const active = method === m;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.methodBtn, active && styles.methodBtnActive]}
                      onPress={() => setMethod(m)}
                      activeOpacity={0.85}
                    >
                      <Ionicons
                        name={contactIcon(m)}
                        size={15}
                        color={active ? '#FFFFFF' : '#4B6156'}
                      />
                      <Text
                        style={[
                          styles.methodText,
                          active && styles.methodTextActive,
                        ]}
                      >
                        {m.charAt(0).toUpperCase() + m.slice(1)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Message */}
              <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Message *</Text>
              <TextInput
                style={[styles.fieldInput, styles.messageInput]}
                value={message}
                onChangeText={setMessage}
                placeholder="Write your inquiry…"
                placeholderTextColor="#A0B0A7"
                multiline
                textAlignVertical="top"
              />

              {/* Inline error / success */}
              {errorMsg ? (
                <View style={styles.inlineError}>
                  <Ionicons name="alert-circle-outline" size={15} color="#D45454" />
                  <Text style={styles.inlineErrorText}>{errorMsg}</Text>
                </View>
              ) : null}
              {successMsg ? (
                <View style={styles.inlineSuccess}>
                  <Ionicons name="checkmark-circle-outline" size={15} color={BRAND_GREEN} />
                  <Text style={styles.inlineSuccessText}>{successMsg}</Text>
                </View>
              ) : null}
            </ScrollView>

            {/* Send button */}
            <TouchableOpacity
              style={[styles.sendBtn, sending && { opacity: 0.7 }]}
              onPress={send}
              disabled={sending}
              activeOpacity={0.9}
            >
              {sending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="paper-plane-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.sendBtnText}>Send inquiry</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  /* Green header */
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: BRAND_GREEN,
    gap: 8,
  },
  headerIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  headerSub: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '600',
    marginTop: 2,
    letterSpacing: 0.3,
  },

  scroll: { paddingBottom: 20 },

  /* Search */
  searchWrap: {
    height: 50,
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#1A3326' },

  /* Tabs */
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: 14,
    gap: 8,
  },
  tab: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tabActive: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4B6156',
    letterSpacing: 0.1,
  },
  tabTextActive: { color: '#FFFFFF' },
  tabCount: {
    minWidth: 22,
    paddingHorizontal: 6,
    height: 18,
    borderRadius: 999,
    backgroundColor: '#F0F5F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabCountActive: { backgroundColor: 'rgba(255,255,255,0.25)' },
  tabCountText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#4B6156',
  },
  tabCountTextActive: { color: '#FFFFFF' },

  /* Role banner (single-role users) */
  roleBanner: {
    marginHorizontal: 20,
    marginTop: 14,
    backgroundColor: '#EAF6EE',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D6EBDF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roleBannerText: {
    flex: 1,
    fontSize: 12,
    color: '#2F5B43',
    fontWeight: '600',
    lineHeight: 17,
  },

  /* List */
  list: { paddingHorizontal: 20, paddingTop: 16, gap: 12 },

  /* Card */
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    padding: 14,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#EAF0EC',
  },
  avatarFallback: {
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  personName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#1A3326',
    flexShrink: 1,
    letterSpacing: -0.1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 5,
  },
  directionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  directionIn: { backgroundColor: '#EAF6EE' },
  directionOut: { backgroundColor: '#FDF3E4' },
  directionText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  locationText: {
    fontSize: 11,
    color: '#7A8A81',
    fontWeight: '600',
    flexShrink: 1,
  },
  statusChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    marginLeft: 8,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  /* Listing row */
  listingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F0F5F2',
  },
  listingImage: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EAF0EC',
  },
  listingFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF0EC',
  },
  listingTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.1,
  },
  listingMeta: {
    fontSize: 11,
    color: '#7A8A81',
    marginTop: 2,
    fontWeight: '600',
  },
  timeText: {
    fontSize: 10.5,
    color: '#A0B0A7',
    fontWeight: '700',
    marginLeft: 8,
    letterSpacing: 0.2,
  },

  /* Message */
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#4B6156',
    marginTop: 12,
    letterSpacing: 0.1,
  },

  /* Footer */
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F5F2',
  },
  footerItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  footerText: {
    fontSize: 11,
    color: '#7A8A81',
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  viewText: {
    color: BRAND_GREEN,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  /* Error */
  errorBox: {
    marginHorizontal: 20,
    marginTop: 20,
    paddingVertical: 22,
    paddingHorizontal: 20,
    backgroundColor: '#FBEDED',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F4D4D4',
    alignItems: 'center',
  },
  errorIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  errorCode: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#D45454',
    letterSpacing: 1.2,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1A3326',
    marginTop: 10,
    textAlign: 'center',
  },
  errorHint: {
    fontSize: 12.5,
    color: '#7A8A81',
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  retryBtn: {
    marginTop: 16,
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  /* Loading */
  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 10,
  },
  loadingText: { color: '#7A8A81', fontSize: 12.5, fontWeight: '600' },

  /* Empty */
  emptyWrap: {
    alignItems: 'center',
    paddingHorizontal: 40,
    paddingVertical: 60,
  },
  emptyIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.2,
  },
  emptyText: {
    fontSize: 13,
    color: '#7A8A81',
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 280,
  },
  emptyBtn: {
    marginTop: 20,
    height: 46,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  emptyBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  /* Modal sheet */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 30, 20, 0.45)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    maxHeight: '92%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#DCE6E0',
    marginBottom: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.2,
  },
  sheetSub: {
    fontSize: 11.5,
    color: '#7A8A81',
    fontWeight: '600',
    marginTop: 2,
  },
  sheetCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F0F5F2',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Auto-filled listing card */
  autoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7FAF8',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    padding: 10,
  },
  autoImage: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#EAF0EC',
  },
  autoTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.1,
  },
  autoMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
    flexWrap: 'wrap',
  },
  autoMeta: {
    fontSize: 11,
    color: '#7A8A81',
    fontWeight: '600',
    flexShrink: 1,
  },
  autoPrice: {
    fontSize: 11.5,
    color: BRAND_GREEN,
    fontWeight: '800',
  },
  autoChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#EAF6EE',
  },
  autoChipText: {
    fontSize: 9,
    fontWeight: '800',
    color: BRAND_GREEN,
    letterSpacing: 0.4,
  },

  /* Field blocks */
  fieldBlock: { marginTop: 14 },
  rowFields: {
    flexDirection: 'row',
    marginTop: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4B6156',
    marginBottom: 6,
    letterSpacing: 0.2,
  },
  fieldInput: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E1EBE5',
    backgroundColor: '#FBFDFC',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#1A3326',
  },
  fieldHint: {
    fontSize: 11,
    color: '#8C9A93',
    marginTop: 6,
    fontWeight: '600',
  },
  messageInput: {
    minHeight: 100,
    paddingTop: 12,
  },

  /* Contact method buttons */
  methodRow: {
    flexDirection: 'row',
    gap: 8,
  },
  methodBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E1EBE5',
    backgroundColor: '#FBFDFC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  methodBtnActive: {
    backgroundColor: BRAND_GREEN,
    borderColor: BRAND_GREEN,
  },
  methodText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#4B6156',
    letterSpacing: 0.1,
  },
  methodTextActive: { color: '#FFFFFF' },

  /* Inline error / success */
  inlineError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    backgroundColor: '#FBEDED',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#F4D4D4',
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 12,
    color: '#B63B3B',
    fontWeight: '600',
  },
  inlineSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    backgroundColor: '#EAF6EE',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#D6EBDF',
  },
  inlineSuccessText: {
    flex: 1,
    fontSize: 12,
    color: BRAND_GREEN,
    fontWeight: '700',
  },

  /* Send button */
  sendBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  sendBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});