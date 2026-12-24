// app/profile/listings.tsx — farmer's own listings (low-data, real inquiry stats)
// • Thumbnails only (~35 KB per card) — never loads originals
// • Non-published cards show a clear "hidden from buyers" banner
// • No publish-back button — the farmer taps Edit → Save to republish
// • Mini stats on each card: Views + Inquiries (from agroinquiries)
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/store';
import {
  GreenHeader,
  GreenHeaderButton,
  BRAND_GREEN,
} from '../../components/GreenHeader';

const MYLIST_URL = 'https://communitybuzzspace.com/agromylist.php';

/* =========================================================
   TYPES
========================================================= */
type InquiryStats = {
  total: number; new: number; read: number; responded: number; closed: number;
  phone: number; whatsapp: number; chat: number;
};

type FarmerListing = {
  id: string;
  farmer_id: string;
  product_id: string;
  title: string;
  description: string | null;
  quantity: number | null;
  quantity_unit: string | null;
  price: number | null;
  currency: string;
  price_unit: string | null;
  minimum_quantity: number | null;
  country: string | null;
  region: string | null;
  district: string | null;
  subcounty: string | null;
  parish: string | null;
  village: string | null;
  latitude: number | null;
  longitude: number | null;
  image1: string | null; image2: string | null; image3: string | null;
  image4: string | null; image5: string | null;
  images: string[];
  thumbs?: (string | null)[];
  cover_image: string | null;
  cover_thumb: string | null;
  has_image: boolean;
  has_own_images: boolean;
  image_count: number;
  availability: string;
  status: string;
  views: number;
  inquiries: number;
  inquiry_count: number;
  inquiry_stats: InquiryStats;
  favorites: number;
  published_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  product_name: string;
  product_category: string;
  product_image_url: string | null;
  product_image_thumb: string | null;
  product_default_unit: string | null;
  /* visibility */
  visible_to_buyers: boolean;
  visibility_state: string;
  visibility_title: string;
  visibility_message: string;
  can_republish: boolean;
};

/* =========================================================
   SCREEN
========================================================= */
export default function MyListingsScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [listings, setListings] = useState<FarmerListing[]>([]);
  const [stats, setStats] = useState({
    count: 0, published: 0, hidden: 0, views: 0, inquiries: 0,
  });

  /* ---------- LOAD ---------- */
  const load = useCallback(
    async (silent = false) => {
      if (!user?.id || user.role !== 'farmer') {
        setLoading(false);
        setError('Sign in as a farmer to view your listings.');
        return;
      }
      if (!silent) setLoading(true);
      setError('');

      try {
        const res = await fetch(
          `${MYLIST_URL}?farmer_id=${encodeURIComponent(String(user.id))}`,
          { headers: { Accept: 'application/json' } },
        );
        const text = await res.text();

        let json: any;
        try { json = JSON.parse(text); }
        catch {
          try { json = JSON.parse(text.replace(/^\uFEFF/, '').trim()); }
          catch { json = null; }
        }

        if (!json) { setError('Unexpected server response.'); return; }
        if (!json.success) {
          setError(json.message ?? 'Could not load your listings.');
          return;
        }

        setListings((json.listings ?? []) as FarmerListing[]);
        setStats({
          count: Number(json.count ?? 0),
          published: Number(json.published_count ?? 0),
          hidden: Number(json.hidden_count ?? 0),
          views: Number(json.total_views ?? 0),
          inquiries: Number(json.total_inquiries ?? 0),
        });
      } catch (e: any) {
        setError(e?.message ?? 'Network error.');
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id, user?.role],
  );

  useFocusEffect(
    useCallback(() => { load(); return () => {}; }, [load]),
  );

  const onRefresh = () => { setRefreshing(true); load(true); };

  /* ---------- ACTIONS ---------- */
  const openView = (id: string) => router.push(`/listing/${id}`);
  const openEdit = (id: string) =>
    router.push({ pathname: '/listing/edit', params: { id } });
  const openPost = () => router.push('/post');

  /* ---------- RENDER ---------- */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <SafeAreaView edges={['left', 'right']} style={{ flex: 1 }}>
        <GreenHeader
          title="My listings"
          subtitle={
            loading
              ? 'Loading…'
              : stats.count === 0
                ? 'No listings yet'
                : `${stats.count} item${stats.count === 1 ? '' : 's'} • ${stats.published} published${stats.hidden > 0 ? ` • ${stats.hidden} hidden` : ''}`
          }
          right={<GreenHeaderButton icon="add-outline" onPress={openPost} />}
        />

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={BRAND_GREEN} />
            <Text style={styles.centerText}>Loading your listings…</Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <View style={styles.errorIcon}>
              <Ionicons name="alert-circle-outline" size={40} color="#D45454" />
            </View>
            <Text style={styles.errorTitle}>Could not load listings</Text>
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
        ) : listings.length === 0 ? (
          <View style={styles.center}>
            <View style={styles.emptyIcon}>
              <Ionicons name="cube-outline" size={42} color="#CFD9D3" />
            </View>
            <Text style={styles.emptyTitle}>No listings yet</Text>
            <Text style={styles.emptyText}>
              Post your first product to start receiving inquiries from buyers.
            </Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={openPost}
              activeOpacity={0.85}
            >
              <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Post a product</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={listings}
            keyExtractor={(l) => String(l.id)}
            contentContainerStyle={[
              styles.list,
              { paddingBottom: 24 + Math.max(insets.bottom, 12) },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={BRAND_GREEN}
              />
            }
            ListHeaderComponent={
              <View style={styles.statsRow}>
                <StatCell icon="cube-outline" label="Listings" value={stats.count} />
                <StatCell icon="eye-outline" label="Views" value={stats.views} />
                <StatCell
                  icon="chatbubble-ellipses-outline"
                  label="Inquiries"
                  value={stats.inquiries}
                />
              </View>
            }
            renderItem={({ item }) => (
              <ListingCard
                item={item}
                onView={() => openView(item.id)}
                onEdit={() => openEdit(item.id)}
              />
            )}
          />
        )}
      </SafeAreaView>
    </View>
  );
}

/* =========================================================
   LISTING CARD
========================================================= */
function ListingCard({
  item,
  onView,
  onEdit,
}: {
  item: FarmerListing;
  onView: () => void;
  onEdit: () => void;
}) {
  const imageUri = item.cover_thumb ?? item.cover_image;
  const inquiryCount = item.inquiry_count ?? item.inquiry_stats?.total ?? 0;
  const hidden = !item.visible_to_buyers;

  return (
    <View style={[styles.card, hidden && styles.cardHidden]}>
      {/* HIDDEN BANNER — tells the farmer what to do to restore */}
      {hidden ? (
        <View style={styles.hiddenBanner}>
          <View style={styles.hiddenBannerIcon}>
            <Ionicons name="eye-off-outline" size={14} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.hiddenBannerTitle}>
              {item.visibility_title || 'Hidden from buyers'}
            </Text>
            <Text style={styles.hiddenBannerText} numberOfLines={2}>
              Tap Edit and save changes to publish it back to the feed.
            </Text>
          </View>
        </View>
      ) : null}

      <TouchableOpacity
        style={styles.cardMain}
        onPress={onView}
        activeOpacity={0.9}
      >
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbFallback]}>
            <Ionicons name="image-outline" size={26} color="#CFD9D3" />
          </View>
        )}

        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title} numberOfLines={2}>
            {item.title}
          </Text>

          <Text style={styles.meta} numberOfLines={1}>
            {placeLabel({
              district: item.district,
              region: item.region,
              country: item.country,
            })}
          </Text>

          <View style={styles.bottomRow}>
            <Text style={styles.price} numberOfLines={1}>
              {formatUGX(item.price, item.currency)}
              {item.price_unit ? ` / ${item.price_unit}` : ''}
            </Text>
            <StatusPill status={item.status} />
          </View>
        </View>
      </TouchableOpacity>

      <View style={styles.actionsRow}>
        <View style={styles.statsMini}>
          <MiniStat icon="eye-outline" value={item.views} label="views" />
          <MiniStat
            icon="chatbubble-ellipses-outline"
            value={inquiryCount}
            label="inquiries"
          />
        </View>

        <View style={styles.actionsRight}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={onView}
            activeOpacity={0.85}
          >
            <Ionicons name="eye-outline" size={15} color={BRAND_GREEN} />
            <Text style={styles.iconBtnText}>View</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.iconBtn, styles.iconBtnPrimary]}
            onPress={onEdit}
            activeOpacity={0.85}
          >
            <Ionicons name="create-outline" size={15} color="#FFFFFF" />
            <Text style={[styles.iconBtnText, { color: '#FFFFFF' }]}>
              {hidden ? 'Edit & publish' : 'Edit'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

/* =========================================================
   SUB-COMPONENTS
========================================================= */
function StatCell({
  icon, label, value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: number;
}) {
  return (
    <View style={styles.statCell}>
      <View style={styles.statIcon}>
        <Ionicons name={icon} size={14} color={BRAND_GREEN} />
      </View>
      <Text style={styles.statValue}>{compact(value)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function MiniStat({
  icon, value, label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: number;
  label: string;
}) {
  return (
    <View style={styles.miniStat}>
      <Ionicons name={icon} size={13} color="#7A8A81" />
      <Text style={styles.miniStatValue}>{compact(value)}</Text>
      <Text style={styles.miniStatLabel}>{label}</Text>
    </View>
  );
}

function StatusPill({ status }: { status: string }) {
  const tones: Record<string, { bg: string; fg: string; label: string }> = {
    published: { bg: '#EAF6EE', fg: BRAND_GREEN, label: 'Published' },
    draft:     { bg: '#FDF3E4', fg: '#D78A22', label: 'Draft' },
    pending:   { bg: '#FDF3E4', fg: '#D78A22', label: 'Pending' },
    paused:    { bg: '#F0F5F2', fg: '#4B6156', label: 'Paused' },
    sold:      { bg: '#E9F0F9', fg: '#2E6DB4', label: 'Sold' },
    removed:   { bg: '#FBEDED', fg: '#D45454', label: 'Removed' },
    expired:   { bg: '#F0F5F2', fg: '#4B6156', label: 'Expired' },
    rejected:  { bg: '#FBEDED', fg: '#D45454', label: 'Rejected' },
  };
  const t = tones[status] ?? { bg: '#F0F5F2', fg: '#4B6156', label: status };
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      <Text style={[styles.pillText, { color: t.fg }]}>{t.label}</Text>
    </View>
  );
}

/* =========================================================
   HELPERS
========================================================= */
function formatUGX(
  value: number | string | null,
  currency: string = 'UGX',
): string {
  if (value == null) return `${currency} —`;
  const n = Number(value);
  if (!isFinite(n)) return `${currency} 0`;
  return `${currency} ${Math.round(n).toLocaleString('en-US')}`;
}

function placeLabel(obj: {
  district?: string | null;
  region?: string | null;
  country?: string | null;
}): string {
  return (
    [obj.district, obj.region].filter(Boolean).join(', ') ||
    obj.country ||
    'Uganda'
  );
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  center: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    padding: 32, gap: 12,
  },
  centerText: { fontSize: 13, color: '#7A8A81', fontWeight: '600' },

  /* error */
  errorIcon: {
    width: 96, height: 96, borderRadius: 48, backgroundColor: '#FBEDED',
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  errorTitle: { fontSize: 17, fontWeight: '800', color: '#1A3326' },
  errorText: {
    fontSize: 13, color: '#7A8A81', textAlign: 'center',
    maxWidth: 300, lineHeight: 19,
  },

  /* empty */
  emptyIcon: {
    width: 96, height: 96, borderRadius: 48, backgroundColor: '#EAF0EC',
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#1A3326' },
  emptyText: {
    fontSize: 13, color: '#7A8A81', textAlign: 'center',
    maxWidth: 280, lineHeight: 19,
  },

  /* buttons */
  primaryBtn: {
    marginTop: 12, height: 50, paddingHorizontal: 24, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF', fontSize: 14.5, fontWeight: '800', letterSpacing: 0.2,
  },
  secondaryLink: {
    marginTop: 6, paddingVertical: 8, paddingHorizontal: 16,
  },
  secondaryLinkText: { color: '#7A8A81', fontSize: 13, fontWeight: '700' },

  /* list */
  list: { padding: 20, gap: 12 },

  /* stats strip */
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  statCell: {
    flex: 1, backgroundColor: '#FFFFFF', borderRadius: 14,
    borderWidth: 1, borderColor: '#E8EFEB',
    paddingVertical: 12, alignItems: 'center', gap: 4,
  },
  statIcon: {
    width: 28, height: 28, borderRadius: 9, backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center', marginBottom: 2,
  },
  statValue: {
    fontSize: 18, fontWeight: '800', color: '#1A3326', letterSpacing: -0.3,
  },
  statLabel: {
    fontSize: 10, color: '#8C9A93', fontWeight: '700',
    letterSpacing: 0.4, textTransform: 'uppercase',
  },

  /* card */
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1,
    borderColor: '#E8EFEB', overflow: 'hidden',
  },
  cardHidden: {
    borderColor: '#F4D4D4',
  },

  /* hidden banner */
  hiddenBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 12, paddingVertical: 10,
    backgroundColor: '#D45454',
  },
  hiddenBannerIcon: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center', justifyContent: 'center',
  },
  hiddenBannerTitle: {
    color: '#FFFFFF', fontSize: 12.5, fontWeight: '800', letterSpacing: 0.2,
  },
  hiddenBannerText: {
    color: 'rgba(255,255,255,0.92)', fontSize: 11,
    fontWeight: '600', marginTop: 2, lineHeight: 15,
  },

  cardMain: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  thumb: {
    width: 68, height: 68, borderRadius: 12, backgroundColor: '#EAF0EC',
  },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },

  title: {
    fontSize: 14, fontWeight: '800', color: '#1A3326', letterSpacing: -0.1,
  },
  meta: {
    fontSize: 11.5, color: '#7A8A81', marginTop: 3, fontWeight: '600',
  },
  bottomRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginTop: 8, gap: 8,
  },
  price: { fontSize: 13, color: BRAND_GREEN, fontWeight: '800', flexShrink: 1 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  pillText: {
    fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase',
  },

  /* actions */
  actionsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: '#F0F5F2', backgroundColor: '#FCFEFD',
  },
  statsMini: { flexDirection: 'row', gap: 10, flexShrink: 1 },
  miniStat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  miniStatValue: { fontSize: 12, color: '#1A3326', fontWeight: '800' },
  miniStatLabel: {
    fontSize: 10.5, color: '#8C9A93', fontWeight: '600', marginLeft: 1,
  },

  actionsRight: { flexDirection: 'row', gap: 6 },
  iconBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, height: 32, borderRadius: 10,
    backgroundColor: '#EAF6EE', borderWidth: 1, borderColor: '#CFE7D6',
  },
  iconBtnPrimary: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },
  iconBtnText: {
    color: BRAND_GREEN, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.2,
  },
});