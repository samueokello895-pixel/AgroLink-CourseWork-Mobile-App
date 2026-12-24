// app/home.tsx — low-data Home with RAND feed + inline autoplay videos
// • latest listing pinned as a FULL-BLEED banner right under the search bar
// • category chips (first 5 + More) with cover image from latest listing
// • verified farmers scroll horizontally (left ↔ right)
// • more listings in RAND order (seeded, stable across pages)
// • farm videos interleaved every 3 listings, muted autoplay, full-width
// • header location only shows when a logged-in user has a district
// • header bell shows a red unread notification count badge (standard)
// • UNVERIFIED farmers see a one-shot verify prompt (self-gated by the card)
// • Today's Market Prices → animated FULL-WIDTH horizontal carousel
//     · increasing = red, stable = green, decreasing = yellow
import { useCallback, useEffect, useMemo, useRef, useState, memo } from 'react';
import {
  ActivityIndicator, Animated, Dimensions, Easing, FlatList, Modal, Pressable,
  RefreshControl, ScrollView, StatusBar, StyleSheet, Text, TextInput,
  TouchableOpacity, View, type ViewToken,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAuth } from '../lib/store';
import LoginPrompt from '../components/LoginPrompt';
import VerifyFarmerCard from '../components/VerifyFarmerCard';
import { fetchNotifications } from '../lib/agroNotifications';

const { width } = Dimensions.get('window');
const FEED_IMAGE_HEIGHT   = Math.round(width * 0.62);
const VIDEO_CARD_HEIGHT   = Math.round(width * 1.05);
const SIDEBAR_WIDTH       = Math.min(300, Math.round(width * 0.78));
const GARDEN_CARD_WIDTH   = Math.min(280, Math.round(width * 0.72));
const GARDEN_COVER_SIZE   = GARDEN_CARD_WIDTH;
const CATEGORY_CHIP_SIZE  = 78;
const CATEGORY_IMAGE_SIZE = 60;

const HOME_PRICE_LIMIT = 3;
const PAGE_SIZE        = 10;
const VIDEOS_PER_FEED  = 8;
const LISTINGS_PER_VIDEO = 3;
const HOME_CATEGORY_LIMIT = 5;

/* Carousel slide geometry: one full-width slide per page.
   Each slide = `width` so page index maps cleanly to offset. */
const PRICE_AUTOPLAY_MS = 4500;

const HOME_API   = 'https://communitybuzzspace.com/agrohomeapi.php';
const VIDEOS_API = 'https://communitybuzzspace.com/agrovideo.php';
const API_ORIGIN = 'https://communitybuzzspace.com';

const BRAND_GREEN = '#0F7A48';
const BADGE_RED   = '#E24C4C';

/* ---- Market-price trend palette (per user request) ---- */
const TREND_RED    = '#D45454';                 // increasing
const TREND_RED_BG = '#FBEDED';
const TREND_GREEN  = BRAND_GREEN;               // stable
const TREND_GREEN_BG = '#EAF6EE';
const TREND_YELLOW = '#C99B1E';                 // decreasing
const TREND_YELLOW_BG = '#FBF3DE';

function priceTrendMeta(trend: 'up' | 'down' | 'stable' | undefined) {
  switch (trend) {
    case 'up':
      return { color: TREND_RED,    soft: TREND_RED_BG,    icon: 'arrow-up'   as const, label: 'Rising'  };
    case 'down':
      return { color: TREND_YELLOW, soft: TREND_YELLOW_BG, icon: 'arrow-down' as const, label: 'Falling' };
    default:
      return { color: TREND_GREEN,  soft: TREND_GREEN_BG,  icon: 'remove'     as const, label: 'Stable'  };
  }
}

function resolveImageUrl(url: string | null | undefined): string | null {
  if (url == null) return null;
  const raw = String(url).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  return `${API_ORIGIN}/${raw.replace(/^\/+/, '')}`;
}

/* ---------- types ---------- */
type HomeFarmer = {
  id: string; first_name: string; last_name: string | null;
  farm_name: string | null; business_name: string | null;
  profile_photo: string | null;
  district: string | null; region: string | null; country: string | null;
  latitude: string | number | null; longitude: string | number | null;
  is_verified: number | string;
};
type HomePrice = {
  product_id: string; product_name: string; category: string;
  default_unit: string | null;
  average_price: number; min_price: number; max_price: number;
  listing_count: number; trend: 'up' | 'down' | 'stable';
};
type HomeCategory = { name: string; image: string | null };
type HomeListing = {
  id: string; title: string; description: string | null;
  quantity: string | number | null; quantity_unit: string | null;
  price: string | number; currency: string; price_unit: string | null;
  minimum_quantity: string | number | null;
  district: string | null; region: string | null; country: string | null;
  latitude: string | number | null; longitude: string | number | null;
  thumbnail: string | null; has_image: boolean;
  availability: string; status: string;
  views: number; inquiries: number; favorites: number;
  published_at: string | null; created_at: string;
  product_id: string; product_name: string; product_category: string;
  product_default_unit: string | null;
  farmer_id: string; farmer_first_name: string; farmer_last_name: string | null;
  farmer_farm_name: string | null; farmer_business_name: string | null;
  farmer_profile_photo: string | null; farmer_is_verified: number | string;
  farmer_district: string | null; farmer_region: string | null;
};
type HomeVideoFeed = {
  id: string; caption: string | null; videoUrl: string;
  thumbnailUrl: string | null; durationSeconds: number;
  category: string; district: string | null;
  viewsCount: number; likesCount: number; commentsCount: number;
  createdAt: string;
  author: {
    id: string; firstName: string; lastName: string | null;
    profilePhoto: string | null; role: string;
    farmName: string | null; businessName: string | null;
  };
};
type FeedRow =
  | { key: string; kind: 'listing';  listing: HomeListing }
  | { key: string; kind: 'video';    video:   HomeVideoFeed };

/* ---------- helpers ---------- */
function normalizeListing(l: HomeListing): HomeListing {
  return { ...l, thumbnail: resolveImageUrl(l.thumbnail), farmer_profile_photo: resolveImageUrl(l.farmer_profile_photo) };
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
function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
function distanceLabel(viewer: any, target: any) {
  const vLat = viewer?.latitude, vLon = viewer?.longitude;
  const tLat = target.latitude != null ? Number(target.latitude) : null;
  const tLon = target.longitude != null ? Number(target.longitude) : null;
  if (vLat == null || vLon == null || tLat == null || tLon == null) return null;
  const R = 6371;
  const dLat = ((tLat - vLat) * Math.PI) / 180;
  const dLon = ((tLon - vLon) * Math.PI) / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos((vLat*Math.PI)/180) * Math.cos((tLat*Math.PI)/180) * Math.sin(dLon/2)**2;
  const km = 2 * R * Math.asin(Math.sqrt(a));
  return km < 1 ? `${Math.round(km*1000)} m` : `${km.toFixed(1)} km`;
}
function videoAuthorName(v: HomeVideoFeed) {
  return v.author.farmName || v.author.businessName ||
    `${v.author.firstName} ${v.author.lastName ?? ''}`.trim();
}
function videoAuthorInitials(v: HomeVideoFeed) {
  return ((v.author.firstName?.[0] ?? '') + (v.author.lastName?.[0] ?? '')).toUpperCase() || 'AG';
}

/* ---------- shimmer ---------- */
function Shimmer({ style }: { style?: any }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(anim, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    loop.start(); return () => loop.stop();
  }, [anim]);
  const tx = anim.interpolate({ inputRange: [0,1], outputRange: [-220, 220] });
  return (
    <View style={[styles.shimmerBase, style]}>
      <Animated.View style={[styles.shimmerHighlight, { transform: [{ translateX: tx }] }]} />
    </View>
  );
}
function HomeSkeleton() {
  return (
    <>
      <View style={styles.sectionHeader}><Shimmer style={{ width: 140, height: 18, borderRadius: 4 }} /></View>
      <View style={styles.fullWidthCard}>
        <Shimmer style={{ width: '100%', height: FEED_IMAGE_HEIGHT }} />
        <View style={{ padding: 16, gap: 8 }}>
          <Shimmer style={{ width: '85%', height: 18, borderRadius: 4 }} />
          <Shimmer style={{ width: '60%', height: 13, borderRadius: 4 }} />
        </View>
      </View>
    </>
  );
}

/* ---------- sidebar ---------- */
function SidebarMenu({ visible, onClose, isGuest, user, onSignIn, onNavigate }: any) {
  const insets = useSafeAreaInsets();
  const slide  = useRef(new Animated.Value(0)).current;
  const fade   = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(slide, { toValue: visible ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade,  { toValue: visible ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [visible, slide, fade]);
  const tx = slide.interpolate({ inputRange: [0,1], outputRange: [-SIDEBAR_WIDTH, 0] });
  const Row = ({ icon, label, onPress }: any) => (
    <TouchableOpacity style={styles.menuRow} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.menuIcon}><Ionicons name={icon} size={18} color={BRAND_GREEN} /></View>
      <Text style={styles.menuLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color="#A0B0A7" />
    </TouchableOpacity>
  );
  return (
    <Modal visible={visible} transparent onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Animated.View style={[styles.backdrop, { opacity: fade }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View style={[styles.drawer, { width: SIDEBAR_WIDTH, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16, transform: [{ translateX: tx }] }]}>
          <View style={styles.drawerHeader}>
            <View style={styles.drawerLogoRow}>
              <View style={styles.drawerLogo}><Ionicons name="leaf" size={18} color="#FFFFFF" /></View>
              <Text style={styles.drawerBrand}>AgroLink</Text>
            </View>
            <TouchableOpacity style={styles.drawerClose} onPress={onClose}><Ionicons name="close" size={20} color="#1A3326" /></TouchableOpacity>
          </View>
          {isGuest ? (
            <TouchableOpacity style={styles.guestCard} onPress={onSignIn}>
              <View style={styles.guestAvatar}><Ionicons name="person-outline" size={22} color="#FFFFFF" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.drawerGuestTitle}>Not signed in</Text>
                <Text style={styles.drawerGuestSub}>Tap to sign in</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          ) : (
            <View style={styles.userCard}>
              {user?.profilePhoto ? (
                <Image source={{ uri: user.profilePhoto }} style={styles.userAvatar} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <View style={styles.userAvatarFallback}><Text style={styles.userAvatarText}>{(user?.firstName?.[0] ?? '') + (user?.lastName?.[0] ?? '')}</Text></View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.userName} numberOfLines={1}>{user?.firstName} {user?.lastName ?? ''}</Text>
                <Text style={styles.userRole} numberOfLines={1}>{user?.role === 'farmer' ? 'Farmer' : 'Buyer'}{user?.district ? ` • ${user.district}` : ''}</Text>
              </View>
            </View>
          )}
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.menuSection}>BROWSE</Text>
            <Row icon="home-outline"        label="Home"          onPress={() => onNavigate('/home')} />
            <Row icon="play-circle-outline" label="Feeds"         onPress={() => onNavigate('/videofeeds')} />
            <Row icon="storefront-outline"  label="Market"        onPress={() => onNavigate('/market')} />
            <Row icon="stats-chart-outline" label="Market prices" onPress={() => onNavigate('/market-price')} />
            <Row icon="people-outline"      label="Farmers"       onPress={() => onNavigate('/farmers')} />
            <Text style={styles.menuSection}>YOUR ACCOUNT</Text>
            <Row icon="person-outline" label="Profile" onPress={() => onNavigate('/profile')} />
            <Row icon="chatbubble-ellipses-outline" label="Inquiries" onPress={() => onNavigate('/inquiries')} />
            <Row icon="add-circle-outline" label={user?.role === 'farmer' ? 'Post a product' : 'Become a seller'} onPress={() => onNavigate('/post')} />
            <Row icon="notifications-outline" label="Notifications" onPress={() => onNavigate('/notifications')} />
            <Text style={styles.menuSection}>SUPPORT</Text>
            <Row icon="help-circle-outline"      label="Help & support" onPress={() => onNavigate('/profile/support')} />
            <Row icon="shield-checkmark-outline" label="Verification"   onPress={() => onNavigate('/profile/verify')} />
          </ScrollView>
          <Text style={styles.drawerFooter}>Local Agriculture • Better Connections</Text>
        </Animated.View>
      </View>
    </Modal>
  );
}

/* ---------- quick actions + section header ---------- */
function QuickAction({ icon, title, color, onPress }: any) {
  return (
    <TouchableOpacity style={styles.quickItem} activeOpacity={0.7} onPress={onPress}>
      <View style={[styles.quickIcon, { backgroundColor: color + '14' }]}>
        <Ionicons name={icon} size={24} color={color} />
      </View>
      <Text style={styles.quickText}>{title}</Text>
    </TouchableOpacity>
  );
}
function SectionHeader({ title, action, onPress }: any) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? (<TouchableOpacity onPress={onPress}><Text style={styles.sectionAction}>{action} →</Text></TouchableOpacity>) : null}
    </View>
  );
}

/* =========================================================
   LATEST LISTING BANNER — FULL-BLEED
========================================================= */
const LatestBanner = memo(function LatestBanner({ listing, onExplore, onOpenFarmer }: any) {
  const image = listing.thumbnail;
  const farmerName = listing.farmer_farm_name || listing.farmer_business_name ||
    `${listing.farmer_first_name} ${listing.farmer_last_name ?? ''}`.trim();
  const verified = Boolean(Number(listing.farmer_is_verified));
  return (
    <View style={styles.latestBanner}>
      {image ? (
        <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={200} recyclingKey={listing.id} />
      ) : (<View style={[StyleSheet.absoluteFill, styles.latestBannerFallback]} />)}
      <View style={styles.latestBannerScrim} />
      <View style={styles.latestBannerBody}>
        <View style={styles.latestBannerPill}>
          <View style={styles.latestBannerDot} />
          <Text style={styles.latestBannerPillText}>LATEST LISTING</Text>
        </View>
        <Text style={styles.latestBannerTitle} numberOfLines={2}>{listing.title}</Text>
        <View style={styles.latestBannerMetaRow}>
          <Text style={styles.latestBannerPrice}>
            {formatUGX(listing.price, listing.currency)}
            {listing.price_unit ? ` / ${listing.price_unit}` : ''}
          </Text>
          <Text style={styles.latestBannerSep}>•</Text>
          <Text style={styles.latestBannerPlace} numberOfLines={1}>
            {placeLabel({ district: listing.district, region: listing.region, country: listing.country })}
          </Text>
        </View>
        <Text style={styles.latestBannerMessage} numberOfLines={3}>
          Farmers: post your harvest and reach buyers near you. Buyers: order fresh produce straight from the farm.
        </Text>
        <View style={styles.latestBannerFooter}>
          <TouchableOpacity style={styles.latestBannerFarmer} activeOpacity={0.85} onPress={onOpenFarmer}>
            {listing.farmer_profile_photo ? (
              <Image source={{ uri: listing.farmer_profile_photo }} style={styles.latestBannerAvatar} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.latestBannerAvatar, styles.farmerAvatarFallback]}>
                <Text style={styles.farmerAvatarInitials}>{(listing.farmer_first_name?.[0] ?? '') + (listing.farmer_last_name?.[0] ?? '')}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <View style={styles.farmerNameRow}>
                <Text style={styles.latestBannerFarmerName} numberOfLines={1}>{farmerName}</Text>
                {verified ? <Ionicons name="shield-checkmark" size={12} color="#8FE3B4" /> : null}
              </View>
              <Text style={styles.latestBannerFarmerSub} numberOfLines={1}>
                {verified ? 'Verified farmer' : 'Farmer'} • {placeLabel({ district: listing.farmer_district, region: listing.farmer_region })}
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={styles.latestBannerBtn} onPress={onExplore} activeOpacity={0.9}>
            <Text style={styles.latestBannerBtnText}>Explore</Text>
            <Ionicons name="arrow-forward" size={14} color={BRAND_GREEN} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

/* =========================================================
   INLINE VIDEO CARD
========================================================= */
const InlineVideoCard = memo(function InlineVideoCard({ video, isActive, onOpen }: any) {
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(isActive ? video.videoUrl : null, (p) => { p.loop = true; p.muted = true; });
  useEffect(() => {
    if (isActive) { setReady(false); player.play(); } else { player.pause(); }
  }, [isActive, player]);
  const name = videoAuthorName(video);
  const initials = videoAuthorInitials(video);
  const thumb = resolveImageUrl(video.thumbnailUrl);
  const authorPic = resolveImageUrl(video.author.profilePhoto);
  return (
    <View style={styles.videoCard}>
      <Pressable style={styles.videoHero} onPress={onOpen}>
        {thumb ? (
          <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} recyclingKey={video.id} />
        ) : (<View style={[StyleSheet.absoluteFill, styles.videoHeroFallback]} />)}
        {isActive ? (
          <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} onFirstFrameRender={() => setReady(true)} />
        ) : null}
        <View style={styles.videoTopRow} pointerEvents="none">
          <View style={styles.videoLivePill}>
            <View style={styles.videoLiveDot} />
            <Text style={styles.videoLiveText}>FROM THE FARMS</Text>
          </View>
          <View style={styles.videoWatchPill}>
            <View style={styles.videoWatchIcon}><Ionicons name="play" size={9} color={BRAND_GREEN} /></View>
            <Text style={styles.videoWatchText}>Tap to watch full</Text>
          </View>
        </View>
        <View style={styles.videoBottomOverlay} pointerEvents="none">
          <View style={styles.videoAuthorRow}>
            {authorPic ? (
              <Image source={{ uri: authorPic }} style={styles.videoAvatar} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.videoAvatar, styles.videoAvatarFallback]}><Text style={styles.videoAvatarText}>{initials}</Text></View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.videoAuthorName} numberOfLines={1}>{name}</Text>
              <Text style={styles.videoAuthorMeta} numberOfLines={1}>
                {video.author.role === 'farmer' ? 'Farmer' : 'Buyer'}
                {video.district ? ` • ${video.district}` : ''}
                {' • '}{timeAgo(video.createdAt)}
              </Text>
            </View>
          </View>
          <View style={styles.videoStatsRow}>
            <View style={styles.videoStat}><Ionicons name="eye-outline" size={11} color="#FFFFFF" /><Text style={styles.videoStatText}>{compact(video.viewsCount)}</Text></View>
            <View style={styles.videoStat}><Ionicons name="heart-outline" size={11} color="#FFFFFF" /><Text style={styles.videoStatText}>{compact(video.likesCount)}</Text></View>
            <View style={styles.videoStat}><Ionicons name="chatbubble-outline" size={11} color="#FFFFFF" /><Text style={styles.videoStatText}>{compact(video.commentsCount)}</Text></View>
          </View>
        </View>
      </Pressable>
      <View style={styles.feedBody}>
        <View style={styles.feedTopRow}>
          <View style={styles.categoryChip}>
            <Ionicons name="play-circle-outline" size={11} color={BRAND_GREEN} />
            <Text style={styles.categoryChipText}>Farm clip</Text>
          </View>
          <Text style={styles.timeText}>{timeAgo(video.createdAt)}</Text>
        </View>
        <Text style={styles.feedTitle} numberOfLines={2}>
          {video.caption?.trim() || `${video.author.firstName} shared a moment from the farm`}
        </Text>
        <View style={styles.farmerRow}>
          {authorPic ? (
            <Image source={{ uri: authorPic }} style={styles.farmerAvatar} contentFit="cover" cachePolicy="memory-disk" />
          ) : (
            <View style={[styles.farmerAvatar, styles.farmerAvatarFallback]}><Text style={styles.farmerAvatarInitials}>{initials}</Text></View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.farmerNameSmall} numberOfLines={1}>{name}</Text>
            <Text style={styles.farmerSubSmall} numberOfLines={1}>{video.district ?? 'Uganda'}</Text>
          </View>
          <TouchableOpacity style={styles.viewButton} onPress={onOpen} activeOpacity={0.85}>
            <Text style={styles.viewButtonText}>Watch</Text>
            <Ionicons name="arrow-forward" size={13} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

/* =========================================================
   FEED CARD
========================================================= */
const FeedCard = memo(function FeedCard({ item, user, onOpen, onOpenFarmer }: any) {
  const image = item.thumbnail;
  const farmerName = item.farmer_farm_name || item.farmer_business_name ||
    `${item.farmer_first_name} ${item.farmer_last_name ?? ''}`.trim();
  const verified = Boolean(Number(item.farmer_is_verified));
  const distance = distanceLabel(
    user ? { latitude: user.latitude != null ? Number(user.latitude) : null, longitude: user.longitude != null ? Number(user.longitude) : null } : null,
    { latitude: item.latitude != null ? Number(item.latitude) : null, longitude: item.longitude != null ? Number(item.longitude) : null },
  );
  return (
    <TouchableOpacity style={styles.feedCard} activeOpacity={0.95} onPress={onOpen}>
      <View style={styles.feedImageWrap}>
        {image ? (
          <Image source={{ uri: image }} style={styles.feedImage} contentFit="cover" cachePolicy="memory-disk" transition={200} recyclingKey={item.id} />
        ) : (
          <View style={[styles.feedImage, styles.imageFallback]}>
            <Ionicons name="image-outline" size={44} color="#CFD9D3" />
            <Text style={styles.imageFallbackText}>No image</Text>
          </View>
        )}
        <View style={styles.availabilityPill}>
          <View style={styles.availabilityDot} />
          <Text style={styles.availabilityText}>
            {item.availability === 'available' ? 'IN STOCK' : item.availability === 'limited' ? 'LIMITED' : String(item.availability).replace('_', ' ').toUpperCase()}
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
        {item.description ? (<Text style={styles.feedDescription} numberOfLines={2}>{item.description}</Text>) : null}
        <View style={styles.feedPriceRow}>
          <Text style={styles.feedPrice}>{formatUGX(item.price, item.currency)}</Text>
          {item.price_unit ? <Text style={styles.feedPriceUnit}> / {item.price_unit}</Text> : null}
        </View>
        <View style={styles.feedMetaRow}>
          <View style={styles.metaItem}><Ionicons name="layers-outline" size={13} color="#7A8A81" /><Text style={styles.metaText} numberOfLines={1}>{item.quantity ? `${item.quantity} ${item.quantity_unit ?? ''}` : 'Available'}</Text></View>
          <View style={styles.metaItem}><Ionicons name="location-outline" size={13} color="#7A8A81" /><Text style={styles.metaText} numberOfLines={1}>{placeLabel({ district: item.district, region: item.region, country: item.country })}</Text></View>
          {distance ? (
            <View style={styles.metaItem}><Ionicons name="navigate-outline" size={13} color={BRAND_GREEN} /><Text style={[styles.metaText, { color: BRAND_GREEN }]}>{distance}</Text></View>
          ) : null}
        </View>
        <View style={styles.farmerRow}>
          {item.farmer_profile_photo ? (
            <Image source={{ uri: item.farmer_profile_photo }} style={styles.farmerAvatar} contentFit="cover" cachePolicy="memory-disk" transition={150} />
          ) : (
            <View style={[styles.farmerAvatar, styles.farmerAvatarFallback]}>
              <Text style={styles.farmerAvatarInitials}>{(item.farmer_first_name?.[0] ?? '') + (item.farmer_last_name?.[0] ?? '')}</Text>
            </View>
          )}
          <TouchableOpacity style={{ flex: 1 }} onPress={onOpenFarmer} activeOpacity={0.85}>
            <View style={styles.farmerNameRow}>
              <Text style={styles.farmerNameSmall} numberOfLines={1}>{farmerName}</Text>
              {verified ? <Ionicons name="shield-checkmark" size={13} color={BRAND_GREEN} /> : null}
            </View>
            <Text style={styles.farmerSubSmall} numberOfLines={1}>{placeLabel({ district: item.farmer_district, region: item.farmer_region })}</Text>
          </TouchableOpacity>
          <View style={styles.viewButton}>
            <Text style={styles.viewButtonText}>View</Text>
            <Ionicons name="arrow-forward" size={13} color="#FFFFFF" />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
});

/* =========================================================
   GARDEN CARD — small horizontal-scroll card
========================================================= */
const GardenCard = memo(function GardenCard({ farmer, latest, onExplore, onOpenFarmer }: any) {
  const displayName = farmer.farm_name || farmer.business_name ||
    `${farmer.first_name} ${farmer.last_name ?? ''}`.trim();
  const verified = Boolean(Number(farmer.is_verified));
  const photo    = resolveImageUrl(farmer.profile_photo);
  const cover    = latest?.thumbnail ?? photo;
  const initials = ((farmer.first_name?.[0] ?? '') + (farmer.last_name?.[0] ?? '')).toUpperCase() || 'AG';
  return (
    <View style={styles.gardenCard}>
      <TouchableOpacity style={styles.gardenCover} activeOpacity={0.92} onPress={onOpenFarmer}>
        {cover ? (
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} recyclingKey={`g-${farmer.id}`} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.gardenFallback]}>
            <Ionicons name="leaf-outline" size={44} color="rgba(255,255,255,0.45)" />
          </View>
        )}
        <View style={styles.gardenScrim} />
        {verified ? (
          <View style={styles.gardenVerifiedPill}>
            <Ionicons name="shield-checkmark" size={10} color={BRAND_GREEN} />
            <Text style={styles.gardenVerifiedText}>VERIFIED</Text>
          </View>
        ) : null}
        <View style={styles.gardenCoverBottom}>
          {photo ? (
            <Image source={{ uri: photo }} style={styles.gardenAvatar} contentFit="cover" cachePolicy="memory-disk" transition={150} />
          ) : (
            <View style={[styles.gardenAvatar, styles.farmerAvatarFallback]}>
              <Text style={styles.farmerAvatarInitials}>{initials}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={styles.farmerNameRow}>
              <Text style={styles.gardenName} numberOfLines={1}>{displayName}</Text>
              {verified ? <Ionicons name="shield-checkmark" size={13} color="#8FE3B4" /> : null}
            </View>
            <Text style={styles.gardenMeta} numberOfLines={1}>
              {placeLabel({ district: farmer.district, region: farmer.region, country: farmer.country })}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
      <View style={styles.gardenBody}>
        <View style={styles.gardenBodyTop}>
          <View style={styles.categoryChip}>
            <Ionicons name="leaf-outline" size={11} color={BRAND_GREEN} />
            <Text style={styles.categoryChipText}>{latest?.product_category ?? 'Produce'}</Text>
          </View>
          <Text style={styles.timeText}>{timeAgo(latest?.published_at ?? null)}</Text>
        </View>
        <Text style={styles.gardenBodyTitle} numberOfLines={2}>
          {latest?.title ?? `${displayName} has fresh produce available`}
        </Text>
        <View style={styles.gardenBodyBottom}>
          {latest ? (
            <View style={styles.feedPriceRow}>
              <Text style={styles.feedPrice}>{formatUGX(latest.price, latest.currency)}</Text>
              {latest.price_unit ? <Text style={styles.feedPriceUnit}> / {latest.price_unit}</Text> : null}
            </View>
          ) : <View />}
          <TouchableOpacity style={styles.gardenExploreBtn} onPress={onExplore} activeOpacity={0.9}>
            <Text style={styles.gardenExploreText}>Explore</Text>
            <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

/* =========================================================
   MARKET PRICE SLIDE — one FULL-WIDTH card per page
========================================================= */
const MarketPriceSlide = memo(function MarketPriceSlide({ item }: { item: HomePrice }) {
  const t = priceTrendMeta(item.trend);
  const unit = item.default_unit ?? 'unit';
  return (
    <View style={styles.priceSlide}>
      {/* Top row: product + trend chip */}
      <View style={styles.priceSlideTop}>
        <View style={styles.priceSlideIcon}>
          <Ionicons name="leaf-outline" size={20} color={BRAND_GREEN} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.priceSlideProduct} numberOfLines={1}>{item.product_name}</Text>
          <Text style={styles.priceSlideUnit} numberOfLines={1}>
            per {unit} • {item.listing_count} {item.listing_count === 1 ? 'listing' : 'listings'}
          </Text>
        </View>
        <View style={[styles.priceSlideTrendChip, { backgroundColor: t.soft }]}>
          <Ionicons name={t.icon} size={12} color={t.color} />
          <Text style={[styles.priceSlideTrendText, { color: t.color }]}>{t.label}</Text>
        </View>
      </View>

      {/* Big amount — coloured by trend */}
      <Text style={[styles.priceSlideAmount, { color: t.color }]} numberOfLines={1}>
        {formatUGX(item.average_price)}
      </Text>

      {/* Range hint */}
      <View style={styles.priceSlideRangeRow}>
        <View style={styles.priceSlideRangeItem}>
          <Text style={styles.priceSlideRangeLabel}>MIN</Text>
          <Text style={styles.priceSlideRangeValue}>{formatUGX(item.min_price)}</Text>
        </View>
        <View style={styles.priceSlideRangeDivider} />
        <View style={styles.priceSlideRangeItem}>
          <Text style={styles.priceSlideRangeLabel}>MAX</Text>
          <Text style={styles.priceSlideRangeValue}>{formatUGX(item.max_price)}</Text>
        </View>
      </View>
    </View>
  );
});

/* =========================================================
   MAIN
========================================================= */
export default function HomeScreen() {
  const { user } = useAuth();
  const insets  = useSafeAreaInsets();
  const isGuest = !user;

  const [loading,     setLoading]     = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing,  setRefreshing]  = useState(false);
  const [error,       setError]       = useState('');

  const [farmers,    setFarmers]    = useState<HomeFarmer[]>([]);
  const [prices,     setPrices]     = useState<HomePrice[]>([]);
  const [categories, setCategories] = useState<HomeCategory[]>([]);
  const [featured,   setFeatured]   = useState<HomeListing | null>(null);
  const [listings,   setListings]   = useState<HomeListing[]>([]);
  const [videoFeeds, setVideoFeeds] = useState<HomeVideoFeed[]>([]);

  const [page,    setPage]    = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [seed,    setSeed]    = useState<number>(0);

  const [activeVideoKey, setActiveVideoKey] = useState<string | null>(null);
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [promptVisible,  setPromptVisible]  = useState(false);
  const [promptTitle,    setPromptTitle]    = useState('Join AgroLink');
  const [promptMessage,  setPromptMessage]  = useState('Create a free account to unlock these features.');

  /* ---------- unread notification badge ---------- */
  const [unreadCount, setUnreadCount] = useState<number>(0);

  /* ---------- market price carousel ---------- */
  const priceScrollRef = useRef<ScrollView>(null);
  const [priceIndex, setPriceIndex] = useState(0);

  const loadUnreadCount = useCallback(async () => {
    if (!user?.id) { setUnreadCount(0); return; }
    try {
      const { items } = await fetchNotifications(user.id, { limit: 100 });
      const unread = items.reduce((acc, n) => acc + (n.is_read ? 0 : 1), 0);
      setUnreadCount(unread);
    } catch {
      /* silent — badge just keeps its last value */
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadUnreadCount();
      return () => {};
    }, [loadUnreadCount]),
  );

  useEffect(() => { setUnreadCount(0); loadUnreadCount(); }, [user?.id, loadUnreadCount]);

  const fetchHomePage = useCallback(async (pageNum: number, s: number) => {
    const params = new URLSearchParams({
      page: String(pageNum), per_page: String(PAGE_SIZE),
      meta: pageNum === 1 ? '1' : '0', seed: String(s),
    });
    const res = await fetch(`${HOME_API}?${params}`, { headers: { Accept: 'application/json' } });
    return JSON.parse(await res.text());
  }, []);

  const fetchVideoFeeds = useCallback(async (): Promise<HomeVideoFeed[]> => {
    try {
      const params = new URLSearchParams({ action: 'feed', limit: String(VIDEOS_PER_FEED), page: '1' });
      if (user?.id) params.set('viewer_id', user.id);
      const res = await fetch(`${VIDEOS_API}?${params}`, { headers: { Accept: 'application/json' } });
      const json = JSON.parse(await res.text());
      return json?.success && Array.isArray(json.posts) ? json.posts : [];
    } catch { return []; }
  }, [user]);

  const loadHome = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const newSeed = Math.floor(Math.random() * 2_000_000_000) + 1;
      setSeed(newSeed);
      const [json, videos] = await Promise.all([
        fetchHomePage(1, newSeed).catch(() => null),
        fetchVideoFeeds(),
      ]);
      setVideoFeeds(videos);
      if (!json?.success) {
        setError(json?.message ?? 'Could not load home data.');
        return;
      }
      setFeatured(json.featured ? normalizeListing(json.featured) : null);
      setFarmers(json.farmers ?? []);
      setPrices(json.prices ?? []);
      setCategories((json.categories ?? []).map((c: any) => ({
        name: c.name,
        image: resolveImageUrl(c.image),
      })));
      setListings((json.listings ?? []).map(normalizeListing));
      setPage(1);
      setHasMore(!!json.has_more);
      setError('');
    } catch (e: any) {
      setError(e?.message ?? 'Network error. Pull to retry.');
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  }, [fetchHomePage, fetchVideoFeeds]);

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const json = await fetchHomePage(next, seed);
      if (json?.success) {
        setListings(prev => [...prev, ...(json.listings ?? []).map(normalizeListing)]);
        setPage(next);
        setHasMore(!!json.has_more);
      }
    } catch {}
    finally { setLoadingMore(false); }
  }, [page, seed, hasMore, loading, loadingMore, fetchHomePage]);

  useEffect(() => { loadHome(); }, [loadHome]);
  const onRefresh = () => {
    setRefreshing(true);
    loadUnreadCount();
    loadHome(true);
  };

  const farmerLatestListing = useMemo(() => {
    const map = new Map<string, HomeListing>();
    const all: HomeListing[] = featured ? [featured, ...listings] : listings;
    for (const l of all) {
      if (!l.farmer_id) continue;
      if (!map.has(l.farmer_id)) map.set(l.farmer_id, l);
    }
    return map;
  }, [featured, listings]);

  const verifiedFarmers = useMemo(() => farmers.filter(f => Boolean(Number(f.is_verified))), [farmers]);
  const farmerStrip      = verifiedFarmers.length > 0 ? verifiedFarmers : farmers;
  const farmerStripTitle = verifiedFarmers.length > 0 ? 'Verified Farmers' : 'Farmers Near You';

  const feedRows: FeedRow[] = useMemo(() => {
    const rows: FeedRow[] = [];
    const vq = [...videoFeeds];
    let sinceVid = 0;
    for (const l of listings) {
      rows.push({ key: `l-${l.id}`, kind: 'listing', listing: l });
      sinceVid++;
      if (sinceVid >= LISTINGS_PER_VIDEO && vq.length) {
        const v = vq.shift()!;
        rows.push({ key: `v-${v.id}`, kind: 'video', video: v });
        sinceVid = 0;
      }
    }
    while (vq.length) {
      const v = vq.shift()!;
      rows.push({ key: `v-${v.id}`, kind: 'video', video: v });
    }
    return rows;
  }, [listings, videoFeeds]);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    let next: string | null = null;
    for (const v of viewableItems) {
      const item = v.item as FeedRow;
      if (item.kind === 'video') { next = item.key; break; }
    }
    setActiveVideoKey(prev => prev === next ? prev : next);
  }).current;

  const requireAuth = (title: string, message: string, action: () => void) => {
    if (isGuest) { setPromptTitle(title); setPromptMessage(message); setPromptVisible(true); }
    else action();
  };
  const openPost      = () => requireAuth('Post Your Product', 'Sign in or create an account to post your products and reach buyers near you.', () => router.push('/post'));
  const openInquiries = () => requireAuth('Your Inquiries', 'Sign in to view and send inquiries to farmers and buyers.', () => router.push('/inquiries'));
  const openProfile   = () => requireAuth('Your Profile', 'Sign in to manage your listings, verification and account settings.', () => router.push('/profile'));
  const openNotifications = () => requireAuth('Notifications', 'Sign in to view your notifications.', () => router.push('/notifications'));

  const openSearch       = () => router.push('/search' as any);
  const openMarket       = () => router.push('/market');
  const openMarketPrice  = () => router.push('/market-price');
  const openListing      = (id: string) => router.push(`/listing/${id}` as any);
  const openFarmers      = () => router.push('/farmers');
  const openFarmerDetail = (id: string) => router.push({ pathname: '/farmer/[id]', params: { id: String(id) } } as any);
  const openVideoFeeds   = () => router.push('/videofeeds');
  const openCategory     = (name: string) => router.push({ pathname: '/category', params: { name } } as any);
  const openAllCategories = () => router.push('/category' as any);

  const navigateFromSidebar = (path: string) => {
    setSidebarVisible(false);
    if (path === '/post')          { setTimeout(() => openPost(), 180);          return; }
    if (path === '/inquiries')     { setTimeout(() => openInquiries(), 180);     return; }
    if (path === '/profile')       { setTimeout(() => openProfile(), 180);       return; }
    if (path === '/notifications') { setTimeout(() => openNotifications(), 180); return; }
    setTimeout(() => router.push(path as any), 180);
  };
  const handleSignIn  = () => { setSidebarVisible(false); setTimeout(() => router.push('/login'), 180); };

  const homePrices    = prices.slice(0, HOME_PRICE_LIMIT);
  const hasMorePrices = prices.length > HOME_PRICE_LIMIT;
  const homeCategories = categories.slice(0, HOME_CATEGORY_LIMIT);
  const showMoreCategories = categories.length > HOME_CATEGORY_LIMIT;

  /* ---------------------------------------------------------
     Market price carousel — reset on refresh + auto-advance
  --------------------------------------------------------- */
  useEffect(() => {
    // Whenever the price list refreshes, snap back to the first slide.
    setPriceIndex(0);
    priceScrollRef.current?.scrollTo({ x: 0, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prices]);

  useEffect(() => {
    const total = Math.min(prices.length, HOME_PRICE_LIMIT);
    if (total <= 1) return;
    const t = setInterval(() => {
      setPriceIndex(prev => {
        const next = (prev + 1) % total;
        priceScrollRef.current?.scrollTo({ x: next * width, animated: true });
        return next;
      });
    }, PRICE_AUTOPLAY_MS);
    return () => clearInterval(t);
  }, [prices.length]);

  const renderRow = ({ item }: { item: FeedRow }) => {
    if (item.kind === 'video') {
      return (
        <View style={styles.fullWidthCard}>
          <InlineVideoCard video={item.video} isActive={item.key === activeVideoKey} onOpen={openVideoFeeds} />
        </View>
      );
    }
    return (
      <View style={styles.fullWidthCard}>
        <FeedCard item={item.listing} user={user}
          onOpen={() => openListing(item.listing.id)}
          onOpenFarmer={() => openFarmerDetail(item.listing.farmer_id)} />
      </View>
    );
  };

  const Header = (
    <View>
      {isGuest ? (
        <TouchableOpacity style={styles.guestBanner} activeOpacity={0.9} onPress={() => setPromptVisible(true)}>
          <View style={styles.guestIcon}><Ionicons name="sparkles-outline" size={20} color={BRAND_GREEN} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerGuestTitle}>Browsing as guest</Text>
            <Text style={styles.bannerGuestText}>Sign in to post products, send inquiries and save favorites.</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={BRAND_GREEN} />
        </TouchableOpacity>
      ) : (
        <View style={styles.greeting}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greetingText}>Hello, {user?.firstName}</Text>
            <Text style={styles.greetingSub}>
              {user?.role === 'farmer' ? 'Manage your listings and inquiries' : 'Find fresh produce from nearby farmers'}
            </Text>
          </View>
          <View style={styles.roleChip}>
            <Ionicons name={user?.role === 'farmer' ? 'leaf' : 'cart-outline'} size={12} color={BRAND_GREEN} />
            <Text style={styles.roleChipText}>{user?.role === 'farmer' ? 'Farmer' : 'Buyer'}</Text>
          </View>
        </View>
      )}

      <TouchableOpacity style={styles.search} activeOpacity={0.9} onPress={openSearch}>
        <Ionicons name="search-outline" size={20} color="#8C9A93" />
        <Text style={styles.searchPlaceholder}>Search crops, markets...</Text>
        <View style={styles.filter}>
          <Ionicons name="options-outline" size={20} color="#FFFFFF" />
        </View>
      </TouchableOpacity>

      {featured ? (
        <LatestBanner
          listing={featured}
          onExplore={() => openListing(featured.id)}
          onOpenFarmer={() => openFarmerDetail(featured.farmer_id)}
        />
      ) : null}

      {!loading && homeCategories.length > 0 ? (
        <>
          <View style={styles.catHeader}>
            <Text style={styles.catHeaderTitle}>Agro Category</Text>
            <TouchableOpacity onPress={openAllCategories} hitSlop={8}>
              <Text style={styles.catHeaderAction}>See all →</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.catStripWrap}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catStripContent}>
              {homeCategories.map((c) => (
                <TouchableOpacity
                  key={c.name}
                  style={styles.catChip}
                  activeOpacity={0.85}
                  onPress={() => openCategory(c.name)}
                >
                  <View style={styles.catChipImageWrap}>
                    {c.image ? (
                      <Image
                        source={{ uri: c.image }}
                        style={styles.catChipImage}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={150}
                        recyclingKey={`c-${c.name}`}
                      />
                    ) : (
                      <View style={[styles.catChipImage, styles.catChipFallback]}>
                        <Ionicons name="leaf-outline" size={22} color="rgba(15,122,72,0.7)" />
                      </View>
                    )}
                  </View>
                  <Text style={styles.catChipName} numberOfLines={1}>{c.name}</Text>
                </TouchableOpacity>
              ))}
              {showMoreCategories ? (
                <TouchableOpacity
                  style={styles.catChip}
                  activeOpacity={0.85}
                  onPress={openAllCategories}
                >
                  <View style={[styles.catChipImageWrap, styles.catChipImageWrapMore]}>
                    <Ionicons name="ellipsis-horizontal" size={22} color={BRAND_GREEN} />
                  </View>
                  <Text style={styles.catChipName} numberOfLines={1}>More</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          </View>
        </>
      ) : null}

      <View style={styles.quickActions}>
        <QuickAction icon="cart-outline"        title="Buy"     color={BRAND_GREEN} onPress={openMarket} />
        <QuickAction icon="pricetag-outline"    title="Sell"    color="#D78A22"    onPress={openPost} />
        <QuickAction icon="play-circle-outline" title="Feeds"   color="#2E6DB4"    onPress={openVideoFeeds} />
        <QuickAction icon="people-outline"      title="Farmers" color="#7B4FB5"    onPress={openFarmers} />
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={16} color="#D45454" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadHome()} disabled={loading} hitSlop={8}>
            <Text style={styles.retryText}>{loading ? 'Retrying…' : 'Retry'}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? <HomeSkeleton /> : null}

      {!loading && farmerStrip.length > 0 ? (
        <>
          <SectionHeader title={farmerStripTitle} action="See all" onPress={openFarmers} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.gardenStripContent}
          >
            {farmerStrip.map((f) => {
              const latest = farmerLatestListing.get(f.id);
              return (
                <GardenCard
                  key={f.id}
                  farmer={f}
                  latest={latest}
                  onExplore={() => latest ? openListing(latest.id) : openFarmerDetail(f.id)}
                  onOpenFarmer={() => openFarmerDetail(f.id)}
                />
              );
            })}
          </ScrollView>
        </>
      ) : null}

      <TouchableOpacity style={styles.postBanner} activeOpacity={0.85} onPress={openPost}>
        <View style={styles.postIcon}><Ionicons name="add" size={28} color={BRAND_GREEN} /></View>
        <View style={styles.postContent}>
          <Text style={styles.postTitle}>{isGuest ? 'Sell on AgroLink' : 'Post Your Product'}</Text>
          <Text style={styles.postDescription}>
            {isGuest ? 'Create an account to start selling' : 'Reach buyers and farmers near you'}
          </Text>
        </View>
        <View style={styles.postArrow}><Ionicons name="arrow-forward" size={18} color="#FFFFFF" /></View>
      </TouchableOpacity>

      {/* =========================================================
          TODAY'S MARKET PRICES — animated FULL-WIDTH carousel
         ========================================================= */}
      {!loading && prices.length > 0 ? (
        <>
          <SectionHeader title="Today's Market Prices" action="View all" onPress={openMarketPrice} />

          <ScrollView
            ref={priceScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={width}
            decelerationRate="fast"
            disableIntervalMomentum
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / width);
              const total = Math.min(prices.length, HOME_PRICE_LIMIT);
              setPriceIndex(Math.max(0, Math.min(idx, total - 1)));
            }}
          >
            {homePrices.map((p) => (
              <View key={p.product_id} style={styles.priceSlideWrap}>
                <MarketPriceSlide item={p} />
              </View>
            ))}
          </ScrollView>

          {/* Pagination dots */}
          {homePrices.length > 1 ? (
            <View style={styles.priceDots}>
              {homePrices.map((_, i) => (
                <View
                  key={`dot-${i}`}
                  style={[
                    styles.priceDot,
                    i === priceIndex && styles.priceDotActive,
                  ]}
                />
              ))}
            </View>
          ) : null}

          {hasMorePrices ? (
            <TouchableOpacity style={styles.viewAllPricesBtn} activeOpacity={0.85} onPress={openMarketPrice}>
              <Text style={styles.viewAllPricesText}>View all {prices.length} market prices</Text>
              <Ionicons name="arrow-forward" size={14} color={BRAND_GREEN} />
            </TouchableOpacity>
          ) : null}
        </>
      ) : null}

      {!loading && listings.length > 0 ? <SectionHeader title="Fresh Listings & Farm Moments" /> : null}
    </View>
  );

  const Footer = loadingMore ? (
    <View style={styles.footerLoading}>
      <ActivityIndicator color={BRAND_GREEN} />
      <Text style={styles.footerLoadingText}>Loading more…</Text>
    </View>
  ) : !hasMore && feedRows.length > 0 && !loading ? (
    <Text style={styles.footerEnd}>You've reached the end</Text>
  ) : null;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />

      <View style={[styles.headerBar, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity style={styles.headerIconBtn} onPress={() => setSidebarVisible(true)} activeOpacity={0.85}>
          <Ionicons name="menu-outline" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.headerBrandRow}>
            <View style={styles.headerLogo}><Ionicons name="leaf" size={16} color={BRAND_GREEN} /></View>
            <Text style={styles.headerBrand}>AgroLink</Text>
          </View>

          {user?.district ? (
            <View style={styles.headerLocationRow}>
              <Ionicons name="location" size={11} color="rgba(255,255,255,0.85)" />
              <Text style={styles.headerLocation} numberOfLines={1}>
                {user.district}
                {user?.country ? `, ${user.country}` : ''}
              </Text>
              <Ionicons name="chevron-down" size={10} color="rgba(255,255,255,0.85)" />
            </View>
          ) : null}
        </View>

        <TouchableOpacity style={styles.headerIconBtn} onPress={openNotifications} activeOpacity={0.85}>
          <Ionicons name="notifications-outline" size={22} color="#FFFFFF" />
          {unreadCount > 0 ? (
            <View style={styles.headerBadge}>
              <Text style={styles.headerBadgeText} numberOfLines={1}>
                {unreadCount > 99 ? '99+' : String(unreadCount)}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerIconBtn} activeOpacity={0.85} onPress={openVideoFeeds}>
          <Ionicons name="play-circle-outline" size={22} color="#FFFFFF" />
          <View style={styles.headerFeedsDot} />
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1 }}>
        <FlatList
          data={feedRows}
          keyExtractor={(item) => item.key}
          renderItem={renderRow}
          ListHeaderComponent={Header}
          ListFooterComponent={Footer}
          contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 16) + 96 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BRAND_GREEN} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.6}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          removeClippedSubviews
          initialNumToRender={4}
          maxToRenderPerBatch={3}
          windowSize={5}
          ListEmptyComponent={
            !loading && !error && feedRows.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="leaf-outline" size={42} color="#CFD9D3" />
                <Text style={styles.emptyTitle}>No data yet</Text>
                <Text style={styles.emptyText}>Be the first to post a product on AgroLink.</Text>
                <TouchableOpacity style={styles.emptyBtn} onPress={openPost}>
                  <Ionicons name="add" size={16} color="#FFFFFF" />
                  <Text style={styles.emptyBtnText}>Post a product</Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
        <TouchableOpacity
          style={[styles.fab, { bottom: Math.max(insets.bottom, 16) + 12 }]}
          onPress={openPost}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <SidebarMenu
        visible={sidebarVisible}
        onClose={() => setSidebarVisible(false)}
        isGuest={isGuest}
        user={user}
        onSignIn={handleSignIn}
        onNavigate={navigateFromSidebar}
      />

      <LoginPrompt visible={promptVisible} onClose={() => setPromptVisible(false)} title={promptTitle} message={promptMessage} />

      {/* One-shot verification nudge — self-gated inside the card.
          Shows exactly once per install for logged-in unverified farmers. */}
      <VerifyFarmerCard
        enabled={
          !!user &&
          (user as any).role === 'farmer' &&
          !Boolean(Number((user as any)?.is_verified ?? 0))
        }
        onVerify={() => router.push('/profile/verify' as any)}
        firstName={user?.firstName ?? null}
      />
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  headerBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 14, backgroundColor: BRAND_GREEN, gap: 10 },
  headerIconBtn: { width: 42, height: 42, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  headerCenter: { flex: 1, alignItems: 'flex-start', marginLeft: 2 },
  headerBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerLogo: { width: 26, height: 26, borderRadius: 8, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  headerBrand: { fontSize: 20, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
  headerLocationRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 },
  headerLocation: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600', maxWidth: 200 },
  headerFeedsDot: { position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF5A7A', borderWidth: 1.5, borderColor: BRAND_GREEN },

  headerBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: BADGE_RED,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: BRAND_GREEN,
  },
  headerBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
    lineHeight: 13,
    letterSpacing: -0.2,
  },

  scroll: { paddingTop: 16, paddingBottom: 40 },

  shimmerBase: { backgroundColor: '#EAF0EC', overflow: 'hidden' },
  shimmerHighlight: { ...StyleSheet.absoluteFillObject, width: 220, backgroundColor: 'rgba(255,255,255,0.6)' },

  guestBanner: { marginHorizontal: 20, marginTop: 4, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: '#EAF6EE', borderWidth: 1, borderColor: '#CFE7D6', borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  guestIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  bannerGuestTitle: { color: '#102A1C', fontSize: 14, fontWeight: '800' },
  bannerGuestText: { color: '#4B6156', fontSize: 12, marginTop: 2, lineHeight: 17 },

  greeting: { marginHorizontal: 20, marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 12 },
  greetingText: { color: '#1A3326', fontSize: 18, fontWeight: '800' },
  greetingSub: { color: '#7A8A81', fontSize: 12.5, marginTop: 2 },
  roleChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EAF6EE', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  roleChipText: { color: BRAND_GREEN, fontSize: 11, fontWeight: '800' },

  search: { height: 52, marginHorizontal: 20, marginTop: 16, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E8EFEB', flexDirection: 'row', alignItems: 'center', paddingLeft: 14 },
  searchPlaceholder: { flex: 1, fontSize: 14, color: '#A0B0A7', marginLeft: 8 },
  filter: { width: 40, height: 40, borderRadius: 12, backgroundColor: BRAND_GREEN, alignItems: 'center', justifyContent: 'center', marginRight: 4 },

  latestBanner: { marginTop: 16, backgroundColor: '#0C2A1B', minHeight: 300, justifyContent: 'flex-end', overflow: 'hidden' },
  latestBannerFallback: { backgroundColor: '#12452C' },
  latestBannerScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(6,30,18,0.55)' },
  latestBannerBody: { padding: 18, gap: 8 },
  latestBannerPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(224,77,77,0.95)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4 },
  latestBannerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  latestBannerPillText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  latestBannerTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', letterSpacing: -0.3, lineHeight: 28, textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 6 },
  latestBannerMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  latestBannerPrice: { color: '#B9F3D2', fontSize: 16, fontWeight: '800' },
  latestBannerSep: { color: 'rgba(255,255,255,0.7)', fontSize: 12 },
  latestBannerPlace: { color: 'rgba(255,255,255,0.9)', fontSize: 12.5, fontWeight: '600', flexShrink: 1 },
  latestBannerMessage: { color: 'rgba(255,255,255,0.92)', fontSize: 13, lineHeight: 18.5, fontWeight: '600' },
  latestBannerFooter: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  latestBannerFarmer: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  latestBannerAvatar: { width: 40, height: 40, borderRadius: 12, borderWidth: 1.5, borderColor: '#FFFFFF', backgroundColor: '#EAF0EC' },
  latestBannerFarmerName: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', flexShrink: 1 },
  latestBannerFarmerSub: { color: 'rgba(255,255,255,0.85)', fontSize: 10.5, fontWeight: '600', marginTop: 2 },
  latestBannerBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FFFFFF', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  latestBannerBtnText: { color: BRAND_GREEN, fontSize: 12.5, fontWeight: '800' },

  catHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, marginTop: 24, marginBottom: 10,
  },
  catHeaderTitle: { color: '#1A3326', fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  catHeaderAction: { color: BRAND_GREEN, fontSize: 12, fontWeight: '700' },
  catStripWrap: { marginTop: 0 },
  catStripContent: { paddingHorizontal: 20, gap: 12, paddingVertical: 4 },
  catChip: { width: CATEGORY_CHIP_SIZE, alignItems: 'center' },
  catChipImageWrap: {
    width: CATEGORY_IMAGE_SIZE, height: CATEGORY_IMAGE_SIZE,
    borderRadius: 18, overflow: 'hidden',
    borderWidth: 1, borderColor: '#DCEAE1', backgroundColor: '#EAF6EE',
  },
  catChipImageWrapMore: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFFFF', borderColor: '#CFE7D6',
  },
  catChipImage: { width: '100%', height: '100%' },
  catChipFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF6EE' },
  catChipName: { marginTop: 6, color: '#1A3326', fontSize: 11.5, fontWeight: '800', textAlign: 'center' },

  quickActions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 20 },
  quickItem: { alignItems: 'center', width: (width - 40) / 4 },
  quickIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  quickText: { marginTop: 6, color: '#2A4034', fontSize: 12, fontWeight: '600' },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 26, marginBottom: 14 },
  sectionTitle: { color: '#1A3326', fontSize: 18, fontWeight: '800' },
  sectionAction: { color: BRAND_GREEN, fontSize: 12, fontWeight: '700' },

  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, marginTop: 18, padding: 12, backgroundColor: '#FBEDED', borderWidth: 1, borderColor: '#F4D4D4', borderRadius: 12 },
  errorText: { flex: 1, color: '#D45454', fontSize: 12.5, fontWeight: '600' },
  retryText: { color: BRAND_GREEN, fontSize: 12, fontWeight: '800' },

  fullWidthCard: { marginBottom: 0, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E8EFEB' },
  feedCard: { width: '100%', backgroundColor: '#FFFFFF' },
  feedImageWrap: { width: '100%', height: FEED_IMAGE_HEIGHT, position: 'relative', backgroundColor: '#EAF0EC' },
  feedImage: { width: '100%', height: '100%' },
  imageFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF0EC', gap: 6 },
  imageFallbackText: { color: '#A0B0A7', fontSize: 12, fontWeight: '600' },
  availabilityPill: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.95)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4 },
  availabilityDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: BRAND_GREEN },
  availabilityText: { color: '#1A3326', fontSize: 11, fontWeight: '800' },

  feedBody: { padding: 16 },
  feedTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  categoryChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EAF6EE', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 4 },
  categoryChipText: { color: BRAND_GREEN, fontSize: 11, fontWeight: '800' },
  timeText: { color: '#A0B0A7', fontSize: 11, fontWeight: '600' },
  feedTitle: { color: '#1A3326', fontSize: 18, fontWeight: '800', letterSpacing: -0.2, lineHeight: 24 },
  feedDescription: { color: '#7A8A81', fontSize: 13, lineHeight: 19, marginTop: 6 },
  feedPriceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  feedPrice: { color: BRAND_GREEN, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  feedPriceUnit: { color: '#7A8A81', fontSize: 13, fontWeight: '700' },
  feedMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: '#7A8A81', fontSize: 12, fontWeight: '600', maxWidth: 160 },

  farmerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#F0F5F2' },
  farmerAvatar: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#EAF0EC' },
  farmerAvatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND_GREEN },
  farmerAvatarInitials: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  farmerNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  farmerNameSmall: { color: '#1A3326', fontSize: 13, fontWeight: '800', flexShrink: 1 },
  farmerSubSmall: { color: '#7A8A81', fontSize: 11, marginTop: 2 },
  viewButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: BRAND_GREEN, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 4 },
  viewButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  videoCard: { width: '100%', backgroundColor: '#FFFFFF' },
  videoHero: { width: '100%', height: VIDEO_CARD_HEIGHT, position: 'relative', backgroundColor: '#0A0A0A', overflow: 'hidden' },
  videoHeroFallback: { backgroundColor: '#0A0A0A' },
  videoTopRow: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  videoLivePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(224,77,77,0.95)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4 },
  videoLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  videoLiveText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  videoWatchPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', paddingLeft: 4, paddingRight: 12, paddingVertical: 4, borderRadius: 4, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  videoWatchIcon: { width: 20, height: 20, borderRadius: 4, backgroundColor: '#EAF6EE', alignItems: 'center', justifyContent: 'center' },
  videoWatchText: { color: BRAND_GREEN, fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  videoBottomOverlay: { position: 'absolute', left: 12, right: 12, bottom: 12, gap: 10 },
  videoAuthorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  videoAvatar: { width: 36, height: 36, borderRadius: 4, backgroundColor: BRAND_GREEN, borderWidth: 1.5, borderColor: '#FFFFFF' },
  videoAvatarFallback: { alignItems: 'center', justifyContent: 'center' },
  videoAvatarText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  videoAuthorName: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 },
  videoAuthorMeta: { color: 'rgba(255,255,255,0.9)', fontSize: 10.5, marginTop: 2, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 },
  videoStatsRow: { flexDirection: 'row', gap: 6 },
  videoStat: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  videoStatText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },

  gardenStripContent: { paddingHorizontal: 20, gap: 12, paddingVertical: 4 },
  gardenCard: { width: GARDEN_CARD_WIDTH, backgroundColor: '#FFFFFF', borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#E8EFEB' },
  gardenCover: { width: '100%', height: GARDEN_COVER_SIZE, position: 'relative', backgroundColor: '#0C2A1B', justifyContent: 'flex-end', overflow: 'hidden' },
  gardenFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#12452C' },
  gardenScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(6,30,18,0.35)' },
  gardenVerifiedPill: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.95)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  gardenVerifiedText: { color: BRAND_GREEN, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  gardenCoverBottom: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  gardenAvatar: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: '#EAF0EC' },
  gardenName: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', flexShrink: 1, textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4 },
  gardenMeta: { color: 'rgba(255,255,255,0.9)', fontSize: 11, fontWeight: '600', marginTop: 2, textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4 },
  gardenBody: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 8 },
  gardenBodyTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gardenBodyTitle: { color: '#1A3326', fontSize: 16, fontWeight: '800', letterSpacing: -0.2, lineHeight: 22 },
  gardenBodyBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 2 },
  gardenExploreBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: BRAND_GREEN, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 4 },
  gardenExploreText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },

  postBanner: { marginHorizontal: 20, marginTop: 22, minHeight: 80, borderRadius: 16, backgroundColor: '#E8F5EC', borderWidth: 1, borderColor: '#CFE7D6', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  postIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  postContent: { flex: 1, marginLeft: 12 },
  postTitle: { color: '#1A3326', fontSize: 15, fontWeight: '800' },
  postDescription: { color: '#7A8A81', fontSize: 11.5, marginTop: 2 },
  postArrow: { width: 36, height: 36, borderRadius: 12, backgroundColor: BRAND_GREEN, alignItems: 'center', justifyContent: 'center' },

  /* ---------- Market-price carousel (FULL-WIDTH) ---------- */
  priceSlideWrap: {
    width,
  },
  priceSlide: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E8EFEB',
    paddingHorizontal: 20,
    paddingVertical: 18,
    minHeight: 150,
  },
  priceSlideTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  priceSlideIcon: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
  },
  priceSlideProduct: {
    color: '#1A3326',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  priceSlideUnit: {
    color: '#8C9A93',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  priceSlideTrendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  priceSlideTrendText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  priceSlideAmount: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 12,
  },
  priceSlideRangeRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F0F5F2',
  },
  priceSlideRangeItem: { flex: 1 },
  priceSlideRangeDivider: {
    width: 1,
    backgroundColor: '#E8EFEB',
    marginHorizontal: 12,
  },
  priceSlideRangeLabel: {
    fontSize: 9.5,
    color: '#A0B0A7',
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  priceSlideRangeValue: {
    fontSize: 13,
    color: '#1A3326',
    fontWeight: '800',
    marginTop: 3,
    letterSpacing: -0.2,
  },
  priceDots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  priceDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#CFE7D6',
  },
  priceDotActive: {
    width: 22,
    backgroundColor: BRAND_GREEN,
  },

  viewAllPricesBtn: { marginHorizontal: 20, marginTop: 12, height: 46, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DCEAE1', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  viewAllPricesText: { color: BRAND_GREEN, fontSize: 13, fontWeight: '800' },

  footerLoading: { paddingVertical: 22, alignItems: 'center', gap: 8 },
  footerLoadingText: { color: '#7A8A81', fontSize: 12, fontWeight: '600' },
  footerEnd: { textAlign: 'center', color: '#A0B0A7', fontSize: 11.5, paddingVertical: 24, fontWeight: '600' },

  emptyWrap: { alignItems: 'center', marginTop: 40, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#1A3326' },
  emptyText: { fontSize: 12.5, color: '#7A8A81', textAlign: 'center', maxWidth: 260 },
  emptyBtn: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: BRAND_GREEN, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 4 },
  emptyBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },

  fab: { position: 'absolute', right: 20, width: 60, height: 60, borderRadius: 30, backgroundColor: BRAND_GREEN, alignItems: 'center', justifyContent: 'center', shadowColor: BRAND_GREEN, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },

  modalRoot: { flex: 1, flexDirection: 'row' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(6,30,18,0.55)' },
  drawer: { height: '100%', backgroundColor: '#FFFFFF', borderRightWidth: 1, borderRightColor: '#E8EFEB' },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 18 },
  drawerLogoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  drawerLogo: { width: 36, height: 36, borderRadius: 10, backgroundColor: BRAND_GREEN, alignItems: 'center', justifyContent: 'center' },
  drawerBrand: { fontSize: 20, fontWeight: '800', color: '#1A3326', letterSpacing: -0.3 },
  drawerClose: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#F0F5F2', alignItems: 'center', justifyContent: 'center' },
  guestCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: BRAND_GREEN, borderRadius: 16, marginBottom: 22 },
  guestAvatar: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  drawerGuestTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  drawerGuestSub: { color: 'rgba(255,255,255,0.85)', fontSize: 11.5, marginTop: 2 },
  userCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: '#F4F9F5', borderWidth: 1, borderColor: '#E2EAE5', borderRadius: 16, marginBottom: 22 },
  userAvatar: { width: 46, height: 46, borderRadius: 14, backgroundColor: '#EAF0EC' },
  userAvatarFallback: { width: 46, height: 46, borderRadius: 14, backgroundColor: BRAND_GREEN, alignItems: 'center', justifyContent: 'center' },
  userAvatarText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  userName: { fontSize: 14.5, fontWeight: '800', color: '#1A3326' },
  userRole: { fontSize: 11.5, color: '#7A8A81', marginTop: 2, fontWeight: '600' },
  menuSection: { fontSize: 10.5, fontWeight: '800', color: '#A0B0A7', letterSpacing: 1, paddingHorizontal: 24, marginTop: 14, marginBottom: 8 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 14, marginHorizontal: 8, borderRadius: 12 },
  menuIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#EAF6EE', alignItems: 'center', justifyContent: 'center' },
  menuLabel: { flex: 1, fontSize: 14, color: '#1A3326', fontWeight: '700' },
  drawerFooter: { textAlign: 'center', fontSize: 10.5, color: '#A0B0A7', fontWeight: '600', marginTop: 16, letterSpacing: 0.3 },
});