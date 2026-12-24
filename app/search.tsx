// app/search.tsx — Search with live suggestions + recents + no-results guide
// + search-subscription pop-up ("We'll keep you updated…")
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Dimensions, FlatList, Keyboard, Modal, Pressable,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '../lib/store';

const { width } = Dimensions.get('window');
const FEED_IMAGE_HEIGHT = Math.round(width * 0.62);
const SEARCH_API = 'https://communitybuzzspace.com/agroserch.php';
const API_ORIGIN = 'https://communitybuzzspace.com';
const BRAND_GREEN = '#0F7A48';
const SUGGEST_DEBOUNCE_MS = 220;

/* Fallback copy — backend sends its own message, this is only used
   if a malformed response somehow omits it. */
const FALLBACK_SUB_MESSAGE =
  "We'll keep you updated in case we receive more choices in your search.";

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

/* ---------- device sid for guests ---------- */
let memorySid: string | null = null;
function getSid(): string {
  if (memorySid) return memorySid;
  memorySid = 'sid_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return memorySid;
}

type HomeListing = any;
type Recent = { query: string; created_at: string | null };
type Suggestion = { text: string; type: 'category'|'product'|'farmer'|'title'|string };

type Subscription = {
  active: boolean;
  show_popup: boolean;
  message: string | null;
  query: string | null;
};

const SUGGEST_ICON: Record<string, any> = {
  category: 'pricetags-outline',
  product:  'leaf-outline',
  farmer:   'person-outline',
  title:    'search-outline',
};

/* ---------- result card ---------- */
function SearchCard({ item, onOpen, onOpenFarmer }: {
  item: HomeListing; onOpen: () => void; onOpenFarmer: () => void;
}) {
  const image = item.thumbnail;
  const farmerName = item.farmer_farm_name || item.farmer_business_name ||
    `${item.farmer_first_name} ${item.farmer_last_name ?? ''}`.trim();
  const verified = Boolean(Number(item.farmer_is_verified));
  return (
    <TouchableOpacity style={styles.feedCard} activeOpacity={0.95} onPress={onOpen}>
      <View style={styles.feedImageWrap}>
        {image ? (
          <Image source={{ uri: image }} style={styles.feedImage}
            contentFit="cover" cachePolicy="memory-disk" transition={200} recyclingKey={item.id} />
        ) : (
          <View style={[styles.feedImage, styles.imageFallback]}>
            <Ionicons name="image-outline" size={40} color="#CFD9D3" />
          </View>
        )}
        <View style={styles.availabilityPill}>
          <View style={styles.availabilityDot} />
          <Text style={styles.availabilityText}>
            {item.availability === 'available' ? 'IN STOCK'
              : item.availability === 'limited' ? 'LIMITED'
              : String(item.availability || '').replace('_', ' ').toUpperCase()}
          </Text>
        </View>
      </View>
      <View style={styles.feedBody}>
        <View style={styles.feedTopRow}>
          <View style={styles.categoryChip}>
            <Ionicons name="leaf-outline" size={11} color={BRAND_GREEN} />
            <Text style={styles.categoryChipText}>{item.product_category}</Text>
          </View>
          <Text style={styles.timeText}>{timeAgo(item.published_at)}</Text>
        </View>
        <Text style={styles.feedTitle} numberOfLines={2}>{item.title}</Text>
        <View style={styles.feedPriceRow}>
          <Text style={styles.feedPrice}>{formatUGX(item.price, item.currency)}</Text>
          {item.price_unit ? <Text style={styles.feedPriceUnit}> / {item.price_unit}</Text> : null}
        </View>
        <View style={styles.farmerRow}>
          {item.farmer_profile_photo ? (
            <Image source={{ uri: item.farmer_profile_photo }} style={styles.farmerAvatar}
              contentFit="cover" cachePolicy="memory-disk" transition={150} />
          ) : (
            <View style={[styles.farmerAvatar, styles.farmerAvatarFallback]}>
              <Text style={styles.farmerAvatarInitials}>
                {(item.farmer_first_name?.[0] ?? '') + (item.farmer_last_name?.[0] ?? '')}
              </Text>
            </View>
          )}
          <TouchableOpacity style={{ flex: 1 }} onPress={onOpenFarmer} activeOpacity={0.85}>
            <View style={styles.farmerNameRow}>
              <Text style={styles.farmerNameSmall} numberOfLines={1}>{farmerName}</Text>
              {verified ? <Ionicons name="shield-checkmark" size={13} color={BRAND_GREEN} /> : null}
            </View>
            <Text style={styles.farmerSubSmall} numberOfLines={1}>
              {placeLabel({ district: item.farmer_district, region: item.farmer_region })}
            </Text>
          </TouchableOpacity>
          <View style={styles.viewButton}>
            <Text style={styles.viewButtonText}>View</Text>
            <Ionicons name="arrow-forward" size={13} color="#FFFFFF" />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

/* =========================================================
   MAIN
========================================================= */
export default function SearchScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const ownerKey = user?.id ? `u:${user.id}` : `s:${getSid()}`;

  const [query, setQuery]         = useState('');
  const [submitted, setSubmitted] = useState('');
  const [recent, setRecent]       = useState<Recent[]>([]);
  const [suggestions, setSugg]    = useState<Suggestion[]>([]);
  const [listings, setListings]   = useState<HomeListing[]>([]);

  const [loading, setLoading]         = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sugLoading, setSugLoading]   = useState(false);
  const [page, setPage]               = useState(1);
  const [hasMore, setHasMore]         = useState(false);
  const [error, setError]             = useState('');

  /* ---------- search-subscription state ---------- */
  const [subscribedQuery, setSubscribedQuery] = useState<string | null>(null);
  const [subPopup, setSubPopup] = useState<{
    visible: boolean;
    message: string;
    query: string;
  }>({ visible: false, message: '', query: '' });

  const inputRef  = useRef<TextInput>(null);
  const suggestTk = useRef<number | null>(null);
  const requestId = useRef(0);

  const openListing      = (id: string) => router.push(`/listing/${id}` as any);
  const openFarmerDetail = (id: string) => router.push({ pathname: '/farmer/[id]', params: { id: String(id) } } as any);
  const openCategory     = (name: string) => router.push({ pathname: '/category', params: { name } } as any);

  const closeSubPopup = () => setSubPopup(s => ({ ...s, visible: false }));

  /* ---------- load recent ---------- */
  const loadRecent = useCallback(async () => {
    try {
      const res  = await fetch(`${SEARCH_API}?action=recent&owner=${encodeURIComponent(ownerKey)}&limit=12`,
        { headers: { Accept: 'application/json' } });
      const json = JSON.parse(await res.text());
      if (json?.success) setRecent(json.recent ?? []);
    } catch {}
  }, [ownerKey]);

  useEffect(() => { loadRecent(); }, [loadRecent]);

  /* ---------- live suggestions (debounced, 1+ chars) ---------- */
  const fetchSuggestions = useCallback(async (term: string) => {
    const tid = ++requestId.current;
    setSugLoading(true);
    try {
      const res  = await fetch(
        `${SEARCH_API}?action=suggest&q=${encodeURIComponent(term)}`,
        { headers: { Accept: 'application/json' } },
      );
      const json = JSON.parse(await res.text());
      if (tid !== requestId.current) return;                 // out-of-order guard
      setSugg(json?.success ? (json.suggestions ?? []) : []);
    } catch {
      if (tid === requestId.current) setSugg([]);
    } finally {
      if (tid === requestId.current) setSugLoading(false);
    }
  }, []);

  const onQueryChange = (t: string) => {
    setQuery(t);
    if (error) setError('');
    if (submitted) { setSubmitted(''); setListings([]); }   // typing again leaves results

    if (suggestTk.current) { clearTimeout(suggestTk.current); suggestTk.current = null; }
    const term = t.trim();
    if (term.length < 1) { setSugg([]); setSugLoading(false); return; }

    suggestTk.current = setTimeout(() => { fetchSuggestions(term); }, SUGGEST_DEBOUNCE_MS) as any;
  };

  /* ---------- run search ---------- */
  const runSearch = useCallback(async (q: string, pageNum = 1) => {
    const term = q.trim();
    if (term.length < 1) { setError('Type something to search.'); return; }
    if (pageNum === 1) { setLoading(true); setError(''); }
    else setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        action: 'search', q: term, owner: ownerKey,
        page: String(pageNum), per_page: '10',
      });
      const res  = await fetch(`${SEARCH_API}?${params}`, { headers: { Accept: 'application/json' } });
      const json = JSON.parse(await res.text());
      if (!json?.success) { setError(json?.message ?? 'Search failed.'); return; }
      const rows = (json.listings ?? []).map((l: HomeListing) => ({
        ...l,
        thumbnail: resolveImageUrl(l.thumbnail),
        farmer_profile_photo: resolveImageUrl(l.farmer_profile_photo),
      }));
      setListings(prev => pageNum === 1 ? rows : [...prev, ...rows]);
      setPage(pageNum);
      setHasMore(!!json.has_more);
      if (Array.isArray(json.recent)) setRecent(json.recent);

      /* ---------- subscription handling (standard) ----------
         Backend returns:
           subscription.active     → true when the user is subscribed
           subscription.show_popup → true the FIRST time this query is saved
           subscription.message    → text to show in the pop-up
           subscription.query      → the exact query that was saved
      */
      const sub: Subscription | null = json?.subscription ?? null;
      if (sub && sub.active) {
        const subQuery = (sub.query ?? term).trim();
        setSubscribedQuery(subQuery);

        if (sub.show_popup) {
          setSubPopup({
            visible: true,
            message: (sub.message && sub.message.trim()) || FALLBACK_SUB_MESSAGE,
            query: subQuery,
          });
        }
      } else {
        setSubscribedQuery(null);
      }
    } catch (e: any) {
      setError(e?.message ?? 'Network error.');
    } finally {
      setLoading(false); setLoadingMore(false);
    }
  }, [ownerKey]);

  const onSubmit = (termArg?: string) => {
    const term = (termArg ?? query).trim();
    if (term.length < 1) { setError('Type something to search.'); return; }
    Keyboard.dismiss();
    setQuery(term);
    setSubmitted(term);
    setSugg([]);
    runSearch(term, 1);
  };

  const onPickSuggestion = (s: Suggestion) => {
    if (s.type === 'category') { openCategory(s.text); return; }
    onSubmit(s.text);
  };

  const loadMore = () => {
    if (loading || loadingMore || !hasMore || !submitted) return;
    runSearch(submitted, page + 1);
  };

  const clearRecents = async () => {
    setRecent([]);
    try { await fetch(`${SEARCH_API}?action=clear&owner=${encodeURIComponent(ownerKey)}`); } catch {}
  };

  const clearInput = () => {
    setQuery(''); setSubmitted(''); setListings([]); setSugg([]); setError('');
    setSubscribedQuery(null);
    inputRef.current?.focus();
  };

  /* ---------- header (search bar) ---------- */
  const TopBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
      <TouchableOpacity style={styles.topIconBtn} onPress={() => router.back()} activeOpacity={0.85}>
        <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
      </TouchableOpacity>
      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={18} color="#8C9A93" />
        <TextInput
          ref={inputRef}
          style={styles.searchInput}
          placeholder="Search crops, farmers, markets..."
          placeholderTextColor="#A0B0A7"
          value={query}
          onChangeText={onQueryChange}
          onSubmitEditing={() => onSubmit()}
          returnKeyType="search"
          autoFocus
          autoCorrect={false}
        />
        {query.length > 0 ? (
          <TouchableOpacity onPress={clearInput} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color="#A0B0A7" />
          </TouchableOpacity>
        ) : null}
      </View>
      <TouchableOpacity style={styles.searchBtn} onPress={() => onSubmit()} activeOpacity={0.85}>
        <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  );

  const showSuggestions = !submitted && query.trim().length >= 1;
  const showRecents     = !submitted && query.trim().length === 0;

  /* ---------- suggestions panel ---------- */
  const SuggestionsPanel = (
    <View style={{ paddingBottom: insets.bottom + 32 }}>
      {sugLoading && suggestions.length === 0 ? (
        <View style={styles.suggestLoading}>
          <ActivityIndicator color={BRAND_GREEN} size="small" />
          <Text style={styles.suggestLoadingText}>Finding suggestions…</Text>
        </View>
      ) : null}

      {suggestions.length > 0 ? (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Suggestions</Text>
            <Text style={styles.sectionSub}>{suggestions.length}</Text>
          </View>
          {suggestions.map((s, i) => (
            <TouchableOpacity
              key={`${s.type}-${s.text}-${i}`}
              style={styles.suggestRow}
              activeOpacity={0.85}
              onPress={() => onPickSuggestion(s)}
            >
              <View style={styles.suggestIcon}>
                <Ionicons name={SUGGEST_ICON[s.type] ?? 'search-outline'} size={16} color={BRAND_GREEN} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.suggestText} numberOfLines={1}>{s.text}</Text>
                <Text style={styles.suggestType} numberOfLines={1}>
                  {s.type === 'category' ? 'Category'
                    : s.type === 'product' ? 'Product'
                    : s.type === 'farmer'  ? 'Farmer'
                    : 'Listing'}
                </Text>
              </View>
              <Ionicons name="arrow-forward" size={16} color="#A0B0A7" />
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.searchAllBtn} onPress={() => onSubmit()} activeOpacity={0.9}>
            <Ionicons name="search" size={16} color="#FFFFFF" />
            <Text style={styles.searchAllText}>Search all for "{query.trim()}"</Text>
          </TouchableOpacity>
        </>
      ) : (!sugLoading && query.trim().length >= 1 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="search-outline" size={38} color="#CFD9D3" />
          <Text style={styles.emptyTitle}>No suggestions</Text>
          <Text style={styles.emptyText}>
            Try a crop (maize, beans), a district, or a farmer name.
          </Text>
          <TouchableOpacity style={styles.emptyBtn} onPress={() => onSubmit()} activeOpacity={0.9}>
            <Text style={styles.emptyBtnText}>Search anyway</Text>
            <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      ) : null)}
    </View>
  );

  /* ---------- recents panel ---------- */
  const RecentsPanel = (
    <View style={{ paddingBottom: insets.bottom + 32 }}>
      {recent.length > 0 ? (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent searches</Text>
            <TouchableOpacity onPress={clearRecents} hitSlop={8}>
              <Text style={styles.sectionAction}>Clear</Text>
            </TouchableOpacity>
          </View>
          {recent.map((r, i) => (
            <TouchableOpacity
              key={`${r.query}-${i}`}
              style={styles.recentRow}
              activeOpacity={0.85}
              onPress={() => onSubmit(r.query)}
            >
              <View style={styles.recentIcon}>
                <Ionicons name="time-outline" size={16} color={BRAND_GREEN} />
              </View>
              <Text style={styles.recentQuery} numberOfLines={1}>{r.query}</Text>
              <Ionicons name="arrow-up-outline" size={16} color="#A0B0A7" />
            </TouchableOpacity>
          ))}
        </>
      ) : (
        <View style={styles.emptyWrap}>
          <Ionicons name="search-outline" size={42} color="#CFD9D3" />
          <Text style={styles.emptyTitle}>Start typing to search</Text>
          <Text style={styles.emptyText}>
            Search crops, farmers, markets, and categories across AgroLink.
          </Text>
        </View>
      )}
    </View>
  );

  /* ---------- no results guide ---------- */
  const NoResults = (
    <View style={styles.noWrap}>
      <View style={styles.noIconWrap}>
        <Ionicons name="leaf-outline" size={34} color={BRAND_GREEN} />
      </View>
      <Text style={styles.noTitle}>No matches for "{submitted}"</Text>
      <Text style={styles.noText}>
        We couldn't find any listings that match. Here are a few things to try:
      </Text>

      <View style={styles.tipsWrap}>
        <View style={styles.tipRow}>
          <Ionicons name="checkmark-circle" size={16} color={BRAND_GREEN} />
          <Text style={styles.tipText}>Check the spelling of the crop or farmer</Text>
        </View>
        <View style={styles.tipRow}>
          <Ionicons name="checkmark-circle" size={16} color={BRAND_GREEN} />
          <Text style={styles.tipText}>Try fewer words or a shorter keyword</Text>
        </View>
        <View style={styles.tipRow}>
          <Ionicons name="checkmark-circle" size={16} color={BRAND_GREEN} />
          <Text style={styles.tipText}>Search by district (Lira, Gulu, Kampala)</Text>
        </View>
        <View style={styles.tipRow}>
          <Ionicons name="checkmark-circle" size={16} color={BRAND_GREEN} />
          <Text style={styles.tipText}>Browse categories for the product you want</Text>
        </View>
      </View>

      {/* Subscription reassurance — if the query was subscribed (or empty
          results came back subscribed), remind the user we'll ping them. */}
      {subscribedQuery ? (
        <View style={styles.subBanner}>
          <Ionicons name="notifications-outline" size={14} color={BRAND_GREEN} />
          <Text style={styles.subBannerText}>
            We'll keep you updated in case we receive more choices in your
            search "{subscribedQuery}".
          </Text>
        </View>
      ) : null}

      <View style={styles.noActions}>
        <TouchableOpacity style={styles.noPrimary} onPress={() => router.push('/category' as any)} activeOpacity={0.9}>
          <Ionicons name="grid-outline" size={16} color="#FFFFFF" />
          <Text style={styles.noPrimaryText}>Browse categories</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.noSecondary} onPress={() => router.push('/farmers')} activeOpacity={0.9}>
          <Ionicons name="people-outline" size={16} color={BRAND_GREEN} />
          <Text style={styles.noSecondaryText}>See all farmers</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  /* ---------- render ---------- */
  return (
    <View style={styles.root}>
      {TopBar}

      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={16} color="#D45454" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {showRecents ? (
        RecentsPanel
      ) : showSuggestions ? (
        SuggestionsPanel
      ) : loading ? (
        <View style={styles.center}><ActivityIndicator color={BRAND_GREEN} /></View>
      ) : listings.length === 0 ? (
        NoResults
      ) : (
        <FlatList
          data={listings}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={styles.fullWidthCard}>
              <SearchCard
                item={item}
                onOpen={() => openListing(item.id)}
                onOpenFarmer={() => openFarmerDetail(item.farmer_id)}
              />
            </View>
          )}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onEndReached={loadMore}
          onEndReachedThreshold={0.6}
          ListHeaderComponent={
            <View>
              <View style={styles.resultsHeader}>
                <Text style={styles.resultsHeaderText}>
                  {listings.length} result{listings.length === 1 ? '' : 's'} for "{submitted}"
                </Text>
              </View>
              {subscribedQuery ? (
                <View style={styles.subBanner}>
                  <Ionicons name="notifications-outline" size={14} color={BRAND_GREEN} />
                  <Text style={styles.subBannerText}>
                    We'll keep you updated in case we receive more choices in your
                    search "{subscribedQuery}".
                  </Text>
                </View>
              ) : null}
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoading}>
                <ActivityIndicator color={BRAND_GREEN} />
                <Text style={styles.footerLoadingText}>Loading more…</Text>
              </View>
            ) : (!hasMore ? (
              <Text style={styles.footerEnd}>You've reached the end</Text>
            ) : null)
          }
        />
      )}

      {/* ---------- subscription pop-up (first-time subscribe) ---------- */}
      <Modal
        transparent
        visible={subPopup.visible}
        animationType="fade"
        onRequestClose={closeSubPopup}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeSubPopup}>
          <Pressable style={styles.modalCard} onPress={() => { /* swallow */ }}>
            <View style={styles.modalIconWrap}>
              <Ionicons name="notifications" size={26} color="#FFFFFF" />
            </View>

            <Text style={styles.modalTitle}>Search saved</Text>
            <Text style={styles.modalQuery} numberOfLines={2}>
              “{subPopup.query}”
            </Text>
            <Text style={styles.modalMessage}>
              {subPopup.message || FALLBACK_SUB_MESSAGE}
            </Text>

            <TouchableOpacity
              style={styles.modalBtn}
              activeOpacity={0.9}
              onPress={closeSubPopup}
            >
              <Text style={styles.modalBtnText}>Got it</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondary}
              activeOpacity={0.85}
              onPress={() => {
                closeSubPopup();
                if (subPopup.query) router.push('/notifications' as any);
              }}
            >
              <Ionicons name="notifications-outline" size={14} color={BRAND_GREEN} />
              <Text style={styles.modalSecondaryText}>View notifications</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingBottom: 12,
    backgroundColor: BRAND_GREEN,
  },
  topIconBtn: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  searchBox: {
    flex: 1, height: 44, borderRadius: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#1A3326' },
  searchBtn: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
  },

  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 20, marginTop: 14, padding: 12,
    backgroundColor: '#FBEDED',
    borderWidth: 1, borderColor: '#F4D4D4', borderRadius: 12,
  },
  errorText: { flex: 1, color: '#D45454', fontSize: 12.5, fontWeight: '600' },

  /* section */
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 18, paddingBottom: 6,
  },
  sectionTitle: { color: '#1A3326', fontSize: 13, fontWeight: '800', letterSpacing: 0.3 },
  sectionSub:   { color: '#A0B0A7', fontSize: 11, fontWeight: '700' },
  sectionAction:{ color: BRAND_GREEN, fontSize: 12, fontWeight: '700' },

  /* suggestions */
  suggestLoading: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 20, paddingTop: 18,
  },
  suggestLoadingText: { color: '#7A8A81', fontSize: 12, fontWeight: '600' },
  suggestRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingVertical: 12,
  },
  suggestIcon: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
  },
  suggestText: { color: '#1A3326', fontSize: 14, fontWeight: '700' },
  suggestType: { color: '#A0B0A7', fontSize: 10.5, fontWeight: '600', marginTop: 2 },

  searchAllBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginHorizontal: 20, marginTop: 14, height: 46, borderRadius: 12,
    backgroundColor: BRAND_GREEN,
  },
  searchAllText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },

  /* recents */
  recentRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingVertical: 12,
  },
  recentIcon: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
  },
  recentQuery: { flex: 1, color: '#1A3326', fontSize: 14, fontWeight: '600' },

  /* results header */
  resultsHeader: {
    paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10,
    backgroundColor: '#F7FAF8',
  },
  resultsHeaderText: { color: '#4B6156', fontSize: 12, fontWeight: '700' },

  /* subscription banner under the results header */
  subBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    marginHorizontal: 20, marginBottom: 10,
    paddingHorizontal: 12, paddingVertical: 10,
    backgroundColor: '#EAF6EE',
    borderRadius: 10,
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  subBannerText: {
    flex: 1, color: '#1F4C33', fontSize: 12, fontWeight: '600', lineHeight: 17,
  },

  /* feed card */
  fullWidthCard: {
    marginBottom: 0, backgroundColor: '#FFFFFF',
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E8EFEB',
  },
  feedCard: { width: '100%', backgroundColor: '#FFFFFF' },
  feedImageWrap: {
    width: '100%', height: FEED_IMAGE_HEIGHT,
    position: 'relative', backgroundColor: '#EAF0EC',
  },
  feedImage: { width: '100%', height: '100%' },
  imageFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF0EC' },
  availabilityPill: {
    position: 'absolute', top: 12, right: 12,
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4,
  },
  availabilityDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: BRAND_GREEN },
  availabilityText: { color: '#1A3326', fontSize: 11, fontWeight: '800' },

  feedBody: { padding: 16 },
  feedTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  categoryChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#EAF6EE', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 4,
  },
  categoryChipText: { color: BRAND_GREEN, fontSize: 11, fontWeight: '800' },
  timeText: { color: '#A0B0A7', fontSize: 11, fontWeight: '600' },
  feedTitle: { color: '#1A3326', fontSize: 18, fontWeight: '800', letterSpacing: -0.2, lineHeight: 24 },
  feedPriceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 10 },
  feedPrice: { color: BRAND_GREEN, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  feedPriceUnit: { color: '#7A8A81', fontSize: 13, fontWeight: '700' },

  farmerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginTop: 14, paddingTop: 14,
    borderTopWidth: 1, borderTopColor: '#F0F5F2',
  },
  farmerAvatar: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#EAF0EC' },
  farmerAvatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND_GREEN },
  farmerAvatarInitials: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  farmerNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  farmerNameSmall: { color: '#1A3326', fontSize: 13, fontWeight: '800', flexShrink: 1 },
  farmerSubSmall: { color: '#7A8A81', fontSize: 11, marginTop: 2 },
  viewButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: BRAND_GREEN, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 4,
  },
  viewButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  /* empty / no results */
  emptyWrap: { alignItems: 'center', marginTop: 60, gap: 8, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#1A3326' },
  emptyText: { fontSize: 12.5, color: '#7A8A81', textAlign: 'center', maxWidth: 300, lineHeight: 18 },
  emptyBtn: {
    marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: BRAND_GREEN, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 10,
  },
  emptyBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },

  noWrap: { alignItems: 'center', paddingTop: 40, paddingHorizontal: 24, gap: 10 },
  noIconWrap: {
    width: 74, height: 74, borderRadius: 22,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
  },
  noTitle: { color: '#1A3326', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  noText: { color: '#7A8A81', fontSize: 12.5, textAlign: 'center', lineHeight: 18, maxWidth: 320 },

  tipsWrap: {
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderRadius: 14, borderWidth: 1, borderColor: '#E8EFEB',
    padding: 14, gap: 10, marginTop: 8,
  },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipText: { color: '#2A4034', fontSize: 12.5, fontWeight: '600', flex: 1 },

  noActions: { flexDirection: 'row', gap: 10, marginTop: 6, alignSelf: 'stretch' },
  noPrimary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: BRAND_GREEN, paddingVertical: 12, borderRadius: 12,
  },
  noPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  noSecondary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#FFFFFF', paddingVertical: 12, borderRadius: 12,
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  noSecondaryText: { color: BRAND_GREEN, fontSize: 13, fontWeight: '800' },

  footerLoading: { paddingVertical: 22, alignItems: 'center', gap: 8 },
  footerLoadingText: { color: '#7A8A81', fontSize: 12, fontWeight: '600' },
  footerEnd: {
    textAlign: 'center', color: '#A0B0A7', fontSize: 11.5,
    paddingVertical: 24, fontWeight: '600',
  },

  /* ---------- subscription modal ---------- */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(12, 32, 22, 0.55)',
    alignItems: 'center', justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%', maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  modalIconWrap: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    color: '#1A3326', fontSize: 17, fontWeight: '800',
    letterSpacing: -0.2, marginBottom: 6,
  },
  modalQuery: {
    color: BRAND_GREEN, fontSize: 13, fontWeight: '800',
    marginBottom: 10, textAlign: 'center',
  },
  modalMessage: {
    color: '#4B6156', fontSize: 13,
    textAlign: 'center', lineHeight: 19,
    marginBottom: 18,
  },
  modalBtn: {
    width: '100%',
    backgroundColor: BRAND_GREEN,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  modalBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  modalSecondary: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, marginTop: 10, paddingVertical: 6,
  },
  modalSecondaryText: { color: BRAND_GREEN, fontSize: 12.5, fontWeight: '700' },
});