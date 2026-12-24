// app/market-price.tsx — market prices, statistical dashboard
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { GreenHeader, BRAND_GREEN } from '../components/GreenHeader';

const PRICES_API = 'https://communitybuzzspace.com/agroprice.php';

/* =========================================================
   TYPES
========================================================= */
type Trend = 'up' | 'down' | 'stable';

type DistrictPrice = {
  district: string;
  region: string | null;
  average_price: number;
  min_price: number;
  max_price: number;
  listing_count: number;
};

type ProductPrice = {
  product_id: string;
  product_name: string;
  category: string;
  default_unit: string | null;
  product_image_url: string | null;
  cover_image: string | null;
  average_price: number;
  min_price: number;
  max_price: number;
  listing_count: number;
  trend: Trend;
  change_percent: number;
  districts: DistrictPrice[];
};

/* =========================================================
   HELPERS  (all string inputs are treated as possibly undefined)
========================================================= */
const safeStr = (v: unknown): string =>
  typeof v === 'string' ? v : v == null ? '' : String(v);

const safeNum = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

function formatUGX(value: number, currency = 'UGX') {
  if (!isFinite(value)) return `${currency} 0`;
  return `${currency} ${Math.round(value).toLocaleString('en-US')}`;
}

function shortNumber(value: number) {
  const n = Math.round(value);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function shortUnit(unit: string | null | undefined): string {
  const u = safeStr(unit).toLowerCase().trim();
  if (!u) return 'unit';
  if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(u)) return 'kg';
  if (['g', 'gram', 'grams'].includes(u)) return 'g';
  if (['l', 'ltr', 'litre', 'liter', 'litres', 'liters'].includes(u)) return 'L';
  if (['pc', 'pcs', 'piece', 'pieces'].includes(u)) return 'piece';
  if (['bag', 'bags'].includes(u)) return 'bag';
  if (['bunch', 'bunches'].includes(u)) return 'bunch';
  return u;
}

function trendMeta(trend: Trend | string | undefined) {
  switch (trend) {
    case 'up':
      return {
        label: 'INCREASING',
        short: 'Increasing',
        icon: 'trending-up' as const,
        color: '#1E8E4E',
        soft: '#E7F3EC',
      };
    case 'down':
      return {
        label: 'REDUCING',
        short: 'Reducing',
        icon: 'trending-down' as const,
        color: '#D45454',
        soft: '#FBEDED',
      };
    default:
      return {
        label: 'STABLE',
        short: 'Stable',
        icon: 'remove-outline' as const,
        color: '#65676B',
        soft: '#F0F2F5',
      };
  }
}

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/* =========================================================
   SCREEN
========================================================= */
export default function MarketPriceScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductPrice[]>([]);
  const [tab, setTab] = useState<'all' | Trend>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  /* ---------- LOAD ---------- */
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await fetch(PRICES_API, {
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
        setError(json?.message ?? 'Could not load market prices.');
        return;
      }
      setGeneratedAt(json?.generated_at ?? null);
      const raw: any[] = Array.isArray(json.products) ? json.products : [];
      // Normalise payload so nothing downstream can be undefined.
      const normalised: ProductPrice[] = raw.map((p, idx) => ({
        product_id: safeStr(p?.product_id ?? p?.id ?? idx),
        product_name: safeStr(p?.product_name ?? p?.name ?? 'Unnamed product'),
        category: safeStr(p?.category ?? 'Other'),
        default_unit: p?.default_unit ?? null,
        product_image_url: p?.product_image_url ?? null,
        cover_image: p?.cover_image ?? null,
        average_price: safeNum(p?.average_price),
        min_price: safeNum(p?.min_price),
        max_price: safeNum(p?.max_price),
        listing_count: safeNum(p?.listing_count),
        trend: (p?.trend ?? 'stable') as Trend,
        change_percent: safeNum(p?.change_percent),
        districts: Array.isArray(p?.districts)
          ? p.districts.map((d: any) => ({
              district: safeStr(d?.district ?? d?.name ?? 'Unknown'),
              region: d?.region == null ? null : safeStr(d.region),
              average_price: safeNum(d?.average_price),
              min_price: safeNum(d?.min_price),
              max_price: safeNum(d?.max_price),
              listing_count: safeNum(d?.listing_count),
            }))
          : [],
      }));
      setProducts(normalised);
    } catch (e: any) {
      setError(e?.message ?? 'Network error. Pull to retry.');
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load(true);
  };

  /* ---------- AGGREGATE STATS ---------- */
  const stats = useMemo(() => {
    const totalListings = products.reduce(
      (s, p) => s + (p.listing_count || 0),
      0,
    );
    const districtSet = new Set<string>();
    products.forEach((p) =>
      (p.districts || []).forEach((d) => {
        if (d?.district) districtSet.add(d.district);
      }),
    );
    return {
      products: products.length,
      listings: totalListings,
      districts: districtSet.size,
      increasing: products.filter((p) => p.trend === 'up').length,
      reducing: products.filter((p) => p.trend === 'down').length,
      stable: products.filter((p) => p.trend === 'stable').length,
    };
  }, [products]);

  /* ---------- FILTER (tab only — search lives on /search) ---------- */
  const filtered = useMemo(() => {
    if (tab === 'all') return products;
    return products.filter((p) => p.trend === tab);
  }, [products, tab]);

  const toggle = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const openSearch = () => {
    // Route to your standalone search screen. Adjust the path if needed.
    router.push('/search');
  };

  /* ---------- RENDER ---------- */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader
        title="Market prices"
        subtitle={
          loading
            ? 'Loading…'
            : generatedAt
              ? `Updated ${timeAgo(generatedAt)}`
              : `${filtered.length} product${filtered.length === 1 ? '' : 's'}`
        }
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={BRAND_GREEN} />
          <Text style={styles.centerText}>Loading prices…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <View style={styles.errorIcon}>
            <Ionicons name="alert-circle-outline" size={40} color="#D45454" />
          </View>
          <Text style={styles.errorTitle}>Could not load prices</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => load()}
            activeOpacity={0.85}
          >
            <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(p, i) => String(p.product_id ?? i)}
          contentContainerStyle={{
            paddingBottom: 24 + Math.max(insets.bottom, 12),
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={BRAND_GREEN}
              colors={[BRAND_GREEN]}
            />
          }
          ListHeaderComponent={
            <View>
              {/* KPI STRIP */}
              <View style={styles.kpiStrip}>
                <KPI
                  icon="leaf-outline"
                  label="Products"
                  value={String(stats.products)}
                />
                <View style={styles.kpiDivider} />
                <KPI
                  icon="cube-outline"
                  label="Listings"
                  value={shortNumber(stats.listings)}
                />
                <View style={styles.kpiDivider} />
                <KPI
                  icon="location-outline"
                  label="Districts"
                  value={String(stats.districts)}
                />
              </View>

              {/* SEARCH — links to /search */}
              <TouchableOpacity
                style={styles.searchWrap}
                activeOpacity={0.85}
                onPress={openSearch}
              >
                <View style={styles.searchInner}>
                  <Ionicons name="search" size={16} color="#8C9A93" />
                  <Text style={styles.searchPlaceholder}>
                    Search a product or category
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color="#A0B0A7"
                  />
                </View>
              </TouchableOpacity>

              {/* FILTER TABS */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tabRow}
              >
                <TabChip
                  label="All"
                  count={stats.products}
                  active={tab === 'all'}
                  onPress={() => setTab('all')}
                />
                <TabChip
                  label="Increasing"
                  count={stats.increasing}
                  active={tab === 'up'}
                  tone="#1E8E4E"
                  icon="trending-up"
                  onPress={() => setTab('up')}
                />
                <TabChip
                  label="Reducing"
                  count={stats.reducing}
                  active={tab === 'down'}
                  tone="#D45454"
                  icon="trending-down"
                  onPress={() => setTab('down')}
                />
                <TabChip
                  label="Stable"
                  count={stats.stable}
                  active={tab === 'stable'}
                  tone="#65676B"
                  icon="remove-outline"
                  onPress={() => setTab('stable')}
                />
              </ScrollView>

              {/* SECTION TITLE */}
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>Price statistics</Text>
                <Text style={styles.sectionMeta}>
                  {filtered.length} item{filtered.length === 1 ? '' : 's'}
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name="stats-chart-outline"
                  size={42}
                  color="#CFD9D3"
                />
              </View>
              <Text style={styles.emptyTitle}>
                {tab !== 'all' ? 'No match found' : 'No prices yet'}
              </Text>
              <Text style={styles.emptyText}>
                {tab !== 'all'
                  ? 'Try a different filter or search term.'
                  : 'Prices appear once farmers publish listings.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              expanded={!!expanded[item.product_id]}
              onToggle={() => toggle(item.product_id)}
            />
          )}
        />
      )}
    </View>
  );
}

/* =========================================================
   KPI
========================================================= */
function KPI({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.kpi}>
      <View style={styles.kpiIconWrap}>
        <Ionicons name={icon} size={13} color={BRAND_GREEN} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.kpiLabel}>{label}</Text>
        <Text style={styles.kpiValue}>{value}</Text>
      </View>
    </View>
  );
}

/* =========================================================
   TAB CHIP
========================================================= */
function TabChip({
  label,
  count,
  active,
  tone,
  icon,
  onPress,
}: {
  label: string;
  count: number;
  active: boolean;
  tone?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const fg = active ? '#FFFFFF' : tone ?? '#4B6156';
  return (
    <TouchableOpacity
      style={[styles.tab, active && styles.tabActive]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[styles.tabLabel, { color: fg }]}>{label}</Text>
      <View
        style={[
          styles.tabCount,
          { backgroundColor: active ? 'rgba(255,255,255,0.25)' : '#F0F2F5' },
        ]}
      >
        <Text
          style={[
            styles.tabCountText,
            { color: active ? '#FFFFFF' : '#65676B' },
          ]}
        >
          {count}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

/* =========================================================
   PRODUCT CARD — statistical layout
========================================================= */
function ProductCard({
  product,
  expanded,
  onToggle,
}: {
  product: ProductPrice;
  expanded: boolean;
  onToggle: () => void;
}) {
  const t = trendMeta(product.trend);
  const unit = shortUnit(product.default_unit);
  const cover = product.cover_image ?? product.product_image_url;

  const range = Math.max(product.max_price - product.min_price, 0);
  const avgPct =
    range > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((product.average_price - product.min_price) / range) * 100,
          ),
        )
      : 50;

  const districts = product.districts || [];

  return (
    <View style={styles.card}>
      {/* HEADER ROW */}
      <View style={styles.cardHeader}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbFallback]}>
            <Ionicons name="leaf-outline" size={22} color="#CFD9D3" />
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Text style={styles.productName} numberOfLines={1}>
            {safeStr(product.product_name) || 'Unnamed product'}
          </Text>
          <View style={styles.catRow}>
            <View style={styles.catChip}>
              <Text style={styles.catChipText}>
                {safeStr(product.category) || 'Other'}
              </Text>
            </View>
            <Text style={styles.unitText}>per {unit}</Text>
          </View>
        </View>

        <View style={[styles.trendPill, { backgroundColor: t.soft }]}>
          <Ionicons name={t.icon} size={11} color={t.color} />
          <Text style={[styles.trendPillText, { color: t.color }]}>
            {t.label}
          </Text>
        </View>
      </View>

      {/* BIG PRICE BLOCK */}
      <View style={styles.priceBlock}>
        <Text style={styles.priceLabel}>AVERAGE PRICE</Text>
        <View style={styles.priceRow}>
          <Text style={styles.priceValue}>
            {formatUGX(product.average_price)}
          </Text>
          {product.change_percent !== 0 ? (
            <View style={[styles.changePill, { backgroundColor: t.soft }]}>
              <Ionicons name={t.icon} size={11} color={t.color} />
              <Text style={[styles.changePillText, { color: t.color }]}>
                {product.change_percent > 0 ? '+' : ''}
                {product.change_percent.toFixed(1)}%
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.priceHint}>
          1 {unit} ≈ {formatUGX(product.average_price)}
        </Text>
      </View>

      {/* MIN / AVG / MAX GRID */}
      <View style={styles.statGrid}>
        <StatCell
          label="MIN"
          value={formatUGX(product.min_price)}
          sub="lowest price"
        />
        <View style={styles.statDivider} />
        <StatCell
          label="AVERAGE"
          value={formatUGX(product.average_price)}
          sub="typical price"
          highlight
        />
        <View style={styles.statDivider} />
        <StatCell
          label="MAX"
          value={formatUGX(product.max_price)}
          sub="highest price"
        />
      </View>

      {/* RANGE BAR */}
      <View style={styles.rangeWrap}>
        <View style={styles.rangeTrack}>
          <View style={[styles.rangeFill, { width: `${avgPct}%` }]} />
          <View
            style={[
              styles.rangeMarker,
              { left: `${avgPct}%`, transform: [{ translateX: -5 }] },
            ]}
          />
        </View>
        <View style={styles.rangeAxis}>
          <Text style={styles.rangeAxisText}>Low</Text>
          <Text style={styles.rangeAxisText}>
            Avg at {Math.round(avgPct)}% of range
          </Text>
          <Text style={styles.rangeAxisText}>High</Text>
        </View>
      </View>

      {/* FOOTER METRICS */}
      <View style={styles.metricRow}>
        <Metric
          icon="people-outline"
          value={String(product.listing_count)}
          label={product.listing_count === 1 ? 'farmer' : 'farmers'}
        />
        <Metric
          icon="location-outline"
          value={String(districts.length)}
          label={districts.length === 1 ? 'district' : 'districts'}
        />
        <Metric
          icon={t.icon}
          value={
            product.change_percent !== 0
              ? `${product.change_percent > 0 ? '+' : ''}${product.change_percent.toFixed(1)}%`
              : '0%'
          }
          label="vs last week"
          tone={t.color}
        />
      </View>

      {/* EXPAND */}
      {districts.length > 0 ? (
        <TouchableOpacity
          style={styles.expandBtn}
          onPress={onToggle}
          activeOpacity={0.85}
        >
          <Ionicons name="location-outline" size={14} color={BRAND_GREEN} />
          <Text style={styles.expandBtnText}>
            {expanded ? 'Hide' : 'See'} {districts.length} district
            {districts.length === 1 ? '' : 's'}
          </Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={14}
            color={BRAND_GREEN}
          />
        </TouchableOpacity>
      ) : null}

      {/* DISTRICT BREAKDOWN */}
      {expanded && districts.length > 0 ? (
        <View style={styles.districtsWrap}>
          <Text style={styles.districtsTitle}>District breakdown</Text>

          {districts.map((d, i) => {
            const dRange = Math.max(d.max_price - d.min_price, 0);
            const dAvgPct =
              dRange > 0
                ? Math.min(
                    100,
                    Math.max(
                      0,
                      ((d.average_price - d.min_price) / dRange) * 100,
                    ),
                  )
                : 50;
            const isLast = i === districts.length - 1;

            return (
              <View
                key={`${d.district}-${i}`}
                style={[
                  styles.districtRow,
                  isLast && { borderBottomWidth: 0 },
                ]}
              >
                <View style={styles.districtTopRow}>
                  <View style={styles.districtIcon}>
                    <Ionicons
                      name="location-outline"
                      size={13}
                      color={BRAND_GREEN}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.districtName} numberOfLines={1}>
                      {safeStr(d.district) || 'Unknown'}
                    </Text>
                    {d.region ? (
                      <Text style={styles.districtRegion} numberOfLines={1}>
                        {safeStr(d.region)}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.districtPriceWrap}>
                    <Text style={styles.districtPrice}>
                      {formatUGX(d.average_price)}
                    </Text>
                    <Text style={styles.districtUnit}>per {unit}</Text>
                  </View>
                </View>

                {/* Mini range bar */}
                <View style={styles.miniRangeWrap}>
                  <View style={styles.miniRangeTrack}>
                    <View
                      style={[styles.miniRangeFill, { width: `${dAvgPct}%` }]}
                    />
                    <View
                      style={[
                        styles.miniRangeMarker,
                        {
                          left: `${dAvgPct}%`,
                          transform: [{ translateX: -4 }],
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.miniAxis}>
                    <Text style={styles.miniAxisText}>
                      {formatUGX(d.min_price)}
                    </Text>
                    <Text style={styles.miniAxisText}>
                      {d.listing_count}{' '}
                      {d.listing_count === 1 ? 'listing' : 'listings'}
                    </Text>
                    <Text style={styles.miniAxisText}>
                      {formatUGX(d.max_price)}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/* =========================================================
   SUB-COMPONENTS
========================================================= */
function StatCell({
  label,
  value,
  sub,
  highlight,
}: {
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
}) {
  return (
    <View style={styles.statCell}>
      <Text style={styles.statCellLabel}>{label}</Text>
      <Text
        style={[styles.statCellValue, highlight && { color: BRAND_GREEN }]}
        numberOfLines={1}
      >
        {value}
      </Text>
      {sub ? <Text style={styles.statCellSub}>{sub}</Text> : null}
    </View>
  );
}

function Metric({
  icon,
  value,
  label,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  tone?: string;
}) {
  return (
    <View style={styles.metric}>
      <Ionicons name={icon} size={13} color={tone ?? BRAND_GREEN} />
      <View style={{ flex: 1 }}>
        <Text
          style={[styles.metricValue, tone ? { color: tone } : null]}
          numberOfLines={1}
        >
          {value}
        </Text>
        <Text style={styles.metricLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F0F2F5' },

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  centerText: { fontSize: 13, color: '#65676B', fontWeight: '500' },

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
    height: 44,
    paddingHorizontal: 22,
    borderRadius: 10,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },

  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#E4E6EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#050505' },
  emptyText: {
    fontSize: 13,
    color: '#65676B',
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 19,
  },

  /* KPI strip */
  kpiStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  kpi: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
  },
  kpiIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#E7F3EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiLabel: {
    fontSize: 10,
    color: '#8C9A93',
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  kpiValue: {
    fontSize: 16,
    color: '#050505',
    fontWeight: '800',
    marginTop: 1,
    letterSpacing: -0.2,
  },
  kpiDivider: {
    width: 1,
    backgroundColor: '#E4E6EB',
    marginVertical: 6,
  },

  /* Search */
  searchWrap: {
    marginHorizontal: 16,
    marginTop: 12,
  },
  searchInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    paddingHorizontal: 14,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 14.5,
    color: '#A0B0A7',
  },

  /* Tabs */
  tabRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    gap: 8,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E6EB',
  },
  tabActive: {
    backgroundColor: BRAND_GREEN,
    borderColor: BRAND_GREEN,
  },
  tabLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  tabCount: {
    minWidth: 20,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabCountText: {
    fontSize: 10.5,
    fontWeight: '800',
  },

  /* Section header */
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 14,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#050505',
    letterSpacing: -0.1,
  },
  sectionMeta: {
    fontSize: 11.5,
    color: '#65676B',
    fontWeight: '700',
  },

  /* Card */
  card: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    overflow: 'hidden',
  },

  /* Card header */
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 12,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#EAF0EC',
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  productName: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#050505',
    letterSpacing: -0.2,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  catChip: {
    backgroundColor: '#E7F3EC',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  catChipText: {
    color: BRAND_GREEN,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  unitText: {
    fontSize: 11.5,
    color: '#65676B',
    fontWeight: '600',
  },

  trendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  trendPillText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },

  /* Big price block */
  priceBlock: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F5',
  },
  priceLabel: {
    fontSize: 10,
    color: '#8C9A93',
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  priceValue: {
    fontSize: 28,
    fontWeight: '800',
    color: BRAND_GREEN,
    letterSpacing: -0.8,
  },
  changePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  changePillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  priceHint: {
    fontSize: 12,
    color: '#65676B',
    fontWeight: '600',
    marginTop: 4,
  },

  /* Stat grid */
  statGrid: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: 6,
    paddingVertical: 12,
    backgroundColor: '#FAFBFC',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F5',
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  statCellLabel: {
    fontSize: 9.5,
    color: '#8C9A93',
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  statCellValue: {
    fontSize: 13,
    color: '#050505',
    fontWeight: '800',
    marginTop: 3,
    letterSpacing: -0.2,
  },
  statCellSub: {
    fontSize: 9.5,
    color: '#8C9A93',
    fontWeight: '600',
    marginTop: 1,
  },
  statDivider: {
    width: 1,
    backgroundColor: '#E4E6EB',
    marginVertical: 4,
  },

  /* Range bar */
  rangeWrap: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  rangeTrack: {
    position: 'relative',
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E4E6EB',
    overflow: 'visible',
  },
  rangeFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 4,
    backgroundColor: BRAND_GREEN,
  },
  rangeMarker: {
    position: 'absolute',
    top: -3,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: BRAND_GREEN,
  },
  rangeAxis: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  rangeAxisText: {
    fontSize: 10,
    color: '#8C9A93',
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  /* Metric row */
  metricRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F2F5',
    gap: 8,
  },
  metric: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metricValue: {
    fontSize: 13,
    color: '#050505',
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  metricLabel: {
    fontSize: 10,
    color: '#8C9A93',
    fontWeight: '600',
  },

  /* Expand */
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    marginHorizontal: 14,
    marginBottom: 14,
    borderRadius: 10,
    backgroundColor: '#E7F3EC',
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  expandBtnText: {
    color: BRAND_GREEN,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.1,
  },

  /* Districts */
  districtsWrap: {
    borderTopWidth: 1,
    borderTopColor: '#E4E6EB',
    backgroundColor: '#FAFBFC',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  districtsTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#65676B',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  districtRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EB',
  },
  districtTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  districtIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#E7F3EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  districtName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#050505',
  },
  districtRegion: {
    fontSize: 11,
    color: '#65676B',
    fontWeight: '600',
    marginTop: 1,
  },
  districtPriceWrap: { alignItems: 'flex-end' },
  districtPrice: {
    fontSize: 13.5,
    fontWeight: '800',
    color: BRAND_GREEN,
    letterSpacing: -0.2,
  },
  districtUnit: {
    fontSize: 10,
    color: '#65676B',
    fontWeight: '700',
    marginTop: 1,
  },
  miniRangeWrap: {
    marginTop: 8,
    marginLeft: 38,
  },
  miniRangeTrack: {
    position: 'relative',
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E4E6EB',
  },
  miniRangeFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 3,
    backgroundColor: BRAND_GREEN,
    opacity: 0.7,
  },
  miniRangeMarker: {
    position: 'absolute',
    top: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
    borderColor: BRAND_GREEN,
  },
  miniAxis: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  miniAxisText: {
    fontSize: 10,
    color: '#8C9A93',
    fontWeight: '700',
    letterSpacing: 0.1,
  },
});