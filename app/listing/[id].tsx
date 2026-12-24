// app/listing/[id].tsx — Green header + production errors + retry + full gallery
//                       + real inquiry stats from the inquiries table
//                       + role-aware CTA (only BUYERS can send inquiries;
//                         farmers viewing other farmers get Call/WhatsApp only)
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  FlatList,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/store';
import LoginPrompt from '../../components/LoginPrompt';

const { width, height } = Dimensions.get('window');
const HERO_HEIGHT = Math.round(width * 0.75);
const THUMB_SIZE = 72;
const OTHER_CARD_WIDTH = 160;

const DETAIL_API = 'https://communitybuzzspace.com/agrodetail.php';
const API_ORIGIN = 'https://communitybuzzspace.com';

const DEFAULT_COUNTRY_CODE = '256';

const BRAND_GREEN = '#0F7A48';
const BRAND_GREEN_DARK = '#0A5C36';

/* =========================================================
   ERROR CODES — production reference IDs
========================================================= */
type AppError = {
  code: string;
  message: string;
  hint?: string;
};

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
    hint: 'AgroLink is temporarily unavailable. Try again shortly.',
  } as AppError,
  SERVER_JSON: {
    code: 'ERR_SRV_002',
    message: 'Invalid server response',
    hint: 'The server returned an unexpected payload.',
  } as AppError,
  BAD_REQUEST: {
    code: 'ERR_REQ_001',
    message: 'Could not load this listing',
    hint: 'The request may be malformed.',
  } as AppError,
  NOT_FOUND: {
    code: 'ERR_LIST_404',
    message: 'Listing not found',
    hint: 'This listing may have been removed.',
  } as AppError,
  UNKNOWN: {
    code: 'ERR_UNK_000',
    message: 'Something went wrong',
    hint: 'Please try again. If it persists, contact support.',
  } as AppError,
};

function toAppError(status: number, message?: string): AppError {
  if (status === 0) return ERR.NETWORK;
  if (status === 404) return ERR.NOT_FOUND;
  if (status >= 500) return ERR.SERVER;
  if (status >= 400) {
    return {
      ...ERR.BAD_REQUEST,
      message: message || ERR.BAD_REQUEST.message,
    };
  }
  if (message) {
    return { ...ERR.UNKNOWN, message };
  }
  return ERR.UNKNOWN;
}

/* =========================================================
   PHONE NORMALIZER
========================================================= */
function normalizePhone(
  raw: string | null | undefined,
  countryCode: string = DEFAULT_COUNTRY_CODE,
): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  const hasPlus = s.startsWith('+');
  let digits = s.replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith(countryCode)) return `+${digits}`;
  if (digits.startsWith('0')) return `+${countryCode}${digits.slice(1)}`;
  if (hasPlus) return `+${digits}`;
  return `+${countryCode}${digits}`;
}

function normalizePhoneForWhatsApp(
  raw: string | null | undefined,
  countryCode: string = DEFAULT_COUNTRY_CODE,
): string | null {
  const normalized = normalizePhone(raw, countryCode);
  return normalized ? normalized.replace(/^\+/, '') : null;
}

/* =========================================================
   IMAGE RESOLVER
========================================================= */
function resolveImageUrl(url: string | null | undefined): string | null {
  if (url == null) return null;
  const raw = String(url).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  const clean = '/' + raw.replace(/^\/+/, '');
  return `${API_ORIGIN}${clean}`;
}

/* =========================================================
   TYPES
========================================================= */
type InquiryStats = {
  total: number;
  new: number;
  read: number;
  responded: number;
  closed: number;
  phone: number;
  whatsapp: number;
  chat: number;
};

type FarmerInquiryStats = InquiryStats & {
  listings_with_inquiries: number;
  response_rate: number; // 0..1
};

const EMPTY_STATS: InquiryStats = {
  total: 0,
  new: 0,
  read: 0,
  responded: 0,
  closed: 0,
  phone: 0,
  whatsapp: 0,
  chat: 0,
};

type ListingDetail = {
  id: string;
  title: string;
  description: string | null;
  quantity: string | number | null;
  quantity_unit: string | null;
  price: string | number;
  currency: string;
  price_unit: string | null;
  minimum_quantity: string | number | null;
  country: string | null;
  region: string | null;
  district: string | null;
  subcounty: string | null;
  parish: string | null;
  village: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  image1: string | null;
  image2: string | null;
  image3: string | null;
  image4: string | null;
  image5: string | null;
  images: string[];
  cover_image: string | null;
  has_image: boolean;
  availability: string;
  status: string;
  views: number;
  inquiries: number;
  favorites: number;
  published_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;

  /* real inquiry counts */
  inquiry_count: number;
  inquiry_stats: InquiryStats;

  product_id: string;
  product_name: string;
  product_category: string;
  product_description: string | null;
  product_image_url: string | null;
  product_default_unit: string | null;

  farmer_id: string;
  farmer_first_name: string;
  farmer_last_name: string | null;
  farmer_profile_photo: string | null;
  farmer_phone: string | null;
  farmer_alternative_phone: string | null;
  farmer_email: string | null;
  farmer_farm_name: string | null;
  farmer_business_name: string | null;
  farmer_farm_description: string | null;
  farmer_country: string | null;
  farmer_region: string | null;
  farmer_district: string | null;
  farmer_subcounty: string | null;
  farmer_parish: string | null;
  farmer_village: string | null;
  farmer_latitude: string | number | null;
  farmer_longitude: string | number | null;
  farmer_is_verified: number | string;
  farmer_verification_status: string;
  farmer_created_at: string;
};

type OtherListing = {
  id: string;
  title: string;
  price: string | number;
  currency: string;
  price_unit: string | null;
  quantity: string | number | null;
  quantity_unit: string | null;
  district: string | null;
  region: string | null;
  country: string | null;
  image1: string | null;
  image2: string | null;
  image3: string | null;
  image4: string | null;
  image5: string | null;
  images: string[];
  cover_image: string | null;
  has_image: boolean;
  availability: string;
  product_name: string;
  product_category: string;
  product_image_url: string | null;
  published_at: string | null;
  created_at: string;

  /* real inquiry count for this listing */
  inquiry_count: number;
  inquiry_stats: InquiryStats;
};

/* =========================================================
   HELPERS
========================================================= */
function formatUGX(value: string | number, currency = 'UGX') {
  const n = Number(value);
  if (!isFinite(n)) return `${currency} 0`;
  return `${currency} ${Math.round(n).toLocaleString('en-US')}`;
}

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

function placeLabel(obj: {
  district?: string | null;
  region?: string | null;
  country?: string | null;
}) {
  return (
    [obj.district, obj.region].filter(Boolean).join(', ') ||
    obj.country ||
    'Uganda'
  );
}

function fullPlaceLabel(obj: {
  village?: string | null;
  parish?: string | null;
  subcounty?: string | null;
  district?: string | null;
  region?: string | null;
  country?: string | null;
}) {
  const parts = [
    obj.village,
    obj.parish,
    obj.subcounty,
    obj.district,
    obj.region,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : obj.country ?? 'Uganda';
}

/* =========================================================
   FULL SCREEN VERTICAL GALLERY
========================================================= */
function FullScreenGallery({
  visible,
  images,
  initialIndex = 0,
  onClose,
}: {
  visible: boolean;
  images: string[];
  initialIndex?: number;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(initialIndex);
  const fade = useRef(new Animated.Value(0)).current;
  const listRef = useRef<FlatList<string>>(null);

  useEffect(() => {
    if (visible) {
      setIndex(initialIndex);
      setTimeout(() => {
        listRef.current?.scrollToOffset({
          offset: initialIndex * height,
          animated: false,
        });
      }, 40);
      Animated.timing(fade, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(fade, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, initialIndex, fade]);

  const goPrev = () => {
    if (index <= 0) return;
    const next = index - 1;
    listRef.current?.scrollToOffset({
      offset: next * height,
      animated: true,
    });
  };

  const goNext = () => {
    if (index >= images.length - 1) return;
    const next = index + 1;
    listRef.current?.scrollToOffset({
      offset: next * height,
      animated: true,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.galleryRoot}>
        <StatusBar barStyle="light-content" backgroundColor="#000" />

        <Animated.View style={{ flex: 1, opacity: fade }}>
          <FlatList
            ref={listRef}
            data={images}
            keyExtractor={(_, i) => String(i)}
            pagingEnabled
            showsVerticalScrollIndicator={false}
            getItemLayout={(_, i) => ({
              length: height,
              offset: height * i,
              index: i,
            })}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.y / height);
              setIndex(idx);
            }}
            renderItem={({ item }) => (
              <View style={styles.galleryPage}>
                <Image
                  source={{ uri: item }}
                  style={styles.galleryImage}
                  resizeMode="contain"
                />
              </View>
            )}
          />
        </Animated.View>

        <View style={[styles.galleryTopBar, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity
            style={styles.galleryIconBtn}
            onPress={onClose}
            activeOpacity={0.85}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.galleryCounter}>
            <Ionicons name="images-outline" size={12} color="#FFFFFF" />
            <Text style={styles.galleryCounterText}>
              {index + 1} / {images.length}
            </Text>
          </View>

          <View style={styles.galleryIconBtn} />
        </View>

        <View style={styles.galleryHint}>
          <Ionicons
            name="swap-vertical"
            size={16}
            color="rgba(255,255,255,0.85)"
          />
          <Text style={styles.galleryHintText}>SCROLL</Text>
        </View>

        {images.length > 1 ? (
          <>
            <TouchableOpacity
              style={[
                styles.galleryArrow,
                styles.galleryArrowUp,
                index === 0 && styles.galleryArrowDisabled,
              ]}
              onPress={goPrev}
              disabled={index === 0}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-up" size={22} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.galleryArrow,
                styles.galleryArrowDown,
                index === images.length - 1 && styles.galleryArrowDisabled,
              ]}
              onPress={goNext}
              disabled={index === images.length - 1}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </>
        ) : null}

        <View
          style={[
            styles.galleryBottomBar,
            { paddingBottom: insets.bottom + 12 },
          ]}
        >
          <View style={styles.galleryDotsRow}>
            {images.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.galleryDot,
                  i === index && styles.galleryDotActive,
                ]}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* =========================================================
   SCREEN
========================================================= */
export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const isGuest = !user;

  /* ---------- ROLE ---------- */
  const userRole = (user as any)?.role ?? null;
  const isFarmer = userRole === 'farmer';
  const isBuyer = userRole === 'buyer';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [otherListings, setOtherListings] = useState<OtherListing[]>([]);
  const [farmerStats, setFarmerStats] = useState<FarmerInquiryStats | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [promptVisible, setPromptVisible] = useState(false);
  const [galleryVisible, setGalleryVisible] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);

  const heroRef = useRef<FlatList<string>>(null);

  /* ---------- LOAD ---------- */
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      try {
        const url = `${DETAIL_API}?id=${encodeURIComponent(String(id ?? ''))}`;
        const res = await fetch(url, {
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

        if (!json?.success || !json?.listing) {
          setError(
            json?.message
              ? { ...ERR.UNKNOWN, message: json.message }
              : ERR.BAD_REQUEST,
          );
          return;
        }

        const detail: ListingDetail = {
          ...json.listing,
          cover_image: resolveImageUrl(json.listing.cover_image),
          images: (json.listing.images ?? [])
            .map((u: string) => resolveImageUrl(u))
            .filter((u: string | null): u is string => !!u),
          farmer_profile_photo: resolveImageUrl(
            json.listing.farmer_profile_photo,
          ),
          product_image_url: resolveImageUrl(json.listing.product_image_url),
          inquiry_count: Number(
            json.listing.inquiry_count ?? json.listing.inquiries ?? 0,
          ),
          inquiry_stats: json.listing.inquiry_stats ?? EMPTY_STATS,
        };

        const others: OtherListing[] = (json.other_listings ?? []).map(
          (o: any) => ({
            ...o,
            cover_image: resolveImageUrl(o.cover_image),
            images: (o.images ?? [])
              .map((u: string) => resolveImageUrl(u))
              .filter((u: string | null): u is string => !!u),
            product_image_url: resolveImageUrl(o.product_image_url),
            inquiry_count: Number(o.inquiry_count ?? o.inquiries ?? 0),
            inquiry_stats: o.inquiry_stats ?? EMPTY_STATS,
          }),
        );

        setListing(detail);
        setOtherListings(others);
        setFarmerStats(json.farmer_inquiry_stats ?? null);
        setActiveImage(0);
        setError(null);
      } catch (e: any) {
        clearTimeout(timeout);
        if (e?.name === 'AbortError') {
          setError(ERR.TIMEOUT);
        } else {
          setError(ERR.NETWORK);
        }
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load(true);
  };

  /* ---------- AUTH ---------- */
  const requireAuth = (action: () => void) => {
    if (isGuest) {
      setPromptVisible(true);
      return;
    }
    action();
  };

  /* =========================================================
     SEND INQUIRY — buyers only
     Farmers cannot open the inquiry chat with other farmers.
  ========================================================= */
  const sendInquiry = () =>
    requireAuth(() => {
      if (!listing) return;

      // Hard guard — farmers are not allowed to send inquiries.
      if (isFarmer) {
        Alert.alert(
          'Buyers only',
          'In-app chat is only available to buyers. You can still call or WhatsApp this farmer directly.',
        );
        return;
      }

      const farmerName =
        listing.farmer_farm_name ??
        listing.farmer_business_name ??
        `${listing.farmer_first_name} ${listing.farmer_last_name ?? ''}`.trim();

      const bestImage =
        listing.cover_image ??
        listing.images?.[0] ??
        listing.product_image_url ??
        '';

      router.push({
        pathname: '/inquiries',
        params: {
          action: 'new',
          listing_id: String(listing.id),
          listing_title: listing.title ?? listing.product_name ?? '',
          listing_image: bestImage,
          listing_price: String(listing.price ?? ''),
          listing_currency: listing.currency ?? 'UGX',
          listing_price_unit: listing.price_unit ?? '',
          listing_quantity_unit:
            listing.quantity_unit ?? listing.product_default_unit ?? '',
          product_name: listing.product_name ?? '',
          farmer_id: String(listing.farmer_id ?? ''),
          farmer_name: farmerName,
        },
      });
    });

  /* ---------- CALL ---------- */
  const callFarmer = () =>
    requireAuth(async () => {
      const raw =
        listing?.farmer_phone ?? listing?.farmer_alternative_phone ?? null;
      const tel = normalizePhone(raw);
      if (!tel) {
        Alert.alert(
          'No phone number',
          'This farmer has not provided a phone number.',
        );
        return;
      }
      const url = `tel:${tel}`;
      try {
        await Linking.openURL(url);
      } catch {
        Alert.alert('Cannot open dialer', `Please call ${tel} manually.`);
      }
    });

  /* ---------- WHATSAPP ---------- */
  const whatsappFarmer = () =>
    requireAuth(async () => {
      const raw =
        listing?.farmer_phone ?? listing?.farmer_alternative_phone ?? null;
      const wa = normalizePhoneForWhatsApp(raw);
      if (!wa) {
        Alert.alert(
          'No WhatsApp number',
          'This farmer has not provided a phone number.',
        );
        return;
      }
      const message = `Hello ${
        listing?.farmer_first_name ?? 'farmer'
      }, I saw your listing "${listing?.title ?? ''}" on AgroLink.`;
      const url = `https://wa.me/${wa}?text=${encodeURIComponent(message)}`;
      try {
        const supported = await Linking.canOpenURL(url);
        if (supported) await Linking.openURL(url);
        else
          Alert.alert(
            'WhatsApp not available',
            `Please message +${wa} manually on WhatsApp.`,
          );
      } catch {
        Alert.alert(
          'WhatsApp not available',
          `Please message +${wa} manually on WhatsApp.`,
        );
      }
    });

  const isOwner = !!user && !!listing && user.id === listing.farmer_id;

  const goToEdit = () => {
    if (!listing) return;
    router.push(`/listing/edit?id=${listing.id}`);
  };

  const openGallery = (index: number) => {
    setGalleryIndex(index);
    setGalleryVisible(true);
  };

  const jumpToHeroImage = (i: number) => {
    setActiveImage(i);
    heroRef.current?.scrollToOffset({
      offset: i * width,
      animated: true,
    });
  };

  /* =========================================================
     GREEN HEADER BAR (shared for loading / error / main)
  ========================================================= */
  const Header = ({
    title,
    right,
  }: {
    title: string;
    right?: React.ReactNode;
  }) => (
    <View style={[styles.headerBar, { paddingTop: insets.top + 10 }]}>
      <TouchableOpacity
        style={styles.headerIconBtn}
        onPress={() => router.back()}
        activeOpacity={0.85}
      >
        <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
      </TouchableOpacity>

      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>

      {right ? right : <View style={{ width: 42 }} />}
    </View>
  );

  /* ---------- LOADING ---------- */
  if (loading) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <Header title="Listing" />
        <View style={styles.center}>
          <ActivityIndicator color={BRAND_GREEN} />
          <Text style={styles.centerText}>Loading listing…</Text>
        </View>
      </View>
    );
  }

  /* ---------- ERROR ---------- */
  if (error || !listing) {
    const err = error ?? ERR.UNKNOWN;
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <Header title="Listing" />
        <View style={styles.center}>
          <View style={styles.errorIconCircle}>
            <Ionicons name="cloud-offline-outline" size={40} color="#D45454" />
          </View>

          <Text style={styles.errorCode}>{err.code}</Text>
          <Text style={styles.centerTitle}>{err.message}</Text>
          {err.hint ? (
            <Text style={styles.centerText}>{err.hint}</Text>
          ) : null}

          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => load()}
            activeOpacity={0.85}
          >
            <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
            <Text style={styles.retryBtnText}>Try again</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryLink}
            onPress={() => router.back()}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryLinkText}>Go back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* ---------- COMPUTED ---------- */
  const farmerName =
    listing.farmer_farm_name ??
    listing.farmer_business_name ??
    `${listing.farmer_first_name} ${listing.farmer_last_name ?? ''}`.trim();

  const verified = Boolean(Number(listing.farmer_is_verified));
  const imageCount = listing.images.length;

  const farmerInitials = (
    (listing.farmer_first_name?.[0] ?? '') +
    (listing.farmer_last_name?.[0] ?? '')
  ).toUpperCase();

  const displayPhone = normalizePhone(
    listing.farmer_phone ?? listing.farmer_alternative_phone,
  );

  const bottomInset = Math.max(insets.bottom, 12);

  // A farmer looking at another farmer's listing → chat disabled.
  const farmerViewingOtherFarmer = isFarmer && !isOwner;

  /* =========================================================
     RENDER
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />

      {/* GREEN HEADER */}
      <Header
        title={listing.product_name}
        right={
          isOwner ? (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={goToEdit}
              activeOpacity={0.85}
            >
              <Ionicons name="create-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {}}
              activeOpacity={0.85}
            >
              <Ionicons name="heart-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          )
        }
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: 100 + bottomInset },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={BRAND_GREEN}
          />
        }
      >
        {/* OWNER BANNER */}
        {isOwner ? (
          <TouchableOpacity
            style={styles.ownerBanner}
            onPress={goToEdit}
            activeOpacity={0.9}
          >
            <View style={styles.ownerBannerIcon}>
              <Ionicons name="construct-outline" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.ownerBannerTitle}>This is your listing</Text>
              <Text style={styles.ownerBannerText}>
                Update price, photos, stock, or availability
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        ) : null}

        {/* HERO */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => openGallery(activeImage)}
          style={styles.heroWrap}
        >
          {imageCount > 0 ? (
            <FlatList
              ref={heroRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              data={listing.images}
              keyExtractor={(_, i) => String(i)}
              onMomentumScrollEnd={(e) => {
                const idx = Math.round(e.nativeEvent.contentOffset.x / width);
                setActiveImage(idx);
              }}
              renderItem={({ item }) => (
                <Image
                  source={{ uri: item }}
                  style={styles.heroImage}
                  resizeMode="cover"
                />
              )}
            />
          ) : (
            <View style={[styles.heroImage, styles.heroFallback]}>
              <Ionicons name="image-outline" size={56} color="#CFD9D3" />
              <Text style={styles.heroFallbackText}>No image</Text>
            </View>
          )}

          <View style={styles.availabilityPill}>
            <View style={styles.availabilityDot} />
            <Text style={styles.availabilityText}>
              {listing.availability === 'available'
                ? 'IN STOCK'
                : listing.availability === 'limited'
                  ? 'LIMITED'
                  : listing.availability.replace('_', ' ').toUpperCase()}
            </Text>
          </View>

          {imageCount > 0 ? (
            <View style={styles.expandBadge}>
              <Ionicons name="expand-outline" size={12} color="#FFFFFF" />
              <Text style={styles.expandBadgeText}>TAP TO VIEW</Text>
            </View>
          ) : null}

          {imageCount > 1 ? (
            <View style={styles.imageCounter}>
              <Ionicons name="images-outline" size={12} color="#FFFFFF" />
              <Text style={styles.imageCounterText}>
                {activeImage + 1}/{imageCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        {/* THUMBNAILS */}
        {imageCount > 1 ? (
          <View style={styles.thumbStripWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbStrip}
            >
              {listing.images.map((uri, i) => {
                const active = i === activeImage;
                return (
                  <TouchableOpacity
                    key={i}
                    style={[styles.thumbBox, active && styles.thumbBoxActive]}
                    onPress={() => jumpToHeroImage(i)}
                    onLongPress={() => openGallery(i)}
                    activeOpacity={0.85}
                  >
                    <Image
                      source={{ uri }}
                      style={styles.thumbImage}
                      resizeMode="cover"
                    />
                    {i === 0 ? (
                      <View style={styles.thumbCoverTag}>
                        <Text style={styles.thumbCoverText}>COVER</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* BODY */}
        <View style={styles.body}>
          <View style={styles.badgeRow}>
            <View style={styles.categoryChip}>
              <Ionicons name="leaf-outline" size={11} color={BRAND_GREEN} />
              <Text style={styles.categoryChipText}>
                {listing.product_category}
              </Text>
            </View>
            <Text style={styles.timeText}>
              {timeAgo(listing.published_at ?? listing.created_at)}
            </Text>
          </View>

          <Text style={styles.title}>{listing.title}</Text>

          <View style={styles.priceRow}>
            <Text style={styles.price}>
              {formatUGX(listing.price, listing.currency)}
            </Text>
            {listing.price_unit ? (
              <Text style={styles.priceUnit}> / {listing.price_unit}</Text>
            ) : null}
          </View>

          <View style={styles.statsRow}>
            <StatCell
              icon="eye-outline"
              label="Views"
              value={String(listing.views)}
            />
            <StatCell
              icon="chatbubble-ellipses-outline"
              label="Inquiries"
              value={String(listing.inquiry_count)}
            />
            <StatCell
              icon="heart-outline"
              label="Saved"
              value={String(listing.favorites)}
            />
          </View>

          {/* Per-listing inquiry breakdown */}
          {listing.inquiry_count > 0 ? (
            <View style={styles.breakdownCard}>
              <View style={styles.breakdownHeader}>
                <Ionicons
                  name="analytics-outline"
                  size={14}
                  color={BRAND_GREEN}
                />
                <Text style={styles.breakdownTitle}>
                  This listing’s inquiries
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <BreakdownChip
                  label="New"
                  value={listing.inquiry_stats.new}
                  color="#D78A22"
                />
                <BreakdownChip
                  label="Read"
                  value={listing.inquiry_stats.read}
                  color="#2E6DB4"
                />
                <BreakdownChip
                  label="Replied"
                  value={listing.inquiry_stats.responded}
                  color={BRAND_GREEN}
                />
                <BreakdownChip
                  label="Closed"
                  value={listing.inquiry_stats.closed}
                  color="#8C9A93"
                />
              </View>
            </View>
          ) : null}

          <View style={styles.metaGrid}>
            <MetaCell
              icon="layers-outline"
              label="Quantity"
              value={
                listing.quantity
                  ? `${listing.quantity} ${listing.quantity_unit ?? ''}`.trim()
                  : '—'
              }
            />
            <MetaCell
              icon="cart-outline"
              label="Min order"
              value={
                listing.minimum_quantity
                  ? `${listing.minimum_quantity} ${
                      listing.quantity_unit ?? ''
                    }`.trim()
                  : '—'
              }
            />
          </View>

          <View style={styles.metaGrid}>
            <MetaCell
              icon="location-outline"
              label="Location"
              value={placeLabel({
                district: listing.district,
                region: listing.region,
                country: listing.country,
              })}
            />
            <MetaCell
              icon="calendar-outline"
              label="Listed"
              value={
                listing.published_at
                  ? new Date(listing.published_at).toLocaleDateString('en-GB')
                  : '—'
              }
            />
          </View>

          {listing.description ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Description</Text>
              <Text style={styles.sectionText}>{listing.description}</Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Full address</Text>
            <View style={styles.addressBlock}>
              <View style={styles.addressRow}>
                <Ionicons name="pin-outline" size={14} color={BRAND_GREEN} />
                <Text style={styles.addressText}>
                  {fullPlaceLabel({
                    village: listing.village,
                    parish: listing.parish,
                    subcounty: listing.subcounty,
                    district: listing.district,
                    region: listing.region,
                    country: listing.country,
                  })}
                </Text>
              </View>
              {listing.latitude != null && listing.longitude != null ? (
                <View style={styles.addressRow}>
                  <Ionicons
                    name="compass-outline"
                    size={14}
                    color={BRAND_GREEN}
                  />
                  <Text style={styles.addressText}>
                    {Number(listing.latitude).toFixed(4)},{' '}
                    {Number(listing.longitude).toFixed(4)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Sold by</Text>
            <View style={styles.farmerCard}>
              {listing.farmer_profile_photo ? (
                <Image
                  source={{ uri: listing.farmer_profile_photo }}
                  style={styles.farmerAvatar}
                />
              ) : (
                <View
                  style={[styles.farmerAvatar, styles.farmerAvatarFallback]}
                >
                  <Text style={styles.farmerAvatarText}>
                    {farmerInitials || 'AG'}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1 }}>
                <View style={styles.farmerNameRow}>
                  <Text style={styles.farmerName} numberOfLines={1}>
                    {farmerName}
                  </Text>
                  {verified ? (
                    <Ionicons
                      name="shield-checkmark"
                      size={15}
                      color={BRAND_GREEN}
                    />
                  ) : null}
                </View>

                <Text style={styles.farmerSub} numberOfLines={1}>
                  {listing.farmer_first_name} {listing.farmer_last_name ?? ''}
                </Text>

                <View style={styles.farmerMetaRow}>
                  <Ionicons
                    name="location-outline"
                    size={11}
                    color="#7A8A81"
                  />
                  <Text style={styles.farmerMetaText} numberOfLines={1}>
                    {placeLabel({
                      district: listing.farmer_district,
                      region: listing.farmer_region,
                      country: listing.farmer_country,
                    })}
                  </Text>
                </View>

                {displayPhone ? (
                  <View style={styles.farmerMetaRow}>
                    <Ionicons name="call-outline" size={11} color="#7A8A81" />
                    <Text style={styles.farmerMetaText} numberOfLines={1}>
                      {displayPhone}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* Inline contact chips — hidden for owner */}
            {!isOwner ? (
              <View style={styles.contactRow}>
                <TouchableOpacity
                  style={styles.contactChip}
                  onPress={callFarmer}
                  activeOpacity={0.85}
                >
                  <Ionicons name="call-outline" size={16} color={BRAND_GREEN} />
                  <Text style={styles.contactChipText}>Call</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.contactChip, styles.contactChipWA]}
                  onPress={whatsappFarmer}
                  activeOpacity={0.85}
                >
                  <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" />
                  <Text style={[styles.contactChipText, { color: '#FFFFFF' }]}>
                    WhatsApp
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Farmer-to-farmer policy note */}
            {farmerViewingOtherFarmer ? (
              <View style={styles.policyNote}>
                <Ionicons
                  name="information-circle-outline"
                  size={14}
                  color={BRAND_GREEN}
                />
                <Text style={styles.policyNoteText}>
                  In-app chat is only available to buyers. You can still
                  contact this farmer by Call or WhatsApp.
                </Text>
              </View>
            ) : null}

            {/* Farmer response record — from real inquiry table */}
            {farmerStats && farmerStats.total > 0 ? (
              <View style={styles.inquiryStatsCard}>
                <View style={styles.inquiryStatsHeader}>
                  <Ionicons
                    name="stats-chart-outline"
                    size={14}
                    color={BRAND_GREEN}
                  />
                  <Text style={styles.inquiryStatsTitle}>
                    Farmer response record
                  </Text>
                </View>

                <View style={styles.inquiryStatsGrid}>
                  <View style={styles.inquiryStatCell}>
                    <Text style={styles.inquiryStatValue}>
                      {farmerStats.total}
                    </Text>
                    <Text style={styles.inquiryStatLabel}>Total</Text>
                  </View>
                  <View style={styles.inquiryStatCell}>
                    <Text
                      style={[styles.inquiryStatValue, { color: '#D78A22' }]}
                    >
                      {farmerStats.new}
                    </Text>
                    <Text style={styles.inquiryStatLabel}>New</Text>
                  </View>
                  <View style={styles.inquiryStatCell}>
                    <Text
                      style={[styles.inquiryStatValue, { color: BRAND_GREEN }]}
                    >
                      {farmerStats.responded}
                    </Text>
                    <Text style={styles.inquiryStatLabel}>Replied</Text>
                  </View>
                  <View style={styles.inquiryStatCell}>
                    <Text style={styles.inquiryStatValue}>
                      {Math.round(farmerStats.response_rate * 100)}%
                    </Text>
                    <Text style={styles.inquiryStatLabel}>Rate</Text>
                  </View>
                </View>

                <View style={styles.inquiryMethodRow}>
                  {farmerStats.phone > 0 ? (
                    <View style={styles.inquiryMethodChip}>
                      <Ionicons
                        name="call-outline"
                        size={11}
                        color={BRAND_GREEN}
                      />
                      <Text style={styles.inquiryMethodText}>
                        {farmerStats.phone}
                      </Text>
                    </View>
                  ) : null}
                  {farmerStats.whatsapp > 0 ? (
                    <View style={styles.inquiryMethodChip}>
                      <Ionicons
                        name="logo-whatsapp"
                        size={11}
                        color="#25D366"
                      />
                      <Text style={styles.inquiryMethodText}>
                        {farmerStats.whatsapp}
                      </Text>
                    </View>
                  ) : null}
                  {farmerStats.chat > 0 ? (
                    <View style={styles.inquiryMethodChip}>
                      <Ionicons
                        name="chatbubble-outline"
                        size={11}
                        color="#2E6DB4"
                      />
                      <Text style={styles.inquiryMethodText}>
                        {farmerStats.chat}
                      </Text>
                    </View>
                  ) : null}
                  <Text style={styles.inquiryMethodHint}>
                    across {farmerStats.listings_with_inquiries}{' '}
                    {farmerStats.listings_with_inquiries === 1
                      ? 'listing'
                      : 'listings'}
                  </Text>
                </View>
              </View>
            ) : null}

            {listing.farmer_farm_description ? (
              <View style={styles.farmDesc}>
                <Text style={styles.farmDescLabel}>About the farm</Text>
                <Text style={styles.farmDescText}>
                  {listing.farmer_farm_description}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Product</Text>
            <View style={styles.productRow}>
              <View style={styles.productIcon}>
                <Ionicons name="leaf-outline" size={18} color={BRAND_GREEN} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.productName}>{listing.product_name}</Text>
                <Text style={styles.productMeta}>
                  {listing.product_category}
                  {listing.product_default_unit
                    ? ` • per ${listing.product_default_unit}`
                    : ''}
                </Text>
              </View>
            </View>
          </View>

          {otherListings.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  More from {farmerName}
                </Text>
                <Text style={styles.sectionCount}>
                  {otherListings.length}
                </Text>
              </View>

              <FlatList
                horizontal
                data={otherListings}
                keyExtractor={(o) => o.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.otherList}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.otherCard}
                    activeOpacity={0.85}
                    onPress={() => router.push(`/listing/${item.id}`)}
                  >
                    <View style={styles.otherImageWrap}>
                      {item.cover_image ? (
                        <Image
                          source={{ uri: item.cover_image }}
                          style={styles.otherImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View
                          style={[styles.otherImage, styles.otherFallback]}
                        >
                          <Ionicons
                            name="image-outline"
                            size={26}
                            color="#CFD9D3"
                          />
                        </View>
                      )}
                      <View style={styles.otherChip}>
                        <Text style={styles.otherChipText} numberOfLines={1}>
                          {item.product_name}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.otherBody}>
                      <Text style={styles.otherTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.otherPrice}>
                        {formatUGX(item.price, item.currency)}
                        {item.price_unit ? ` / ${item.price_unit}` : ''}
                      </Text>
                      <View style={styles.otherMeta}>
                        <Ionicons
                          name="location-outline"
                          size={11}
                          color="#7A8A81"
                        />
                        <Text style={styles.otherMetaText} numberOfLines={1}>
                          {placeLabel({
                            district: item.district,
                            region: item.region,
                            country: item.country,
                          })}
                        </Text>
                      </View>

                      {item.inquiry_count > 0 ? (
                        <View style={styles.otherInquiryChip}>
                          <Ionicons
                            name="chatbubble-ellipses-outline"
                            size={10}
                            color={BRAND_GREEN}
                          />
                          <Text style={styles.otherInquiryText}>
                            {item.inquiry_count}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                )}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* =========================================================
          STICKY CTA
          ---------------------------------------------------------
          · Owner            → Back + Update listing
          · Buyer / Guest    → Call + WhatsApp + Send Inquiry
          · Farmer (not own) → Call + WhatsApp + Locked (Buyers only)
      ========================================================= */}
      <View style={[styles.cta, { paddingBottom: bottomInset + 8 }]}>
        {isOwner ? (
          <>
            <TouchableOpacity
              style={styles.ctaIconBtn}
              onPress={() => router.back()}
              activeOpacity={0.85}
            >
              <Ionicons name="arrow-back" size={20} color={BRAND_GREEN} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={goToEdit}
              activeOpacity={0.85}
            >
              <Ionicons name="create-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Update listing</Text>
            </TouchableOpacity>
          </>
        ) : farmerViewingOtherFarmer ? (
          <>
            <TouchableOpacity
              style={styles.ctaIconBtn}
              onPress={callFarmer}
              activeOpacity={0.85}
            >
              <Ionicons name="call-outline" size={20} color={BRAND_GREEN} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.ctaIconBtn, styles.ctaWhatsApp]}
              onPress={whatsappFarmer}
              activeOpacity={0.85}
            >
              <Ionicons name="logo-whatsapp" size={20} color="#FFFFFF" />
            </TouchableOpacity>

            {/* Frozen primary — chat is buyer-only */}
            <View style={styles.primaryBtnLocked}>
              <Ionicons name="lock-closed-outline" size={16} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Buyers only</Text>
            </View>
          </>
        ) : (
          <>
            <TouchableOpacity
              style={styles.ctaIconBtn}
              onPress={callFarmer}
              activeOpacity={0.85}
            >
              <Ionicons name="call-outline" size={20} color={BRAND_GREEN} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.ctaIconBtn, styles.ctaWhatsApp]}
              onPress={whatsappFarmer}
              activeOpacity={0.85}
            >
              <Ionicons name="logo-whatsapp" size={20} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={sendInquiry}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryBtnText}>Send Inquiry</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </>
        )}
      </View>

      <FullScreenGallery
        visible={galleryVisible}
        images={listing.images}
        initialIndex={galleryIndex}
        onClose={() => setGalleryVisible(false)}
      />

      <LoginPrompt
        visible={promptVisible}
        onClose={() => setPromptVisible(false)}
        title="Contact this farmer"
        message="Sign in or create a free account to send an inquiry, call, or message on WhatsApp."
      />
    </View>
  );
}

/* =========================================================
   SUB-COMPONENTS
========================================================= */
function MetaCell({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.metaCell}>
      <View style={styles.metaIcon}>
        <Ionicons name={icon} size={16} color={BRAND_GREEN} />
      </View>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function StatCell({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.statCell}>
      <Ionicons name={icon} size={16} color={BRAND_GREEN} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function BreakdownChip({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <View style={styles.breakdownChip}>
      <View style={[styles.breakdownDot, { backgroundColor: color }]} />
      <Text style={styles.breakdownValue}>{value}</Text>
      <Text style={styles.breakdownLabel}>{label}</Text>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  /* ============ GREEN HEADER ============ */
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },

  scroll: { paddingBottom: 100 },

  /* owner banner */
  ownerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 20,
    marginTop: 14,
    marginBottom: 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: BRAND_GREEN,
  },
  ownerBannerIcon: {
    width: 36,
    height: 36,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerBannerTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.1,
  },
  ownerBannerText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },

  /* hero */
  heroWrap: {
    width: '100%',
    height: HERO_HEIGHT,
    position: 'relative',
    backgroundColor: '#EAF0EC',
    marginTop: 8,
  },
  heroImage: { width, height: HERO_HEIGHT },
  heroFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF0EC',
    gap: 6,
  },
  heroFallbackText: {
    color: '#A0B0A7',
    fontSize: 12,
    fontWeight: '600',
  },
  availabilityPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 122, 72, 0.95)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  availabilityDot: {
    width: 5,
    height: 5,
    backgroundColor: '#FFFFFF',
  },
  availabilityText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  expandBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  expandBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  imageCounter: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  imageCounterText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  /* THUMBNAIL STRIP */
  thumbStripWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E8EFEB',
    paddingVertical: 12,
  },
  thumbStrip: {
    paddingHorizontal: 20,
    gap: 10,
  },
  thumbBox: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    backgroundColor: '#EAF0EC',
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  thumbBoxActive: {
    borderColor: BRAND_GREEN,
  },
  thumbImage: { width: '100%', height: '100%' },
  thumbCoverTag: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: 'rgba(15, 122, 72, 0.95)',
  },
  thumbCoverText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },

  /* body */
  body: { padding: 20 },

  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  categoryChipText: {
    color: BRAND_GREEN,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  timeText: {
    color: '#A0B0A7',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },

  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.3,
    lineHeight: 29,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 10,
  },
  price: {
    fontSize: 24,
    fontWeight: '800',
    color: BRAND_GREEN,
    letterSpacing: -0.4,
  },
  priceUnit: { fontSize: 14, fontWeight: '700', color: '#7A8A81' },

  /* stats */
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  statCell: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 3,
  },
  statValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.2,
  },
  statLabel: {
    fontSize: 10,
    color: '#8C9A93',
    fontWeight: '600',
    letterSpacing: 0.3,
  },

  /* per-listing breakdown */
  breakdownCard: {
    marginTop: 12,
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
  },
  breakdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  breakdownTitle: {
    fontSize: 11,
    color: BRAND_GREEN,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  breakdownRow: {
    flexDirection: 'row',
    gap: 8,
  },
  breakdownChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    backgroundColor: '#F7FAF8',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    gap: 2,
  },
  breakdownDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  breakdownValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.2,
  },
  breakdownLabel: {
    fontSize: 9,
    color: '#8C9A93',
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },

  /* meta */
  metaGrid: { flexDirection: 'row', gap: 12, marginTop: 12 },
  metaCell: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    padding: 12,
    gap: 4,
  },
  metaIcon: {
    width: 32,
    height: 32,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  metaLabel: {
    fontSize: 11,
    color: '#8C9A93',
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  metaValue: {
    fontSize: 13,
    color: '#1A3326',
    fontWeight: '800',
    lineHeight: 18,
  },

  /* sections */
  section: { marginTop: 24 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1A3326',
    marginBottom: 8,
    letterSpacing: -0.1,
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '700',
    color: BRAND_GREEN,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  sectionText: {
    fontSize: 14.5,
    lineHeight: 23,
    color: '#4B6156',
    letterSpacing: 0.1,
  },

  /* address */
  addressBlock: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    padding: 14,
    gap: 8,
  },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addressText: {
    flex: 1,
    fontSize: 13.5,
    color: '#2A4034',
    fontWeight: '600',
    lineHeight: 19,
  },

  /* farmer */
  farmerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    padding: 14,
  },
  farmerAvatar: {
    width: 54,
    height: 54,
    backgroundColor: '#EAF0EC',
  },
  farmerAvatarFallback: {
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  farmerAvatarText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  farmerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  farmerName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.1,
  },
  farmerSub: { fontSize: 12, color: '#7A8A81', marginTop: 3 },
  farmerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  farmerMetaText: {
    fontSize: 11,
    color: '#7A8A81',
    fontWeight: '600',
    letterSpacing: 0.2,
  },

  contactRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  contactChip: {
    flex: 1,
    height: 46,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  contactChipWA: { backgroundColor: '#25D366', borderColor: '#25D366' },
  contactChipText: {
    color: BRAND_GREEN,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  /* farmer-to-farmer policy note */
  policyNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 12,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  policyNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#2A4034',
    fontWeight: '600',
  },

  /* inquiry stats card */
  inquiryStatsCard: {
    marginTop: 12,
    padding: 14,
    backgroundColor: '#F4F9F5',
    borderWidth: 1,
    borderColor: '#E2EAE5',
  },
  inquiryStatsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  inquiryStatsTitle: {
    fontSize: 11,
    color: BRAND_GREEN,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  inquiryStatsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  inquiryStatCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    gap: 2,
  },
  inquiryStatValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.3,
  },
  inquiryStatLabel: {
    fontSize: 9.5,
    color: '#8C9A93',
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  inquiryMethodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  inquiryMethodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
  },
  inquiryMethodText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1A3326',
  },
  inquiryMethodHint: {
    flex: 1,
    textAlign: 'right',
    fontSize: 10,
    color: '#8C9A93',
    fontWeight: '600',
  },

  farmDesc: {
    marginTop: 10,
    padding: 14,
    backgroundColor: '#F4F9F5',
    borderWidth: 1,
    borderColor: '#E2EAE5',
  },
  farmDescLabel: {
    fontSize: 11,
    color: BRAND_GREEN,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  farmDescText: { fontSize: 13.5, lineHeight: 21, color: '#2A4034' },

  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    padding: 14,
  },
  productIcon: {
    width: 40,
    height: 40,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  productName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: -0.1,
  },
  productMeta: {
    fontSize: 11.5,
    color: '#7A8A81',
    marginTop: 3,
    letterSpacing: 0.2,
  },

  /* other listings */
  otherList: { gap: 12, paddingRight: 20 },
  otherCard: {
    width: OTHER_CARD_WIDTH,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8EFEB',
    overflow: 'hidden',
  },
  otherImageWrap: {
    width: '100%',
    height: 110,
    position: 'relative',
    backgroundColor: '#EAF0EC',
  },
  otherImage: { width: '100%', height: '100%' },
  otherFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF0EC',
  },
  otherChip: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: 'rgba(255,255,255,0.95)',
  },
  otherChipText: {
    color: BRAND_GREEN,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  otherBody: { padding: 10, gap: 4 },
  otherTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1A3326',
    lineHeight: 17,
    minHeight: 34,
    letterSpacing: -0.1,
  },
  otherPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: BRAND_GREEN,
    marginTop: 2,
    letterSpacing: -0.2,
  },
  otherMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 4,
  },
  otherMetaText: {
    fontSize: 10.5,
    color: '#7A8A81',
    fontWeight: '600',
    flex: 1,
    letterSpacing: 0.1,
  },
  otherInquiryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 3,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  otherInquiryText: {
    fontSize: 10,
    fontWeight: '800',
    color: BRAND_GREEN,
  },

  /* CTA */
  cta: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#E8EFEB',
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  ctaIconBtn: {
    width: 54,
    height: 54,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaWhatsApp: { backgroundColor: '#25D366', borderColor: '#25D366' },
  primaryBtn: {
    flex: 1,
    height: 54,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryBtnLocked: {
    flex: 1,
    height: 54,
    backgroundColor: '#B4C2B9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  /* misc / error */
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  centerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1A3326',
    textAlign: 'center',
  },
  centerText: {
    fontSize: 13,
    color: '#7A8A81',
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 19,
  },
  errorIconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#FBEDED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  errorCode: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D45454',
    letterSpacing: 1.2,
    backgroundColor: '#FBEDED',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    paddingHorizontal: 24,
    backgroundColor: BRAND_GREEN,
    marginTop: 12,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  secondaryLink: {
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  secondaryLinkText: {
    color: '#7A8A81',
    fontSize: 13,
    fontWeight: '700',
  },

  /* =========================================================
     FULL SCREEN GALLERY
  ========================================================= */
  galleryRoot: { flex: 1, backgroundColor: '#000000' },
  galleryPage: {
    width,
    height,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  galleryImage: { width, height },
  galleryTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  galleryIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryCounter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  galleryCounterText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  galleryHint: {
    position: 'absolute',
    top: '50%',
    right: 16,
    transform: [{ translateY: -20 }],
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  galleryHintText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  galleryArrow: {
    position: 'absolute',
    right: 16,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryArrowUp: {
    top: '40%',
    transform: [{ translateY: -60 }],
  },
  galleryArrowDown: {
    top: '40%',
    transform: [{ translateY: 60 }],
  },
  galleryArrowDisabled: { opacity: 0.3 },
  galleryBottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingTop: 12,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  galleryDotsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  galleryDot: {
    width: 7,
    height: 7,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  galleryDotActive: {
    backgroundColor: '#FFFFFF',
    width: 22,
  },
});