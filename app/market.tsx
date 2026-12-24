// app/market.tsx — green header + scrollable feed (low-data edition)
// • Search bar links to /search screen (same pattern as Home)
// • Cards load thumbnails only (~35 KB) — never originals
// • Farmer avatars use farmer_photo_thumb (~15 KB)
// • Same design, same interactions, same category behaviour
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../lib/store';

const { width } = Dimensions.get('window');

const MARKET_API = 'https://communitybuzzspace.com/agromarketapi.php';
const API_ORIGIN = 'https://communitybuzzspace.com';
const FEED_IMAGE_HEIGHT = Math.round(width * 0.6);

const BRAND_GREEN = '#0F7A48';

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
type MarketListing = {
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
  thumb1?: string | null;
  thumb2?: string | null;
  thumb3?: string | null;
  thumb4?: string | null;
  thumb5?: string | null;
  thumbs?: (string | null)[];
  cover_image: string | null;
  cover_thumb?: string | null;
  product_image_thumb?: string | null;
  farmer_photo_thumb?: string | null;
  images?: string[];
  has_image?: boolean;
  availability: string;
  status: string;
  views: number;
  inquiries: number;
  favorites: number;
  published_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  product_id: string;
  product_name: string;
  product_category: string;
  product_image_url: string | null;
  product_default_unit: string | null;
  farmer_id: string;
  farmer_first_name: string;
  farmer_last_name: string | null;
  farmer_farm_name: string | null;
  farmer_business_name: string | null;
  farmer_profile_photo: string | null;
  farmer_is_verified: number | string;
  farmer_district: string | null;
  farmer_region: string | null;
};

type ApiCategory = {
  category: string;
  count: number;
};

/* =========================================================
   HELPERS
========================================================= */
function formatUGX(value: string | number, currency = 'UGX') {
  const n = Number(value);
  if (!isFinite(n)) return `${currency} 0`;
  return `${currency} ${Math.round(n).toLocaleString('en-US')}`;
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

function pickListingImage(item: MarketListing): string | null {
  return (
    resolveImageUrl(item.cover_thumb ?? null) ??
    resolveImageUrl(item.thumb1 ?? null) ??
    resolveImageUrl(item.thumb2 ?? null) ??
    resolveImageUrl(item.thumb3 ?? null) ??
    resolveImageUrl(item.thumb4 ?? null) ??
    resolveImageUrl(item.thumb5 ?? null) ??
    resolveImageUrl(item.product_image_thumb ?? null) ??
    resolveImageUrl(item.cover_image) ??
    resolveImageUrl(item.image1) ??
    resolveImageUrl(item.image2) ??
    resolveImageUrl(item.image3) ??
    resolveImageUrl(item.image4) ??
    resolveImageUrl(item.image5) ??
    resolveImageUrl(item.product_image_url)
  );
}

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Cereals: 'leaf-outline',
  Vegetables: 'nutrition-outline',
  'Root Crops': 'flower-outline',
  Plantain: 'leaf-outline',
  Poultry: 'egg-outline',
  Livestock: 'paw-outline',
  Dairy: 'water-outline',
  Fish: 'fish-outline',
};

function categoryIcon(name: string): keyof typeof Ionicons.glyphMap {
  return CATEGORY_ICONS[name] ?? 'apps-outline';
}

/* =========================================================
   SHIMMER + SKELETON
========================================================= */
function Shimmer({ style }: { style?: any }) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(anim, {
        toValue: 1,
        duration: 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  const translateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-220, 220],
  });

  return (
    <View style={[styles.shimmerBase, style]}>
      <Animated.View
        style={[styles.shimmerHighlight, { transform: [{ translateX }] }]}
      />
    </View>
  );
}

function SkeletonMarketCard() {
  return (
    <View style={styles.skeletonCard}>
      <Shimmer style={{ width: '100%', height: FEED_IMAGE_HEIGHT }} />
      <View style={styles.feedBody}>
        <View style={styles.feedTopRow}>
          <Shimmer style={{ width: 80, height: 12, borderRadius: 2 }} />
          <Shimmer style={{ width: 50, height: 10, borderRadius: 2 }} />
        </View>
        <Shimmer
          style={{ width: '85%', height: 18, borderRadius: 4, marginTop: 8 }}
        />
        <Shimmer
          style={{ width: '60%', height: 13, borderRadius: 4, marginTop: 10 }}
        />
        <Shimmer
          style={{ width: '40%', height: 22, borderRadius: 4, marginTop: 14 }}
        />
        <View style={styles.feedMetaRow}>
          <Shimmer style={{ width: 80, height: 12, borderRadius: 2 }} />
          <Shimmer style={{ width: 100, height: 12, borderRadius: 2 }} />
        </View>
        <View style={styles.farmerRow}>
          <Shimmer style={{ width: 40, height: 40 }} />
          <View style={{ flex: 1 }}>
            <Shimmer style={{ width: '60%', height: 12, borderRadius: 2 }} />
            <Shimmer
              style={{
                width: '40%',
                height: 10,
                borderRadius: 2,
                marginTop: 6,
              }}
            />
          </View>
          <Shimmer style={{ width: 60, height: 34 }} />
        </View>
      </View>
    </View>
  );
}

function MarketSkeleton({ count = 2 }: { count?: number }) {
  return (
    <View style={{ paddingBottom: 40 }}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonMarketCard key={i} />
      ))}
    </View>
  );
}

/* =========================================================
   SCREEN
========================================================= */
export default function MarketScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [category, setCategory] = useState('all');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [listings, setListings] = useState<MarketListing[]>([]);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [total, setTotal] = useState(0);

  /* ---------- LOAD ---------- */
  const loadMarket = useCallback(
    async (opts?: { silent?: boolean; cat?: string }) => {
      const silent = opts?.silent ?? false;
      const cat = opts?.cat ?? category;

      if (!silent) setLoading(true);

      try {
        const params = new URLSearchParams();
        if (cat && cat !== 'all') params.append('category', cat);
        params.append('limit', '60');

        const res = await fetch(`${MARKET_API}?${params.toString()}`, {
          method: 'GET',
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

        if (!json?.success) {
          setError(json?.message ?? 'Could not load market data.');
          return;
        }

        setListings(json.listings ?? []);
        setCategories(json.categories ?? []);
        setTotal(json.total ?? 0);
        setError('');
      } catch (e: any) {
        setError(e?.message ?? 'Network error. Pull to retry.');
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [category],
  );

  useEffect(() => {
    loadMarket();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  const onRefresh = () => {
    setRefreshing(true);
    loadMarket({ silent: true });
  };

  /* ---------- open the search screen (same pattern as Home) ---------- */
  const openSearch = () => router.push('/search' as any);

  /* =========================================================
     HEADER — rendered inside the FlatList so it scrolls
  ========================================================= */
  const ListHeader = () => (
    <View>
      {/* Search bar — links to /search */}
      <TouchableOpacity
        style={styles.search}
        activeOpacity={0.9}
        onPress={openSearch}
      >
        <Ionicons name="search-outline" size={20} color="#8C9A93" />
        <Text style={styles.searchPlaceholder}>
          Search crops, farmers, markets...
        </Text>
        <View style={styles.filter}>
          <Ionicons name="options-outline" size={20} color="#FFFFFF" />
        </View>
      </TouchableOpacity>

      {/* Categories */}
      {loading ? (
        <View style={styles.catSkeletonRow}>
          <Shimmer style={styles.catSkeletonChip} />
          <Shimmer style={styles.catSkeletonChip} />
          <Shimmer style={styles.catSkeletonChip} />
          <Shimmer style={styles.catSkeletonChip} />
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
          style={styles.catScroll}
        >
          <TouchableOpacity
            style={[styles.cat, category === 'all' && styles.catActive]}
            onPress={() => setCategory('all')}
            activeOpacity={0.85}
          >
            <Ionicons
              name="apps-outline"
              size={14}
              color={category === 'all' ? '#FFFFFF' : BRAND_GREEN}
            />
            <Text
              style={[styles.catText, category === 'all' && styles.catTextActive]}
            >
              ALL
            </Text>
          </TouchableOpacity>

          {categories.map((c) => {
            const active = category === c.category;
            return (
              <TouchableOpacity
                key={c.category}
                style={[styles.cat, active && styles.catActive]}
                onPress={() => setCategory(c.category)}
                activeOpacity={0.85}
              >
                <Ionicons
                  name={categoryIcon(c.category)}
                  size={14}
                  color={active ? '#FFFFFF' : BRAND_GREEN}
                />
                <Text style={[styles.catText, active && styles.catTextActive]}>
                  {c.category.toUpperCase()}
                </Text>
                <View style={[styles.catCount, active && styles.catCountActive]}>
                  <Text
                    style={[
                      styles.catCountText,
                      active && styles.catCountTextActive,
                    ]}
                  >
                    {c.count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Count row */}
      {!loading ? (
        <View style={styles.countRow}>
          <Text style={styles.countText}>
            {listings.length} {listings.length === 1 ? 'listing' : 'listings'}
            {total > listings.length ? ` of ${total}` : ''}
          </Text>
          {user?.district ? (
            <Text style={styles.countSub}>near {user.district}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Error */}
      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={16} color="#D45454" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadMarket()}>
            <Text style={styles.retryText}>RETRY</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  /* ---------- RENDER: full-width feed card ---------- */
  const renderItem = ({ item }: { item: MarketListing }) => {
    const image = pickListingImage(item);

    const farmerLabel =
      item.farmer_farm_name ??
      item.farmer_business_name ??
      `${item.farmer_first_name} ${item.farmer_last_name ?? ''}`.trim();

    const verified = Boolean(Number(item.farmer_is_verified));

    const farmerPhoto =
      resolveImageUrl(item.farmer_photo_thumb ?? null) ??
      resolveImageUrl(item.farmer_profile_photo);

    return (
      <TouchableOpacity
        style={styles.feedCard}
        onPress={() => router.push(`/listing/${item.id}`)}
        activeOpacity={0.95}
      >
        <View style={styles.feedImageWrap}>
          {image ? (
            <Image
              source={{ uri: image }}
              style={styles.feedImage}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.feedImage, styles.feedFallback]}>
              <Ionicons name="image-outline" size={44} color="#CFD9D3" />
              <Text style={styles.feedFallbackText}>No image</Text>
            </View>
          )}

          <View style={styles.availabilityPill}>
            <View style={styles.availabilityDot} />
            <Text style={styles.availabilityText}>
              {item.availability === 'available'
                ? 'IN STOCK'
                : item.availability === 'limited'
                  ? 'LIMITED'
                  : item.availability.replace('_', ' ').toUpperCase()}
            </Text>
          </View>

          <View style={styles.categoryBadge}>
            <Ionicons
              name={categoryIcon(item.product_category)}
              size={11}
              color="#FFFFFF"
            />
            <Text style={styles.categoryBadgeText}>
              {item.product_category.toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={styles.feedBody}>
          <View style={styles.feedTopRow}>
            <Text style={styles.feedProductName} numberOfLines={1}>
              {item.product_name.toUpperCase()}
            </Text>
            <Text style={styles.feedTime}>
              {timeAgo(item.published_at ?? item.created_at)}
            </Text>
          </View>

          <Text style={styles.feedTitle} numberOfLines={2}>
            {item.title}
          </Text>

          {item.description ? (
            <Text style={styles.feedDescription} numberOfLines={2}>
              {item.description}
            </Text>
          ) : null}

          <View style={styles.feedPriceRow}>
            <Text style={styles.feedPrice}>
              {formatUGX(item.price, item.currency)}
            </Text>
            {item.price_unit ? (
              <Text style={styles.feedPriceUnit}> / {item.price_unit}</Text>
            ) : null}
          </View>

          <View style={styles.feedMetaRow}>
            {item.quantity ? (
              <View style={styles.metaItem}>
                <Ionicons name="layers-outline" size={12} color="#7A8A81" />
                <Text style={styles.metaText} numberOfLines={1}>
                  {item.quantity} {item.quantity_unit ?? ''}
                </Text>
              </View>
            ) : null}

            <View style={styles.metaItem}>
              <Ionicons name="location-outline" size={12} color="#7A8A81" />
              <Text style={styles.metaText} numberOfLines={1}>
                {placeLabel({
                  district: item.district,
                  region: item.region,
                  country: item.country,
                })}
              </Text>
            </View>
          </View>

          <View style={styles.farmerRow}>
            {farmerPhoto ? (
              <Image source={{ uri: farmerPhoto }} style={styles.farmerAvatar} />
            ) : (
              <View style={[styles.farmerAvatar, styles.farmerAvatarFallback]}>
                <Text style={styles.farmerAvatarText}>
                  {(item.farmer_first_name?.[0] ?? '') +
                    (item.farmer_last_name?.[0] ?? '')}
                </Text>
              </View>
            )}

            <View style={{ flex: 1 }}>
              <View style={styles.farmerNameRow}>
                <Text style={styles.farmerName} numberOfLines={1}>
                  {farmerLabel}
                </Text>
                {verified ? (
                  <Ionicons
                    name="shield-checkmark"
                    size={13}
                    color={BRAND_GREEN}
                  />
                ) : null}
              </View>
              <Text style={styles.farmerSub} numberOfLines={1}>
                {item.farmer_first_name} {item.farmer_last_name ?? ''}
              </Text>
            </View>

            <View style={styles.viewBtn}>
              <Text style={styles.viewBtnText}>VIEW</Text>
              <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
            </View>
          </View>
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

      {/* GREEN HEADER */}
      <View style={[styles.headerBar, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity
          style={styles.headerIconBtn}
          onPress={() => router.back()}
          activeOpacity={0.85}
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <View style={styles.headerBrandRow}>
            <View style={styles.headerLogo}>
              <Ionicons name="storefront" size={15} color={BRAND_GREEN} />
            </View>
            <Text style={styles.headerBrand}>Market</Text>
          </View>
          <View style={styles.headerLocationRow}>
            <Ionicons
              name="pricetags-outline"
              size={11}
              color="rgba(255,255,255,0.85)"
            />
            <Text style={styles.headerLocation} numberOfLines={1}>
              {loading
                ? 'Loading listings…'
                : total > 0
                  ? `${total} ${total === 1 ? 'listing' : 'listings'} available`
                  : 'Browse fresh listings'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.headerIconBtn}
          activeOpacity={0.85}
          onPress={() => router.push('/home')}
        >
          <Ionicons name="home-outline" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* SCROLLABLE AREA */}
      {loading ? (
        <ScrollView
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        >
          <ListHeader />
          <MarketSkeleton count={2} />
        </ScrollView>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          ListHeaderComponent={ListHeader}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={BRAND_GREEN}
            />
          }
          ListEmptyComponent={
            !error ? (
              <View style={styles.empty}>
                <Ionicons
                  name="storefront-outline"
                  size={48}
                  color="#CFD9D3"
                />
                <Text style={styles.emptyTitle}>No listings found</Text>
                <Text style={styles.emptyText}>
                  {category !== 'all'
                    ? 'Try a different category.'
                    : 'No products have been posted yet.'}
                </Text>
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  /* GREEN HEADER */
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: BRAND_GREEN,
    gap: 10,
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
  headerCenter: { flex: 1, alignItems: 'flex-start', marginLeft: 2 },
  headerBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerLogo: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBrand: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  headerLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
  },
  headerLocation: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '600',
    maxWidth: 220,
    letterSpacing: 0.1,
  },

  /* search — matches Home pattern (tap → /search screen) */
  search: {
    height: 52,
    marginHorizontal: 20,
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 14,
    color: '#A0B0A7',
    marginLeft: 8,
  },
  filter: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },

  /* categories */
  catScroll: { flexGrow: 0, marginTop: 14 },
  catRow: { paddingHorizontal: 20, gap: 8 },
  cat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E8EFEB',
  },
  catActive: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },
  catText: {
    fontSize: 11.5,
    color: '#2A4034',
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  catTextActive: { color: '#FFFFFF' },
  catCount: {
    marginLeft: 2,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: '#EAF6EE',
  },
  catCountActive: { backgroundColor: 'rgba(255,255,255,0.2)' },
  catCountText: {
    fontSize: 10,
    fontWeight: '800',
    color: BRAND_GREEN,
  },
  catCountTextActive: { color: '#FFFFFF' },

  catSkeletonRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    marginTop: 14,
  },
  catSkeletonChip: {
    width: 90,
    height: 36,
    borderRadius: 999,
  },

  /* count */
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 16,
    marginBottom: 10,
  },
  countText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1A3326',
    letterSpacing: 0.3,
  },
  countSub: { fontSize: 11.5, color: '#8C9A93', fontWeight: '600' },

  /* error */
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginTop: 12,
    padding: 12,
    backgroundColor: '#FBEDED',
    borderWidth: 1,
    borderColor: '#F4D4D4',
    borderRadius: 12,
  },
  errorText: {
    flex: 1,
    color: '#D45454',
    fontSize: 12.5,
    fontWeight: '600',
  },
  retryText: {
    color: BRAND_GREEN,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },

  /* list */
  list: { paddingBottom: 40 },

  /* feed card */
  feedCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E8EFEB',
    marginBottom: 12,
  },
  feedImageWrap: {
    width: '100%',
    height: FEED_IMAGE_HEIGHT,
    position: 'relative',
    backgroundColor: '#EAF0EC',
  },
  feedImage: { width: '100%', height: '100%' },
  feedFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF0EC',
    gap: 6,
  },
  feedFallbackText: {
    color: '#A0B0A7',
    fontSize: 12,
    fontWeight: '600',
  },
  availabilityPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 122, 72, 0.95)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  availabilityDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  availabilityText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  categoryBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  categoryBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  feedBody: { padding: 18 },
  feedTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  feedProductName: {
    fontSize: 11,
    fontWeight: '800',
    color: BRAND_GREEN,
    letterSpacing: 1,
    flex: 1,
  },
  feedTime: {
    fontSize: 10.5,
    color: '#A0B0A7',
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  feedTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1A3326',
    lineHeight: 23,
    letterSpacing: -0.2,
  },
  feedDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: '#7A8A81',
    marginTop: 6,
  },
  feedPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 12,
  },
  feedPrice: {
    fontSize: 22,
    fontWeight: '800',
    color: BRAND_GREEN,
    letterSpacing: -0.4,
  },
  feedPriceUnit: {
    fontSize: 13,
    fontWeight: '700',
    color: '#7A8A81',
  },
  feedMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 12,
    flexWrap: 'wrap',
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: {
    fontSize: 12,
    color: '#7A8A81',
    fontWeight: '600',
    maxWidth: 180,
  },
  farmerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F0F5F2',
  },
  farmerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EAF0EC',
  },
  farmerAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_GREEN,
  },
  farmerAvatarText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  farmerNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  farmerName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1A3326',
    flexShrink: 1,
  },
  farmerSub: { fontSize: 11, color: '#7A8A81', marginTop: 2 },
  viewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  viewBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  empty: { alignItems: 'center', paddingTop: 80, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#1A3326' },
  emptyText: {
    fontSize: 13,
    color: '#7A8A81',
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 19,
  },
  shimmerBase: { backgroundColor: '#EAF0EC', overflow: 'hidden' },
  shimmerHighlight: {
    ...StyleSheet.absoluteFillObject,
    width: 220,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  skeletonCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E8EFEB',
    marginBottom: 12,
  },
});