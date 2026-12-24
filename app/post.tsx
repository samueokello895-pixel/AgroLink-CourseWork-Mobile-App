// app/post.tsx — create a listing (verified farmers only, low-data)
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useAuth } from '../lib/store';
import { GreenHeader, BRAND_GREEN } from '../components/GreenHeader';

const PRODUCTS_URL = 'https://communitybuzzspace.com/agrogetproducts.php';
const CREATE_LISTING_URL =
  'https://communitybuzzspace.com/agrocreatelisting.php';
const PAY_API = 'https://communitybuzzspace.com/agropayments.php';

/* Low-data upload tuning */
const MAX_UPLOAD_EDGE = 1600;   // px, longest side
const UPLOAD_QUALITY  = 0.65;   // JPEG quality for the on-device copy
const PICKER_QUALITY  = 0.6;

/* =========================================================
   AGROLINK SUPPORT CONTACT
========================================================= */
const AGROLINK_SUPPORT = {
  email: 'farmer@communitybuzzspace.com',
  phone: '+256771963183',
  whatsapp: '+256777638095',
  website: 'https://communitybuzzspace.com',
};

/* =========================================================
   ERROR CODES — production reference IDs
========================================================= */
type AppError = { code: string; message: string; hint?: string };

const ERR: Record<string, AppError> = {
  NETWORK: {
    code: 'ERR_NET_001',
    message: 'No internet connection',
    hint: 'Check your network and try again.',
  },
  TIMEOUT: {
    code: 'ERR_NET_002',
    message: 'Request timed out',
    hint: 'The server took too long to respond.',
  },
  SERVER: {
    code: 'ERR_SRV_001',
    message: 'Server unavailable',
    hint: 'AgroLink is temporarily unavailable. Try again shortly.',
  },
  SERVER_JSON: {
    code: 'ERR_SRV_002',
    message: 'Invalid server response',
    hint: 'The server returned an unexpected payload.',
  },
  NOT_VERIFIED: {
    code: 'ERR_AUTH_002',
    message: 'Account not verified',
    hint: 'Complete seller activation to post listings.',
  },
  NOT_FARMER: {
    code: 'ERR_AUTH_003',
    message: 'Farmer account required',
    hint: 'Only farmers can create listings.',
  },
  PRODUCT_GONE: {
    code: 'ERR_LIST_410',
    message: 'This product is no longer available',
    hint: 'Pick another product from the catalogue.',
  },
  VALIDATION: {
    code: 'ERR_VAL_001',
    message: 'Check your details',
  },
  PHOTO: {
    code: 'ERR_IMG_001',
    message: 'Could not prepare that photo',
    hint: 'Try a different image or take a new photo.',
  },
  UNKNOWN: {
    code: 'ERR_UNK_000',
    message: 'Something went wrong',
    hint: 'Please try again. If it persists, contact support.',
  },
};

/* =========================================================
   TYPES
========================================================= */
type AgroProduct = {
  id: string;
  name: string;
  category: string;
  description: string | null;
  image_url: string | null;
  default_unit: string | null;
};

type Step = 0 | 1 | 2 | 3 | 4;
const STEP_LABELS = ['Product', 'Details', 'Price', 'Location', 'Photos'];

type PayStatus = 'none' | 'pending' | 'approved' | 'rejected';
type ActivationState = 'approved' | 'pending' | 'rejected' | 'none';

const AVAILABILITY_OPTIONS: {
  key: 'available' | 'limited' | 'out_of_stock' | 'sold';
  label: string;
}[] = [
  { key: 'available', label: 'Available' },
  { key: 'limited', label: 'Limited' },
  { key: 'out_of_stock', label: 'Out of stock' },
  { key: 'sold', label: 'Sold' },
];

/* A locally-staged photo: prepared (compressed) URI ready to POST */
type StagedPhoto = {
  uri: string;
  width: number;
  height: number;
};

/* =========================================================
   SCREEN
========================================================= */
export default function PostScreen() {
  const { user, updateUser } = useAuth() as any;
  const insets = useSafeAreaInsets();

  const [products, setProducts] = useState<AgroProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<AppError | null>(null);

  const [step, setStep] = useState<Step>(0);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  const [createdListing, setCreatedListing] = useState<any | null>(null);

  /* Step 1 — product */
  const [productId, setProductId] = useState('');
  const [productQuery, setProductQuery] = useState('');

  /* Step 2 — details */
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [quantityUnit, setQuantityUnit] = useState('');
  const [availability, setAvailability] =
    useState<'available' | 'limited' | 'out_of_stock' | 'sold'>('available');

  /* Step 3 — price */
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState('UGX');
  const [priceUnit, setPriceUnit] = useState('');
  const [minQuantity, setMinQuantity] = useState('');

  /* Step 4 — location */
  const [country, setCountry] = useState(user?.country ?? 'Uganda');
  const [region, setRegion] = useState(user?.region ?? '');
  const [district, setDistrict] = useState(user?.district ?? '');
  const [subcounty, setSubcounty] = useState(user?.subcounty ?? '');
  const [parish, setParish] = useState(user?.parish ?? '');
  const [village, setVillage] = useState(user?.village ?? '');
  const [latitude, setLatitude] = useState(
    user?.latitude != null ? String(user.latitude) : '',
  );
  const [longitude, setLongitude] = useState(
    user?.longitude != null ? String(user.longitude) : '',
  );

  /* Step 5 — photos (staged, already compressed) */
  const [photos, setPhotos] = useState<(StagedPhoto | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [preparingPhoto, setPreparingPhoto] = useState(false);

  /* verification state */
  const [payStatus, setPayStatus] = useState<PayStatus>('none');
  const [payLoading, setPayLoading] = useState(false);

  /* =========================================================
     FETCH PAYMENT STATUS
  ========================================================= */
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

  /* =========================================================
     LOAD PRODUCTS
  ========================================================= */
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(PRODUCTS_URL, {
          headers: { Accept: 'application/json' },
        });
        const text = await res.text();
        let json: any;
        try {
          json = JSON.parse(text);
        } catch {
          setProductsError(ERR.SERVER_JSON);
          setLoadingProducts(false);
          return;
        }
        if (!json?.success) {
          setProductsError({
            ...ERR.SERVER,
            message: json?.message ?? ERR.SERVER.message,
          });
          setLoadingProducts(false);
          return;
        }
        setProducts(json.products ?? []);
        setProductsError(null);
      } catch (e: any) {
        setProductsError(
          e?.name === 'AbortError' ? ERR.TIMEOUT : ERR.NETWORK,
        );
      } finally {
        setLoadingProducts(false);
      }
    })();
  }, []);

  /* =========================================================
     PRODUCT SELECTION
  ========================================================= */
  const selectedProduct = products.find((p) => p.id === productId);

  const filteredProducts = productQuery.trim()
    ? products.filter((p) => {
        const q = productQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      })
    : products;

  const pickProduct = (p: AgroProduct) => {
    setProductId(p.id);
    setProductQuery('');

    if (!quantityUnit && p.default_unit) setQuantityUnit(p.default_unit);
    if (!priceUnit && p.default_unit) setPriceUnit(p.default_unit);
    if (!title) setTitle(`${p.name} — fresh from the farm`);
    setError(null);
  };

  /* =========================================================
     REQUEST A MISSING PRODUCT (WhatsApp to AgroLink)
  ========================================================= */
  const requestMissingProduct = () => {
    const cleaned = AGROLINK_SUPPORT.whatsapp.replace(/[^\d]/g, '');
    const message =
      'Hello AgroLink team, I would like to sell a product that is not in the ' +
      'catalogue. Product name: ______. Category: ______. Please add it so I ' +
      'can post it. Thank you.';
    const url = `https://wa.me/${cleaned}?text=${encodeURIComponent(message)}`;
    Linking.openURL(url).catch(() => {
      /* Silent — user can long-press to copy the number if it fails */
    });
  };

  /* =========================================================
     VALIDATION
  ========================================================= */
  const validateStep = (s: Step): AppError | null => {
    if (s === 0) {
      if (!productId)
        return { ...ERR.VALIDATION, message: 'Please choose a product.' };
    }
    if (s === 1) {
      if (!title.trim())
        return { ...ERR.VALIDATION, message: 'Title is required.' };
      if (!quantity.trim())
        return { ...ERR.VALIDATION, message: 'Quantity is required.' };
      if (!quantityUnit.trim())
        return { ...ERR.VALIDATION, message: 'Quantity unit is required.' };
      if (!isFinite(Number(quantity)) || Number(quantity) <= 0)
        return {
          ...ERR.VALIDATION,
          message: 'Quantity must be a positive number.',
        };
    }
    if (s === 2) {
      if (!price.trim())
        return { ...ERR.VALIDATION, message: 'Price is required.' };
      if (!isFinite(Number(price)) || Number(price) <= 0)
        return {
          ...ERR.VALIDATION,
          message: 'Price must be a positive number.',
        };
      if (!priceUnit.trim())
        return { ...ERR.VALIDATION, message: 'Price unit is required.' };
      if (
        minQuantity.trim() &&
        (!isFinite(Number(minQuantity)) || Number(minQuantity) < 0)
      )
        return {
          ...ERR.VALIDATION,
          message: 'Minimum quantity must be a positive number.',
        };
    }
    if (s === 3) {
      if (!country.trim())
        return { ...ERR.VALIDATION, message: 'Country is required.' };
      if (!district.trim())
        return { ...ERR.VALIDATION, message: 'District is required.' };
    }
    return null;
  };

  const goNext = () => {
    const err = validateStep(step);
    if (err) return setError(err);
    setError(null);
    setStep((s) => (s + 1) as Step);
  };

  const goBack = () => {
    setError(null);
    if (step === 0) {
      router.back();
      return;
    }
    setStep((s) => (s - 1) as Step);
  };

  /* =========================================================
     PHOTOS — pick + compress on device before staging
  ========================================================= */
  const pickPhotoForSlot = async (slot: number) => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      setError({
        code: 'ERR_PERM_001',
        message: 'Photo permission is required',
        hint: 'Allow photo access in Settings to attach images.',
      });
      return;
    }

    const mediaTypes: any =
      (ImagePicker as any).MediaType?.Images ??
      (ImagePicker as any).MediaTypeOptions?.Images ??
      'images';

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes,
      allowsEditing: true,
      aspect: [4, 3],
      quality: PICKER_QUALITY, // first-pass compression by the picker
      exif: false,
    });

    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];

    setPreparingPhoto(true);
    try {
      /* Compute resize so the longest edge ≤ MAX_UPLOAD_EDGE */
      const srcW = asset.width ?? 0;
      const srcH = asset.height ?? 0;
      const longEdge = Math.max(srcW, srcH);

      const actions: ImageManipulator.Action[] = [];
      if (longEdge > MAX_UPLOAD_EDGE && srcW > 0 && srcH > 0) {
        const scale = MAX_UPLOAD_EDGE / longEdge;
        actions.push({
          resize: {
            width: Math.round(srcW * scale),
            height: Math.round(srcH * scale),
          },
        });
      }

      const prepared = await ImageManipulator.manipulateAsync(
        asset.uri,
        actions,
        {
          compress: UPLOAD_QUALITY,
          format: ImageManipulator.SaveFormat.JPEG,
        },
      );

      const next = [...photos];
      next[slot] = {
        uri: prepared.uri,
        width: prepared.width,
        height: prepared.height,
      };
      setPhotos(next);
      setError(null);
    } catch {
      setError(ERR.PHOTO);
    } finally {
      setPreparingPhoto(false);
    }
  };

  const removePhotoSlot = (slot: number) => {
    const next = [...photos];
    next[slot] = null;
    setPhotos(next);
  };

  /* =========================================================
     SUBMIT
  ========================================================= */
  const submit = async () => {
    if (!user || user.role !== 'farmer') {
      setError(ERR.NOT_FARMER);
      return;
    }

    setLoading(true);
    const fresh = await fetchPayStatus();
    const verifiedNow = fresh.isVerified || fresh.payStatus === 'approved';

    if (!verifiedNow) {
      setLoading(false);
      setError(ERR.NOT_VERIFIED);
      return;
    }

    setError(null);

    try {
      const form = new FormData();

      form.append('farmer_id', user.id);
      form.append('product_id', productId);
      form.append('title', title.trim());
      if (description.trim()) form.append('description', description.trim());
      form.append('quantity', String(Number(quantity)));
      form.append('quantity_unit', quantityUnit.trim());
      form.append('price', String(Number(price)));
      form.append('currency', currency.trim() || 'UGX');
      form.append('price_unit', priceUnit.trim());
      if (minQuantity.trim()) {
        form.append('minimum_quantity', String(Number(minQuantity)));
      }
      form.append('country', country.trim() || 'Uganda');
      if (region.trim())    form.append('region', region.trim());
      if (district.trim())  form.append('district', district.trim());
      if (subcounty.trim()) form.append('subcounty', subcounty.trim());
      if (parish.trim())    form.append('parish', parish.trim());
      if (village.trim())   form.append('village', village.trim());
      if (latitude.trim())  form.append('latitude', latitude.trim());
      if (longitude.trim()) form.append('longitude', longitude.trim());
      form.append('availability', availability);
      form.append('status', 'published');

      photos.forEach((photo, i) => {
        if (!photo?.uri) return;
        const slot = i + 1;
        /* expo-image-manipulator always writes JPEG */
        form.append(`photo${slot}`, {
          uri: photo.uri,
          type: 'image/jpeg',
          name: `listing_${Date.now()}_${slot}.jpg`,
        } as any);
      });

      const res = await fetch(CREATE_LISTING_URL, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: form,
      });

      const text = await res.text();
      console.log('[create listing] HTTP', res.status);
      console.log('[create listing] RAW', text.slice(0, 500));

      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        setLoading(false);
        setError(ERR.SERVER_JSON);
        return;
      }

      if (!json?.success || !json?.listing) {
        setLoading(false);
        setError({
          ...ERR.SERVER,
          message: json?.message ?? 'Could not create listing.',
        });
        return;
      }

      setCreatedListing(json.listing);
      setLoading(false);
      setSuccessVisible(true);
    } catch (e: any) {
      setLoading(false);
      setError(e?.name === 'AbortError' ? ERR.TIMEOUT : ERR.NETWORK);
    }
  };

  const isLastStep = step === 4;
  const bottomInset = Math.max(insets.bottom, 12);

  /* =========================================================
     GUARD 1 — Not signed in
  ========================================================= */
  if (!user) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <GreenHeader title="Post a product" />

        {/* -------- NOTIFICATION BELL -------- */}
        <Pressable
          style={[styles.bellWrap, { top: (insets.top ?? 0) + 8 }]}
          onPress={() => router.push('/notifications')}
          hitSlop={10}
        >
          <Ionicons name="notifications-outline" size={22} color="#FFFFFF" />
        </Pressable>

        <View style={styles.lockedWrap}>
          <Ionicons name="lock-closed-outline" size={42} color="#CFD9D3" />
          <Text style={styles.lockedTitle}>Sign in required</Text>
          <Text style={styles.lockedText}>
            Sign in to your account to post listings on AgroLink.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace('/login')}
            activeOpacity={0.85}
          >
            <Ionicons name="log-in-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Sign in</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* =========================================================
     GUARD 2 — Buyer guidance
  ========================================================= */
  if (user.role !== 'farmer') {
    const contactEmail = () => {
      Linking.openURL(
        `mailto:${AGROLINK_SUPPORT.email}?subject=Interested%20in%20becoming%20an%20AgroLink%20seller`,
      ).catch(() => {});
    };

    const contactWhatsApp = () => {
      const cleaned = AGROLINK_SUPPORT.whatsapp.replace(/[^\d]/g, '');
      Linking.openURL(
        `https://wa.me/${cleaned}?text=${encodeURIComponent(
          'Hello AgroLink team, I would like to become a seller on AgroLink.',
        )}`,
      ).catch(() => {});
    };

    const contactCall = () => {
      Linking.openURL(`tel:${AGROLINK_SUPPORT.phone}`).catch(() => {});
    };

    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <GreenHeader
          title="Become a seller"
          subtitle="Selling on AgroLink"
        />

        {/* -------- NOTIFICATION BELL -------- */}
        <Pressable
          style={[styles.bellWrap, { top: (insets.top ?? 0) + 8 }]}
          onPress={() => router.push('/notifications')}
          hitSlop={10}
        >
          <Ionicons name="notifications-outline" size={22} color="#FFFFFF" />
        </Pressable>

        <ScrollView
          contentContainerStyle={[
            styles.guardScroll,
            { paddingBottom: 40 + bottomInset },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.guardHero}>
            <View style={styles.guardHeroIcon}>
              <Ionicons
                name="storefront-outline"
                size={44}
                color={BRAND_GREEN}
              />
            </View>
            <Text style={styles.guardHeroTitle}>
              Sell your harvest on AgroLink
            </Text>
            <Text style={styles.guardHeroText}>
              At the moment, only verified farmers can publish listings.
              Buyers can browse, contact farmers, and send inquiries.
            </Text>
          </View>

          <View style={styles.guardBlock}>
            <Text style={styles.guardBlockLabel}>YOUR ACCOUNT</Text>

            <View style={styles.guardRow}>
              <View style={styles.guardRowIcon}>
                <Ionicons
                  name="person-outline"
                  size={16}
                  color={BRAND_GREEN}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.guardRowTitle}>Role: Buyer</Text>
                <Text style={styles.guardRowText}>
                  You can browse, call, and send inquiries to farmers.
                </Text>
              </View>
            </View>

            <View style={styles.guardRow}>
              <View style={styles.guardRowIcon}>
                <Ionicons name="leaf-outline" size={16} color={BRAND_GREEN} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.guardRowTitle}>Want to sell?</Text>
                <Text style={styles.guardRowText}>
                  Only farmer accounts can post listings on AgroLink.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.guardBlock}>
            <Text style={styles.guardBlockLabel}>HOW TO BECOME A SELLER</Text>

            <StepNum n={1} text="Contact the AgroPost team using the buttons below." />
            <StepNum
              n={2}
              text="Provide your farm or business details (name, location, produce)."
            />
            <StepNum
              n={3}
              text="The team will upgrade your account to a Farmer role."
            />
            <StepNum
              n={4}
              text="Complete seller activation and get verified to start posting."
              last
            />
          </View>

          <View style={styles.guardBlock}>
            <Text style={styles.guardBlockLabel}>CONTACT AGROPOST</Text>

            <TouchableOpacity
              style={styles.contactBtn}
              onPress={contactEmail}
              activeOpacity={0.85}
            >
              <View style={styles.contactIcon}>
                <Ionicons name="mail-outline" size={18} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.contactTitle}>Email us</Text>
                <Text style={styles.contactSub} numberOfLines={1}>
                  {AGROLINK_SUPPORT.email}
                </Text>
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
                <Text style={styles.contactSub} numberOfLines={1}>
                  {AGROLINK_SUPPORT.whatsapp}
                </Text>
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
                <Text style={styles.contactSub} numberOfLines={1}>
                  {AGROLINK_SUPPORT.phone}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.guardFooterNote}>
            <Ionicons
              name="information-circle-outline"
              size={14}
              color="#728077"
            />
            <Text style={styles.guardFooterText}>
              You can still browse the market and contact farmers as a buyer.
            </Text>
          </View>
        </ScrollView>
      </View>
    );
  }

  /* =========================================================
     GUARD 3 — Farmer not yet verified
  ========================================================= */
  const activation: ActivationState =
    payStatus === 'approved' || user.isVerified
      ? 'approved'
      : payStatus === 'pending'
        ? 'pending'
        : payStatus === 'rejected'
          ? 'rejected'
          : 'none';

  if (activation !== 'approved') {
    const copy = verificationGateCopy(activation);

    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <GreenHeader
          title="Verification required"
          subtitle="Selling on AgroLink"
        />

        {/* -------- NOTIFICATION BELL -------- */}
        <Pressable
          style={[styles.bellWrap, { top: (insets.top ?? 0) + 8 }]}
          onPress={() => router.push('/notifications')}
          hitSlop={10}
        >
          <Ionicons name="notifications-outline" size={22} color="#FFFFFF" />
        </Pressable>

        <ScrollView
          contentContainerStyle={[
            styles.guardScroll,
            { paddingBottom: 130 + bottomInset },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.guardHero}>
            <View
              style={[
                styles.guardHeroIcon,
                { backgroundColor: copy.heroBg },
              ]}
            >
              <Ionicons name={copy.icon} size={42} color="#FFFFFF" />
            </View>
            <Text style={styles.guardHeroTitle}>{copy.title}</Text>
            <Text style={styles.guardHeroText}>{copy.heroText}</Text>
          </View>

          <View style={styles.guardBlock}>
            <Text style={styles.guardBlockLabel}>
              YOUR VERIFICATION STATUS
            </Text>

            <View
              style={[
                styles.verifStatusPill,
                { backgroundColor: copy.pillBg },
              ]}
            >
              <View
                style={[
                  styles.verifStatusDot,
                  { backgroundColor: copy.pillFg },
                ]}
              />
              <Text
                style={[styles.verifStatusText, { color: copy.pillFg }]}
              >
                {copy.pillLabel}
              </Text>
              {payLoading ? (
                <ActivityIndicator size="small" color={copy.pillFg} />
              ) : null}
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
              <Ionicons
                name="lock-closed-outline"
                size={15}
                color="#D78A22"
              />
              <Text style={styles.verifInfoText}>
                You cannot publish products, posts, or listings until
                verification is complete.
              </Text>
            </View>
          </View>

          <View style={styles.guardBlock}>
            <Text style={styles.guardBlockLabel}>NEED HELP?</Text>

            <TouchableOpacity
              style={[styles.contactBtn, styles.contactBtnWhatsApp]}
              onPress={() => {
                const cleaned = AGROLINK_SUPPORT.whatsapp.replace(
                  /[^\d]/g,
                  '',
                );
                Linking.openURL(
                  `https://wa.me/${cleaned}?text=${encodeURIComponent(
                    'Hello AgroPost, I need help with my seller activation.',
                  )}`,
                ).catch(() => {});
              }}
              activeOpacity={0.85}
            >
              <View style={styles.contactIcon}>
                <Ionicons
                  name="logo-whatsapp"
                  size={18}
                  color="#FFFFFF"
                />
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

        <View style={[styles.footer, { paddingBottom: bottomInset }]}>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => router.back()}
            activeOpacity={0.85}
          >
            <Ionicons name="chevron-back" size={18} color={BRAND_GREEN} />
            <Text style={styles.secondaryBtnText}>Back</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.push('/profile/verify')}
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
     RENDER — farmer wizard
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader
        title={STEP_LABELS[step]}
        subtitle={`Step ${step + 1} of 5`}
      />

      {/* -------- NOTIFICATION BELL -------- */}
      <Pressable
        style={[styles.bellWrap, { top: (insets.top ?? 0) + 8 }]}
        onPress={() => router.push('/notifications')}
        hitSlop={10}
      >
        <Ionicons name="notifications-outline" size={22} color="#FFFFFF" />
      </Pressable>

      <View style={styles.progressWrap}>
        {[0, 1, 2, 3, 4].map((i) => (
          <View
            key={i}
            style={[
              styles.progressBar,
              i <= step && styles.progressBarActive,
            ]}
          />
        ))}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: 120 + bottomInset },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* STEP 0 — Product */}
          {step === 0 ? (
            <>
              <Text style={styles.title}>What are you selling?</Text>
              <Text style={styles.subtitle}>
                Pick the product from our catalogue.
              </Text>

              {loadingProducts ? (
                <View style={styles.loadingWrap}>
                  <ActivityIndicator color={BRAND_GREEN} />
                  <Text style={styles.loadingText}>Loading products…</Text>
                </View>
              ) : productsError ? (
                <ErrorBox error={productsError} />
              ) : (
                <>
                  <View style={styles.searchWrap}>
                    <Ionicons
                      name="search-outline"
                      size={18}
                      color="#8C9A93"
                    />
                    <TextInput
                      style={styles.searchInput}
                      placeholder="Search products..."
                      placeholderTextColor="#A0B0A7"
                      value={productQuery}
                      onChangeText={setProductQuery}
                    />
                    {productQuery ? (
                      <TouchableOpacity
                        onPress={() => setProductQuery('')}
                      >
                        <Ionicons
                          name="close-circle"
                          size={18}
                          color="#8C9A93"
                        />
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <View style={styles.productList}>
                    {filteredProducts.map((p) => {
                      const active = productId === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          style={[
                            styles.productRow,
                            active && styles.productRowActive,
                          ]}
                          onPress={() => pickProduct(p)}
                          activeOpacity={0.85}
                        >
                          <View style={styles.productIcon}>
                            <Ionicons
                              name="leaf-outline"
                              size={18}
                              color={BRAND_GREEN}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.productName}>{p.name}</Text>
                            <Text style={styles.productCategory}>
                              {p.category}
                              {p.default_unit
                                ? ` • per ${p.default_unit}`
                                : ''}
                            </Text>
                          </View>
                          {active ? (
                            <Ionicons
                              name="checkmark-circle"
                              size={22}
                              color={BRAND_GREEN}
                            />
                          ) : (
                            <Ionicons
                              name="ellipse-outline"
                              size={22}
                              color="#CFD9D3"
                            />
                          )}
                        </TouchableOpacity>
                      );
                    })}

                    {filteredProducts.length === 0 ? (
                      <View style={styles.empty}>
                        <Text style={styles.emptyText}>
                          No products found.
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* -------- MISSING PRODUCT — WhatsApp request card -------- */}
                  <View style={styles.missingCard}>
                    <View style={styles.missingIcon}>
                      <Ionicons
                        name="help-circle-outline"
                        size={20}
                        color={BRAND_GREEN}
                      />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.missingTitle}>
                        Don’t see your product?
                      </Text>
                      <Text style={styles.missingText}>
                        Contact AgroLink on WhatsApp with the product you sell
                        and we’ll add it to the catalogue for you.
                      </Text>

                      <TouchableOpacity
                        style={styles.missingBtn}
                        onPress={requestMissingProduct}
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name="logo-whatsapp"
                          size={16}
                          color="#FFFFFF"
                        />
                        <Text style={styles.missingBtnText}>
                          +256 777638095
                        </Text>
                        <Ionicons
                          name="arrow-forward"
                          size={14}
                          color="#FFFFFF"
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                </>
              )}
            </>
          ) : null}

          {/* STEP 1 — Details */}
          {step === 1 ? (
            <>
              <Text style={styles.title}>Tell buyers about it</Text>
              <Text style={styles.subtitle}>
                A clear title and stock count help you sell faster.
              </Text>

              {selectedProduct ? (
                <View style={styles.selectedChip}>
                  <Ionicons name="leaf" size={13} color={BRAND_GREEN} />
                  <Text style={styles.selectedChipText}>
                    {selectedProduct.name} • {selectedProduct.category}
                  </Text>
                </View>
              ) : null}

              <Field
                label="Title"
                value={title}
                onChange={setTitle}
                placeholder="Premium dry maize — 50 bags ready"
              />

              <View style={styles.field}>
                <Text style={styles.label}>Description (optional)</Text>
                <View style={[styles.inputContainer, styles.textArea]}>
                  <TextInput
                    style={[styles.input, styles.textAreaInput]}
                    value={description}
                    onChangeText={setDescription}
                    placeholder="Grade, quality, drying method, delivery terms…"
                    placeholderTextColor="#9AA9A0"
                    multiline
                    textAlignVertical="top"
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Quantity"
                    value={quantity}
                    onChange={setQuantity}
                    keyboardType="numeric"
                    placeholder="50"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Unit"
                    value={quantityUnit}
                    onChange={setQuantityUnit}
                    placeholder="bag (100kg)"
                  />
                </View>
              </View>

              <Text style={styles.label}>Availability</Text>
              <View style={styles.chipRow}>
                {AVAILABILITY_OPTIONS.map((o) => {
                  const active = availability === o.key;
                  return (
                    <TouchableOpacity
                      key={o.key}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setAvailability(o.key)}
                      activeOpacity={0.85}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && styles.chipTextActive,
                        ]}
                      >
                        {o.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}

          {/* STEP 2 — Price */}
          {step === 2 ? (
            <>
              <Text style={styles.title}>Set your price</Text>
              <Text style={styles.subtitle}>
                You can always edit this later. Buyers will see the exact
                number.
              </Text>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Price"
                    value={price}
                    onChange={setPrice}
                    keyboardType="numeric"
                    placeholder="180000"
                  />
                </View>
                <View style={{ flex: 0.6 }}>
                  <Field
                    label="Currency"
                    value={currency}
                    onChange={setCurrency}
                    placeholder="UGX"
                  />
                </View>
              </View>

              <Field
                label="Price unit"
                value={priceUnit}
                onChange={setPriceUnit}
                placeholder="bag (100kg)"
              />

              <Field
                label="Minimum order (optional)"
                value={minQuantity}
                onChange={setMinQuantity}
                keyboardType="numeric"
                placeholder="5"
              />

              {price && priceUnit ? (
                <View style={styles.previewCard}>
                  <Text style={styles.previewLabel}>Buyers will see</Text>
                  <Text style={styles.previewPrice}>
                    {currency} {Number(price).toLocaleString('en-US')}
                    <Text style={styles.previewUnit}> / {priceUnit}</Text>
                  </Text>
                  {minQuantity ? (
                    <Text style={styles.previewMin}>
                      Minimum order: {minQuantity}{' '}
                      {quantityUnit || priceUnit}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}

          {/* STEP 3 — Location */}
          {step === 3 ? (
            <>
              <Text style={styles.title}>Where is this product?</Text>
              <Text style={styles.subtitle}>
                We pre-filled this from your profile — edit if needed.
              </Text>

              <Field label="Country" value={country} onChange={setCountry} />
              <Field label="Region" value={region} onChange={setRegion} />
              <Field
                label="District"
                value={district}
                onChange={setDistrict}
                placeholder="Lira"
              />
              <Field
                label="Subcounty"
                value={subcounty}
                onChange={setSubcounty}
              />
              <Field label="Parish" value={parish} onChange={setParish} />
              <Field label="Village" value={village} onChange={setVillage} />

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Latitude (optional)"
                    value={latitude}
                    onChange={setLatitude}
                    keyboardType="numeric"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Longitude (optional)"
                    value={longitude}
                    onChange={setLongitude}
                    keyboardType="numeric"
                  />
                </View>
              </View>
            </>
          ) : null}

          {/* STEP 4 — Photos */}
          {step === 4 ? (
            <>
              <Text style={styles.title}>Add up to 5 photos</Text>
              <Text style={styles.subtitle}>
                Photos build trust. They’re compressed on your phone before
                upload to save data.
              </Text>

              <View style={styles.photoTip}>
                <Ionicons name="flash-outline" size={14} color={BRAND_GREEN} />
                <Text style={styles.photoTipText}>
                  Auto-compressed to ~1600px · JPEG. Saves 80–95% of upload data.
                </Text>
              </View>

              <View style={styles.photoGrid}>
                {photos.map((photo, i) => (
                  <View key={i} style={styles.photoSlot}>
                    {photo?.uri ? (
                      <>
                        <Image
                          source={{ uri: photo.uri }}
                          style={styles.photoImage}
                        />
                        <TouchableOpacity
                          style={styles.photoRemove}
                          onPress={() => removePhotoSlot(i)}
                        >
                          <Ionicons
                            name="close"
                            size={14}
                            color="#FFFFFF"
                          />
                        </TouchableOpacity>
                        {i === 0 ? (
                          <View style={styles.photoCoverTag}>
                            <Text style={styles.photoCoverText}>Cover</Text>
                          </View>
                        ) : null}
                        <View style={styles.photoCompressedTag}>
                          <Ionicons
                            name="checkmark"
                            size={9}
                            color="#FFFFFF"
                          />
                          <Text style={styles.photoCompressedText}>
                            Ready
                          </Text>
                        </View>
                      </>
                    ) : (
                      <TouchableOpacity
                        style={styles.photoAdd}
                        onPress={() => pickPhotoForSlot(i)}
                        activeOpacity={0.85}
                        disabled={preparingPhoto}
                      >
                        {preparingPhoto ? (
                          <ActivityIndicator color={BRAND_GREEN} />
                        ) : (
                          <>
                            <Ionicons
                              name="camera-outline"
                              size={22}
                              color={BRAND_GREEN}
                            />
                            <Text style={styles.photoAddText}>
                              {i === 0 ? 'Cover' : `Photo ${i + 1}`}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>

              <View style={styles.summaryCard}>
                <Text style={styles.summaryTitle}>Ready to publish</Text>
                <SummaryRow
                  label="Product"
                  value={selectedProduct?.name ?? '—'}
                />
                <SummaryRow label="Title" value={title} />
                <SummaryRow
                  label="Quantity"
                  value={`${quantity} ${quantityUnit}`}
                />
                <SummaryRow
                  label="Price"
                  value={`${currency} ${Number(price).toLocaleString(
                    'en-US',
                  )} / ${priceUnit}`}
                />
                <SummaryRow label="District" value={district} />
                <SummaryRow
                  label="Photos"
                  value={`${photos.filter(Boolean).length} added`}
                />
              </View>
            </>
          ) : null}

          {error ? <ErrorBox error={error} /> : null}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: bottomInset }]}>
          {step > 0 ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={goBack}
              disabled={loading}
              activeOpacity={0.85}
            >
              <Ionicons
                name="chevron-back"
                size={18}
                color={BRAND_GREEN}
              />
              <Text style={styles.secondaryBtnText}>Back</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[styles.primaryBtn, loading && styles.disabled]}
            onPress={isLastStep ? submit : goNext}
            disabled={loading || (step === 4 && preparingPhoto)}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.primaryBtnText}>
                  {isLastStep ? 'Publish Listing' : 'Continue'}
                </Text>
                <Ionicons
                  name={
                    isLastStep
                      ? 'cloud-upload-outline'
                      : 'arrow-forward'
                  }
                  size={18}
                  color="#FFFFFF"
                />
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* SUCCESS MODAL */}
      <Modal visible={successVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.successCircle}>
              <Ionicons name="checkmark" size={40} color="#FFFFFF" />
            </View>

            <Text style={styles.modalTitle}>Listing published!</Text>
            <Text style={styles.modalMessage}>
              Your product is now live in the market. Buyers can send you
              inquiries directly.
            </Text>

            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={() => {
                setSuccessVisible(false);
                if (createdListing?.id) {
                  router.replace(`/listing/${createdListing.id}`);
                } else {
                  router.replace('/profile');
                }
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.modalPrimaryText}>View listing</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              onPress={() => {
                setSuccessVisible(false);
                if (createdListing?.id) {
                  router.replace(
                    `/listing/edit?id=${createdListing.id}`,
                  );
                }
              }}
              activeOpacity={0.85}
            >
              <Ionicons
                name="create-outline"
                size={16}
                color={BRAND_GREEN}
              />
              <Text style={styles.modalSecondaryText}>
                Edit / add photos
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalTertiaryBtn}
              onPress={() => {
                setSuccessVisible(false);
                router.replace('/home');
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.modalTertiaryText}>Back to Home</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* =========================================================
   VERIFICATION GATE — copy per state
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
        statusText:
          'You cannot publish products, posts, or listings until the review completes.',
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
        statusText:
          'Publishing is disabled until a valid payment is verified.',
      };
    default:
      return {
        heroBg: '#D78A22',
        icon: 'rocket-outline' as const,
        title: 'Activate your seller account',
        heroText:
          'Publishing is enabled only for verified farmers. Pay the one-time activation fee via MTN MoMo to unlock posting.',
        pillBg: '#FDF3E4',
        pillFg: '#D78A22',
        pillLabel: 'Not activated',
        statusText:
          'You cannot publish products, posts, or listings until verification is complete.',
      };
  }
}

/* =========================================================
   SUB-COMPONENTS
========================================================= */
function ErrorBox({ error }: { error: AppError }) {
  return (
    <View style={styles.errorRow}>
      <Ionicons
        name="alert-circle-outline"
        size={16}
        color="#D45454"
      />
      <View style={{ flex: 1 }}>
        <Text style={styles.errorCode}>{error.code}</Text>
        <Text style={styles.errorText}>{error.message}</Text>
        {error.hint ? (
          <Text style={styles.errorHint}>{error.hint}</Text>
        ) : null}
      </View>
    </View>
  );
}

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
          name={
            done ? 'checkmark' : active ? 'sync' : 'ellipse-outline'
          }
          size={12}
          color="#FFFFFF"
        />
      </View>
      <Text
        style={[
          styles.verifStepText,
          { color: done ? '#1A3326' : '#4B6156' },
        ]}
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

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address' | 'numeric';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#9AA9A0"
          keyboardType={keyboardType}
          autoCapitalize="none"
        />
      </View>
    </View>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue} numberOfLines={1}>
        {value || '—'}
      </Text>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  /* -------- NOTIFICATION BELL -------- */
  bellWrap: {
    position: 'absolute',
    right: 16,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },

  progressWrap: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 4,
    backgroundColor: '#F7FAF8',
  },
  progressBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2EAE5',
  },
  progressBarActive: { backgroundColor: BRAND_GREEN },

  scroll: {
    paddingHorizontal: 24,
    paddingTop: 20,
  },

  title: {
    color: '#102A1C',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: '#728077',
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 4,
  },

  searchWrap: {
    marginTop: 18,
    height: 50,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2EAE5',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#163225' },

  productList: { marginTop: 14, gap: 8 },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    borderRadius: 14,
    padding: 12,
  },
  productRowActive: {
    borderColor: BRAND_GREEN,
    backgroundColor: '#EAF6EE',
  },
  productIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  productName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#102A1C',
  },
  productCategory: {
    fontSize: 11.5,
    color: '#728077',
    marginTop: 2,
  },
  empty: { alignItems: 'center', paddingVertical: 30 },
  emptyText: { color: '#728077', fontSize: 13 },

  /* -------- MISSING PRODUCT — WhatsApp card -------- */
  missingCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 22,
    padding: 14,
    backgroundColor: '#FDF3E4',
    borderWidth: 1,
    borderColor: '#F1DDAF',
    borderRadius: 14,
  },
  missingIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  missingTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#8B5A12',
  },
  missingText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#728077',
    fontWeight: '600',
    marginTop: 4,
  },
  missingBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#25D366',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  missingBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 14,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  selectedChipText: {
    color: BRAND_GREEN,
    fontSize: 12,
    fontWeight: '800',
  },

  field: { marginTop: 18 },
  label: {
    color: '#263D31',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 9,
  },
  inputContainer: {
    height: 56,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 11,
  },
  input: { flex: 1, color: '#163225', fontSize: 15 },
  textArea: { height: 120, alignItems: 'flex-start', paddingVertical: 14 },
  textAreaInput: { minHeight: 90 },
  row2: { flexDirection: 'row', gap: 12 },

  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2EAE5',
    backgroundColor: '#FFFFFF',
  },
  chipActive: {
    backgroundColor: BRAND_GREEN,
    borderColor: BRAND_GREEN,
  },
  chipText: { fontSize: 13, color: '#2A4034', fontWeight: '700' },
  chipTextActive: { color: '#FFFFFF' },

  previewCard: {
    marginTop: 22,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  previewLabel: {
    fontSize: 11,
    color: BRAND_GREEN,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  previewPrice: {
    fontSize: 22,
    fontWeight: '800',
    color: '#102A1C',
    marginTop: 4,
  },
  previewUnit: { fontSize: 14, fontWeight: '700', color: '#728077' },
  previewMin: { fontSize: 12, color: '#728077', marginTop: 4 },

  photoTip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    padding: 10,
    backgroundColor: '#EAF6EE',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CFE7D6',
  },
  photoTipText: {
    flex: 1,
    fontSize: 12,
    color: '#2A4034',
    fontWeight: '600',
    lineHeight: 17,
  },

  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 18,
  },
  photoSlot: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    overflow: 'hidden',
  },
  photoImage: { width: '100%', height: '100%' },
  photoAdd: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoAddText: { fontSize: 11, color: BRAND_GREEN, fontWeight: '700' },
  photoRemove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoCoverTag: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: BRAND_GREEN,
  },
  photoCoverText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  photoCompressedTag: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(15,122,72,0.85)',
  },
  photoCompressedText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  summaryCard: {
    marginTop: 26,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#F4F9F5',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    gap: 10,
  },
  summaryTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: BRAND_GREEN,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#728077',
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 13,
    color: '#102A1C',
    fontWeight: '700',
    maxWidth: '65%',
  },

  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 18,
    padding: 12,
    backgroundColor: '#FBEDED',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F4D4D4',
  },
  errorCode: {
    fontSize: 10,
    fontWeight: '800',
    color: '#D45454',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  errorText: {
    color: '#D45454',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  errorHint: {
    color: '#8C3A3A',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 3,
    lineHeight: 16,
  },

  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
    gap: 10,
  },
  loadingText: { color: '#728077', fontSize: 12.5 },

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
  secondaryBtnText: {
    color: BRAND_GREEN,
    fontSize: 15,
    fontWeight: '800',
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
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  disabled: { opacity: 0.6 },

  guardScroll: {
    paddingHorizontal: 24,
    paddingTop: 8,
  },

  guardHero: {
    alignItems: 'center',
    paddingVertical: 24,
  },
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
  guardRowTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#102A1C',
  },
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
  stepBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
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
  contactTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  contactSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11.5,
    marginTop: 2,
  },

  guardFooterNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    paddingHorizontal: 6,
  },
  guardFooterText: {
    flex: 1,
    fontSize: 12,
    color: '#728077',
    lineHeight: 17,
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
  verifStatusText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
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

  lockedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#F7FAF8',
    padding: 24,
  },
  lockedTitle: { fontSize: 18, fontWeight: '800', color: '#102A1C' },
  lockedText: {
    fontSize: 13,
    color: '#728077',
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 19,
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 30, 18, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  successCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: BRAND_GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#102A1C',
    textAlign: 'center',
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 21,
    color: '#728077',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  modalPrimaryBtn: {
    width: '100%',
    height: 54,
    borderRadius: 16,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  modalPrimaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  modalSecondaryBtn: {
    width: '100%',
    height: 50,
    borderRadius: 16,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  modalSecondaryText: {
    color: BRAND_GREEN,
    fontSize: 14,
    fontWeight: '800',
  },
  modalTertiaryBtn: {
    width: '100%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  modalTertiaryText: {
    color: '#728077',
    fontSize: 13,
    fontWeight: '700',
  },
});