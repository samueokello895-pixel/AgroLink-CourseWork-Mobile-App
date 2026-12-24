// app/farmer/[id].tsx — farmer public profile (Facebook feed style)
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/store';
import { BRAND_GREEN } from '../../components/GreenHeader';
import LoginPrompt from '../../components/LoginPrompt';

const DETAIL_API = 'https://communitybuzzspace.com/agrofarmerdetail.php';
const API_ORIGIN = 'https://communitybuzzspace.com';
const DEFAULT_COUNTRY_CODE = '256';

/* =========================================================
   HELPERS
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

function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const hasPlus = s.startsWith('+');
  let digits = s.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith(DEFAULT_COUNTRY_CODE)) return `+${digits}`;
  if (digits.startsWith('0'))
    return `+${DEFAULT_COUNTRY_CODE}${digits.slice(1)}`;
  if (hasPlus) return `+${digits}`;
  return `+${DEFAULT_COUNTRY_CODE}${digits}`;
}

function normalizePhoneForWhatsApp(
  raw: string | null | undefined,
): string | null {
  const n = normalizePhone(raw);
  return n ? n.replace(/^\+/, '') : null;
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

function formatUGX(value: string | number | null, currency = 'UGX') {
  if (value == null) return `${currency} —`;
  const n = Number(value);
  if (!isFinite(n)) return `${currency} 0`;
  return `${currency} ${Math.round(n).toLocaleString('en-US')}`;
}

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

function shortJoined(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

/* =========================================================
   TYPES
========================================================= */
type FarmerDetail = {
  id: string;
  first_name: string;
  last_name: string | null;
  farm_name: string | null;
  business_name: string | null;
  farm_description: string | null;
  profile_photo: string | null;
  phone: string | null;
  alternative_phone: string | null;
  email: string | null;
  district: string | null;
  region: string | null;
  country: string | null;
  subcounty: string | null;
  parish: string | null;
  village: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  is_verified: number | string;
  verification_status: string;
  created_at: string;
};

type FarmerListing = {
  id: string;
  title: string;
  price: string | number;
  currency: string;
  price_unit: string | null;
  district: string | null;
  region: string | null;
  country: string | null;
  cover_image: string | null;
  availability: string;
  product_name: string;
  product_category: string;
  published_at: string | null;
  created_at: string;
};

/* =========================================================
   SCREEN
========================================================= */
export default function FarmerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [farmer, setFarmer] = useState<FarmerDetail | null>(null);
  const [listings, setListings] = useState<FarmerListing[]>([]);
  const [promptVisible, setPromptVisible] = useState(false);

  const isGuest = !user;

  /* ---------- LOAD ---------- */
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const url = `${DETAIL_API}?id=${encodeURIComponent(String(id ?? ''))}`;
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
        });
        const text = await res.text();
        let json: any;
        try {
          json = JSON.parse(text);
        } catch {
          setError('Unexpected server response.');
          return;
        }
        if (!json?.success || !json?.farmer) {
          setError(json?.message ?? 'Farmer not found.');
          return;
        }

        setFarmer({
          ...json.farmer,
          profile_photo: resolveImageUrl(json.farmer.profile_photo),
        });

        const rawListings: FarmerListing[] = json.listings ?? [];
        setListings(
          rawListings.map((l) => ({
            ...l,
            cover_image: resolveImageUrl(l.cover_image),
          })),
        );
      } catch (e: any) {
        setError(e?.message ?? 'Network error. Pull to retry.');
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

  /* ---------- AUTH GUARD ---------- */
  const requireAuth = (action: () => void) => {
    if (isGuest) {
      setPromptVisible(true);
      return;
    }
    action();
  };

  const openPhone = () =>
    requireAuth(() => {
      const raw = farmer?.phone ?? farmer?.alternative_phone ?? null;
      const tel = normalizePhone(raw);
      if (!tel) {
        Alert.alert(
          'No phone number',
          'This farmer has not provided a phone number.',
        );
        return;
      }
      Linking.openURL(`tel:${tel}`).catch(() =>
        Alert.alert('Cannot open dialer', `Please call ${tel} manually.`),
      );
    });

  const openWhatsApp = () =>
    requireAuth(() => {
      const raw = farmer?.phone ?? farmer?.alternative_phone ?? null;
      const wa = normalizePhoneForWhatsApp(raw);
      if (!wa) {
        Alert.alert(
          'No WhatsApp number',
          'This farmer has not provided a phone number.',
        );
        return;
      }
      const msg = `Hello ${farmer?.first_name ?? 'farmer'}, I saw your profile on AgroLink.`;
      Linking.openURL(
        `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`,
      ).catch(() =>
        Alert.alert(
          'WhatsApp not available',
          `Please message +${wa} manually.`,
        ),
      );
    });

  const openEmail = () =>
    requireAuth(() => {
      if (!farmer?.email) {
        Alert.alert('No email', 'This farmer has not provided an email.');
        return;
      }
      Linking.openURL(`mailto:${farmer.email}`).catch(() =>
        Alert.alert(
          'Cannot open email',
          `Please email ${farmer.email} manually.`,
        ),
      );
    });

  const openListing = (listingId: string) =>
    router.push(`/listing/${listingId}` as any);

  /* =========================================================
     LOADING / ERROR
  ========================================================= */
  if (loading) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <TopBar onBack={() => router.back()} />
        <View style={styles.center}>
          <ActivityIndicator color={BRAND_GREEN} />
          <Text style={styles.centerText}>Loading profile…</Text>
        </View>
      </View>
    );
  }

  if (error || !farmer) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <TopBar onBack={() => router.back()} />
        <View style={styles.center}>
          <View style={styles.errorIcon}>
            <Ionicons
              name="alert-circle-outline"
              size={40}
              color="#D45454"
            />
          </View>
          <Text style={styles.errorTitle}>Could not load profile</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => load()}
            activeOpacity={0.85}
          >
            <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Try again</Text>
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
  const personName =
    `${farmer.first_name} ${farmer.last_name ?? ''}`.trim() || 'Farmer';
  const farmLabel = farmer.farm_name ?? farmer.business_name ?? null;
  const displayName = farmLabel ?? personName;
  const verified = Boolean(Number(farmer.is_verified));
  const initials = (
    (farmer.first_name?.[0] ?? '') + (farmer.last_name?.[0] ?? '')
  ).toUpperCase();

  const place = placeLabel({
    district: farmer.district,
    region: farmer.region,
    country: farmer.country,
  });

  const fullPlace = fullPlaceLabel({
    village: farmer.village,
    parish: farmer.parish,
    subcounty: farmer.subcounty,
    district: farmer.district,
    region: farmer.region,
    country: farmer.country,
  });

  const bottomInset = Math.max(insets.bottom, 12);

  /* =========================================================
     RENDER
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <TopBar onBack={() => router.back()} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 + bottomInset }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={BRAND_GREEN}
            colors={[BRAND_GREEN]}
          />
        }
      >
        {/* ============ COVER + PROFILE HEADER ============ */}
        <View style={styles.coverWrap}>
          <View style={styles.cover} />
          {/* subtle pattern line */}
          <View style={styles.coverAccent} />

          {/* Avatar overlaps cover */}
          <View style={styles.avatarWrap}>
            {farmer.profile_photo ? (
              <Image
                source={{ uri: farmer.profile_photo }}
                style={styles.avatar}
              />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarText}>{initials || 'AG'}</Text>
              </View>
            )}
            {verified ? (
              <View style={styles.avatarBadge}>
                <Ionicons name="checkmark" size={12} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
        </View>

        {/* Name + verified + person + location */}
        <View style={styles.identityBlock}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={2}>
              {displayName}
            </Text>
            {verified ? (
              <Ionicons
                name="shield-checkmark"
                size={16}
                color={BRAND_GREEN}
              />
            ) : null}
          </View>

          {farmLabel ? (
            <Text style={styles.personSub} numberOfLines={1}>
              {personName}
            </Text>
          ) : null}

          <Text style={styles.locationText} numberOfLines={2}>
            {place}
          </Text>

          <View style={styles.chipRow}>
            <View style={styles.chip}>
              <Ionicons name="leaf-outline" size={11} color={BRAND_GREEN} />
              <Text style={styles.chipText}>Farmer</Text>
            </View>
            {verified ? (
              <View style={styles.chip}>
                <Ionicons
                  name="checkmark-circle"
                  size={11}
                  color={BRAND_GREEN}
                />
                <Text style={styles.chipText}>Verified</Text>
              </View>
            ) : null}
            {farmer.created_at ? (
              <View style={styles.chip}>
                <Ionicons
                  name="calendar-outline"
                  size={11}
                  color="#7A8A81"
                />
                <Text style={[styles.chipText, { color: '#65676B' }]}>
                  Joined {shortJoined(farmer.created_at)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* ============ ACTION BUTTONS ============ */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={openPhone}
            activeOpacity={0.85}
          >
            <Ionicons name="call-outline" size={18} color={BRAND_GREEN} />
            <Text style={styles.actionBtnText}>Call</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnWA]}
            onPress={openWhatsApp}
            activeOpacity={0.85}
          >
            <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
            <Text style={[styles.actionBtnText, { color: '#FFFFFF' }]}>
              WhatsApp
            </Text>
          </TouchableOpacity>

          {farmer.email ? (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={openEmail}
              activeOpacity={0.85}
            >
              <Ionicons name="mail-outline" size={18} color={BRAND_GREEN} />
              <Text style={styles.actionBtnText}>Email</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* ============ ABOUT ============ */}
        {farmer.farm_description ? (
          <View style={styles.aboutCard}>
            <Text style={styles.aboutLabel}>About</Text>
            <Text style={styles.aboutText}>{farmer.farm_description}</Text>
          </View>
        ) : null}

        {/* ============ LOCATION CARD ============ */}
        <View style={styles.aboutCard}>
          <Text style={styles.aboutLabel}>Details</Text>

          <DetailLine
            icon="location-outline"
            label="Location"
            value={fullPlace}
          />

          {farmer.latitude != null && farmer.longitude != null ? (
            <DetailLine
              icon="compass-outline"
              label="Coordinates"
              value={`${Number(farmer.latitude).toFixed(4)}, ${Number(
                farmer.longitude,
              ).toFixed(4)}`}
            />
          ) : null}

          {farmer.created_at ? (
            <DetailLine
              icon="calendar-outline"
              label="Joined"
              value={shortJoined(farmer.created_at)}
            />
          ) : null}
        </View>

        {/* ============ POSTS FEED ============ */}
        <View style={styles.feedHeader}>
          <Text style={styles.feedHeaderTitle}>Posts</Text>
          {listings.length > 0 ? (
            <Text style={styles.feedHeaderCount}>
              {listings.length}
            </Text>
          ) : null}
        </View>

        {listings.length === 0 ? (
          <View style={styles.emptyListings}>
            <Ionicons name="cube-outline" size={32} color="#CFD9D3" />
            <Text style={styles.emptyListingsTitle}>No posts yet</Text>
            <Text style={styles.emptyListingsText}>
              This farmer hasn’t published any listings yet.
            </Text>
          </View>
        ) : (
          listings.map((item) => (
            <FacebookPost
              key={item.id}
              post={item}
              authorName={displayName}
              authorPhoto={farmer.profile_photo}
              authorVerified={verified}
              authorInitials={initials || 'AG'}
              onPress={() => openListing(item.id)}
            />
          ))
        )}
      </ScrollView>

      <LoginPrompt
        visible={promptVisible}
        onClose={() => setPromptVisible(false)}
        title="Contact this farmer"
        message="Sign in or create a free account to call, message on WhatsApp, or email this farmer."
      />
    </View>
  );
}

/* =========================================================
   TOP BAR
========================================================= */
function TopBar({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
      <TouchableOpacity
        style={styles.topBarBtn}
        onPress={onBack}
        activeOpacity={0.85}
      >
        <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.topBarTitle}>Profile</Text>
      <View style={{ width: 42 }} />
    </View>
  );
}

/* =========================================================
   DETAIL LINE
========================================================= */
function DetailLine({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailLine}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={16} color={BRAND_GREEN} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

/* =========================================================
   FACEBOOK POST
========================================================= */
function FacebookPost({
  post,
  authorName,
  authorPhoto,
  authorVerified,
  authorInitials,
  onPress,
}: {
  post: FarmerListing;
  authorName: string;
  authorPhoto: string | null;
  authorVerified: boolean;
  authorInitials: string;
  onPress: () => void;
}) {
  const posted = post.published_at ?? post.created_at;
  const location = placeLabel({
    district: post.district,
    region: post.region,
    country: post.country,
  });

  const availabilityLabel =
    post.availability === 'available'
      ? 'In stock'
      : post.availability === 'limited'
        ? 'Limited'
        : post.availability === 'out_of_stock'
          ? 'Out of stock'
          : post.availability === 'sold'
            ? 'Sold'
            : post.availability;

  return (
    <View style={styles.post}>
      {/* POST HEADER */}
      <View style={styles.postHeader}>
        {authorPhoto ? (
          <Image
            source={{ uri: authorPhoto }}
            style={styles.postAvatar}
          />
        ) : (
          <View style={[styles.postAvatar, styles.postAvatarFallback]}>
            <Text style={styles.postAvatarText}>{authorInitials}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <View style={styles.postNameRow}>
            <Text style={styles.postAuthor} numberOfLines={1}>
              {authorName}
            </Text>
            {authorVerified ? (
              <Ionicons
                name="shield-checkmark"
                size={13}
                color={BRAND_GREEN}
              />
            ) : null}
          </View>
          <View style={styles.postMetaRow}>
            <Text style={styles.postMeta} numberOfLines={1}>
              {timeAgo(posted)}
            </Text>
            <Text style={styles.postMetaDot}>·</Text>
            <Ionicons
              name="location-outline"
              size={10}
              color="#8C9A93"
            />
            <Text style={styles.postMeta} numberOfLines={1}>
              {location}
            </Text>
            <Text style={styles.postMetaDot}>·</Text>
            <Ionicons
              name="globe-outline"
              size={10}
              color="#8C9A93"
            />
          </View>
        </View>
        <TouchableOpacity style={styles.postMore} activeOpacity={0.7}>
          <Ionicons name="ellipsis-horizontal" size={18} color="#65676B" />
        </TouchableOpacity>
      </View>

      {/* POST TEXT */}
      <View style={styles.postBody}>
        <Text style={styles.postTitle} numberOfLines={3}>
          {post.title}
        </Text>

        <View style={styles.postTagsRow}>
          <View style={styles.postTag}>
            <Ionicons name="leaf-outline" size={10} color={BRAND_GREEN} />
            <Text style={styles.postTagText}>{post.product_category}</Text>
          </View>
          <View style={styles.postTag}>
            <Ionicons
              name="cube-outline"
              size={10}
              color={BRAND_GREEN}
            />
            <Text style={styles.postTagText}>{availabilityLabel}</Text>
          </View>
        </View>

        <Text style={styles.postPrice}>
          {formatUGX(post.price, post.currency)}
          {post.price_unit ? (
            <Text style={styles.postPriceUnit}> / {post.price_unit}</Text>
          ) : null}
        </Text>
      </View>

      {/* POST IMAGE */}
      {post.cover_image ? (
        <TouchableOpacity activeOpacity={0.95} onPress={onPress}>
          <Image
            source={{ uri: post.cover_image }}
            style={styles.postImage}
            resizeMode="cover"
          />
        </TouchableOpacity>
      ) : (
        <TouchableOpacity activeOpacity={0.95} onPress={onPress}>
          <View style={[styles.postImage, styles.postImageFallback]}>
            <Ionicons name="image-outline" size={42} color="#CFD9D3" />
          </View>
        </TouchableOpacity>
      )}

      {/* POST ACTIONS */}
      <View style={styles.postActions}>
        <TouchableOpacity
          style={styles.postActionBtn}
          onPress={onPress}
          activeOpacity={0.7}
        >
          <Ionicons
            name="eye-outline"
            size={17}
            color="#65676B"
          />
          <Text style={styles.postActionText}>View</Text>
        </TouchableOpacity>

        <View style={styles.postActionDivider} />

        <TouchableOpacity
          style={styles.postActionBtn}
          onPress={() =>
            router.push(`/listing/${post.id}` as any)
          }
          activeOpacity={0.7}
        >
          <Ionicons
            name="chatbubble-outline"
            size={16}
            color="#65676B"
          />
          <Text style={styles.postActionText}>Inquire</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F0F2F5' },

  /* Top bar */
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: BRAND_GREEN,
    gap: 8,
  },
  topBarBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
    backgroundColor: '#FFFFFF',
  },
  centerText: { fontSize: 13, color: '#65676B', fontWeight: '600' },

  errorIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#FBEDED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  errorTitle: { fontSize: 17, fontWeight: '800', color: '#050505' },
  errorText: {
    fontSize: 13,
    color: '#65676B',
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 12,
    height: 50,
    paddingHorizontal: 24,
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  secondaryLink: { marginTop: 6, paddingVertical: 8, paddingHorizontal: 16 },
  secondaryLinkText: { color: '#65676B', fontSize: 13, fontWeight: '700' },

  /* Cover + avatar */
  coverWrap: {
    position: 'relative',
    marginBottom: 44,
  },
  cover: {
    height: 160,
    backgroundColor: BRAND_GREEN,
  },
  coverAccent: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  avatarWrap: {
    position: 'absolute',
    left: 20,
    bottom: -44,
    width: 100,
    height: 100,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#EAF0EC',
    borderWidth: 4,
    borderColor: '#FFFFFF',
  },
  avatarFallback: {
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  avatarBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },

  /* Identity block */
  identityBlock: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EB',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: 22,
    fontWeight: '800',
    color: '#050505',
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  personSub: {
    fontSize: 14,
    color: '#65676B',
    fontWeight: '600',
    marginTop: 2,
  },
  locationText: {
    fontSize: 13,
    color: '#65676B',
    fontWeight: '500',
    marginTop: 6,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
    flexWrap: 'wrap',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0F2F5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND_GREEN,
  },

  /* Action buttons */
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EB',
  },
  actionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#E7F3EC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnWA: {
    backgroundColor: '#25D366',
  },
  actionBtnText: {
    color: BRAND_GREEN,
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.1,
  },

  /* About / details card */
  aboutCard: {
    backgroundColor: '#FFFFFF',
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E4E6EB',
  },
  aboutLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: '#050505',
    letterSpacing: -0.1,
    marginBottom: 8,
  },
  aboutText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#050505',
  },

  detailLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  detailIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#E7F3EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    fontSize: 11.5,
    color: '#65676B',
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 13.5,
    color: '#050505',
    fontWeight: '700',
    marginTop: 1,
    lineHeight: 18,
  },

  /* Feed header */
  feedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E4E6EB',
  },
  feedHeaderTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#050505',
    letterSpacing: -0.1,
  },
  feedHeaderCount: {
    fontSize: 12,
    fontWeight: '800',
    color: BRAND_GREEN,
    backgroundColor: '#E7F3EC',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },

  /* Empty */
  emptyListings: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 40,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EB',
  },
  emptyListingsTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#050505',
  },
  emptyListingsText: {
    fontSize: 12.5,
    color: '#65676B',
    textAlign: 'center',
    maxWidth: 240,
    lineHeight: 18,
  },

  /* -------- Facebook post -------- */
  post: {
    backgroundColor: '#FFFFFF',
    marginTop: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E4E6EB',
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
  },
  postAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EAF0EC',
  },
  postAvatarFallback: {
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postAvatarText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  postNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  postAuthor: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#050505',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  postMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  postMeta: {
    fontSize: 11.5,
    color: '#65676B',
    fontWeight: '500',
    maxWidth: 130,
  },
  postMetaDot: { fontSize: 11, color: '#BCC0C4', marginHorizontal: 1 },
  postMore: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  postBody: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  postTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#050505',
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  postTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  postTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E7F3EC',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  postTagText: {
    color: BRAND_GREEN,
    fontSize: 10.5,
    fontWeight: '800',
  },
  postPrice: {
    fontSize: 20,
    fontWeight: '800',
    color: BRAND_GREEN,
    marginTop: 10,
    letterSpacing: -0.4,
  },
  postPriceUnit: {
    fontSize: 13,
    fontWeight: '700',
    color: '#65676B',
  },

  postImage: {
    width: '100%',
    height: 260,
    backgroundColor: '#EAF0EC',
  },
  postImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  postActions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: '#E4E6EB',
  },
  postActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
  },
  postActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#65676B',
  },
  postActionDivider: {
    width: 1,
    height: 22,
    backgroundColor: '#E4E6EB',
  },
});