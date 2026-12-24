// app/farmers.tsx — Facebook-style list of all farmers
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../lib/store';
import { GreenHeader, BRAND_GREEN } from '../components/GreenHeader';

const FARMERS_API = 'https://communitybuzzspace.com/agrofarmers.php';
const API_ORIGIN = 'https://communitybuzzspace.com';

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
   HELPERS
========================================================= */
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

/* =========================================================
   TYPES
========================================================= */
type Farmer = {
  id: string;
  first_name: string;
  last_name: string | null;
  farm_name: string | null;
  business_name: string | null;
  farm_description: string | null;
  profile_photo: string | null;
  district: string | null;
  region: string | null;
  country: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  is_verified: number | string;
  verification_status: string;
  created_at: string;
  listing_count: number;
  phone: string | null;
};

/* =========================================================
   SCREEN
========================================================= */
export default function FarmersScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [query, setQuery] = useState('');

  /* ---------- LOAD ---------- */
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await fetch(FARMERS_API, {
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
        setError(json?.message ?? 'Could not load farmers.');
        return;
      }
      setFarmers(json.farmers ?? []);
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

  /* ---------- FILTER ---------- */
  const filtered = query.trim()
    ? farmers.filter((f) => {
        const q = query.toLowerCase();
        return (
          `${f.first_name} ${f.last_name ?? ''}`.toLowerCase().includes(q) ||
          (f.farm_name ?? '').toLowerCase().includes(q) ||
          (f.business_name ?? '').toLowerCase().includes(q) ||
          (f.district ?? '').toLowerCase().includes(q) ||
          (f.region ?? '').toLowerCase().includes(q)
        );
      })
    : farmers;

  /* ---------- NAVIGATE ---------- */
  const openFarmer = (id: string) =>
    router.push({ pathname: '/farmer/[id]', params: { id: String(id) } } as any);

  /* =========================================================
     RENDER
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader
        title="Farmers"
        subtitle={
          loading
            ? 'Loading…'
            : `${filtered.length} farmer${filtered.length === 1 ? '' : 's'}`
        }
      />

      {/* Search bar */}
      <View style={styles.searchWrap}>
        <View style={styles.searchInner}>
          <Ionicons name="search" size={16} color="#8C9A93" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search farmers"
            placeholderTextColor="#A0B0A7"
            value={query}
            onChangeText={setQuery}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={16} color="#8C9A93" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={BRAND_GREEN} />
          <Text style={styles.centerText}>Loading farmers…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <View style={styles.errorIcon}>
            <Ionicons
              name="alert-circle-outline"
              size={40}
              color="#D45454"
            />
          </View>
          <Text style={styles.errorTitle}>Could not load farmers</Text>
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
      ) : filtered.length === 0 ? (
        <View style={styles.center}>
          <View style={styles.emptyIcon}>
            <Ionicons name="people-outline" size={42} color="#CFD9D3" />
          </View>
          <Text style={styles.emptyTitle}>
            {query ? 'No farmers found' : 'No farmers yet'}
          </Text>
          <Text style={styles.emptyText}>
            {query
              ? 'Try a different search term.'
              : 'Verified farmers will appear here once they publish a listing.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(f) => String(f.id)}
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
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => (
            <FarmerRow farmer={item} onPress={() => openFarmer(item.id)} />
          )}
        />
      )}
    </View>
  );
}

/* =========================================================
   FARMER ROW — Facebook-style full-width row
========================================================= */
function FarmerRow({
  farmer,
  onPress,
}: {
  farmer: Farmer;
  onPress: () => void;
}) {
  const displayName =
    farmer.farm_name ??
    farmer.business_name ??
    `${farmer.first_name} ${farmer.last_name ?? ''}`.trim();

  const personName =
    `${farmer.first_name} ${farmer.last_name ?? ''}`.trim() || 'Farmer';

  const verified = Boolean(Number(farmer.is_verified));
  const photo = resolveImageUrl(farmer.profile_photo);
  const initials = (
    (farmer.first_name?.[0] ?? '') + (farmer.last_name?.[0] ?? '')
  ).toUpperCase();

  const place = placeLabel({
    district: farmer.district,
    region: farmer.region,
    country: farmer.country,
  });

  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.7}
      onPress={onPress}
    >
      {/* Avatar */}
      <View style={styles.avatarWrap}>
        {photo ? (
          <Image source={{ uri: photo }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarText}>{initials || 'AG'}</Text>
          </View>
        )}
        {verified ? (
          <View style={styles.avatarVerifiedBadge}>
            <Ionicons name="checkmark" size={9} color="#FFFFFF" />
          </View>
        ) : null}
      </View>

      {/* Body */}
      <View style={styles.rowBody}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {displayName}
          </Text>
          {verified ? (
            <Ionicons
              name="shield-checkmark"
              size={13}
              color={BRAND_GREEN}
            />
          ) : null}
        </View>

        {displayName !== personName ? (
          <Text style={styles.subName} numberOfLines={1}>
            {personName}
          </Text>
        ) : null}

        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={11} color="#8C9A93" />
          <Text style={styles.metaText} numberOfLines={1}>
            {place}
          </Text>
        </View>

        {farmer.farm_description ? (
          <Text style={styles.descText} numberOfLines={2}>
            {farmer.farm_description}
          </Text>
        ) : null}

        <View style={styles.statsRow}>
          <View style={styles.statChip}>
            <Ionicons name="cube-outline" size={11} color={BRAND_GREEN} />
            <Text style={styles.statText}>
              {farmer.listing_count}{' '}
              {farmer.listing_count === 1 ? 'listing' : 'listings'}
            </Text>
          </View>
          {verified ? (
            <View style={styles.statChip}>
              <Ionicons
                name="shield-checkmark-outline"
                size={11}
                color={BRAND_GREEN}
              />
              <Text style={styles.statText}>Verified</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Chevron */}
      <Ionicons name="chevron-forward" size={18} color="#C4CFC7" />
    </TouchableOpacity>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },

  /* Search */
  searchWrap: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EB',
  },
  searchInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    backgroundColor: '#F0F2F5',
    borderRadius: 20,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, fontSize: 14.5, color: '#050505' },

  /* Row */
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    gap: 12,
  },
  separator: {
    height: 1,
    backgroundColor: '#E4E6EB',
    marginLeft: 84, // starts under the text, ends at right edge
  },

  /* Avatar */
  avatarWrap: {
    position: 'relative',
    width: 56,
    height: 56,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EAF0EC',
  },
  avatarFallback: {
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  avatarVerifiedBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },

  /* Body */
  rowBody: { flex: 1, minHeight: 56, paddingTop: 2 },

  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  name: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#050505',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  subName: {
    fontSize: 13,
    color: '#65676B',
    marginTop: 1,
    fontWeight: '500',
  },

  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
  },
  metaText: {
    fontSize: 12,
    color: '#8C9A93',
    fontWeight: '500',
    flexShrink: 1,
  },

  descText: {
    fontSize: 13,
    color: '#65676B',
    lineHeight: 18,
    marginTop: 6,
  },

  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E7F3EC',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statText: {
    color: BRAND_GREEN,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.1,
  },

  /* States */
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
    backgroundColor: '#FFFFFF',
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

  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#F0F2F5',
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
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});