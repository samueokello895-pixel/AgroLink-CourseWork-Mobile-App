// app/category.tsx — Category screen
// • left vertical sidebar of categories (cover image from latest listing)
// • categories ordered by listing count (most-listed first) → top one auto-selected
// • right side = listings of the selected category
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Dimensions, FlatList, ScrollView, StyleSheet, Text,
  TouchableOpacity, View,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

const { width } = Dimensions.get('window');
const SIDEBAR_WIDTH          = Math.min(128, Math.round(width * 0.34));
const CONTENT_WIDTH          = width - SIDEBAR_WIDTH;
const LISTING_IMAGE_HEIGHT   = Math.round(CONTENT_WIDTH * 0.72);

const CAT_API     = 'https://communitybuzzspace.com/agrocategory.php';
const API_ORIGIN  = 'https://communitybuzzspace.com';
const BRAND_GREEN = '#0F7A48';

/* ---------- helpers ---------- */
function resolveImageUrl(url: string | null | undefined): string | null {
  if (url == null) return null;
  const raw = String(url).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  return `${API_ORIGIN}/${raw.replace(/^\/+/, '')}`;
}
function formatUGX(v: string | number, currency = 'UGX') {
  const n = Number(v);
  if (!isFinite(n)) return `${currency} 0`;
  return `${currency} ${Math.round(n).toLocaleString('en-US')}`;
}
function placeLabel(o: { district?: string | null; region?: string | null; country?: string | null }) {
  return [o.district, o.region].filter(Boolean).join(', ') || o.country || 'Uganda';
}
function timeAgo(iso: string | null) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!isFinite(t)) return '';
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return `${Math.floor(d / 7)}w`;
}

type HomeListing = any;
type Category = { name: string; image: string | null };

/* =========================================================
   COMPACT LISTING CARD (narrow column)
========================================================= */
function CompactCard({ item, onOpen, onOpenFarmer }: {
  item: HomeListing; onOpen: () => void; onOpenFarmer: () => void;
}) {
  const image = item.thumbnail;
  const farmerName = item.farmer_farm_name || item.farmer_business_name ||
    `${item.farmer_first_name} ${item.farmer_last_name ?? ''}`.trim();
  const verified = Boolean(Number(item.farmer_is_verified));

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.95} onPress={onOpen}>
      <View style={styles.cardImageWrap}>
        {image ? (
          <Image
            source={{ uri: image }}
            style={styles.cardImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
            recyclingKey={item.id}
          />
        ) : (
          <View style={[styles.cardImage, styles.imageFallback]}>
            <Ionicons name="image-outline" size={28} color="#CFD9D3" />
          </View>
        )}
        <View style={styles.availabilityPill}>
          <View style={styles.availabilityDot} />
          <Text style={styles.availabilityText} numberOfLines={1}>
            {item.availability === 'available' ? 'IN STOCK'
              : item.availability === 'limited' ? 'LIMITED'
              : String(item.availability || '').replace('_', ' ').toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        <View style={styles.cardTopRow}>
          <View style={styles.categoryChip}>
            <Text style={styles.categoryChipText} numberOfLines={1}>{item.product_category}</Text>
          </View>
          <Text style={styles.timeText}>{timeAgo(item.published_at)}</Text>
        </View>

        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>

        <View style={styles.cardPriceRow}>
          <Text style={styles.cardPrice}>{formatUGX(item.price, item.currency)}</Text>
          {item.price_unit ? <Text style={styles.cardPriceUnit}>/{item.price_unit}</Text> : null}
        </View>

        <View style={styles.cardMetaRow}>
          <Ionicons name="location-outline" size={11} color="#7A8A81" />
          <Text style={styles.cardMetaText} numberOfLines={1}>
            {placeLabel({ district: item.district, region: item.region, country: item.country })}
          </Text>
        </View>

        <TouchableOpacity style={styles.cardFarmerRow} activeOpacity={0.85} onPress={onOpenFarmer}>
          {item.farmer_profile_photo ? (
            <Image
              source={{ uri: item.farmer_profile_photo }}
              style={styles.cardFarmerAvatar}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={120}
            />
          ) : (
            <View style={[styles.cardFarmerAvatar, styles.farmerAvatarFallback]}>
              <Text style={styles.farmerAvatarInitials}>
                {(item.farmer_first_name?.[0] ?? '') + (item.farmer_last_name?.[0] ?? '')}
              </Text>
            </View>
          )}
          <Text style={styles.cardFarmerName} numberOfLines={1}>{farmerName}</Text>
          {verified ? <Ionicons name="shield-checkmark" size={12} color={BRAND_GREEN} /> : null}
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

/* =========================================================
   MAIN
========================================================= */
export default function CategoryScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ name?: string }>();
  const initialName = (params?.name ?? '').trim();

  const [allCats, setAllCats]       = useState<Category[]>([]);
  const [selected, setSelected]     = useState<string>(initialName);
  const [catsLoading, setCatsLoading] = useState(true);

  const [listings, setListings]       = useState<HomeListing[]>([]);
  const [loading, setLoading]         = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage]               = useState(1);
  const [hasMore, setHasMore]         = useState(false);
  const [total, setTotal]             = useState(0);
  const [error, setError]             = useState('');

  const openListing      = (id: string) => router.push(`/listing/${id}` as any);
  const openFarmerDetail = (id: string) =>
    router.push({ pathname: '/farmer/[id]', params: { id: String(id) } } as any);

  /* ---------- load all categories ---------- */
  const loadCategories = useCallback(async () => {
    setCatsLoading(true); setError('');
    try {
      const res  = await fetch(`${CAT_API}?limit=100`, { headers: { Accept: 'application/json' } });
      const json = JSON.parse(await res.text());
      if (!json?.success) { setError(json?.message ?? 'Could not load categories.'); return; }
      const cats: Category[] = (json.categories ?? []).map((c: any) => ({
        name: c.name,
        image: resolveImageUrl(c.image),
      }));
      setAllCats(cats);
      // Auto-select: use URL param if valid, else the top (most-listed) category
      const urlMatch = initialName && cats.find(c => c.name === initialName);
      if (urlMatch) setSelected(initialName);
      else if (cats.length > 0) setSelected(cats[0].name);
    } catch (e: any) {
      setError(e?.message ?? 'Network error.');
    } finally {
      setCatsLoading(false);
    }
  }, [initialName]);

  useEffect(() => { loadCategories(); }, [loadCategories]);

  /* ---------- load listings for selected category ---------- */
  const loadListings = useCallback(async (name: string, pageNum: number) => {
    if (!name) return;
    if (pageNum === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const q = new URLSearchParams({ category: name, page: String(pageNum), per_page: '10' });
      const res  = await fetch(`${CAT_API}?${q}`, { headers: { Accept: 'application/json' } });
      const json = JSON.parse(await res.text());
      if (!json?.success) { setError(json?.message ?? 'Could not load category.'); return; }
      const rows = (json.listings ?? []).map((l: HomeListing) => ({
        ...l,
        thumbnail: resolveImageUrl(l.thumbnail),
        farmer_profile_photo: resolveImageUrl(l.farmer_profile_photo),
      }));
      setListings(prev => pageNum === 1 ? rows : [...prev, ...rows]);
      setPage(pageNum);
      setHasMore(!!json.has_more);
      setTotal(Number(json.total ?? 0));
      setError('');
    } catch (e: any) {
      setError(e?.message ?? 'Network error.');
    } finally {
      setLoading(false); setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    if (!selected) return;
    setListings([]); setPage(1); setHasMore(false);
    loadListings(selected, 1);
  }, [selected, loadListings]);

  const loadMore = () => {
    if (loading || loadingMore || !hasMore || !selected) return;
    loadListings(selected, page + 1);
  };

  const onSelectCategory = (name: string) => {
    if (name === selected) return;
    setSelected(name);
  };

  const topSub = useMemo(() => {
    if (!selected) return `${allCats.length} categor${allCats.length === 1 ? 'y' : 'ies'}`;
    const shown = listings.length;
    const label = total > 0 ? total : shown;
    return `${selected} • ${label} listing${label === 1 ? '' : 's'}`;
  }, [selected, total, listings.length, allCats.length]);

  /* ---------- render ---------- */
  return (
    <View style={styles.root}>
      {/* Top bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity style={styles.topIconBtn} onPress={() => router.back()} activeOpacity={0.85}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle} numberOfLines={1}>Categories</Text>
          <Text style={styles.topSub} numberOfLines={1}>{topSub}</Text>
        </View>
        <View style={styles.topIconBtn}>
          <Ionicons name="leaf" size={20} color="#FFFFFF" />
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={16} color="#D45454" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={loadCategories} hitSlop={8}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Two-column layout: left sidebar + right listings */}
      <View style={styles.layout}>
        {/* SIDEBAR */}
        <View style={styles.sidebar}>
          {catsLoading ? (
            <View style={styles.center}><ActivityIndicator color={BRAND_GREEN} /></View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[styles.sidebarContent, { paddingBottom: insets.bottom + 24 }]}
            >
              {allCats.map((c) => {
                const active = c.name === selected;
                return (
                  <TouchableOpacity
                    key={c.name}
                    style={[styles.catItem, active && styles.catItemActive]}
                    activeOpacity={0.85}
                    onPress={() => onSelectCategory(c.name)}
                  >
                    <View style={[styles.catItemImageWrap, active && styles.catItemImageWrapActive]}>
                      {c.image ? (
                        <Image
                          source={{ uri: c.image }}
                          style={styles.catItemImage}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                          transition={150}
                          recyclingKey={`sc-${c.name}`}
                        />
                      ) : (
                        <View style={[styles.catItemImage, styles.catItemFallback]}>
                          <Ionicons name="leaf" size={20} color={BRAND_GREEN} />
                        </View>
                      )}
                    </View>
                    <Text
                      style={[styles.catItemName, active && styles.catItemNameActive]}
                      numberOfLines={2}
                    >
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {allCats.length === 0 ? (
                <View style={styles.sidebarEmpty}>
                  <Ionicons name="leaf-outline" size={28} color="#CFD9D3" />
                  <Text style={styles.sidebarEmptyText}>No categories</Text>
                </View>
              ) : null}
            </ScrollView>
          )}
        </View>

        {/* CONTENT */}
        <View style={styles.content}>
          {loading ? (
            <View style={styles.center}><ActivityIndicator color={BRAND_GREEN} /></View>
          ) : (
            <FlatList
              data={listings}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <CompactCard
                  item={item}
                  onOpen={() => openListing(item.id)}
                  onOpenFarmer={() => openFarmerDetail(item.farmer_id)}
                />
              )}
              contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
              showsVerticalScrollIndicator={false}
              onEndReached={loadMore}
              onEndReachedThreshold={0.6}
              ListEmptyComponent={
                !error && selected ? (
                  <View style={styles.emptyWrap}>
                    <Ionicons name="leaf-outline" size={36} color="#CFD9D3" />
                    <Text style={styles.emptyTitle}>Nothing here yet</Text>
                    <Text style={styles.emptyText}>
                      No listings in "{selected}" right now.
                    </Text>
                  </View>
                ) : null
              }
              ListFooterComponent={
                loadingMore ? (
                  <View style={styles.footerLoading}>
                    <ActivityIndicator color={BRAND_GREEN} />
                    <Text style={styles.footerLoadingText}>Loading more…</Text>
                  </View>
                ) : (!hasMore && listings.length > 0 ? (
                  <Text style={styles.footerEnd}>You've reached the end</Text>
                ) : null)
              }
            />
          )}
        </View>
      </View>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  /* top bar */
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: BRAND_GREEN,
  },
  topIconBtn: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  topTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  topSub: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600', marginTop: 2 },

  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginTop: 12, padding: 12,
    backgroundColor: '#FBEDED',
    borderWidth: 1, borderColor: '#F4D4D4', borderRadius: 12,
  },
  errorText: { flex: 1, color: '#D45454', fontSize: 12.5, fontWeight: '600' },
  retryText: { color: BRAND_GREEN, fontSize: 12, fontWeight: '800' },

  /* layout */
  layout: { flex: 1, flexDirection: 'row' },

  /* sidebar */
  sidebar: {
    width: SIDEBAR_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1, borderRightColor: '#E8EFEB',
  },
  sidebarContent: { paddingVertical: 8 },
  sidebarEmpty: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  sidebarEmptyText: { color: '#A0B0A7', fontSize: 11, fontWeight: '600' },

  catItem: {
    paddingHorizontal: 8, paddingVertical: 10,
    alignItems: 'center',
    borderLeftWidth: 3, borderLeftColor: 'transparent',
  },
  catItemActive: {
    backgroundColor: '#EAF6EE',
    borderLeftColor: BRAND_GREEN,
  },
  catItemImageWrap: {
    width: 62, height: 62, borderRadius: 14, overflow: 'hidden',
    backgroundColor: '#EAF6EE',
    borderWidth: 1, borderColor: '#DCEAE1',
  },
  catItemImageWrapActive: {
    borderWidth: 2, borderColor: BRAND_GREEN,
  },
  catItemImage: { width: '100%', height: '100%' },
  catItemFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF6EE' },
  catItemName: {
    marginTop: 6, color: '#4B6156', fontSize: 11, fontWeight: '700',
    textAlign: 'center',
  },
  catItemNameActive: { color: BRAND_GREEN, fontWeight: '800' },

  /* content list */
  content: { flex: 1, backgroundColor: '#F7FAF8' },
  list: { padding: 10, gap: 10 },

  /* compact card */
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1, borderColor: '#E8EFEB',
    marginBottom: 10,
  },
  cardImageWrap: {
    width: '100%', height: LISTING_IMAGE_HEIGHT,
    position: 'relative', backgroundColor: '#EAF0EC',
  },
  cardImage: { width: '100%', height: '100%' },
  imageFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF0EC' },
  availabilityPill: {
    position: 'absolute', top: 8, right: 8,
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 4,
  },
  availabilityDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: BRAND_GREEN },
  availabilityText: { color: '#1A3326', fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },

  cardBody: { padding: 10, gap: 6 },
  cardTopRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 6,
  },
  categoryChip: {
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 4,
    maxWidth: '70%',
  },
  categoryChipText: { color: BRAND_GREEN, fontSize: 9.5, fontWeight: '800' },
  timeText: { color: '#A0B0A7', fontSize: 10, fontWeight: '600' },

  cardTitle: {
    color: '#1A3326', fontSize: 13.5, fontWeight: '800', lineHeight: 18,
    letterSpacing: -0.2,
  },

  cardPriceRow: { flexDirection: 'row', alignItems: 'baseline' },
  cardPrice: { color: BRAND_GREEN, fontSize: 15, fontWeight: '800', letterSpacing: -0.3 },
  cardPriceUnit: { color: '#7A8A81', fontSize: 11, fontWeight: '700' },

  cardMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  cardMetaText: { color: '#7A8A81', fontSize: 10.5, fontWeight: '600', flex: 1 },

  cardFarmerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 6, paddingTop: 8,
    borderTopWidth: 1, borderTopColor: '#F0F5F2',
  },
  cardFarmerAvatar: { width: 22, height: 22, borderRadius: 7, backgroundColor: '#EAF0EC' },
  farmerAvatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND_GREEN },
  farmerAvatarInitials: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  cardFarmerName: { color: '#1A3326', fontSize: 11, fontWeight: '700', flex: 1 },

  /* empty / footer */
  emptyWrap: { alignItems: 'center', marginTop: 60, gap: 8, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 14, fontWeight: '800', color: '#1A3326' },
  emptyText: { fontSize: 12, color: '#7A8A81', textAlign: 'center' },

  footerLoading: { paddingVertical: 20, alignItems: 'center', gap: 8 },
  footerLoadingText: { color: '#7A8A81', fontSize: 12, fontWeight: '600' },
  footerEnd: {
    textAlign: 'center', color: '#A0B0A7', fontSize: 11,
    paddingVertical: 20, fontWeight: '600',
  },
});