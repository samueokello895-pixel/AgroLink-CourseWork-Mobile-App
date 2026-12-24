// app/videofeeds.tsx — Farmer video feed (1 MB watch / 2 MB upload edition)
// - Thumbnails via expo-image (memory + disk cache)
// - Video player mounted ONLY for the visible card
// - Poster thumbnail sits under the video until first frame
// - Client exports LowQuality + 30 s cap before upload
// - Server re-encodes to 360p / ~230 kbps / mono AAC 32k
// - Circular upload progress that reaches ~95% and waits for the server
// - Animated success modal with pulsing ring + spring check
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type ViewToken,
} from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../lib/store';
import { GreenHeader, BRAND_GREEN as HEADER_GREEN } from '../components/GreenHeader';
import LoginPrompt from '../components/LoginPrompt';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/* =========================================================
   API
========================================================= */
const API_BASE = 'https://communitybuzzspace.com/agrovideo.php';
const PAY_API  = 'https://communitybuzzspace.com/agropayments.php';

const BRAND_GREEN = '#0B7A43';
const BRAND_DARK  = '#083A24';

/* =========================================================
   SUPPORT CONTACT
========================================================= */
const AGROLINK_SUPPORT = {
  email: 'farmer@communitybuzzspace.com',
  phone: '+256771963183',
  whatsapp: '+256777638095',
  website: 'https://communitybuzzspace.com',
};

/* =========================================================
   LOW-DATA UPLOAD TUNING — 1 MB WATCH / 2 MB UPLOAD
========================================================= */
const MAX_UPLOAD_MB       = 25;   // raw input ceiling
const PICKER_QUALITY      = 0.4;  // pre-compress harder on device
const PICKER_MAX_DURATION = 30;   // matches server trim

/* =========================================================
   TYPES
========================================================= */
export type FeedPost = {
  id: string;
  caption: string | null;
  videoUrl: string;
  thumbnailUrl: string | null;
  durationSeconds: number;
  category: string;
  cropTag: string | null;
  locationLabel: string | null;
  district: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  likedByMe: boolean;
  createdAt: string;
  author: {
    id: string;
    firstName: string;
    lastName: string | null;
    profilePhoto: string | null;
    role: string;
    farmName: string | null;
    businessName: string | null;
    farmDescription: string | null;
    district?: string | null;
    region?: string | null;
    isVerified?: boolean;
  };
};

type PreviewComment = {
  id: string;
  body: string;
  createdAt: string;
  likesCount?: number;
  author: {
    id: string;
    firstName: string;
    lastName: string | null;
    profilePhoto: string | null;
    role: string;
    farmName: string | null;
    businessName: string | null;
  };
};

type PayStatus = 'none' | 'pending' | 'approved' | 'rejected';
type ActivationState = 'approved' | 'pending' | 'rejected' | 'none';

/* =========================================================
   CATEGORIES
========================================================= */
const CATEGORIES: { value: string; label: string; icon: string }[] = [
  { value: 'farm_activity', label: 'Farm activity', icon: 'leaf-outline' },
  { value: 'planting',      label: 'Planting',      icon: 'flower-outline' },
  { value: 'harvest',       label: 'Harvest',       icon: 'basket-outline' },
  { value: 'livestock',     label: 'Livestock',     icon: 'paw-outline' },
  { value: 'irrigation',    label: 'Irrigation',    icon: 'water-outline' },
  { value: 'pest_control',  label: 'Pest control',  icon: 'bug-outline' },
  { value: 'market',        label: 'Market',        icon: 'cart-outline' },
  { value: 'other',         label: 'Other',         icon: 'ellipsis-horizontal' },
];

/* =========================================================
   HELPERS
========================================================= */
function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  const wks = Math.floor(days / 7);
  if (wks < 52) return `${wks}w ago`;
  return new Date(iso).toLocaleDateString();
}

function authorDisplayName(author: {
  firstName?: string | null;
  lastName?: string | null;
  farmName?: string | null;
  businessName?: string | null;
}): string {
  return (
    author.farmName ||
    author.businessName ||
    `${author.firstName ?? ''} ${author.lastName ?? ''}`.trim() ||
    'AgroLink user'
  );
}

function initialsOf(a: { firstName?: string | null; lastName?: string | null }): string {
  const x = (a.firstName ?? '').trim().charAt(0);
  const y = (a.lastName ?? '').trim().charAt(0);
  return (x + y).toUpperCase() || 'AG';
}

function deriveUploadName(asset: ImagePicker.ImagePickerAsset): string {
  const explicit = asset.fileName?.trim();
  if (explicit && /\.[a-z0-9]{2,5}$/i.test(explicit)) return explicit;
  const uriExt = asset.uri.split('?')[0].split('.').pop()?.toLowerCase();
  const fallbackExt = uriExt && /^[a-z0-9]{2,5}$/.test(uriExt) ? uriExt : 'mp4';
  return `clip_${Date.now()}.${fallbackExt}`;
}

function deriveMime(asset: ImagePicker.ImagePickerAsset, name: string): string {
  if (asset.mimeType) return asset.mimeType;
  const ext = name.split('.').pop()?.toLowerCase() ?? 'mp4';
  switch (ext) {
    case 'mov':  return 'video/quicktime';
    case 'm4v':  return 'video/x-m4v';
    case 'webm': return 'video/webm';
    case '3gp':  return 'video/3gpp';
    default:     return 'video/mp4';
  }
}

function cleanServerBody(raw: string, maxLen = 300): string {
  if (!raw) return 'empty response';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function formatServerError(json: any, fallback: string): string {
  const base = json?.message ?? fallback;
  if (json?.debug) {
    try { return `${base}\n\nDEBUG:\n${JSON.stringify(json.debug, null, 2)}`; }
    catch { return base; }
  }
  return base;
}

/* =========================================================
   CIRCULAR PROGRESS (react-native-svg)
========================================================= */
function CircularProgress({
  size,
  stroke,
  progressAnim,
  color = BRAND_GREEN,
  trackColor = '#E2EAE5',
}: {
  size: number;
  stroke: number;
  progressAnim: Animated.Value;
  color?: string;
  trackColor?: string;
}) {
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;

  const dashOffset = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <Svg width={size} height={size}>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={trackColor}
        strokeWidth={stroke}
        fill="none"
      />
      <AnimatedCircle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={dashOffset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

/* =========================================================
   UPLOAD PROGRESS VIEW
========================================================= */
function UploadProgressView({
  progressAnim,
  fileName,
  durationText,
}: {
  progressAnim: Animated.Value;
  fileName: string;
  durationText: string;
}) {
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const id = progressAnim.addListener(({ value }) => {
      setPct(Math.max(0, Math.min(100, Math.round(value * 100))));
    });
    return () => progressAnim.removeListener(id);
  }, [progressAnim]);

  return (
    <View style={styles.uploadProgressWrap}>
      <View style={styles.uploadRingWrap}>
        <CircularProgress
          size={148}
          stroke={10}
          progressAnim={progressAnim}
          color={BRAND_GREEN}
          trackColor="#E5EEE8"
        />
        <View style={styles.uploadRingCenter} pointerEvents="none">
          <Text style={styles.uploadPct}>{pct}%</Text>
          <Text style={styles.uploadPctLabel}>
            {pct >= 99 ? 'finishing' : 'uploading'}
          </Text>
        </View>
      </View>

      <Text style={styles.uploadHeadline}>Publishing your clip…</Text>
      <Text style={styles.uploadSubline}>
        Please keep AgroLink open. We're compressing your clip to 360p — a
        typical 30-second clip is under 2 MB.
      </Text>

      <View style={styles.uploadMetaRow}>
        <View style={styles.uploadMetaChip}>
          <Ionicons name="videocam" size={12} color={BRAND_GREEN} />
          <Text style={styles.uploadMetaText} numberOfLines={1}>
            {fileName}
          </Text>
        </View>
        <View style={styles.uploadMetaChip}>
          <Ionicons name="time-outline" size={12} color={BRAND_GREEN} />
          <Text style={styles.uploadMetaText}>{durationText}</Text>
        </View>
      </View>

      <View style={styles.uploadDotsRow}>
        <PulsingDot delay={0} />
        <PulsingDot delay={180} />
        <PulsingDot delay={360} />
      </View>

      <Text style={styles.uploadWarning}>
        Don’t close the app or lock your screen.
      </Text>
    </View>
  );
}

function PulsingDot({ delay }: { delay: number }) {
  const anim = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(anim, { toValue: 1, duration: 420, useNativeDriver: true, easing: Easing.inOut(Easing.quad) }),
        Animated.timing(anim, { toValue: 0.35, duration: 420, useNativeDriver: true, easing: Easing.inOut(Easing.quad) }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim, delay]);

  const scale = anim.interpolate({ inputRange: [0.35, 1], outputRange: [0.8, 1.15] });

  return (
    <Animated.View
      style={[
        styles.uploadDot,
        { opacity: anim, transform: [{ scale }] },
      ]}
    />
  );
}

/* =========================================================
   SUCCESS MODAL
========================================================= */
function SuccessModal({
  visible,
  onClose,
  onView,
}: {
  visible: boolean;
  onClose: () => void;
  onView: () => void;
}) {
  const backdrop = useRef(new Animated.Value(0)).current;
  const card = useRef(new Animated.Value(0.75)).current;
  const check = useRef(new Animated.Value(0)).current;
  const ringOuter = useRef(new Animated.Value(0)).current;
  const ringInner = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;

    backdrop.setValue(0);
    card.setValue(0.75);
    check.setValue(0);
    ringOuter.setValue(0);
    ringInner.setValue(0);

    Animated.parallel([
      Animated.timing(backdrop, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.spring(card, {
        toValue: 1,
        friction: 7,
        tension: 90,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(120),
        Animated.spring(check, {
          toValue: 1,
          friction: 5,
          tension: 110,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(ringOuter, {
        toValue: 1,
        duration: 750,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(90),
        Animated.timing(ringInner, {
          toValue: 1,
          duration: 750,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const t = setTimeout(() => {
      Animated.timing(backdrop, {
        toValue: 0,
        duration: 260,
        useNativeDriver: true,
      }).start(() => onClose());
    }, 3200);

    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  const outerScale = ringOuter.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.9] });
  const outerOpacity = ringOuter.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0, 0.32, 0],
  });
  const innerScale = ringInner.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.55] });
  const innerOpacity = ringInner.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0, 0.36, 0],
  });
  const checkScale = check;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[styles.successBackdrop, { opacity: backdrop }]}>
        <Animated.View style={[styles.successCard, { transform: [{ scale: card }] }]}>
          <View style={styles.successIconWrap}>
            <Animated.View
              style={[
                styles.successRing,
                { opacity: outerOpacity, transform: [{ scale: outerScale }] },
              ]}
            />
            <Animated.View
              style={[
                styles.successRing,
                { opacity: innerOpacity, transform: [{ scale: innerScale }] },
              ]}
            />
            <View style={styles.successCircle}>
              <Animated.View style={{ transform: [{ scale: checkScale }] }}>
                <Ionicons name="checkmark" size={46} color="#FFFFFF" />
              </Animated.View>
            </View>
          </View>

          <Text style={styles.successTitle}>Clip published!</Text>
          <Text style={styles.successBody}>
            Your video is now live in the farm feed. Buyers and farmers near you
            can watch, like, comment, and reach you directly.
          </Text>

          <View style={styles.successMetaRow}>
            <View style={styles.successMetaChip}>
              <Ionicons name="flash" size={12} color={BRAND_GREEN} />
              <Text style={styles.successMetaText}>360p · ~1 MB</Text>
            </View>
            <View style={styles.successMetaChip}>
              <Ionicons name="leaf" size={12} color={BRAND_GREEN} />
              <Text style={styles.successMetaText}>Live in feed</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.successPrimaryBtn}
            onPress={onView}
            activeOpacity={0.9}
          >
            <Ionicons name="play-circle" size={18} color="#FFFFFF" />
            <Text style={styles.successPrimaryText}>See it in the feed</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.successSecondaryBtn}
            onPress={onClose}
            activeOpacity={0.85}
          >
            <Text style={styles.successSecondaryText}>Done</Text>
          </TouchableOpacity>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/* =========================================================
   PREVIEW COMMENTS CACHE
========================================================= */
const previewCache = new Map<string, PreviewComment[]>();

function usePreviewComments(postId: string, totalCount: number) {
  const [comments, setComments] = useState<PreviewComment[]>(
    () => previewCache.get(postId) ?? [],
  );
  const [loaded, setLoaded] = useState(previewCache.has(postId));

  useEffect(() => {
    if (loaded) return;
    if (!totalCount) { setLoaded(true); return; }

    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams({
          action: 'comments',
          postfeed_id: postId,
          page: '1',
          limit: '3',
        });
        const res = await fetch(`${API_BASE}?${params.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        const json = await res.json();
        if (cancelled) return;
        if (json?.success && Array.isArray(json.comments)) {
          const trimmed = (json.comments as PreviewComment[]).slice(0, 3);
          previewCache.set(postId, trimmed);
          setComments(trimmed);
        }
      } catch {
        // silent
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();

    return () => { cancelled = true; };
  }, [postId, totalCount, loaded]);

  return { comments, loaded };
}

/* =========================================================
   SCREEN
========================================================= */
export default function VideoFeedsScreen() {
  const { user, updateUser } = useAuth() as any;
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(1);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadError, setLoadError] = useState('');

  const [fullscreenIndex, setFullscreenIndex] = useState<number | null>(null);

  const [gateScreen, setGateScreen] = useState<'none' | 'buyer' | 'verify'>('none');
  const [payStatus, setPayStatus] = useState<PayStatus>('none');
  const [payLoading, setPayLoading] = useState(false);

  const [promptVisible, setPromptVisible] = useState(false);
  const [promptTitle, setPromptTitle] = useState('Join AgroLink');
  const [promptMessage, setPromptMessage] = useState(
    'Create a free account to unlock these features.',
  );

  const [pendingAsset, setPendingAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [composerCaption, setComposerCaption] = useState('');
  const [composerCategory, setComposerCategory] = useState('farm_activity');
  const [uploading, setUploading] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  const [lastUploadedId, setLastUploadedId] = useState<string | null>(null);

  const uploadProgress = useRef(new Animated.Value(0)).current;

  const [ownerSheetPost, setOwnerSheetPost] = useState<FeedPost | null>(null);
  const [editPost, setEditPost] = useState<FeedPost | null>(null);

  const videoHeight = Math.round(Math.min(height * 0.62, width * 1.25));
  const isGuest = !user;
  const isFarmer = user?.role === 'farmer';

  const activation: ActivationState =
    payStatus === 'approved' || user?.isVerified
      ? 'approved'
      : payStatus === 'pending'
        ? 'pending'
        : payStatus === 'rejected'
          ? 'rejected'
          : 'none';

  const isVerifiedFarmer = isFarmer && activation === 'approved';

  const requireLogin = useCallback((title: string, message: string) => {
    setPromptTitle(title);
    setPromptMessage(message);
    setPromptVisible(true);
  }, []);

  /* ---------------------------------------------------------
     PAYMENT STATUS
  --------------------------------------------------------- */
  const fetchPayStatus = useCallback(async (): Promise<{
    isVerified: boolean;
    payStatus: PayStatus;
  }> => {
    if (!user?.id || user.role !== 'farmer') {
      return { isVerified: false, payStatus: 'none' };
    }
    setPayLoading(true);
    try {
      const res = await fetch(
        `${PAY_API}?user_id=${encodeURIComponent(String(user.id))}`,
        { headers: { Accept: 'application/json' } },
      );
      const text = await res.text();
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {
        try {
          json = JSON.parse(text.replace(/^\uFEFF/, '').trim());
        } catch {
          json = null;
        }
      }
      if (json?.success) {
        const freshPayStatus = (json?.payment?.status as PayStatus) ?? 'none';
        const freshVerified = !!json?.user?.is_verified;

        setPayStatus(freshPayStatus);
        if (json?.user && updateUser) {
          updateUser({
            isVerified: freshVerified,
            verificationStatus: json.user.verification_status,
          });
        }
        return { isVerified: freshVerified, payStatus: freshPayStatus };
      }
    } catch {
      /* silent */
    } finally {
      setPayLoading(false);
    }
    return { isVerified: !!user?.isVerified, payStatus };
  }, [user?.id, user?.role, user?.isVerified, payStatus, updateUser]);

  useEffect(() => {
    fetchPayStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  useFocusEffect(
    useCallback(() => {
      fetchPayStatus();
      return () => {};
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, user?.role]),
  );

  /* ---------------------------------------------------------
     FETCH FEED
  --------------------------------------------------------- */
  const fetchFeed = useCallback(
    async (nextPage: number, replace = false) => {
      try {
        const params = new URLSearchParams({
          action: 'feed',
          page: String(nextPage),
          limit: '6',
        });
        if (user?.id) params.set('viewer_id', user.id);

        const res = await fetch(`${API_BASE}?${params.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        const text = await res.text();

        let json: any;
        try { json = JSON.parse(text); }
        catch {
          console.error('[videofeeds] Non-JSON feed response:', text);
          throw new Error(`Server error (${res.status}): ${cleanServerBody(text, 200)}`);
        }

        if (!json?.success) throw new Error(formatServerError(json, 'Load failed'));

        setPosts((prev) => (replace ? json.posts : [...prev, ...json.posts]));
        setHasMore(Boolean(json.has_more));
        setPage(nextPage);
        setLoadError('');
      } catch (e: any) {
        console.warn('[videofeeds] fetchFeed failed:', e);
        setLoadError(e?.message ?? 'Could not load feeds.');
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [user],
  );

  useEffect(() => { fetchFeed(1, true); }, [fetchFeed]);

  const onRefresh = () => { setRefreshing(true); fetchFeed(1, true); };

  const onEndReached = () => {
    if (!hasMore || loadingMore || loading) return;
    setLoadingMore(true);
    fetchFeed(page + 1);
  };

  /* ---------------------------------------------------------
     VIEW TRACKING
  --------------------------------------------------------- */
  const viewedIds = useRef<Set<string>>(new Set());
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems[0];
      if (!first || first.index == null) return;
      setActiveIndex(first.index);

      const post = first.item as FeedPost;
      if (post?.id && !viewedIds.current.has(post.id)) {
        viewedIds.current.add(post.id);
        fetch(`${API_BASE}?action=view`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ postfeed_id: post.id }),
        }).catch(() => {});
      }
    },
  ).current;

  /* ---------------------------------------------------------
     LIKE
  --------------------------------------------------------- */
  const toggleLike = async (post: FeedPost) => {
    if (!user) {
      requireLogin(
        'Sign in to like',
        'Sign in or create an account to like, comment and save clips from farmers.',
      );
      return;
    }
    const willLike = !post.likedByMe;

    const apply = (p: FeedPost) =>
      p.id === post.id
        ? { ...p, likedByMe: willLike, likesCount: p.likesCount + (willLike ? 1 : -1) }
        : p;

    setPosts((prev) => prev.map(apply));

    try {
      await fetch(`${API_BASE}?action=${willLike ? 'like' : 'unlike'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postfeed_id: post.id, user_id: user.id }),
      });
    } catch {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, likedByMe: post.likedByMe, likesCount: post.likesCount }
            : p,
        ),
      );
    }
  };

  /* ---------------------------------------------------------
     NAVIGATION
  --------------------------------------------------------- */
  const openComments = useCallback((postId: string) => {
    router.push({ pathname: '/comments/[id]', params: { id: postId } });
  }, []);

  const openProfile = useCallback((authorId: string) => {
    router.push({ pathname: '/farmer/[id]', params: { id: authorId } });
  }, []);

  const openFullscreen = useCallback((index: number) => {
    setFullscreenIndex(index);
  }, []);

  const closeFullscreen = useCallback(() => setFullscreenIndex(null), []);

  /* ---------------------------------------------------------
     VERIFIED-FARMER GATE
  --------------------------------------------------------- */
  const attemptComposer = useCallback(async () => {
    if (!user) {
      requireLogin(
        'Sign in to post',
        'Sign in or create an account to share clips from your farm with buyers and farmers.',
      );
      return;
    }
    if (user.role !== 'farmer') { setGateScreen('buyer'); return; }

    const fresh = await fetchPayStatus();
    const verifiedNow = fresh.isVerified || fresh.payStatus === 'approved';
    if (!verifiedNow) { setGateScreen('verify'); return; }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Permission needed',
        'AgroLink needs access to your videos so you can share farm clips.',
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsEditing: true,                 // trim UI so long clips never leave the phone
      quality: PICKER_QUALITY,
      videoMaxDuration: PICKER_MAX_DURATION,
      videoExportPreset: ImagePicker.VideoExportPreset.LowQuality,
    });

    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];

    if (asset.fileSize && asset.fileSize > MAX_UPLOAD_MB * 1024 * 1024) {
      Alert.alert(
        'Clip is too large',
        `Please choose a clip under ${PICKER_MAX_DURATION} seconds and ${MAX_UPLOAD_MB} MB. Trim it in the picker if needed.`,
      );
      return;
    }

    setPendingAsset(asset);
    setComposerCaption('');
    setComposerCategory('farm_activity');
  }, [user, fetchPayStatus, requireLogin]);

  /* ---------------------------------------------------------
     SUBMIT UPLOAD — with progress ring + waiting ring
  --------------------------------------------------------- */
  const submitUpload = async () => {
    if (!user || !pendingAsset) return;

    if (!isVerifiedFarmer) {
      const fresh = await fetchPayStatus();
      if (!(fresh.isVerified || fresh.payStatus === 'approved')) {
        setPendingAsset(null);
        setGateScreen('verify');
        return;
      }
    }

    const name = deriveUploadName(pendingAsset);
    const mime = deriveMime(pendingAsset, name);
    const rawDuration = Math.max(1, Math.round((pendingAsset.duration ?? 0) / 1000));
    const durationSec = Math.min(PICKER_MAX_DURATION, rawDuration);

    setUploading(true);
    uploadProgress.setValue(0);
    let currentDisplay = 0;

    /* Slowly creep the ring toward 95% while we wait for the server
       response after the bytes are on the wire. This is what makes
       the loader feel "almost complete" instead of finishing early. */
    const creep = setInterval(() => {
      if (currentDisplay < 0.95) {
        currentDisplay = Math.min(0.95, currentDisplay + 0.008);
        Animated.timing(uploadProgress, {
          toValue: currentDisplay,
          duration: 320,
          easing: Easing.linear,
          useNativeDriver: false,
        }).start();
      }
    }, 420);

    try {
      const form = new FormData();
      form.append('action', 'create');
      form.append('user_id', user.id);
      form.append('caption', composerCaption.trim());
      form.append('category', composerCategory);
      form.append('duration_seconds', String(durationSec));
      if (user.district) form.append('district', String(user.district));
      form.append('video', { uri: pendingAsset.uri, name, type: mime } as any);

      /* XHR gives us real upload progress; fetch doesn't. */
      const responseText = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', API_BASE);
        xhr.setRequestHeader('Accept', 'application/json');
        xhr.timeout = 6 * 60 * 1000;

        xhr.upload.onprogress = (e) => {
          if (!e.lengthComputable) return;
          const raw = e.loaded / e.total;
          /* Cap at 92% during the byte transfer so the ring always
             has headroom for the "finishing" animation. */
          const capped = Math.min(0.92, raw * 0.92);
          if (capped > currentDisplay) {
            currentDisplay = capped;
            Animated.timing(uploadProgress, {
              toValue: capped,
              duration: 240,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: false,
            }).start();
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(xhr.responseText);
          } else {
            reject(
              new Error(
                `Server error (${xhr.status}): ${cleanServerBody(
                  xhr.responseText,
                  200,
                )}`,
              ),
            );
          }
        };
        xhr.onerror   = () => reject(new Error('Network error'));
        xhr.ontimeout = () => reject(new Error('Upload timed out'));
        xhr.send(form);
      });

      clearInterval(creep);

      let json: any;
      try { json = JSON.parse(responseText); }
      catch {
        throw new Error(`Server error: ${cleanServerBody(responseText, 300)}`);
      }

      if (!json?.success || !json.post) {
        throw new Error(formatServerError(json, 'Upload failed. Please try again.'));
      }

      /* Animate the ring from ~95% → 100% before revealing success. */
      await new Promise<void>((resolve) => {
        Animated.timing(uploadProgress, {
          toValue: 1,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start(() => resolve());
      });

      /* Small beat so the user actually sees 100%. */
      await new Promise<void>((resolve) => setTimeout(resolve, 260));

      setPosts((prev) => [json.post, ...prev]);
      setActiveIndex(0);
      setLastUploadedId(json.post.id);
      setComposerCaption('');
      setComposerCategory('farm_activity');
      setPendingAsset(null);
      setUploading(false);
      setSuccessVisible(true);
    } catch (e: any) {
      clearInterval(creep);
      setUploading(false);
      console.warn('[videofeeds] upload failed:', e);
      Alert.alert('Upload failed', e?.message ?? 'Please try again.');
    }
  };

  const cancelComposer = () => {
    if (uploading) return;
    setPendingAsset(null);
    setComposerCaption('');
    setComposerCategory('farm_activity');
    uploadProgress.setValue(0);
  };

  /* Dismiss the composer only when we're not mid-upload. */
  const onRequestCloseComposer = () => {
    if (uploading) return;
    cancelComposer();
  };

  const closeGate = () => setGateScreen('none');

  /* ---------------------------------------------------------
     OWNER ACTIONS
  --------------------------------------------------------- */
  const openOwnerMenu = useCallback((post: FeedPost) => {
    if (!user?.id || post.author.id !== user.id) return;
    setOwnerSheetPost(post);
  }, [user?.id]);

  const closeOwnerMenu = () => setOwnerSheetPost(null);

  const startEdit = () => {
    const p = ownerSheetPost;
    setOwnerSheetPost(null);
    if (p) setEditPost(p);
  };

  const closeEdit = () => setEditPost(null);

  const applyUpdatedPost = useCallback((updated: FeedPost) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)),
    );
  }, []);

  const confirmDelete = () => {
    const p = ownerSheetPost;
    if (!p || !user?.id) return;

    Alert.alert(
      'Delete this clip?',
      'This will remove the clip from the feed. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setOwnerSheetPost(null);
            try {
              const res = await fetch(`${API_BASE}?action=delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  postfeed_id: p.id,
                  user_id: user.id,
                }),
              });
              const text = await res.text();
              let json: any;
              try { json = JSON.parse(text); }
              catch {
                throw new Error(`Server error (${res.status}):\n${cleanServerBody(text, 200)}`);
              }
              if (!json?.success) {
                throw new Error(formatServerError(json, 'Delete failed.'));
              }
              setPosts((prev) => prev.filter((x) => x.id !== p.id));
            } catch (e: any) {
              console.warn('[videofeeds] delete failed:', e);
              Alert.alert('Delete failed', e?.message ?? 'Please try again.');
            }
          },
        },
      ],
    );
  };

  /* ---------------------------------------------------------
     SUCCESS MODAL ACTIONS
  --------------------------------------------------------- */
  const dismissSuccess = () => setSuccessVisible(false);

  const viewUploadedClip = () => {
    setSuccessVisible(false);
    if (lastUploadedId) {
      const idx = posts.findIndex((p) => p.id === lastUploadedId);
      if (idx >= 0) setActiveIndex(idx);
      setFullscreenIndex(idx >= 0 ? idx : 0);
    }
  };

  /* ---------------------------------------------------------
     RENDER — gate overrides
  --------------------------------------------------------- */
  if (gateScreen === 'buyer') {
    return <BuyerGate onBack={closeGate} />;
  }

  if (gateScreen === 'verify') {
    return (
      <VerifyGate
        activation={activation}
        payLoading={payLoading}
        onBack={closeGate}
        onStartActivation={() => {
          closeGate();
          router.push('/profile/verify');
        }}
      />
    );
  }

  /* ---------------------------------------------------------
     RENDER — loading
  --------------------------------------------------------- */
  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={BRAND_GREEN} size="large" />
        <Text style={styles.loadingText}>Loading feeds…</Text>
      </View>
    );
  }

  const composerDurationText = pendingAsset
    ? formatDuration(Math.min(PICKER_MAX_DURATION, Math.round((pendingAsset.duration ?? 0) / 1000)))
    : '0:00';
  const composerFileName = pendingAsset ? deriveUploadName(pendingAsset) : 'clip.mp4';

  /* ---------------------------------------------------------
     RENDER — main feed
  --------------------------------------------------------- */
  return (
    <View style={styles.container}>
      {/* HEADER */}
      <View style={[styles.header, { paddingTop: insets.top + 8, height: insets.top + 58 }]}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()} activeOpacity={0.85}>
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <View style={styles.headerLogo}>
            <Ionicons name="play-circle" size={18} color={BRAND_GREEN} />
          </View>
          <Text style={styles.headerTitle}>Feeds</Text>
        </View>

        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => router.push('/market')}
          activeOpacity={0.85}
        >
          <Ionicons name="search-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* ERROR BANNER */}
      {loadError ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={16} color="#B23A3A" />
          <Text style={styles.errorBannerText} numberOfLines={4}>{loadError}</Text>
          <TouchableOpacity onPress={onRefresh} style={styles.errorBannerBtn}>
            <Text style={styles.errorBannerBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* FEED */}
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => {
          const isOwner = !!user?.id && item.author.id === user.id;
          return (
            <VideoCard
              post={item}
              isActive={index === activeIndex && fullscreenIndex === null}
              videoHeight={videoHeight}
              width={width}
              isOwner={isOwner}
              onLike={() => toggleLike(item)}
              onComment={() => openComments(item.id)}
              onShare={() => {}}
              onProfile={() => openProfile(item.author.id)}
              onOpenFullscreen={() => openFullscreen(index)}
              onViewAllComments={() => openComments(item.id)}
              onOwnerMenu={() => openOwnerMenu(item)}
            />
          );
        }}
        showsVerticalScrollIndicator={false}
        viewabilityConfig={{ itemVisiblePercentThreshold: 70 }}
        onViewableItemsChanged={onViewableItemsChanged}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.6}
        windowSize={3}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        removeClippedSubviews
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BRAND_GREEN} />
        }
        ListEmptyComponent={
          <View style={[styles.center, { paddingTop: 100 }]}>
            <View style={styles.emptyIcon}>
              <Ionicons name="videocam-outline" size={42} color={BRAND_GREEN} />
            </View>
            <Text style={styles.emptyTitle}>No clips yet</Text>
            <Text style={styles.emptyText}>
              Be the first to share what's happening on your farm today.
            </Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={attemptComposer} activeOpacity={0.85}>
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.emptyBtnText}>Post the first clip</Text>
            </TouchableOpacity>
          </View>
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={{ paddingVertical: 24 }}>
              <ActivityIndicator color={BRAND_GREEN} />
            </View>
          ) : <View style={{ height: 100 }} />
        }
      />

      {/* FAB */}
      <SafeAreaView style={styles.fabWrap} pointerEvents="box-none" edges={['bottom']}>
        <TouchableOpacity
          style={styles.fab}
          onPress={attemptComposer}
          activeOpacity={0.85}
          disabled={uploading}
        >
          <Ionicons name="videocam" size={20} color="#FFFFFF" />
          <Text style={styles.fabText}>Post</Text>
        </TouchableOpacity>
      </SafeAreaView>

      {/* FULLSCREEN PAGER */}
      <FullscreenViewer
        posts={posts}
        initialIndex={fullscreenIndex ?? 0}
        visible={fullscreenIndex !== null}
        viewerId={user?.id ?? null}
        onClose={closeFullscreen}
        onLike={toggleLike}
        onComment={(p) => openComments(p.id)}
        onProfile={(p) => openProfile(p.author.id)}
        onOwnerMenu={(p) => openOwnerMenu(p)}
      />

      {/* COMPOSER / UPLOAD MODAL */}
      <Modal
        visible={!!pendingAsset}
        transparent
        animationType="slide"
        onRequestClose={onRequestCloseComposer}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!uploading) onRequestCloseComposer();
            }}
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[styles.composerSheet, uploading && styles.composerSheetUploading]}
          >
            <View style={styles.composerHandle} />

            {/* Header — the X is hidden while uploading so users can't cancel mid-post. */}
            {!uploading ? (
              <View style={styles.composerHeader}>
                <TouchableOpacity
                  onPress={cancelComposer}
                  style={styles.composerHeaderBtn}
                >
                  <Ionicons name="close" size={22} color="#1A3326" />
                </TouchableOpacity>
                <Text style={styles.composerTitle}>New clip</Text>
                <View style={styles.composerHeaderBtn} />
              </View>
            ) : (
              <View style={styles.composerHeader}>
                <View style={styles.composerHeaderBtn} />
                <Text style={styles.composerTitle}>Posting…</Text>
                <View style={styles.composerHeaderBtn} />
              </View>
            )}

            {uploading ? (
              <UploadProgressView
                progressAnim={uploadProgress}
                fileName={composerFileName}
                durationText={composerDurationText}
              />
            ) : (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 16 }}
              >
                {pendingAsset ? (
                  <View style={styles.composerPreview}>
                    <Ionicons name="videocam" size={30} color={BRAND_GREEN} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.composerPreviewName} numberOfLines={1}>
                        {deriveUploadName(pendingAsset)}
                      </Text>
                      <Text style={styles.composerPreviewMeta}>
                        {formatDuration(Math.min(PICKER_MAX_DURATION, Math.round((pendingAsset.duration ?? 0) / 1000)))}
                        {pendingAsset.fileSize
                          ? `  •  ${(pendingAsset.fileSize / 1048576).toFixed(1)} MB`
                          : ''}
                      </Text>
                    </View>
                  </View>
                ) : null}

                <Text style={styles.composerLabel}>Caption</Text>
                <TextInput
                  style={styles.composerInput}
                  placeholder="Tell us what's happening on your farm…"
                  placeholderTextColor="#9AA9A0"
                  value={composerCaption}
                  onChangeText={setComposerCaption}
                  multiline
                  maxLength={280}
                />
                <Text style={styles.composerCounter}>{composerCaption.length} / 280</Text>

                <Text style={styles.composerLabel}>Category</Text>
                <View style={styles.categoryGrid}>
                  {CATEGORIES.map((c) => {
                    const active = composerCategory === c.value;
                    return (
                      <TouchableOpacity
                        key={c.value}
                        style={[styles.categoryChip, active && styles.categoryChipActive]}
                        onPress={() => setComposerCategory(c.value)}
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name={c.icon as any}
                          size={14}
                          color={active ? '#FFFFFF' : BRAND_GREEN}
                        />
                        <Text
                          style={[
                            styles.categoryChipText,
                            active && styles.categoryChipTextActive,
                          ]}
                        >
                          {c.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.verifiedNote}>
                  <Ionicons name="shield-checkmark" size={14} color={BRAND_GREEN} />
                  <Text style={styles.verifiedNoteText}>
                    Posting as a verified farmer
                  </Text>
                </View>

                <View style={[styles.verifiedNote, { backgroundColor: '#F4F9F5', borderColor: '#E2EAE5' }]}>
                  <Ionicons name="flash-outline" size={14} color={BRAND_GREEN} />
                  <Text style={styles.verifiedNoteText}>
                    360p auto-compression · clips capped at {PICKER_MAX_DURATION} s ·
                    typically under 2 MB to upload, ~1 MB to watch.
                  </Text>
                </View>
              </ScrollView>
            )}

            {!uploading ? (
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={submitUpload}
                activeOpacity={0.85}
              >
                <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
                <Text style={styles.submitBtnText}>Post clip</Text>
              </TouchableOpacity>
            ) : null}
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* SUCCESS MODAL */}
      <SuccessModal
        visible={successVisible}
        onClose={dismissSuccess}
        onView={viewUploadedClip}
      />

      {/* OWNER ACTION SHEET */}
      <OwnerActionSheet
        post={ownerSheetPost}
        visible={!!ownerSheetPost}
        onClose={closeOwnerMenu}
        onEdit={startEdit}
        onDelete={confirmDelete}
      />

      {/* EDIT POST SHEET */}
      <EditPostSheet
        post={editPost}
        visible={!!editPost}
        onClose={closeEdit}
        onSaved={applyUpdatedPost}
      />

      {/* LOGIN PROMPT */}
      <LoginPrompt
        visible={promptVisible}
        onClose={() => setPromptVisible(false)}
        title={promptTitle}
        message={promptMessage}
      />
    </View>
  );
}

/* =========================================================
   GATE — Buyer guidance
========================================================= */
function BuyerGate({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();

  const contactEmail = () =>
    Linking.openURL(
      `mailto:${AGROLINK_SUPPORT.email}?subject=Interested%20in%20becoming%20an%20AgroLink%20seller`,
    ).catch(() => {});

  const contactWhatsApp = () => {
    const cleaned = AGROLINK_SUPPORT.whatsapp.replace(/[^\d]/g, '');
    Linking.openURL(
      `https://wa.me/${cleaned}?text=${encodeURIComponent(
        'Hello AgroLink team, I would like to become a seller on AgroLink.',
      )}`,
    ).catch(() => {});
  };

  const contactCall = () =>
    Linking.openURL(`tel:${AGROLINK_SUPPORT.phone}`).catch(() => {});

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader title="Become a seller" subtitle="Selling on AgroLink" />

      <ScrollView
        contentContainerStyle={[
          styles.guardScroll,
          { paddingBottom: 40 + Math.max(insets.bottom, 12) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.guardHero}>
          <View style={styles.guardHeroIcon}>
            <Ionicons name="storefront-outline" size={44} color={BRAND_GREEN} />
          </View>
          <Text style={styles.guardHeroTitle}>Share your farm with AgroLink</Text>
          <Text style={styles.guardHeroText}>
            At the moment, only verified farmers can post video clips. Buyers
            can browse, like, comment, and contact farmers.
          </Text>
        </View>

        <View style={styles.guardBlock}>
          <Text style={styles.guardBlockLabel}>YOUR ACCOUNT</Text>

          <View style={styles.guardRow}>
            <View style={styles.guardRowIcon}>
              <Ionicons name="person-outline" size={16} color={BRAND_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.guardRowTitle}>Role: Buyer</Text>
              <Text style={styles.guardRowText}>
                You can browse clips, call, and send inquiries to farmers.
              </Text>
            </View>
          </View>

          <View style={styles.guardRow}>
            <View style={styles.guardRowIcon}>
              <Ionicons name="leaf-outline" size={16} color={BRAND_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.guardRowTitle}>Want to post clips?</Text>
              <Text style={styles.guardRowText}>
                Only farmer accounts can publish clips on AgroLink.
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.guardBlock}>
          <Text style={styles.guardBlockLabel}>HOW TO BECOME A SELLER</Text>
          <StepNum n={1} text="Contact the AgroPost team using the buttons below." />
          <StepNum n={2} text="Provide your farm or business details (name, location, produce)." />
          <StepNum n={3} text="The team will upgrade your account to a Farmer role." />
          <StepNum n={4} text="Complete seller activation and get verified to start posting." last />
        </View>

        <View style={styles.guardBlock}>
          <Text style={styles.guardBlockLabel}>CONTACT AGROPOST</Text>

          <TouchableOpacity style={styles.contactBtn} onPress={contactEmail} activeOpacity={0.85}>
            <View style={styles.contactIcon}>
              <Ionicons name="mail-outline" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactTitle}>Email us</Text>
              <Text style={styles.contactSub} numberOfLines={1}>{AGROLINK_SUPPORT.email}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.contactBtn, styles.contactBtnWhatsApp]}
            onPress={contactWhatsApp}
            activeOpacity={0.85}
          >
            <View style={styles.contactIcon}>
              <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactTitle}>WhatsApp</Text>
              <Text style={styles.contactSub} numberOfLines={1}>{AGROLINK_SUPPORT.whatsapp}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.contactBtn, styles.contactBtnCall]}
            onPress={contactCall}
            activeOpacity={0.85}
          >
            <View style={styles.contactIcon}>
              <Ionicons name="call-outline" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactTitle}>Call</Text>
              <Text style={styles.contactSub} numberOfLines={1}>{AGROLINK_SUPPORT.phone}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.textBtn} onPress={onBack} activeOpacity={0.85}>
          <Text style={styles.textBtnText}>Back to feed</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

/* =========================================================
   GATE — Verified farmer required
========================================================= */
function VerifyGate({
  activation,
  payLoading,
  onBack,
  onStartActivation,
}: {
  activation: ActivationState;
  payLoading: boolean;
  onBack: () => void;
  onStartActivation: () => void;
}) {
  const insets = useSafeAreaInsets();
  const copy = verificationGateCopy(activation);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader title="Verification required" subtitle="Posting clips" />

      <ScrollView
        contentContainerStyle={[
          styles.guardScroll,
          { paddingBottom: 130 + Math.max(insets.bottom, 12) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.guardHero}>
          <View style={[styles.guardHeroIcon, { backgroundColor: copy.heroBg }]}>
            <Ionicons name={copy.icon} size={42} color="#FFFFFF" />
          </View>
          <Text style={styles.guardHeroTitle}>{copy.title}</Text>
          <Text style={styles.guardHeroText}>{copy.heroText}</Text>
        </View>

        <View style={styles.guardBlock}>
          <Text style={styles.guardBlockLabel}>YOUR VERIFICATION STATUS</Text>

          <View style={[styles.verifStatusPill, { backgroundColor: copy.pillBg }]}>
            <View style={[styles.verifStatusDot, { backgroundColor: copy.pillFg }]} />
            <Text style={[styles.verifStatusText, { color: copy.pillFg }]}>
              {copy.pillLabel}
            </Text>
            {payLoading ? <ActivityIndicator size="small" color={copy.pillFg} /> : null}
          </View>

          <Text style={styles.guardBlockText}>{copy.statusText}</Text>
        </View>

        <View style={styles.guardBlock}>
          <Text style={styles.guardBlockLabel}>WHAT HAPPENS NEXT</Text>

          <StepLine
            done={false}
            active={activation === 'pending'}
            text="Payment received and submitted for review"
          />
          <StepLine
            done={false}
            active={activation === 'pending'}
            text="Team approves your payment (usually within hours)"
          />
          <StepLine
            done={false}
            text="Account upgraded to Verified seller"
            last
          />

          <View style={styles.verifInfoRow}>
            <Ionicons name="lock-closed-outline" size={15} color="#D78A22" />
            <Text style={styles.verifInfoText}>
              You cannot publish products, clips, or listings until
              verification is complete.
            </Text>
          </View>
        </View>

        <View style={styles.guardBlock}>
          <Text style={styles.guardBlockLabel}>NEED HELP?</Text>

          <TouchableOpacity
            style={[styles.contactBtn, styles.contactBtnWhatsApp]}
            onPress={() => {
              const cleaned = AGROLINK_SUPPORT.whatsapp.replace(/[^\d]/g, '');
              Linking.openURL(
                `https://wa.me/${cleaned}?text=${encodeURIComponent(
                  'Hello AgroPost, I need help with my seller activation.',
                )}`,
              ).catch(() => {});
            }}
            activeOpacity={0.85}
          >
            <View style={styles.contactIcon}>
              <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactTitle}>WhatsApp AgroPost</Text>
              <Text style={styles.contactSub} numberOfLines={1}>
                {AGROLINK_SUPPORT.whatsapp}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity style={styles.secondaryBtn} onPress={onBack} activeOpacity={0.85}>
          <Ionicons name="chevron-back" size={18} color={BRAND_GREEN} />
          <Text style={styles.secondaryBtnText}>Back</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={onStartActivation}
          activeOpacity={0.85}
        >
          <Ionicons name="rocket-outline" size={18} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>
            {activation === 'none'
              ? 'Start activation'
              : activation === 'pending'
                ? 'View submission'
                : 'Resubmit verification'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/* =========================================================
   VERIFICATION GATE COPY
========================================================= */
function verificationGateCopy(state: ActivationState) {
  switch (state) {
    case 'pending':
      return {
        heroBg: '#D78A22',
        icon: 'time-outline' as const,
        title: 'Verification in progress',
        heroText:
          'We’ve received your payment proof. Our team is reviewing your submission — this usually takes just a few hours.',
        pillBg: '#FDF3E4',
        pillFg: '#D78A22',
        pillLabel: 'In review',
        statusText: 'You cannot publish clips until the review completes.',
      };
    case 'rejected':
      return {
        heroBg: '#D45454',
        icon: 'close-circle' as const,
        title: 'Payment not verified',
        heroText:
          'We could not match your last transaction. Please re-check the reference and submit your proof of payment again.',
        pillBg: '#FBEDED',
        pillFg: '#D45454',
        pillLabel: 'Rejected',
        statusText: 'Publishing is disabled until a valid payment is verified.',
      };
    default:
      return {
        heroBg: '#D78A22',
        icon: 'rocket-outline' as const,
        title: 'Activate your seller account',
        heroText:
          'Publishing clips is enabled only for verified farmers. Pay the one-time activation fee via MTN MoMo to unlock posting.',
        pillBg: '#FDF3E4',
        pillFg: '#D78A22',
        pillLabel: 'Not activated',
        statusText: 'You cannot publish clips until verification is complete.',
      };
  }
}

/* =========================================================
   VIDEO CARD — player mounted only when active
========================================================= */
function VideoCard({
  post,
  isActive,
  videoHeight,
  width,
  isOwner,
  onLike,
  onComment,
  onShare,
  onProfile,
  onOpenFullscreen,
  onViewAllComments,
  onOwnerMenu,
}: {
  post: FeedPost;
  isActive: boolean;
  videoHeight: number;
  width: number;
  isOwner: boolean;
  onLike: () => void;
  onComment: () => void;
  onShare: () => void;
  onProfile: () => void;
  onOpenFullscreen: () => void;
  onViewAllComments: () => void;
  onOwnerMenu: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const [frameReady, setFrameReady] = useState(false);

  const player = useVideoPlayer(isActive ? post.videoUrl : null, (p) => {
    p.loop = true;
    p.muted = false;
  });

  useEffect(() => {
    if (isActive) {
      setFrameReady(false);
      player.play();
      setPaused(false);
    } else {
      player.pause();
    }
  }, [isActive, player]);

  const togglePlay = () => {
    if (!isActive) return;
    if (player.playing) { player.pause(); setPaused(true); }
    else { player.play(); setPaused(false); }
  };

  const name = authorDisplayName(post.author);
  const initials = initialsOf(post.author);
  const farmLine = [post.author.farmName || post.author.businessName, post.district]
    .filter(Boolean).join(' • ');

  return (
    <View style={styles.card}>
      <Pressable
        style={[styles.videoWrap, { height: videoHeight, width }]}
        onPress={onOpenFullscreen}
        onLongPress={togglePlay}
      >
        {post.thumbnailUrl ? (
          <Image
            source={{ uri: post.thumbnailUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
            recyclingKey={post.id}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: BRAND_DARK }]} />
        )}

        {isActive ? (
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            nativeControls={false}
            onFirstFrameRender={() => setFrameReady(true)}
          />
        ) : null}

        {isActive && !frameReady ? (
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.15)' }]}
            pointerEvents="none"
          />
        ) : null}

        {paused && (
          <View style={styles.pauseOverlay} pointerEvents="none">
            <View style={styles.playBubble}>
              <Ionicons name="play" size={32} color="#FFFFFF" />
            </View>
          </View>
        )}

        <View style={styles.durationBadge}>
          <Text style={styles.durationText}>{formatDuration(post.durationSeconds)}</Text>
        </View>

        <View style={styles.categoryPill}>
          <Ionicons name="leaf" size={11} color="#FFFFFF" />
          <Text style={styles.categoryText}>{post.category.replace(/_/g, ' ').toUpperCase()}</Text>
        </View>

        {isOwner ? (
          <View style={styles.ownerBadge} pointerEvents="none">
            <Ionicons name="person-circle" size={11} color="#FFFFFF" />
            <Text style={styles.ownerBadgeText}>YOURS</Text>
          </View>
        ) : null}

        <View style={styles.fullscreenHint} pointerEvents="none">
          <Ionicons name="expand-outline" size={14} color="#FFFFFF" />
        </View>

        {isActive ? (
          <CommentTicker post={post} onViewAll={onViewAllComments} />
        ) : null}

        <View style={styles.videoBottomStrip} pointerEvents="none">
          <View style={styles.videoBottomItem}>
            <Ionicons name="eye-outline" size={12} color="#FFFFFF" />
            <Text style={styles.videoBottomText}>{compact(post.viewsCount)} views</Text>
          </View>
          <Text style={styles.videoBottomText}>{timeAgo(post.createdAt)}</Text>
        </View>
      </Pressable>

      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={2}>
          {post.caption?.trim() || `${post.author.firstName} shared a clip from the farm`}
        </Text>

        <TouchableOpacity style={styles.authorRow} onPress={onProfile} activeOpacity={0.85}>
          {post.author.profilePhoto ? (
            <Image
              source={{ uri: post.author.profilePhoto }}
              style={styles.avatar}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={120}
            />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitials}>{initials}</Text>
            </View>
          )}

          <View style={{ flex: 1 }}>
            <View style={styles.authorNameRow}>
              <Text style={styles.authorName} numberOfLines={1}>{name}</Text>
              {post.author.role === 'farmer' ? (
                <View style={styles.roleChip}>
                  <Ionicons name="leaf" size={9} color={BRAND_GREEN} />
                  <Text style={styles.roleChipText}>Farmer</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.authorMeta} numberOfLines={1}>
              {farmLine || 'AgroLink farmer'}
            </Text>
          </View>

          <View style={styles.watchBtn}>
            <Text style={styles.watchBtnText}>View</Text>
            <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
          </View>
        </TouchableOpacity>

        {post.author.farmDescription ? (
          <View style={styles.farmCard}>
            <View style={styles.farmCardIcon}>
              <Ionicons name="information-circle" size={16} color={BRAND_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.farmCardLabel}>About this farm</Text>
              <Text style={styles.farmCardText} numberOfLines={4}>
                {post.author.farmDescription}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.tagRow}>
          {post.cropTag ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>#{post.cropTag}</Text>
            </View>
          ) : null}
          <View style={styles.tag}>
            <Text style={styles.tagText}>#{post.category.replace(/_/g, '')}</Text>
          </View>
          {post.district ? (
            <View style={styles.tag}>
              <Ionicons name="location-outline" size={10} color={BRAND_GREEN} />
              <Text style={styles.tagText}>{post.district}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actionRow}>
          <ActionPill
            icon={post.likedByMe ? 'heart' : 'heart-outline'}
            color={post.likedByMe ? '#FF4B6E' : '#4B6156'}
            label={compact(post.likesCount)}
            active={post.likedByMe}
            onPress={onLike}
          />
          <ActionPill
            icon="chatbubble-outline"
            label={compact(post.commentsCount)}
            onPress={onComment}
          />
          <ActionPill
            icon="paper-plane-outline"
            label={compact(post.sharesCount)}
            onPress={onShare}
          />
          <View style={styles.actionSpacer} />
          {isOwner ? (
            <TouchableOpacity
              style={styles.ownerMenuBtn}
              onPress={onOwnerMenu}
              activeOpacity={0.85}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={BRAND_GREEN} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/* =========================================================
   COMMENT TICKER
========================================================= */
const TICKER_ENTER_MS = 420;
const TICKER_HOLD_MS  = 2800;
const TICKER_EXIT_MS  = 380;

function CommentTicker({
  post,
  onViewAll,
}: {
  post: FeedPost;
  onViewAll: () => void;
}) {
  const { comments } = usePreviewComments(post.id, post.commentsCount);
  const [activeIdx, setActiveIdx] = useState(0);

  const slide = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (comments.length === 0) return;

    let cancelled = false;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;

    const cycle = (idx: number) => {
      if (cancelled) return;
      setActiveIdx(idx);
      slide.setValue(0);
      opacity.setValue(0);

      Animated.parallel([
        Animated.timing(slide, {
          toValue: 1,
          duration: TICKER_ENTER_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: TICKER_ENTER_MS,
          useNativeDriver: true,
        }),
      ]).start(() => {
        if (cancelled) return;

        holdTimer = setTimeout(() => {
          if (cancelled) return;

          Animated.parallel([
            Animated.timing(slide, {
              toValue: 2,
              duration: TICKER_EXIT_MS,
              easing: Easing.in(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(opacity, {
              toValue: 0,
              duration: TICKER_EXIT_MS,
              useNativeDriver: true,
            }),
          ]).start(() => {
            if (cancelled) return;
            cycle((idx + 1) % comments.length);
          });
        }, TICKER_HOLD_MS);
      });
    };

    cycle(0);

    return () => {
      cancelled = true;
      if (holdTimer) clearTimeout(holdTimer);
      slide.stopAnimation();
      opacity.stopAnimation();
    };
  }, [comments.length, slide, opacity]);

  if (comments.length === 0) return null;

  const current = comments[activeIdx];
  if (!current) return null;

  const translateY = slide.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [44, 0, -44],
  });

  const scale = slide.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0.94, 1, 0.94],
  });

  const name = authorDisplayName(current.author);
  const initials = initialsOf(current.author);
  const likes = current.likesCount ?? 0;
  const hasMore = post.commentsCount > comments.length;
  const hasOnlyOne = comments.length === 1;

  return (
    <View style={styles.tickerWrap} pointerEvents="box-none">
      <Animated.View
        style={[
          styles.tickerRow,
          { opacity, transform: [{ translateY }, { scale }] },
        ]}
      >
        <View style={styles.tickerAvatar}>
          {current.author.profilePhoto ? (
            <Image
              source={{ uri: current.author.profilePhoto }}
              style={styles.tickerAvatarImg}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <Text style={styles.tickerAvatarTxt}>{initials}</Text>
          )}
        </View>

        <View style={styles.tickerBody}>
          <View style={styles.tickerTopLine}>
            <Text style={styles.tickerUser} numberOfLines={1}>{name}</Text>
            <View style={styles.tickerLikeChip}>
              <Ionicons name="heart" size={10} color="#FF4B6E" />
              <Text style={styles.tickerLikeTxt}>{compact(likes)}</Text>
            </View>
          </View>
          <Text style={styles.tickerText} numberOfLines={2}>{current.body}</Text>
        </View>

        {hasOnlyOne ? null : (
          <View style={styles.tickerDots}>
            {comments.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.tickerDot,
                  i === activeIdx && styles.tickerDotActive,
                ]}
              />
            ))}
          </View>
        )}
      </Animated.View>

      {hasMore ? (
        <TouchableOpacity
          style={styles.tickerViewAll}
          onPress={onViewAll}
          activeOpacity={0.85}
        >
          <Ionicons name="chatbubbles-outline" size={12} color="#FFFFFF" />
          <Text style={styles.tickerViewAllTxt}>
            View all {compact(post.commentsCount)} comments
          </Text>
          <Ionicons name="chevron-forward" size={12} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/* =========================================================
   FULLSCREEN PAGER
========================================================= */
function FullscreenViewer({
  posts,
  initialIndex,
  visible,
  viewerId,
  onClose,
  onLike,
  onComment,
  onProfile,
  onOwnerMenu,
}: {
  posts: FeedPost[];
  initialIndex: number;
  visible: boolean;
  viewerId: string | null;
  onClose: () => void;
  onLike: (p: FeedPost) => void;
  onComment: (p: FeedPost) => void;
  onProfile: (p: FeedPost) => void;
  onOwnerMenu: (p: FeedPost) => void;
}) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const listRef = useRef<FlatList<FeedPost>>(null);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [hintVisible, setHintVisible] = useState(true);
  const hintOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return;

    setCurrentIndex(initialIndex);
    setHintVisible(true);
    hintOpacity.setValue(1);

    const raf = requestAnimationFrame(() => {
      listRef.current?.scrollToIndex({ index: initialIndex, animated: false });
    });

    const timer = setTimeout(() => {
      Animated.timing(hintOpacity, {
        toValue: 0,
        duration: 400,
        useNativeDriver: true,
      }).start(() => setHintVisible(false));
    }, 3200);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [visible, initialIndex, hintOpacity]);

  const hideHint = () => {
    if (!hintVisible) return;
    Animated.timing(hintOpacity, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start(() => setHintVisible(false));
  };

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems[0];
      if (first?.index != null) {
        setCurrentIndex(first.index);
        hideHint();
      }
    },
  ).current;

  const getItemLayout = useCallback(
    (_: any, index: number) => ({
      length: height,
      offset: height * index,
      index,
    }),
    [height],
  );

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <View style={styles.fsRoot}>
        <FlatList
          ref={listRef}
          data={posts}
          keyExtractor={(p) => p.id}
          renderItem={({ item, index }) => (
            <FullscreenPage
              post={item}
              isActive={index === currentIndex}
              height={height}
              width={width}
              isOwner={!!viewerId && item.author.id === viewerId}
              onLike={() => onLike(item)}
              onComment={() => onComment(item)}
              onProfile={() => onProfile(item)}
              onOwnerMenu={() => onOwnerMenu(item)}
            />
          )}
          pagingEnabled
          snapToInterval={height}
          snapToAlignment="start"
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          onViewableItemsChanged={onViewableItemsChanged}
          getItemLayout={getItemLayout}
          windowSize={3}
          maxToRenderPerBatch={2}
          initialNumToRender={1}
          initialScrollIndex={initialIndex}
          onScrollToIndexFailed={(info) => {
            setTimeout(() => {
              listRef.current?.scrollToIndex({
                index: info.index,
                animated: false,
              });
            }, 120);
          }}
        />

        <SafeAreaView style={styles.fsTopBar} edges={['top']} pointerEvents="box-none">
          <TouchableOpacity style={styles.fsClose} onPress={onClose} activeOpacity={0.85}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.fsTopCenter}>
            <Ionicons name="play-circle" size={12} color="#FFFFFF" />
            <Text style={styles.fsTopText}>
              {currentIndex + 1} / {posts.length}
            </Text>
          </View>

          {viewerId && posts[currentIndex]?.author.id === viewerId ? (
            <TouchableOpacity
              style={styles.fsClose}
              onPress={() => onOwnerMenu(posts[currentIndex])}
              activeOpacity={0.85}
            >
              <Ionicons name="ellipsis-horizontal" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          ) : (
            <View style={styles.fsClose} />
          )}
        </SafeAreaView>

        {hintVisible && currentIndex < posts.length - 1 ? (
          <Animated.View
            style={[
              styles.fsHint,
              { opacity: hintOpacity, bottom: insets.bottom + 120 },
            ]}
            pointerEvents="none"
          >
            <Animated.View style={styles.fsHintChevronWrap}>
              <Ionicons name="chevron-up" size={18} color="#FFFFFF" />
            </Animated.View>
            <Text style={styles.fsHintText}>Swipe up for more</Text>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

function FullscreenPage({
  post,
  isActive,
  height,
  width,
  isOwner,
  onLike,
  onComment,
  onProfile,
  onOwnerMenu,
}: {
  post: FeedPost;
  isActive: boolean;
  height: number;
  width: number;
  isOwner: boolean;
  onLike: () => void;
  onComment: () => void;
  onProfile: () => void;
  onOwnerMenu: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [paused, setPaused] = useState(false);
  const [frameReady, setFrameReady] = useState(false);

  const player = useVideoPlayer(isActive ? post.videoUrl : null, (p) => {
    p.loop = true;
    p.muted = false;
  });

  useEffect(() => {
    if (isActive) {
      setFrameReady(false);
      player.play();
      setPaused(false);
    } else {
      player.pause();
    }
  }, [isActive, player]);

  const togglePlay = () => {
    if (!isActive) return;
    if (player.playing) { player.pause(); setPaused(true); }
    else { player.play(); setPaused(false); }
  };

  const name = authorDisplayName(post.author);
  const initials = initialsOf(post.author);

  return (
    <View style={{ width, height }}>
      {post.thumbnailUrl ? (
        <Image
          source={{ uri: post.thumbnailUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          cachePolicy="memory-disk"
          transition={120}
        />
      ) : null}

      <Pressable style={StyleSheet.absoluteFill} onPress={togglePlay}>
        {isActive ? (
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            nativeControls={false}
            onFirstFrameRender={() => setFrameReady(true)}
          />
        ) : null}
      </Pressable>

      {isActive && !frameReady ? (
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.15)' }]}
          pointerEvents="none"
        />
      ) : null}

      {paused && (
        <View style={styles.pauseOverlay} pointerEvents="none">
          <View style={styles.playBubble}>
            <Ionicons name="play" size={44} color="#FFFFFF" />
          </View>
        </View>
      )}

      <View style={[styles.fsRail, { bottom: insets.bottom + 170 }]}>
        <TouchableOpacity style={styles.fsRailBtn} onPress={onLike} activeOpacity={0.8}>
          <Ionicons
            name={post.likedByMe ? 'heart' : 'heart-outline'}
            size={34}
            color={post.likedByMe ? '#FF4B6E' : '#FFFFFF'}
          />
          <Text style={styles.fsRailLabel}>{compact(post.likesCount)}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.fsRailBtn} onPress={onComment} activeOpacity={0.8}>
          <Ionicons name="chatbubble-outline" size={30} color="#FFFFFF" />
          <Text style={styles.fsRailLabel}>{compact(post.commentsCount)}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.fsRailBtn} onPress={() => {}} activeOpacity={0.8}>
          <Ionicons name="paper-plane-outline" size={30} color="#FFFFFF" />
          <Text style={styles.fsRailLabel}>{compact(post.sharesCount)}</Text>
        </TouchableOpacity>

        {isOwner ? (
          <TouchableOpacity style={styles.fsRailBtn} onPress={onOwnerMenu} activeOpacity={0.8}>
            <Ionicons name="ellipsis-horizontal" size={30} color="#FFFFFF" />
            <Text style={styles.fsRailLabel}>Manage</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[styles.fsBottom, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity style={styles.fsAuthor} onPress={onProfile} activeOpacity={0.85}>
          {post.author.profilePhoto ? (
            <Image
              source={{ uri: post.author.profilePhoto }}
              style={styles.fsAvatar}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={[styles.fsAvatar, styles.fsAvatarFallback]}>
              <Text style={styles.fsAvatarTxt}>{initials}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.fsAuthorName} numberOfLines={1}>{name}</Text>
            <Text style={styles.fsAuthorMeta} numberOfLines={1}>
              {post.author.role === 'farmer' ? 'Farmer' : 'Buyer'}
              {post.district ? ` • ${post.district}` : ''}
            </Text>
          </View>
          <View style={styles.fsViewBtn}>
            <Text style={styles.fsViewBtnTxt}>View profile</Text>
            <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
          </View>
        </TouchableOpacity>

        {post.caption?.trim() ? (
          <Text style={styles.fsCaption} numberOfLines={3}>
            {post.caption}
          </Text>
        ) : null}

        <View style={styles.fsTagRow}>
          {post.cropTag ? (
            <View style={styles.fsTag}><Text style={styles.fsTagTxt}>#{post.cropTag}</Text></View>
          ) : null}
          <View style={styles.fsTag}>
            <Text style={styles.fsTagTxt}>#{post.category.replace(/_/g, '')}</Text>
          </View>
          {post.district ? (
            <View style={styles.fsTag}>
              <Ionicons name="location-outline" size={10} color="#FFFFFF" />
              <Text style={styles.fsTagTxt}>{post.district}</Text>
            </View>
          ) : null}
        </View>

        <TouchableOpacity style={styles.fsViewAll} onPress={onComment} activeOpacity={0.85}>
          <Ionicons name="chatbubbles-outline" size={14} color="#FFFFFF" />
          <Text style={styles.fsViewAllTxt}>
            View all {compact(post.commentsCount)} comments
          </Text>
          <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

/* =========================================================
   OWNER ACTION SHEET
========================================================= */
function OwnerActionSheet({
  post,
  visible,
  onClose,
  onEdit,
  onDelete,
}: {
  post: FeedPost | null;
  visible: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const insets = useSafeAreaInsets();
  if (!post) return null;

  const title =
    post.caption?.trim().slice(0, 60) ||
    `${post.category.replace(/_/g, ' ')} clip`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheetCard,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.sheetHandle} />

          <View style={styles.sheetHeader}>
            <View style={styles.sheetHeaderIcon}>
              <Ionicons name="options-outline" size={18} color={BRAND_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetHeaderLabel}>Your clip</Text>
              <Text style={styles.sheetHeaderTitle} numberOfLines={1}>
                {title}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.sheetRow} onPress={onEdit} activeOpacity={0.85}>
            <View style={[styles.sheetRowIcon, { backgroundColor: '#EAF6EE' }]}>
              <Ionicons name="create-outline" size={18} color={BRAND_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetRowTitle}>Edit clip</Text>
              <Text style={styles.sheetRowSub}>Change caption and category</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#A0B0A7" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.sheetRow} onPress={onDelete} activeOpacity={0.85}>
            <View style={[styles.sheetRowIcon, { backgroundColor: '#FBEDED' }]}>
              <Ionicons name="trash-outline" size={18} color="#D45454" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.sheetRowTitle, { color: '#D45454' }]}>Delete clip</Text>
              <Text style={styles.sheetRowSub}>Remove from the feed permanently</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#A0B0A7" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.sheetCancel} onPress={onClose} activeOpacity={0.85}>
            <Text style={styles.sheetCancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* =========================================================
   EDIT POST SHEET
========================================================= */
function EditPostSheet({
  post,
  visible,
  onClose,
  onSaved,
}: {
  post: FeedPost | null;
  visible: boolean;
  onClose: () => void;
  onSaved: (updated: FeedPost) => void;
}) {
  const { user } = useAuth() as any;
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState('farm_activity');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (post && visible) {
      setCaption(post.caption ?? '');
      setCategory(post.category || 'farm_activity');
    }
  }, [post, visible]);

  if (!post) return null;

  const save = async () => {
    if (!user?.id) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}?action=update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postfeed_id: post.id,
          user_id: user.id,
          caption: caption.trim(),
          category,
        }),
      });
      const text = await res.text();
      let json: any;
      try { json = JSON.parse(text); }
      catch {
        throw new Error(`Server error (${res.status}):\n${cleanServerBody(text, 200)}`);
      }
      if (!json?.success || !json.post) {
        throw new Error(formatServerError(json, 'Update failed.'));
      }
      onSaved(json.post as FeedPost);
      onClose();
    } catch (e: any) {
      console.warn('[videofeeds] update failed:', e);
      Alert.alert('Update failed', e?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.modalBackdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[
            styles.composerSheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          <View style={styles.composerHandle} />

          <View style={styles.composerHeader}>
            <TouchableOpacity
              onPress={onClose}
              disabled={saving}
              style={styles.composerHeaderBtn}
            >
              <Ionicons name="close" size={22} color="#1A3326" />
            </TouchableOpacity>
            <Text style={styles.composerTitle}>Edit clip</Text>
            <View style={styles.composerHeaderBtn} />
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 16 }}
          >
            <Text style={styles.composerLabel}>Caption</Text>
            <TextInput
              style={styles.composerInput}
              placeholder="Tell us what's happening on your farm…"
              placeholderTextColor="#9AA9A0"
              value={caption}
              onChangeText={setCaption}
              multiline
              maxLength={280}
              editable={!saving}
            />
            <Text style={styles.composerCounter}>{caption.length} / 280</Text>

            <Text style={styles.composerLabel}>Category</Text>
            <View style={styles.categoryGrid}>
              {CATEGORIES.map((c) => {
                const active = category === c.value;
                return (
                  <TouchableOpacity
                    key={c.value}
                    style={[styles.categoryChip, active && styles.categoryChipActive]}
                    onPress={() => setCategory(c.value)}
                    disabled={saving}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name={c.icon as any}
                      size={14}
                      color={active ? '#FFFFFF' : BRAND_GREEN}
                    />
                    <Text
                      style={[
                        styles.categoryChipText,
                        active && styles.categoryChipTextActive,
                      ]}
                    >
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.verifiedNote}>
              <Ionicons name="information-circle" size={14} color={BRAND_GREEN} />
              <Text style={styles.verifiedNoteText}>
                Video file can't be changed — delete and repost to swap it.
              </Text>
            </View>
          </ScrollView>

          <TouchableOpacity
            style={[styles.submitBtn, saving && { opacity: 0.6 }]}
            onPress={save}
            disabled={saving}
            activeOpacity={0.85}
          >
            {saving ? (
              <>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.submitBtnText}>Saving…</Text>
              </>
            ) : (
              <>
                <Ionicons name="checkmark" size={20} color="#FFFFFF" />
                <Text style={styles.submitBtnText}>Save changes</Text>
              </>
            )}
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/* =========================================================
   ACTION PILL
========================================================= */
function ActionPill({
  icon,
  color = '#4B6156',
  label,
  active,
  onPress,
}: {
  icon: any;
  color?: string;
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.actionPill, active && styles.actionPillActive]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Ionicons name={icon} size={18} color={color} />
      {label ? <Text style={[styles.actionLabel, { color }]}>{label}</Text> : null}
    </TouchableOpacity>
  );
}

/* =========================================================
   SUB-COMPONENTS (gate helpers)
========================================================= */
function StepLine({
  text,
  done,
  active,
  last,
}: {
  text: string;
  done?: boolean;
  active?: boolean;
  last?: boolean;
}) {
  const fg = done ? BRAND_GREEN : active ? '#D78A22' : '#8C9A93';
  return (
    <View style={[styles.verifStepRow, last && { marginBottom: 0 }]}>
      <View style={[styles.verifStepIcon, { backgroundColor: fg }]}>
        <Ionicons
          name={done ? 'checkmark' : active ? 'sync' : 'ellipse-outline'}
          size={12}
          color="#FFFFFF"
        />
      </View>
      <Text
        style={[styles.verifStepText, { color: done ? '#1A3326' : '#4B6156' }]}
      >
        {text}
      </Text>
    </View>
  );
}

function StepNum({
  n,
  text,
  last,
}: {
  n: number;
  text: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.stepRow, last && { marginBottom: 0 }]}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepBadgeText}>{n}</Text>
      </View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

/* =========================================================
   STYLES
   Single source of truth — every key defined exactly once.
========================================================= */
const styles = StyleSheet.create({
  /* ---------- layout roots ---------- */
  container: { flex: 1, backgroundColor: '#F7FAF8' },
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7FAF8',
    padding: 32,
    gap: 8,
  },
  loadingText: { color: '#7A8A81', fontSize: 13, marginTop: 10 },

  /* ---------- header ---------- */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: BRAND_GREEN,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  headerTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerLogo: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },

  /* ---------- error banner ---------- */
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FBEDED',
    borderBottomWidth: 1,
    borderBottomColor: '#F4D4D4',
  },
  errorBannerText: {
    flex: 1,
    color: '#B23A3A',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  errorBannerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  errorBannerBtnText: { color: '#B23A3A', fontSize: 11, fontWeight: '800' },

  /* ---------- video card ---------- */
  card: {
    backgroundColor: '#FFFFFF',
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E8EFEB',
  },
  videoWrap: {
    position: 'relative',
    backgroundColor: BRAND_DARK,
    overflow: 'hidden',
  },
  pauseOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  playBubble: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  durationBadge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  durationText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  categoryPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(11,122,67,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  categoryText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  ownerBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    marginLeft: 110,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(11,122,67,0.95)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  ownerBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  fullscreenHint: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoBottomStrip: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  videoBottomItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  videoBottomText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },

  /* ---------- comment ticker ---------- */
  tickerWrap: {
    position: 'absolute',
    left: 12,
    right: 60,
    bottom: 60,
    gap: 8,
  },
  tickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    maxWidth: 340,
  },
  tickerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tickerAvatarImg: { width: 32, height: 32 },
  tickerAvatarTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  tickerBody: { flex: 1, minWidth: 0 },
  tickerTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  tickerUser: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    flexShrink: 1,
  },
  tickerLikeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,75,110,0.18)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  tickerLikeTxt: {
    color: '#FF8FA8',
    fontSize: 10,
    fontWeight: '800',
  },
  tickerText: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  tickerDots: {
    flexDirection: 'column',
    gap: 3,
    paddingLeft: 4,
  },
  tickerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  tickerDotActive: { backgroundColor: '#FFFFFF' },
  tickerViewAll: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(11,122,67,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  tickerViewAllTxt: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  /* ---------- card meta ---------- */
  meta: { padding: 16 },
  title: {
    color: '#1A3326',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
    letterSpacing: -0.2,
    marginBottom: 12,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F5F2',
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
  },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  authorNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorName: {
    color: '#1A3326',
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  authorMeta: {
    color: '#7A8A81',
    fontSize: 11.5,
    marginTop: 2,
    fontWeight: '600',
  },
  roleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  roleChipText: {
    color: BRAND_GREEN,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  watchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  watchBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  farmCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#F4F9F5',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
  },
  farmCardIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  farmCardLabel: {
    color: BRAND_GREEN,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  farmCardText: {
    color: '#4B6156',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tagText: { color: BRAND_GREEN, fontSize: 11, fontWeight: '700' },

  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  actionSpacer: { flex: 1 },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F1F5F2',
  },
  actionPillActive: { backgroundColor: '#FDEAEF' },
  actionLabel: { fontSize: 12.5, fontWeight: '800' },
  ownerMenuBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },

  /* ---------- empty state ---------- */
  emptyIcon: {
    width: 78,
    height: 78,
    borderRadius: 24,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { color: '#1A3326', fontSize: 18, fontWeight: '800' },
  emptyText: {
    color: '#7A8A81',
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
    marginTop: 4,
  },
  emptyBtn: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  emptyBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },

  /* ---------- FAB ---------- */
  fabWrap: { position: 'absolute', bottom: 0, right: 0, padding: 18 },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    backgroundColor: BRAND_GREEN,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  fabText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 0.3 },

  /* ---------- composer / edit modal ---------- */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,30,18,0.55)',
    justifyContent: 'flex-end',
  },
  composerSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '88%',
  },
  composerSheetUploading: {
    maxHeight: '92%',
    paddingBottom: 32,
  },
  composerHandle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D7E2DB',
    marginBottom: 8,
  },
  composerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  composerHeaderBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  composerTitle: { fontSize: 17, fontWeight: '800', color: '#1A3326' },

  composerPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F4F9F5',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    marginBottom: 18,
  },
  composerPreviewName: { color: '#1A3326', fontSize: 13.5, fontWeight: '700' },
  composerPreviewMeta: { color: '#7A8A81', fontSize: 11.5, marginTop: 2, fontWeight: '600' },

  composerLabel: {
    color: '#263D31',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
    marginTop: 6,
  },
  composerInput: {
    minHeight: 84,
    maxHeight: 160,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2EAE5',
    backgroundColor: '#FFFFFF',
    padding: 14,
    fontSize: 14,
    color: '#163225',
    textAlignVertical: 'top',
  },
  composerCounter: {
    textAlign: 'right',
    color: '#A0B0A7',
    fontSize: 11,
    marginTop: 6,
    fontWeight: '600',
  },

  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  categoryChipActive: {
    backgroundColor: BRAND_GREEN,
    borderColor: BRAND_GREEN,
  },
  categoryChipText: {
    color: BRAND_GREEN,
    fontSize: 12,
    fontWeight: '800',
  },
  categoryChipTextActive: { color: '#FFFFFF' },

  verifiedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#EAF6EE',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  verifiedNoteText: {
    color: BRAND_GREEN,
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
  },

  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 54,
    borderRadius: 16,
    backgroundColor: BRAND_GREEN,
    marginTop: 18,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  /* ---------- upload progress view ---------- */
  uploadProgressWrap: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
  },
  uploadRingWrap: {
    width: 148,
    height: 148,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 4,
  },
  uploadRingCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadPct: {
    color: BRAND_GREEN,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  uploadPctLabel: {
    color: '#7A8A81',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  uploadHeadline: {
    color: '#1A3326',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    textAlign: 'center',
    marginTop: 6,
  },
  uploadSubline: {
    color: '#7A8A81',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 300,
    fontWeight: '500',
  },
  uploadMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  uploadMetaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CFE7D6',
    maxWidth: 220,
  },
  uploadMetaText: {
    color: BRAND_GREEN,
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  uploadDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  uploadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_GREEN,
  },
  uploadWarning: {
    color: '#B23A3A',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
  },

  /* ---------- success modal ---------- */
  successBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,30,18,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  successCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingVertical: 28,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  successIconWrap: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  successRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: BRAND_GREEN,
  },
  successCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  successTitle: {
    color: '#1A3326',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
    marginBottom: 8,
  },
  successBody: {
    color: '#4B6156',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
  successMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  successMetaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  successMetaText: {
    color: BRAND_GREEN,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  successPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    width: '100%',
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    marginBottom: 10,
  },
  successPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  successSecondaryBtn: {
    height: 46,
    width: '100%',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F2',
  },
  successSecondaryText: {
    color: '#4B6156',
    fontSize: 14,
    fontWeight: '800',
  },

  /* ---------- gate screens ---------- */
  lockedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#F7FAF8',
    padding: 24,
  },
  lockedTitle: { fontSize: 18, fontWeight: '800', color: '#102A1C', marginTop: 8 },
  lockedText: {
    fontSize: 13,
    color: '#728077',
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 19,
    marginBottom: 8,
  },

  guardScroll: { paddingHorizontal: 24, paddingTop: 8 },
  guardHero: { alignItems: 'center', paddingVertical: 24 },
  guardHeroIcon: {
    width: 96,
    height: 96,
    borderRadius: 32,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  guardHeroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#102A1C',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  guardHeroText: {
    fontSize: 14,
    lineHeight: 21,
    color: '#728077',
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 320,
  },
  guardBlock: {
    marginTop: 18,
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2EAE5',
    gap: 12,
  },
  guardBlockLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: BRAND_GREEN,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  guardBlockText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#4B6156',
    fontWeight: '600',
  },
  guardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  guardRowIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guardRowTitle: { fontSize: 14, fontWeight: '800', color: '#102A1C' },
  guardRowText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#728077',
    marginTop: 2,
  },

  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 10,
  },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  stepText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: '#2A4034',
    fontWeight: '600',
  },

  contactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: BRAND_GREEN,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  contactBtnWhatsApp: { backgroundColor: '#25D366' },
  contactBtnCall: { backgroundColor: '#2E6DB4' },
  contactIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  contactSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11.5,
    marginTop: 2,
  },

  verifStatusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  verifStatusDot: { width: 6, height: 6, borderRadius: 3 },
  verifStatusText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  verifStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  verifStepIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifStepText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  verifInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 4,
    padding: 12,
    backgroundColor: '#FDF3E4',
    borderRadius: 12,
  },
  verifInfoText: {
    flex: 1,
    fontSize: 12.5,
    color: '#8B5A12',
    fontWeight: '600',
    lineHeight: 18,
  },

  primaryBtn: {
    flex: 1,
    height: 56,
    borderRadius: 16,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondaryBtn: {
    height: 56,
    paddingHorizontal: 20,
    borderRadius: 16,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: { color: BRAND_GREEN, fontSize: 15, fontWeight: '800' },
  textBtn: { marginTop: 12, paddingVertical: 10, alignItems: 'center' },
  textBtnText: { color: '#728077', fontSize: 13, fontWeight: '700' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 24,
    paddingTop: 12,
    backgroundColor: '#F7FAF8',
    borderTopWidth: 1,
    borderTopColor: '#E2EAE5',
    flexDirection: 'row',
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -3 },
    elevation: 10,
  },

  /* ---------- fullscreen viewer ---------- */
  fsRoot: { flex: 1, backgroundColor: '#000000' },
  fsTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  fsClose: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsTopCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  fsTopText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  fsHint: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
    gap: 6,
  },
  fsHintChevronWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  fsHintText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },

  fsRail: {
    position: 'absolute',
    right: 14,
    alignItems: 'center',
    gap: 22,
  },
  fsRailBtn: { alignItems: 'center', gap: 4 },
  fsRailLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  fsBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  fsAuthor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  fsAvatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  fsAvatarFallback: { alignItems: 'center', justifyContent: 'center' },
  fsAvatarTxt: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  fsAuthorName: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  fsAuthorMeta: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11.5,
    marginTop: 2,
    fontWeight: '600',
  },
  fsViewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  fsViewBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  fsCaption: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 10,
  },
  fsTagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  fsTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  fsTagTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },

  fsViewAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    marginBottom: 4,
  },
  fsViewAllTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', flex: 1 },

  /* ---------- owner action sheet ---------- */
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,30,18,0.55)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 4,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D7E2DB',
    marginBottom: 12,
    marginTop: 4,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 6,
    paddingVertical: 10,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F5F2',
  },
  sheetHeaderIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetHeaderLabel: {
    color: '#A0B0A7',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  sheetHeaderTitle: {
    color: '#1A3326',
    fontSize: 14,
    fontWeight: '800',
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 6,
    paddingVertical: 14,
    borderRadius: 12,
  },
  sheetRowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetRowTitle: {
    color: '#1A3326',
    fontSize: 14,
    fontWeight: '800',
  },
  sheetRowSub: {
    color: '#7A8A81',
    fontSize: 11.5,
    marginTop: 2,
    fontWeight: '600',
  },
  sheetCancel: {
    height: 50,
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: '#F1F5F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCancelText: {
    color: '#4B6156',
    fontSize: 14,
    fontWeight: '800',
  },
});