
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '../lib/store';
import { GreenHeader, BRAND_GREEN } from '../components/GreenHeader';
import {
  fetchNotifications,
  markAllRead,
  markRead,
  type AgroNotification,
} from '../lib/agroNotifications';

/* =========================================================
   TYPES & CONSTANTS
========================================================= */
type Section = {
  title: string;
  data: AgroNotification[];
};

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const TYPE_META: Record<string, { icon: IoniconName; tint: string; bg: string }> = {
  inquiry:         { icon: 'chatbubble-ellipses',   tint: '#2E6DB4', bg: '#E7F0FB' },
  reply:           { icon: 'chatbubbles',           tint: '#7B4FB5', bg: '#F0EAFB' },
  listing:         { icon: 'leaf',                  tint: BRAND_GREEN, bg: '#EAF6EE' },
  listing_created: { icon: 'checkmark-circle',      tint: BRAND_GREEN, bg: '#EAF6EE' },
  verification:    { icon: 'shield-checkmark',      tint: '#D78A22', bg: '#FDF3E4' },
};

const FALLBACK_META = { icon: 'notifications' as IoniconName, tint: BRAND_GREEN, bg: '#EAF6EE' };

/* =========================================================
   HELPERS
========================================================= */
function metaFor(type: string) {
  return TYPE_META[type] ?? FALLBACK_META;
}

function relativeTime(iso: string | null): string {
  if (!iso) return '';
  const t = new Date(iso.replace(' ', 'T')).getTime();
  if (!isFinite(t)) return '';
  const diff = Date.now() - t;
  const m = Math.floor(diff / 60000);
  if (m < 1)   return 'Just now';
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7)   return `${d}d ago`;
  const w = Math.floor(d / 7);
  if (w < 5)   return `${w}w ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function dayBucket(iso: string | null): 'Today' | 'Yesterday' | 'Earlier' {
  if (!iso) return 'Earlier';
  const t = new Date(iso.replace(' ', 'T')).getTime();
  if (!isFinite(t)) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  if (t >= startOfToday)     return 'Today';
  if (t >= startOfYesterday) return 'Yesterday';
  return 'Earlier';
}

/* =========================================================
   SHIMMER SKELETON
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
  const tx = anim.interpolate({ inputRange: [0, 1], outputRange: [-220, 220] });
  return (
    <View style={[styles.shimmerBase, style]}>
      <Animated.View style={[styles.shimmerHighlight, { transform: [{ translateX: tx }] }]} />
    </View>
  );
}

function SkeletonRows() {
  return (
    <View style={{ paddingTop: 12 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={styles.skeletonRow}>
          <Shimmer style={styles.skeletonIcon} />
          <View style={{ flex: 1, gap: 8 }}>
            <Shimmer style={{ width: '70%', height: 14, borderRadius: 4 }} />
            <Shimmer style={{ width: '90%', height: 12, borderRadius: 4 }} />
            <Shimmer style={{ width: '30%', height: 10, borderRadius: 4 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/* =========================================================
   ROW
========================================================= */
function NotificationRow({
  item,
  index,
  onPress,
}: {
  item: AgroNotification;
  index: number;
  onPress: (n: AgroNotification) => void;
}) {
  const fade  = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 260,
        delay: Math.min(index * 40, 400),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(slide, {
        toValue: 0,
        duration: 260,
        delay: Math.min(index * 40, 400),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [fade, slide, index]);

  const meta = metaFor(item.type);
  const unread = !item.is_read;

  return (
    <Animated.View style={{ opacity: fade, transform: [{ translateY: slide }] }}>
      <Pressable
        onPress={() => onPress(item)}
        android_ripple={{ color: '#EAF6EE' }}
        style={({ pressed }) => [
          styles.row,
          unread && styles.rowUnread,
          pressed && { backgroundColor: '#F4F9F5' },
        ]}
      >
        <View style={[styles.rowIcon, { backgroundColor: meta.bg }]}>
          <Ionicons name={meta.icon} size={20} color={meta.tint} />
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.rowTitleLine}>
            {unread ? <View style={styles.unreadDot} /> : null}
            <Text style={[styles.rowTitle, unread && styles.rowTitleUnread]} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          <Text style={styles.rowBody} numberOfLines={3}>{item.body}</Text>
          <Text style={styles.rowTime}>{relativeTime(item.created_at)}</Text>
        </View>

        <Ionicons name="chevron-forward" size={16} color="#C4D2CA" />
      </Pressable>
    </Animated.View>
  );
}

/* =========================================================
   SCREEN
========================================================= */
export default function NotificationsScreen() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [items, setItems]           = useState<AgroNotification[]>([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]           = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!userId) {
        setLoading(false);
        setItems([]);
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const { items: next } = await fetchNotifications(userId, { limit: 100 });
        setItems(next);
      } catch (e: any) {
        setError(e?.message ?? 'Could not load notifications.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId],
  );

  useEffect(() => { load(); }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load(true);
  };

  const onOpen = useCallback(
    async (n: AgroNotification) => {
      /* Fire-and-forget mark-read so the badge clears instantly */
      if (!n.is_read && userId) {
        markRead(userId, [n.id]).catch(() => {});
        setItems((prev) =>
          prev.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)),
        );
      }

      if (n.screen === 'listing' && n.screen_id) {
        router.push(`/listing/${n.screen_id}` as never);
      } else if (n.screen === 'inquiry' && n.screen_id) {
        router.push(`/inquiries/${n.screen_id}` as never);
      } else if (n.screen === 'verification') {
        router.push('/post' as never);
      }
    },
    [userId],
  );

  const onMarkAllRead = useCallback(async () => {
    if (!userId) return;
    /* Optimistic — flip everything to read immediately */
    setItems((prev) => prev.map((x) => ({ ...x, is_read: 1 })));
    await markAllRead(userId).catch(() => {});
  }, [userId]);

  const unreadCount = useMemo(
    () => items.filter((i) => !i.is_read).length,
    [items],
  );

  /* Group into Today / Yesterday / Earlier */
  const sections: Section[] = useMemo(() => {
    const buckets: Record<'Today' | 'Yesterday' | 'Earlier', AgroNotification[]> = {
      Today: [], Yesterday: [], Earlier: [],
    };
    for (const n of items) {
      buckets[dayBucket(n.created_at)].push(n);
    }
    return (['Today', 'Yesterday', 'Earlier'] as const)
      .filter((k) => buckets[k].length > 0)
      .map((k) => ({ title: k, data: buckets[k] }));
  }, [items]);

  /* Flatten sections into rows the FlatList can render */
  type Row =
    | { kind: 'section'; title: string; key: string }
    | { kind: 'item'; item: AgroNotification; index: number; key: string };

  const flatRows: Row[] = useMemo(() => {
    const out: Row[] = [];
    let itemIndex = 0;
    for (const s of sections) {
      out.push({ kind: 'section', title: s.title, key: `s-${s.title}` });
      for (const n of s.data) {
        out.push({ kind: 'item', item: n, index: itemIndex++, key: n.id });
      }
    }
    return out;
  }, [sections]);

  /* -------- signed-out state -------- */
  if (!userId) {
    return (
      <View style={styles.root}>
        <StatusBar style="light" />
        <GreenHeader title="Notifications" />
        <View style={styles.centerBox}>
          <View style={styles.bigIcon}>
            <Ionicons name="person-circle-outline" size={54} color={BRAND_GREEN} />
          </View>
          <Text style={styles.bigTitle}>Sign in to continue</Text>
          <Text style={styles.bigText}>
            Sign in to view your notifications from buyers and farmers.
          </Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => router.replace('/login')}
            android_ripple={{ color: 'rgba(255,255,255,0.25)' }}
          >
            <Ionicons name="log-in-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Sign in</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const headerRight = unreadCount > 0 ? (
    <Pressable
      onPress={onMarkAllRead}
      style={styles.headerAction}
      android_ripple={{ color: 'rgba(255,255,255,0.25)' }}
      hitSlop={8}
    >
      <Ionicons name="checkmark-done" size={16} color="#FFFFFF" />
      <Text style={styles.headerActionText}>Read all</Text>
    </Pressable>
  ) : null;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <GreenHeader
        title="Notifications"
        subtitle={unreadCount > 0 ? `${unreadCount} unread` : undefined}
        right={headerRight}
      />

      {/* LIST */}
      <View style={{ flex: 1 }}>
        {loading ? (
          <View style={{ paddingHorizontal: 20 }}>
            <SkeletonRows />
          </View>
        ) : error ? (
          <View style={styles.centerBox}>
            <View style={[styles.bigIcon, { backgroundColor: '#FBEDED' }]}>
              <Ionicons name="alert-circle-outline" size={46} color="#D45454" />
            </View>
            <Text style={styles.bigTitle}>Couldn't load</Text>
            <Text style={styles.bigText}>{error}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => load()}>
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Try again</Text>
            </Pressable>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.centerBox}>
            <View style={styles.bigIcon}>
              <Ionicons name="notifications-off-outline" size={50} color={BRAND_GREEN} />
            </View>
            <Text style={styles.bigTitle}>You're all caught up</Text>
            <Text style={styles.bigText}>
              New inquiries, replies and updates will appear here.
            </Text>
          </View>
        ) : (
          <FlatList
            data={flatRows}
            keyExtractor={(r) => r.key}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={BRAND_GREEN}
                colors={[BRAND_GREEN]}
              />
            }
            renderItem={({ item: row }) => {
              if (row.kind === 'section') {
                return <Text style={styles.sectionTitle}>{row.title}</Text>;
              }
              return (
                <NotificationRow
                  item={row.item}
                  index={row.index}
                  onPress={onOpen}
                />
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  /* header right pill */
  headerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  headerActionText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },

  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#7A8A81',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 20,
    marginBottom: 10,
    paddingHorizontal: 4,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    marginBottom: 8,
  },
  rowUnread: {
    borderColor: '#CFE7D6',
    backgroundColor: '#F4FBF6',
  },

  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_GREEN,
  },
  rowTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#1A3326',
    lineHeight: 19,
  },
  rowTitleUnread: { fontWeight: '800' },
  rowBody: {
    fontSize: 13,
    color: '#4B6156',
    lineHeight: 19,
  },
  rowTime: {
    marginTop: 6,
    fontSize: 11,
    color: '#A0B0A7',
    fontWeight: '600',
  },

  /* center states */
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  bigIcon: {
    width: 96,
    height: 96,
    borderRadius: 32,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  bigTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#102A1C',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  bigText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#728077',
    textAlign: 'center',
    maxWidth: 300,
  },

  primaryBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    paddingHorizontal: 22,
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    shadowColor: BRAND_GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  /* shimmer */
  shimmerBase: { backgroundColor: '#EAF0EC', overflow: 'hidden' },
  shimmerHighlight: {
    ...StyleSheet.absoluteFillObject,
    width: 220,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    marginBottom: 8,
  },
  skeletonIcon: { width: 40, height: 40, borderRadius: 12 },
});