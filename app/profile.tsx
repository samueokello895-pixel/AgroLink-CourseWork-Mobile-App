// app/profile.tsx — protected, fixed green header, sidebar drawer, fixed logout
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../lib/store';
import { clearSession, initialsOf } from '../lib/session';

const { width } = Dimensions.get('window');
const SIDEBAR_WIDTH = Math.min(300, Math.round(width * 0.82));

const BRAND_GREEN      = '#0F7A48';
const BRAND_GREEN_DARK = '#0A5C36';
const PAY_API          = 'https://communitybuzzspace.com/agropayments.php';
const MYLIST_URL       = 'https://communitybuzzspace.com/agromylist.php';

/* =========================================================
   TYPES
========================================================= */
type PayStatus = 'none' | 'pending' | 'approved' | 'rejected';
type ActivationState = 'approved' | 'pending' | 'rejected' | 'none';

type FarmerListingPreview = {
  id: string;
  title: string;
  price: number | string | null;
  currency: string;
  price_unit: string | null;
  status: string;
  views: number;
  inquiry_count: number;
  cover_thumb: string | null;
  cover_image: string | null;
  product_name: string;
  product_category: string;
  visible_to_buyers: boolean;
};

type FarmerStats = {
  count: number;
  published: number;
  hidden: number;
  views: number;
  inquiries: number;
};

const EMPTY_STATS: FarmerStats = {
  count: 0, published: 0, hidden: 0, views: 0, inquiries: 0,
};

/* =========================================================
   SCREEN
========================================================= */
export default function ProfileScreen() {
  const { user, signOut, updateUser } = useAuth() as any;
  const insets = useSafeAreaInsets();
  const isFarmer = user?.role === 'farmer';

  const [signingOut, setSigningOut]       = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(false);

  /* payment status */
  const [payStatus, setPayStatus]     = useState<PayStatus>('none');
  const [payRefreshing, setRefreshing] = useState(false);
  const [payLoading, setPayLoading]   = useState(false);

  /* farmer stats + previews */
  const [farmerStats, setFarmerStats]       = useState<FarmerStats>(EMPTY_STATS);
  const [previewListings, setPreviewListings] = useState<FarmerListingPreview[]>([]);
  const [listingsLoading, setListingsLoading] = useState(false);

  /* ---------- FETCH: payment status ---------- */
  const fetchStatus = useCallback(
    async (silent = true) => {
      if (!user?.id) return;
      if (!silent) setRefreshing(true);
      setPayLoading(true);

      try {
        const res = await fetch(
          `${PAY_API}?user_id=${encodeURIComponent(String(user.id))}`,
          { headers: { Accept: 'application/json' } },
        );
        const text = await res.text();

        let json: any = null;
        try { json = JSON.parse(text); }
        catch {
          try { json = JSON.parse(text.replace(/^\uFEFF/, '').trim()); }
          catch { json = null; }
        }

        if (json?.success) {
          setPayStatus((json?.payment?.status as PayStatus) ?? 'none');
          if (json?.user && updateUser) {
            updateUser({
              isVerified: !!json.user.is_verified,
              verificationStatus: json.user.verification_status,
            });
          }
        }
      } catch { /* silent */ }
      finally {
        setPayLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id, updateUser],
  );

  /* ---------- FETCH: farmer listings + stats ---------- */
  const fetchFarmerListings = useCallback(async () => {
    if (!user?.id || user.role !== 'farmer') {
      setFarmerStats(EMPTY_STATS);
      setPreviewListings([]);
      return;
    }
    setListingsLoading(true);
    try {
      const res = await fetch(
        `${MYLIST_URL}?farmer_id=${encodeURIComponent(String(user.id))}`,
        { headers: { Accept: 'application/json' } },
      );
      const text = await res.text();

      let json: any;
      try { json = JSON.parse(text); }
      catch { json = null; }

      if (!json?.success) {
        setFarmerStats(EMPTY_STATS);
        setPreviewListings([]);
        return;
      }

      setFarmerStats({
        count:      Number(json.count ?? 0),
        published:  Number(json.published_count ?? 0),
        hidden:     Number(json.hidden_count ?? 0),
        views:      Number(json.total_views ?? 0),
        inquiries:  Number(json.total_inquiries ?? 0),
      });

      const list = Array.isArray(json.listings) ? json.listings : [];
      const previews: FarmerListingPreview[] = list.slice(0, 6).map((l: any) => ({
        id: l.id,
        title: l.title ?? '',
        price: l.price ?? null,
        currency: l.currency ?? 'UGX',
        price_unit: l.price_unit ?? null,
        status: l.status ?? 'draft',
        views: Number(l.views ?? 0),
        inquiry_count: Number(l.inquiry_count ?? 0),
        cover_thumb: l.cover_thumb ?? null,
        cover_image: l.cover_image ?? null,
        product_name: l.product_name ?? '',
        product_category: l.product_category ?? '',
        visible_to_buyers: !!l.visible_to_buyers,
      }));
      setPreviewListings(previews);
    } catch {
      setFarmerStats(EMPTY_STATS);
      setPreviewListings([]);
    } finally {
      setListingsLoading(false);
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (!user?.id) return;
    fetchStatus();
    fetchFarmerListings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  useFocusEffect(
    useCallback(() => {
      if (!user?.id) return;
      fetchStatus();
      fetchFarmerListings();
      return () => {};
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, user?.role]),
  );

  /* ---------- LOCKED ---------- */
  if (!user) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <View style={[styles.fixedHeader, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => router.back()}
            activeOpacity={0.85}
          >
            <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={{ width: 42 }} />
        </View>

        <View style={styles.lockedWrap}>
          <Ionicons name="lock-closed-outline" size={42} color="#CFD9D3" />
          <Text style={styles.lockedTitle}>Sign in required</Text>
          <TouchableOpacity
            style={styles.lockedBtn}
            onPress={() => router.replace('/login' as any)}
            activeOpacity={0.85}
          >
            <Text style={styles.lockedBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* ---------- COMPUTED ---------- */
  const isVerified = !!user.isVerified;
  const activationState: ActivationState =
    isVerified || payStatus === 'approved'
      ? 'approved'
      : payStatus === 'pending'
        ? 'pending'
        : payStatus === 'rejected'
          ? 'rejected'
          : 'none';

  const needsActivation = isFarmer && activationState !== 'approved';

  const fullName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
  const farmLabel = user.farmName ?? user.businessName ?? null;
  const placeLine =
    [user.district, user.region, user.country].filter(Boolean).join(', ') ||
    user.country ||
    '';

  const verificationChip = chipFor(activationState);
  const latNum = user.latitude != null ? Number(user.latitude) : null;
  const lngNum = user.longitude != null ? Number(user.longitude) : null;

  /* ---------- ACTIONS ---------- */
  const openSidebar  = () => setSidebarVisible(true);
  const closeSidebar = () => setSidebarVisible(false);

  const navigateTo = (path: string) => {
    setSidebarVisible(false);
    setTimeout(() => router.push(path as any), 180);
  };

  const goToPost = () => {
    setSidebarVisible(false);
    setTimeout(() => {
      if (needsActivation) router.push('/profile/verify' as any);
      else router.push('/post' as any);
    }, 180);
  };

  const confirmSignOut = () => setConfirmVisible(true);

  const doSignOut = async () => {
    setSigningOut(true);
    await clearSession();
    signOut();
    setSigningOut(false);
    setConfirmVisible(false);
    router.replace('/home' as any);
  };

  const onRefresh = () => {
    fetchStatus(false);
    fetchFarmerListings();
  };

  /* =========================================================
     RENDER
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />

      {/* ============ FIXED GREEN HEADER ============ */}
      <View style={[styles.fixedHeader, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={styles.headerIconBtn}
          onPress={openSidebar}
          activeOpacity={0.85}
        >
          <Ionicons name="menu-outline" size={24} color="#FFFFFF" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Profile</Text>

        <TouchableOpacity
          style={styles.headerIconBtn}
          onPress={() => router.push('/profile/edit' as any)}
          activeOpacity={0.85}
        >
          <Ionicons name="create-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* ============ SCROLLABLE BODY ============ */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={payRefreshing}
            onRefresh={onRefresh}
            tintColor="#FFFFFF"
            colors={[BRAND_GREEN]}
          />
        }
        contentContainerStyle={{
          paddingBottom: 110 + Math.max(insets.bottom, 12),
        }}
      >
        {/* GREEN HERO (scrolls away) */}
        <View style={styles.hero}>
          <View style={styles.heroAvatarWrap}>
            {user.profilePhoto ? (
              <Image source={{ uri: user.profilePhoto }} style={styles.heroAvatarImage} />
            ) : (
              <View style={styles.heroAvatarFallback}>
                <Text style={styles.heroAvatarText}>{initialsOf(user)}</Text>
              </View>
            )}
            {isVerified ? (
              <View style={styles.verifiedBadge}>
                <Ionicons name="shield-checkmark" size={12} color="#FFFFFF" />
              </View>
            ) : null}
          </View>

          <Text style={styles.heroName} numberOfLines={1}>{fullName}</Text>
          {farmLabel ? (
            <Text style={styles.heroFarm} numberOfLines={1}>{farmLabel}</Text>
          ) : null}

          <View style={styles.heroChipRow}>
            <Chip
              icon={isFarmer ? 'leaf' : 'cart-outline'}
              label={isFarmer ? 'Farmer' : 'Buyer'}
              tone="glass"
            />
            <Chip
              icon={verificationChip.icon}
              label={verificationChip.label}
              tone={verificationChip.tone}
            />
            <Chip
              icon="checkmark-done-outline"
              label={user.status ?? 'active'}
              tone={user.status === 'active' ? 'info' : 'danger'}
            />
            {isFarmer && payLoading ? (
              <View style={styles.heroLoadingChip}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            ) : null}
          </View>

          {placeLine ? (
            <View style={styles.heroLocationRow}>
              <Ionicons name="location-outline" size={13} color="rgba(255,255,255,0.85)" />
              <Text style={styles.heroLocationText} numberOfLines={1}>{placeLine}</Text>
            </View>
          ) : null}
        </View>

        {/* ACTIVATION CARD */}
        {isFarmer ? (
          <ActivationCard
            state={activationState}
            onPress={() => router.push('/profile/verify' as any)}
          />
        ) : null}

        {/* STATS */}
        {isFarmer ? (
          <View style={styles.statsRow}>
            <StatCell
              icon="cube-outline"
              label="Published"
              value={farmerStats.published}
              accent={BRAND_GREEN}
            />
            <StatCell
              icon="eye-outline"
              label="Views"
              value={farmerStats.views}
              accent="#2E6DB4"
            />
            <StatCell
              icon="chatbubble-ellipses-outline"
              label="Inquiries"
              value={farmerStats.inquiries}
              accent="#7B4FB5"
            />
          </View>
        ) : null}

        {/* RECENT LISTINGS PREVIEW */}
        {isFarmer ? (
          <>
            <SectionHeaderRow
              title="Recent listings"
              actionLabel={farmerStats.count > 0 ? 'View all' : undefined}
              onPress={() => router.push('/profile/listings' as any)}
            />
            {listingsLoading && previewListings.length === 0 ? (
              <View style={styles.previewLoading}>
                <ActivityIndicator color={BRAND_GREEN} />
              </View>
            ) : previewListings.length === 0 ? (
              <TouchableOpacity
                style={styles.emptyPreview}
                onPress={goToPost}
                activeOpacity={0.85}
              >
                <View style={styles.emptyPreviewIcon}>
                  <Ionicons name="add" size={22} color={BRAND_GREEN} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.emptyPreviewTitle}>No listings yet</Text>
                  <Text style={styles.emptyPreviewText}>
                    Post your first product to start receiving inquiries.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={BRAND_GREEN} />
              </TouchableOpacity>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.previewStrip}
              >
                {previewListings.map((item) => (
                  <ListingPreviewCard
                    key={item.id}
                    item={item}
                    onPress={() => router.push(`/listing/${item.id}` as any)}
                  />
                ))}
              </ScrollView>
            )}
          </>
        ) : null}

        {/* PERSONAL */}
        <SectionTitle title="Personal information" />
        <View style={styles.block}>
          <InfoRow icon="person-outline" label="Full name" value={fullName || '—'} />
          <InfoRow
            icon="call-outline"
            label="Phone"
            value={user.phone ?? '—'}
            verified={user.phoneVerified}
          />
          {user.alternativePhone ? (
            <InfoRow
              icon="call-outline"
              label="Alternative phone"
              value={user.alternativePhone}
            />
          ) : null}
          {user.email ? (
            <InfoRow
              icon="mail-outline"
              label="Email"
              value={user.email}
              verified={user.emailVerified}
            />
          ) : null}
          {user.gender ? (
            <InfoRow icon="male-female-outline" label="Gender" value={user.gender} />
          ) : null}
          {user.dateOfBirth ? (
            <InfoRow
              icon="calendar-outline"
              label="Date of birth"
              value={user.dateOfBirth}
              last
            />
          ) : null}
        </View>

        {/* FARM / BUSINESS */}
        {isFarmer && (user.farmName || user.businessName || user.farmDescription) ? (
          <>
            <SectionTitle title="Farm / business" />
            <View style={styles.block}>
              {user.farmName ? (
                <InfoRow icon="leaf-outline" label="Farm name" value={user.farmName} />
              ) : null}
              {user.businessName ? (
                <InfoRow
                  icon="briefcase-outline"
                  label="Business name"
                  value={user.businessName}
                  last
                />
              ) : null}
            </View>

            {user.farmDescription ? (
              <View style={styles.descriptionCard}>
                <View style={styles.descHeader}>
                  <Ionicons
                    name="document-text-outline"
                    size={16}
                    color={BRAND_GREEN}
                  />
                  <Text style={styles.descTitle}>About the farm</Text>
                </View>
                <Text style={styles.descText}>{user.farmDescription}</Text>
              </View>
            ) : null}
          </>
        ) : null}

        {/* LOCATION */}
        <SectionTitle title="Location" />
        <View style={styles.block}>
          {user.country ? (
            <InfoRow icon="globe-outline" label="Country" value={user.country} />
          ) : null}
          {user.region ? (
            <InfoRow icon="map-outline" label="Region" value={user.region} />
          ) : null}
          {user.district ? (
            <InfoRow icon="business-outline" label="District" value={user.district} />
          ) : null}
          {user.county ? (
            <InfoRow icon="layers-outline" label="County" value={user.county} />
          ) : null}
          {user.subcounty ? (
            <InfoRow icon="grid-outline" label="Subcounty" value={user.subcounty} />
          ) : null}
          {user.parish ? (
            <InfoRow icon="home-outline" label="Parish" value={user.parish} />
          ) : null}
          {user.village ? (
            <InfoRow icon="pin-outline" label="Village" value={user.village} />
          ) : null}
          {user.address ? (
            <InfoRow icon="navigate-outline" label="Address" value={user.address} />
          ) : null}
          {latNum != null && lngNum != null ? (
            <InfoRow
              icon="compass-outline"
              label="Coordinates"
              value={`${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`}
              last
            />
          ) : null}
        </View>

        {/* META */}
        <View style={styles.metaWrap}>
          <Text style={styles.metaText}>
            Member since{' '}
            {user.createdAt
              ? new Date(user.createdAt).toLocaleDateString('en-GB', {
                  year: 'numeric', month: 'short', day: 'numeric',
                })
              : '—'}
          </Text>
        </View>
      </ScrollView>

      {/* ============ FIXED LOGOUT BAR ============ */}
      <View
        style={[
          styles.logoutBar,
          { paddingBottom: Math.max(insets.bottom, 12) + 8 },
        ]}
      >
        <TouchableOpacity
          style={[styles.logoutBtn, signingOut && styles.disabled]}
          onPress={confirmSignOut}
          disabled={signingOut}
          activeOpacity={0.85}
        >
          {signingOut ? (
            <ActivityIndicator color="#D45454" />
          ) : (
            <>
              <Ionicons name="log-out-outline" size={18} color="#D45454" />
              <Text style={styles.logoutText}>Sign Out</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* ============ SIDEBAR DRAWER ============ */}
      <SidebarDrawer
        visible={sidebarVisible}
        onClose={closeSidebar}
        isFarmer={isFarmer}
        needsActivation={needsActivation}
        activationState={activationState}
        farmerStats={farmerStats}
        user={user}
        onNavigate={navigateTo}
        onPost={goToPost}
      />

      {/* ============ SIGN OUT MODAL ============ */}
      <Modal visible={confirmVisible} transparent animationType="fade">
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setConfirmVisible(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalIconWrap}>
              <Ionicons name="log-out-outline" size={26} color="#D45454" />
            </View>
            <Text style={styles.modalTitle}>Sign out?</Text>
            <Text style={styles.modalText}>
              You'll need to enter your phone number and password to sign in again.
            </Text>

            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={doSignOut}
              disabled={signingOut}
              activeOpacity={0.85}
            >
              {signingOut ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.modalPrimaryText}>Yes, Sign Out</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              onPress={() => setConfirmVisible(false)}
              disabled={signingOut}
            >
              <Text style={styles.modalSecondaryText}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/* =========================================================
   SIDEBAR DRAWER
========================================================= */
function SidebarDrawer({
  visible, onClose, isFarmer, needsActivation, activationState, farmerStats, user,
  onNavigate, onPost,
}: {
  visible: boolean;
  onClose: () => void;
  isFarmer: boolean;
  needsActivation: boolean;
  activationState: ActivationState;
  farmerStats: FarmerStats;
  user: any;
  onNavigate: (path: string) => void;
  onPost: () => void;
}) {
  const insets = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(0)).current;
  const fade  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(slide, {
        toValue: visible ? 1 : 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(fade, {
        toValue: visible ? 1 : 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [visible, slide, fade]);

  const translateX = slide.interpolate({
    inputRange: [0, 1],
    outputRange: [-SIDEBAR_WIDTH, 0],
  });

  const Row = ({
    icon, label, subtitle, onPress,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    subtitle?: string;
    onPress: () => void;
  }) => (
    <TouchableOpacity style={styles.drawerRow} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.drawerRowIcon}>
        <Ionicons name={icon} size={18} color={BRAND_GREEN} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.drawerRowLabel}>{label}</Text>
        {subtitle ? (
          <Text style={styles.drawerRowSubtitle} numberOfLines={1}>{subtitle}</Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color="#A0B0A7" />
    </TouchableOpacity>
  );

  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();

  return (
    <Modal visible={visible} transparent onRequestClose={onClose}>
      <View style={styles.drawerRoot}>
        <Animated.View style={[styles.drawerBackdrop, { opacity: fade }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.drawer,
            {
              width: SIDEBAR_WIDTH,
              paddingTop: insets.top + 14,
              paddingBottom: insets.bottom + 16,
              transform: [{ translateX }],
            },
          ]}
        >
          {/* Drawer header */}
          <View style={styles.drawerHeader}>
            <View style={styles.drawerLogoRow}>
              <View style={styles.drawerLogo}>
                <Ionicons name="leaf" size={18} color="#FFFFFF" />
              </View>
              <Text style={styles.drawerBrand}>AgroLink</Text>
            </View>
            <TouchableOpacity style={styles.drawerClose} onPress={onClose} activeOpacity={0.85}>
              <Ionicons name="close" size={20} color="#1A3326" />
            </TouchableOpacity>
          </View>

          {/* User card */}
          <View style={styles.drawerUserCard}>
            {user?.profilePhoto ? (
              <Image
                source={{ uri: user.profilePhoto }}
                style={styles.drawerAvatar}
              />
            ) : (
              <View style={styles.drawerAvatarFallback}>
                <Text style={styles.drawerAvatarText}>{initialsOf(user)}</Text>
              </View>
            )}
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.drawerUserName} numberOfLines={1}>
                {fullName || 'AgroLink user'}
              </Text>
              <Text style={styles.drawerUserRole} numberOfLines={1}>
                {isFarmer ? 'Farmer' : 'Buyer'}
                {user?.district ? ` • ${user.district}` : ''}
              </Text>
            </View>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 8 }}
          >
            {/* BROWSE */}
            <Text style={styles.drawerSection}>BROWSE</Text>
            <Row
              icon="home-outline"
              label="Home"
              onPress={() => onNavigate('/home')}
            />
            <Row
              icon="play-circle-outline"
              label="Video feeds"
              onPress={() => onNavigate('/videofeeds')}
            />
            <Row
              icon="storefront-outline"
              label="Market"
              onPress={() => onNavigate('/market')}
            />
            <Row
              icon="stats-chart-outline"
              label="Market prices"
              onPress={() => onNavigate('/market-price')}
            />
            <Row
              icon="people-outline"
              label="Farmers"
              onPress={() => onNavigate('/farmers')}
            />

            {/* FARMER TOOLS */}
            {isFarmer ? (
              <>
                <Text style={styles.drawerSection}>FARMER TOOLS</Text>
                <Row
                  icon="add-circle-outline"
                  label="Post a product"
                  subtitle={
                    needsActivation
                      ? activationState === 'pending'
                        ? 'Available after verification'
                        : activationState === 'rejected'
                          ? 'Resubmit verification first'
                          : 'Activate seller account first'
                      : undefined
                  }
                  onPress={onPost}
                />
                <Row
                  icon="cube-outline"
                  label="My listings"
                  subtitle={
                    farmerStats.count > 0
                      ? `${farmerStats.count} total • ${farmerStats.published} published`
                      : undefined
                  }
                  onPress={() => onNavigate('/profile/listings')}
                />
                <Row
                  icon="chatbubble-ellipses-outline"
                  label="Inquiries received"
                  subtitle={
                    farmerStats.inquiries > 0
                      ? `${farmerStats.inquiries} total`
                      : undefined
                  }
                  onPress={() => onNavigate('/inquiries')}
                />
              </>
            ) : (
              <>
                <Text style={styles.drawerSection}>BUYER TOOLS</Text>
                <Row
                  icon="heart-outline"
                  label="Saved listings"
                  onPress={() => onNavigate('/profile/saved')}
                />
                <Row
                  icon="chatbubble-ellipses-outline"
                  label="My inquiries"
                  onPress={() => onNavigate('/inquiries')}
                />
              </>
            )}

            {/* ACCOUNT */}
            <Text style={styles.drawerSection}>ACCOUNT</Text>
            <Row
              icon="person-outline"
              label="Edit profile"
              onPress={() => onNavigate('/profile/edit')}
            />
            {isFarmer ? (
              <Row
                icon="shield-checkmark-outline"
                label="Seller activation"
                subtitle={activationMenuSubtitle(activationState)}
                onPress={() => onNavigate('/profile/verify')}
              />
            ) : null}
            <Row
              icon="lock-closed-outline"
              label="Change password"
              onPress={() => onNavigate('/profile/password')}
            />
            <Row
              icon="help-circle-outline"
              label="Help & support"
              onPress={() => onNavigate('/profile/support')}
            />
          </ScrollView>

          <Text style={styles.drawerFooter}>
            Local Agriculture • Better Connections
          </Text>
        </Animated.View>
      </View>
    </Modal>
  );
}

/* =========================================================
   STATUS MAPPING
========================================================= */
function chipFor(state: ActivationState) {
  switch (state) {
    case 'approved':
      return { label: 'Verified', tone: 'success' as const, icon: 'shield-checkmark' as const };
    case 'pending':
      return { label: 'In review', tone: 'warning' as const, icon: 'time-outline' as const };
    case 'rejected':
      return { label: 'Rejected', tone: 'danger' as const, icon: 'close-circle' as const };
    default:
      return { label: 'Not activated', tone: 'warning' as const, icon: 'rocket-outline' as const };
  }
}

function activationMenuSubtitle(state: ActivationState): string {
  switch (state) {
    case 'approved': return 'Activated';
    case 'pending':  return 'In review — check back soon';
    case 'rejected': return 'Payment not verified — resubmit';
    default:         return 'Not activated yet';
  }
}

/* =========================================================
   ACTIVATION CARD
========================================================= */
function ActivationCard({
  state, onPress,
}: { state: ActivationState; onPress: () => void }) {
  const t = cardTone(state);
  return (
    <TouchableOpacity
      style={[styles.activationBanner, { backgroundColor: t.bg }]}
      onPress={onPress}
      activeOpacity={0.9}
    >
      <View style={[styles.activationIcon, { backgroundColor: t.iconBg }]}>
        <Ionicons name={t.icon} size={20} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.activationTitle, { color: t.fg }]}>{t.title}</Text>
        <Text style={[styles.activationText, { color: t.text }]}>{t.text}</Text>
      </View>
      <Ionicons name={t.chevron} size={18} color={t.fg} />
    </TouchableOpacity>
  );
}

function cardTone(state: ActivationState) {
  switch (state) {
    case 'approved':
      return {
        bg: '#EAF6EE', fg: BRAND_GREEN, text: '#2A4034',
        icon: 'shield-checkmark' as const, iconBg: BRAND_GREEN,
        chevron: 'chevron-forward' as const,
        title: 'Seller account verified',
        text: 'Your profile shows the verified badge and you can post listings.',
      };
    case 'pending':
      return {
        bg: '#FDF3E4', fg: '#D78A22', text: '#8B5A12',
        icon: 'time-outline' as const, iconBg: '#D78A22',
        chevron: 'chevron-forward' as const,
        title: 'Verification in process',
        text: 'We’re reviewing your payment proof. Publishing unlocks once approved.',
      };
    case 'rejected':
      return {
        bg: '#FBEDED', fg: '#D45454', text: '#8C3A3A',
        icon: 'close-circle' as const, iconBg: '#D45454',
        chevron: 'chevron-forward' as const,
        title: 'Payment could not be verified',
        text: 'Tap to re-check the reference and submit your proof again.',
      };
    default:
      return {
        bg: '#D78A22', fg: '#FFFFFF', text: 'rgba(255,255,255,0.92)',
        icon: 'rocket-outline' as const, iconBg: 'rgba(255,255,255,0.22)',
        chevron: 'chevron-forward' as const,
        title: 'Activate your seller account',
        text: 'Pay a one-time fee via MTN MoMo to unlock posting listings.',
      };
  }
}

/* =========================================================
   SUB-COMPONENTS
========================================================= */
function SectionTitle({ title }: { title: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function SectionHeaderRow({
  title, actionLabel, onPress,
}: { title: string; actionLabel?: string; onPress?: () => void }) {
  return (
    <View style={styles.sectionHeaderRow}>
      <Text style={styles.sectionTitleInline}>{title}</Text>
      {actionLabel ? (
        <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
          <Text style={styles.sectionAction}>{actionLabel} →</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function Chip({
  icon, label, tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'glass';
}) {
  const tones = {
    success: { bg: '#EAF6EE', fg: BRAND_GREEN },
    warning: { bg: '#FDF3E4', fg: '#D78A22' },
    danger:  { bg: '#FBEDED', fg: '#D45454' },
    info:    { bg: '#E9F0F9', fg: '#2E6DB4' },
    glass:   { bg: 'rgba(255,255,255,0.22)', fg: '#FFFFFF' },
  };
  const t = tones[tone];
  return (
    <View style={[styles.chip, { backgroundColor: t.bg }]}>
      <Ionicons name={icon} size={11} color={t.fg} />
      <Text style={[styles.chipText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

function StatCell({
  icon, label, value, accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: number;
  accent: string;
}) {
  return (
    <View style={styles.statCell}>
      <View style={[styles.statIcon, { backgroundColor: accent + '14' }]}>
        <Ionicons name={icon} size={14} color={accent} />
      </View>
      <Text style={styles.statValue}>{formatCompact(value)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function InfoRow({
  icon, label, value, verified, last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  verified?: boolean;
  last?: boolean;
}) {
  return (
    <View style={[styles.infoRow, last && styles.infoRowLast]}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={16} color={BRAND_GREEN} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue} numberOfLines={2}>{value}</Text>
      </View>
      {verified ? (
        <Ionicons name="checkmark-circle" size={16} color={BRAND_GREEN} />
      ) : null}
    </View>
  );
}

function ListingPreviewCard({
  item, onPress,
}: {
  item: FarmerListingPreview;
  onPress: () => void;
}) {
  const imageUri = item.cover_thumb ?? item.cover_image;
  const hidden = !item.visible_to_buyers;

  return (
    <TouchableOpacity style={styles.previewCard} onPress={onPress} activeOpacity={0.9}>
      <View style={styles.previewImageWrap}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.previewImage} />
        ) : (
          <View style={[styles.previewImage, styles.previewFallback]}>
            <Ionicons name="image-outline" size={26} color="#CFD9D3" />
          </View>
        )}

        {hidden ? (
          <View style={styles.previewHiddenBadge}>
            <Ionicons name="eye-off-outline" size={10} color="#FFFFFF" />
            <Text style={styles.previewHiddenText}>HIDDEN</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.previewBody}>
        <Text style={styles.previewTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.previewPrice} numberOfLines={1}>
          {formatUGX(item.price, item.currency)}
          {item.price_unit ? ` / ${item.price_unit}` : ''}
        </Text>
        <View style={styles.previewStatsRow}>
          <View style={styles.previewStatItem}>
            <Ionicons name="eye-outline" size={11} color="#7A8A81" />
            <Text style={styles.previewStatText}>{formatCompact(item.views)}</Text>
          </View>
          <View style={styles.previewStatItem}>
            <Ionicons name="chatbubble-ellipses-outline" size={11} color="#7A8A81" />
            <Text style={styles.previewStatText}>{formatCompact(item.inquiry_count)}</Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

/* =========================================================
   HELPERS
========================================================= */
function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatUGX(
  value: number | string | null,
  currency = 'UGX',
): string {
  if (value == null) return `${currency} —`;
  const n = Number(value);
  if (!isFinite(n)) return `${currency} 0`;
  return `${currency} ${Math.round(n).toLocaleString('en-US')}`;
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  /* FIXED HEADER */
  fixedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: BRAND_GREEN,
    gap: 8,
  },
  headerIconBtn: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  headerTitle: {
    flex: 1, textAlign: 'center',
    fontSize: 18, fontWeight: '800', color: '#FFFFFF',
    letterSpacing: -0.3,
  },

  /* HERO (scrolls) */
  hero: {
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 20,
    paddingBottom: 34,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroAvatarWrap: { alignSelf: 'center', marginBottom: 14, marginTop: 6 },
  heroAvatarImage: {
    width: 96, height: 96, borderRadius: 48,
    borderWidth: 3, borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: '#EAF6EE',
  },
  heroAvatarFallback: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: BRAND_GREEN_DARK,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: 'rgba(255,255,255,0.35)',
  },
  heroAvatarText: {
    color: '#FFFFFF', fontSize: 32, fontWeight: '800', letterSpacing: 0.5,
  },
  verifiedBadge: {
    position: 'absolute', right: 0, bottom: 0,
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: BRAND_GREEN_DARK,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFFFFF',
  },
  heroName: {
    textAlign: 'center', fontSize: 22, fontWeight: '800',
    color: '#FFFFFF', letterSpacing: -0.3,
  },
  heroFarm: {
    textAlign: 'center', fontSize: 13, fontWeight: '600',
    color: 'rgba(255,255,255,0.85)', marginTop: 4,
  },
  heroChipRow: {
    flexDirection: 'row', gap: 6, marginTop: 14,
    flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center',
  },
  heroLoadingChip: {
    width: 30, height: 26, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center', justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
  },
  chipText: {
    fontSize: 11, fontWeight: '800',
    textTransform: 'capitalize', letterSpacing: 0.2,
  },
  heroLocationRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 4, marginTop: 12,
  },
  heroLocationText: {
    fontSize: 12, color: 'rgba(255,255,255,0.85)', fontWeight: '600',
  },

  /* Activation */
  activationBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    marginHorizontal: 20, marginTop: -22,
    paddingVertical: 14, paddingHorizontal: 14,
    borderRadius: 16,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
  activationIcon: {
    width: 40, height: 40, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  activationTitle: { fontSize: 14, fontWeight: '800', letterSpacing: -0.1 },
  activationText: {
    fontSize: 11.5, fontWeight: '600', marginTop: 2, lineHeight: 16,
  },

  /* Stats */
  statsRow: {
    flexDirection: 'row', marginHorizontal: 20, marginTop: 14, gap: 10,
  },
  statCell: {
    flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16,
    borderWidth: 1, borderColor: '#E8EFEB',
    paddingVertical: 12, paddingHorizontal: 8,
    alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  statIcon: {
    width: 28, height: 28, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  statValue: { fontSize: 18, fontWeight: '800', color: '#1A3326' },
  statLabel: {
    fontSize: 10, color: '#8C9A93', fontWeight: '700',
    marginTop: 2, letterSpacing: 0.4, textTransform: 'uppercase',
  },

  /* Section headers */
  sectionHeader: { marginTop: 26, marginBottom: 8, marginHorizontal: 20 },
  sectionTitle: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    textTransform: 'uppercase', letterSpacing: 0.8,
  },
  sectionHeaderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: 26, marginBottom: 10, marginHorizontal: 20,
  },
  sectionTitleInline: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    textTransform: 'uppercase', letterSpacing: 0.8,
  },
  sectionAction: { color: BRAND_GREEN, fontSize: 12, fontWeight: '800' },

  /* Preview strip */
  previewStrip: { paddingHorizontal: 20, gap: 12 },
  previewCard: {
    width: 160,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1, borderColor: '#E8EFEB',
    overflow: 'hidden',
  },
  previewImageWrap: {
    width: '100%', height: 110,
    position: 'relative', backgroundColor: '#EAF0EC',
  },
  previewImage: { width: '100%', height: '100%' },
  previewFallback: { alignItems: 'center', justifyContent: 'center' },
  previewHiddenBadge: {
    position: 'absolute', top: 8, left: 8,
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#D45454',
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999,
  },
  previewHiddenText: {
    color: '#FFFFFF', fontSize: 9, fontWeight: '800', letterSpacing: 0.5,
  },
  previewBody: { padding: 10 },
  previewTitle: {
    fontSize: 12.5, fontWeight: '800', color: '#1A3326',
    lineHeight: 17, minHeight: 34,
  },
  previewPrice: {
    fontSize: 12.5, fontWeight: '800', color: BRAND_GREEN,
    marginTop: 4, letterSpacing: -0.2,
  },
  previewStatsRow: {
    flexDirection: 'row', gap: 10, marginTop: 6, alignItems: 'center',
  },
  previewStatItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  previewStatText: { fontSize: 10.5, color: '#7A8A81', fontWeight: '700' },

  previewLoading: {
    height: 160, marginHorizontal: 20,
    justifyContent: 'center', alignItems: 'center',
  },
  emptyPreview: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    marginHorizontal: 20, padding: 14,
    backgroundColor: '#EAF6EE', borderRadius: 14,
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  emptyPreviewIcon: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyPreviewTitle: { fontSize: 13, fontWeight: '800', color: '#102A1C' },
  emptyPreviewText: {
    fontSize: 11.5, color: '#4B6156', marginTop: 2, fontWeight: '600',
  },

  /* Blocks */
  block: {
    marginHorizontal: 20, backgroundColor: '#FFFFFF',
    borderRadius: 16, borderWidth: 1, borderColor: '#E8EFEB',
    paddingHorizontal: 14, overflow: 'hidden',
  },
  infoRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#F0F5F2',
  },
  infoRowLast: { borderBottomWidth: 0 },
  infoIcon: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
  },
  infoLabel: { fontSize: 11, color: '#8C9A93', fontWeight: '600' },
  infoValue: {
    fontSize: 14, color: '#1A3326', fontWeight: '700', marginTop: 2,
  },

  descriptionCard: {
    marginHorizontal: 20, marginTop: 10,
    backgroundColor: '#FFFFFF', borderRadius: 16,
    borderWidth: 1, borderColor: '#E8EFEB', padding: 16,
  },
  descHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8,
  },
  descTitle: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    textTransform: 'uppercase', letterSpacing: 0.6,
  },
  descText: { fontSize: 13.5, lineHeight: 21, color: '#4B6156' },

  metaWrap: { alignItems: 'center', marginTop: 22 },
  metaText: { fontSize: 11.5, color: '#A0B0A7', fontWeight: '600' },

  /* FIXED LOGOUT BAR */
  logoutBar: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: '#F7FAF8',
    borderTopWidth: 1, borderTopColor: '#E8EFEB',
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 10,
    shadowOffset: { width: 0, height: -3 }, elevation: 10,
  },
  logoutBtn: {
    height: 52, borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#F4D4D4',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  logoutText: { color: '#D45454', fontSize: 14.5, fontWeight: '800' },
  disabled: { opacity: 0.6 },

  lockedWrap: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12,
  },
  lockedTitle: { fontSize: 18, fontWeight: '800', color: '#1A3326' },
  lockedBtn: {
    marginTop: 8, height: 50, paddingHorizontal: 30, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
  },
  lockedBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  /* DRAWER */
  drawerRoot: { flex: 1, flexDirection: 'row' },
  drawerBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 30, 18, 0.55)',
  },
  drawer: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1, borderRightColor: '#E8EFEB',
  },
  drawerHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, marginBottom: 14,
  },
  drawerLogoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  drawerLogo: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
  },
  drawerBrand: {
    fontSize: 18, fontWeight: '800', color: '#1A3326', letterSpacing: -0.3,
  },
  drawerClose: {
    width: 34, height: 34, borderRadius: 11,
    backgroundColor: '#F0F5F2',
    alignItems: 'center', justifyContent: 'center',
  },
  drawerUserCard: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 16, padding: 12,
    backgroundColor: '#F4F9F5',
    borderRadius: 14, borderWidth: 1, borderColor: '#E2EAE5',
    marginBottom: 12,
  },
  drawerAvatar: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: '#EAF0EC',
  },
  drawerAvatarFallback: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
  },
  drawerAvatarText: {
    color: '#FFFFFF', fontSize: 15, fontWeight: '800',
  },
  drawerUserName: { fontSize: 14, fontWeight: '800', color: '#1A3326' },
  drawerUserRole: {
    fontSize: 11, color: '#7A8A81', marginTop: 2, fontWeight: '600',
  },
  drawerSection: {
    fontSize: 10, fontWeight: '800', color: '#A0B0A7',
    letterSpacing: 1,
    paddingHorizontal: 22, marginTop: 14, marginBottom: 6,
  },
  drawerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    marginHorizontal: 8, borderRadius: 12,
  },
  drawerRowIcon: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
  },
  drawerRowLabel: { fontSize: 13.5, color: '#1A3326', fontWeight: '700' },
  drawerRowSubtitle: {
    fontSize: 11, color: '#8C9A93', fontWeight: '600', marginTop: 2,
  },
  drawerFooter: {
    textAlign: 'center', fontSize: 10, color: '#A0B0A7',
    fontWeight: '600', paddingTop: 8, letterSpacing: 0.3,
  },

  /* Modal */
  modalBackdrop: {
    flex: 1, backgroundColor: 'rgba(6, 30, 18, 0.55)',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%', backgroundColor: '#FFFFFF', borderRadius: 22,
    padding: 24, alignItems: 'center',
  },
  modalIconWrap: {
    width: 64, height: 64, borderRadius: 20, backgroundColor: '#FBEDED',
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#102A1C' },
  modalText: {
    fontSize: 13.5, lineHeight: 20, color: '#728077',
    textAlign: 'center', marginTop: 8, marginBottom: 18, paddingHorizontal: 8,
  },
  modalPrimaryBtn: {
    width: '100%', height: 54, borderRadius: 16,
    backgroundColor: '#D45454',
    alignItems: 'center', justifyContent: 'center', marginTop: 4,
  },
  modalPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  modalSecondaryBtn: {
    width: '100%', height: 50, borderRadius: 16,
    backgroundColor: '#F4F9F5',
    borderWidth: 1, borderColor: '#E2EAE5',
    alignItems: 'center', justifyContent: 'center', marginTop: 10,
  },
  modalSecondaryText: { color: '#2A4034', fontSize: 14, fontWeight: '800' },
});