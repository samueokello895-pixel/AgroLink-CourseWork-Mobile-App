// app/listing/edit.tsx — edit or delete an existing listing
// • loads photos as thumbnails (~35 KB) not originals (~250 KB+)
// • uploads are server-side compressed to 1280 px JPEG q82
// • delete action inside the same screen with a confirm modal
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../lib/store';
import { GreenHeader, BRAND_GREEN } from '../../components/GreenHeader';

const DETAIL_API = 'https://communitybuzzspace.com/agrodetail.php';
const UPDATE_API = 'https://communitybuzzspace.com/updatelist.php';

const AVAILABILITY_OPTIONS = [
  { key: 'available',    label: 'Available' },
  { key: 'limited',      label: 'Limited' },
  { key: 'out_of_stock', label: 'Out of stock' },
  { key: 'sold',         label: 'Sold' },
] as const;

type Availability = typeof AVAILABILITY_OPTIONS[number]['key'];

type ListingDetail = {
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
  thumbs?: (string | null)[];
  images: string[];
  cover_image: string | null;
  availability: Availability;
  status: string;
  product_name: string;
  product_category: string;
  farmer_id: string;
};

export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving]         = useState(false);
  const [deleting, setDeleting]     = useState(false);
  const [error, setError]           = useState('');
  const [successVisible, setSuccessVisible] = useState(false);
  const [deleteVisible, setDeleteVisible]   = useState(false);

  const [title, setTitle]               = useState('');
  const [description, setDescription]   = useState('');
  const [quantity, setQuantity]         = useState('');
  const [quantityUnit, setQuantityUnit] = useState('');
  const [price, setPrice]               = useState('');
  const [currency, setCurrency]         = useState('UGX');
  const [priceUnit, setPriceUnit]       = useState('');
  const [minQuantity, setMinQuantity]   = useState('');
  const [country, setCountry]           = useState('Uganda');
  const [region, setRegion]             = useState('');
  const [district, setDistrict]         = useState('');
  const [subcounty, setSubcounty]       = useState('');
  const [parish, setParish]             = useState('');
  const [village, setVillage]           = useState('');
  const [latitude, setLatitude]         = useState('');
  const [longitude, setLongitude]       = useState('');
  const [availability, setAvailability] = useState<Availability>('available');

  /* photos: thumbnail URL for existing, local uri for new picks */
  const [photos, setPhotos] = useState<(string | null)[]>([
    null, null, null, null, null,
  ]);
  const [newPhotos, setNewPhotos] = useState<boolean[]>([
    false, false, false, false, false,
  ]);
  const [cleared, setCleared] = useState<boolean[]>([
    false, false, false, false, false,
  ]);

  const [original, setOriginal] = useState<ListingDetail | null>(null);

  /* ---------- LOAD ---------- */
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');

      try {
        const url = `${DETAIL_API}?id=${encodeURIComponent(String(id ?? ''))}`;
        const res = await fetch(url, { headers: { Accept: 'application/json' } });
        const text = await res.text();

        let json: any;
        try { json = JSON.parse(text); }
        catch { setError('Unexpected server response.'); return; }

        if (!json?.success || !json?.listing) {
          setError(json?.message ?? 'Could not load listing.');
          return;
        }

        const l: ListingDetail = json.listing;
        setOriginal(l);

        setTitle(l.title ?? '');
        setDescription(l.description ?? '');
        setQuantity(l.quantity != null ? String(l.quantity) : '');
        setQuantityUnit(l.quantity_unit ?? '');
        setPrice(l.price != null ? String(l.price) : '');
        setCurrency(l.currency || 'UGX');
        setPriceUnit(l.price_unit ?? '');
        setMinQuantity(l.minimum_quantity != null ? String(l.minimum_quantity) : '');
        setCountry(l.country ?? 'Uganda');
        setRegion(l.region ?? '');
        setDistrict(l.district ?? '');
        setSubcounty(l.subcounty ?? '');
        setParish(l.parish ?? '');
        setVillage(l.village ?? '');
        setLatitude(l.latitude != null ? String(l.latitude) : '');
        setLongitude(l.longitude != null ? String(l.longitude) : '');
        setAvailability((l.availability as Availability) ?? 'available');

        /* Prefer thumbnail URLs to keep the edit grid low-data. */
        const t = l.thumbs ?? [];
        const originals = [l.image1, l.image2, l.image3, l.image4, l.image5];
        const display = originals.map((orig, i) => {
          const thumb = t[i] ?? null;
          return thumb ?? orig ?? null;
        });

        setPhotos(display);
        setNewPhotos([false, false, false, false, false]);
        setCleared([false, false, false, false, false]);
      } catch (e: any) {
        setError(e?.message ?? 'Network error.');
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useEffect(() => { load(); }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    const dirty = newPhotos.some(Boolean) || cleared.some(Boolean);
    if (dirty) { setRefreshing(false); return; }
    load(true);
  };

  /* ---------- PICK / REMOVE PHOTOS ---------- */
  const pickPhotoForSlot = async (slot: number) => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { setError('Photo permission is required.'); return; }

    const mediaTypes: any =
      (ImagePicker as any).MediaType?.Images ??
      (ImagePicker as any).MediaTypeOptions?.Images ??
      'images';

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,             // pre-compress on device too
    });

    if (!result.canceled && result.assets[0]) {
      const nextPhotos = [...photos];
      nextPhotos[slot] = result.assets[0].uri;
      setPhotos(nextPhotos);

      const nextNew = [...newPhotos];
      nextNew[slot] = true;
      setNewPhotos(nextNew);

      const nextClear = [...cleared];
      nextClear[slot] = false;
      setCleared(nextClear);

      setError('');
    }
  };

  const removePhotoSlot = (slot: number) => {
    const nextPhotos = [...photos];
    nextPhotos[slot] = null;
    setPhotos(nextPhotos);

    const nextNew = [...newPhotos];
    nextNew[slot] = false;
    setNewPhotos(nextNew);

    const nextClear = [...cleared];
    nextClear[slot] = true;
    setCleared(nextClear);
  };

  /* ---------- SAVE ---------- */
  const save = async () => {
    if (!user) { setError('Sign in required.'); return; }
    if (!original) { setError('Listing not loaded.'); return; }
    if (String(user.id) !== String(original.farmer_id)) {
      setError('You can only edit your own listings.');
      return;
    }
    if (!title.trim()) { setError('Title is required.'); return; }
    if (!price.trim() || !isFinite(Number(price)) || Number(price) <= 0) {
      setError('Price must be a positive number.');
      return;
    }

    setError('');
    setSaving(true);

    try {
      const form = new FormData();
      form.append('action', 'update');
      form.append('listing_id', String(original.id));
      form.append('farmer_id', String(user.id));
      form.append('title', title.trim());
      if (description.trim())  form.append('description', description.trim());
      if (quantity.trim())     form.append('quantity', String(Number(quantity)));
      if (quantityUnit.trim()) form.append('quantity_unit', quantityUnit.trim());
      form.append('price', String(Number(price)));
      form.append('currency', currency.trim() || 'UGX');
      if (priceUnit.trim())    form.append('price_unit', priceUnit.trim());
      if (minQuantity.trim())  form.append('minimum_quantity', String(Number(minQuantity)));
      form.append('country', country.trim() || 'Uganda');
      if (region.trim())       form.append('region', region.trim());
      if (district.trim())     form.append('district', district.trim());
      if (subcounty.trim())    form.append('subcounty', subcounty.trim());
      if (parish.trim())       form.append('parish', parish.trim());
      if (village.trim())      form.append('village', village.trim());
      if (latitude.trim())     form.append('latitude', latitude.trim());
      if (longitude.trim())    form.append('longitude', longitude.trim());
      form.append('availability', availability);
      form.append('status', original.status || 'published');

      photos.forEach((uri, i) => {
        const slot = i + 1;
        if (cleared[i]) { form.append(`clear${slot}`, '1'); return; }
        if (newPhotos[i] && uri) {
          const ext = uri.split('.').pop()?.toLowerCase() ?? 'jpg';
          const mime =
            ext === 'png'  ? 'image/png'  :
            ext === 'webp' ? 'image/webp' :
                             'image/jpeg';
          form.append(`photo${slot}`, {
            uri,
            type: mime,
            name: `listing_${original.id}_${slot}_${Date.now()}.${ext}`,
          } as any);
        }
      });

      const res = await fetch(UPDATE_API, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: form,
      });

      const text = await res.text();
      let json: any;
      try { json = JSON.parse(text); }
      catch { setSaving(false); setError('Unexpected server response.'); return; }

      if (!json?.success) {
        setSaving(false);
        setError(json?.message ?? 'Could not save changes.');
        return;
      }

      setSaving(false);
      setSuccessVisible(true);
    } catch (e: any) {
      setSaving(false);
      setError(e?.message ?? 'Network error. Please try again.');
    }
  };

  /* ---------- DELETE ---------- */
  const confirmDelete = () => setDeleteVisible(true);

  const doDelete = async () => {
    if (!user || !original) return;
    setDeleting(true);
    try {
      const form = new FormData();
      form.append('action', 'delete');
      form.append('listing_id', String(original.id));
      form.append('farmer_id', String(user.id));

      const res = await fetch(UPDATE_API, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: form,
      });

      const text = await res.text();
      let json: any;
      try { json = JSON.parse(text); }
      catch {
        setDeleting(false);
        setDeleteVisible(false);
        Alert.alert('Delete failed', 'Unexpected server response.');
        return;
      }

      if (!json?.success) {
        setDeleting(false);
        setDeleteVisible(false);
        Alert.alert('Delete failed', json?.message ?? 'Please try again.');
        return;
      }

      setDeleting(false);
      setDeleteVisible(false);
      Alert.alert('Listing deleted', 'Your listing has been removed.', [
        { text: 'OK', onPress: () => router.replace('/home') },
      ]);
    } catch (e: any) {
      setDeleting(false);
      setDeleteVisible(false);
      Alert.alert('Delete failed', e?.message ?? 'Please try again.');
    }
  };

  /* ---------- LOCKED ---------- */
  if (!user) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
        <GreenHeader title="Edit listing" />
        <View style={styles.lockedWrap}>
          <Ionicons name="lock-closed-outline" size={42} color="#CFD9D3" />
          <Text style={styles.lockedTitle}>Sign in required</Text>
          <TouchableOpacity
            style={styles.lockedBtn}
            onPress={() => router.replace('/login')}
            activeOpacity={0.85}
          >
            <Text style={styles.lockedBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const bottomInset = Math.max(insets.bottom, 12);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader
        title="Edit listing"
        subtitle={
          original
            ? `${original.product_name} • ${original.product_category}`
            : undefined
        }
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={BRAND_GREEN} />
          <Text style={styles.centerText}>Loading…</Text>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scroll,
              { paddingBottom: 130 + bottomInset },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={BRAND_GREEN}
                colors={[BRAND_GREEN]}
              />
            }
          >
            <Field label="Title" value={title} onChange={setTitle} />

            <View style={styles.field}>
              <Text style={styles.label}>Description</Text>
              <View style={[styles.inputContainer, styles.textArea]}>
                <TextInput
                  style={[styles.input, styles.textAreaInput]}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Describe your product"
                  placeholderTextColor="#9AA9A0"
                  multiline
                  textAlignVertical="top"
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Field label="Quantity" value={quantity} onChange={setQuantity} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Unit" value={quantityUnit} onChange={setQuantityUnit} />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Field label="Price" value={price} onChange={setPrice} keyboardType="numeric" />
              </View>
              <View style={{ flex: 0.6 }}>
                <Field label="Currency" value={currency} onChange={setCurrency} />
              </View>
            </View>

            <Field label="Price unit" value={priceUnit} onChange={setPriceUnit} />
            <Field label="Minimum order" value={minQuantity} onChange={setMinQuantity} keyboardType="numeric" />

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
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {o.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Field label="Country" value={country} onChange={setCountry} />
            <Field label="Region" value={region} onChange={setRegion} />
            <Field label="District" value={district} onChange={setDistrict} />
            <Field label="Subcounty" value={subcounty} onChange={setSubcounty} />
            <Field label="Parish" value={parish} onChange={setParish} />
            <Field label="Village" value={village} onChange={setVillage} />

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Field label="Latitude" value={latitude} onChange={setLatitude} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Longitude" value={longitude} onChange={setLongitude} keyboardType="numeric" />
              </View>
            </View>

            {/* Photos */}
            <Text style={styles.sectionTitle}>Photos</Text>
            <Text style={styles.sectionHint}>
              Tap to replace or remove. The first photo is the cover.
              Uploads are auto-compressed to 1280 px to save data.
            </Text>

            <View style={styles.photoGrid}>
              {photos.map((uri, i) => {
                const isNew = newPhotos[i];
                const isCleared = cleared[i];
                return (
                  <View key={i} style={styles.photoSlot}>
                    {uri && !isCleared ? (
                      <>
                        <Image source={{ uri }} style={styles.photoImage} />
                        <TouchableOpacity
                          style={styles.photoRemove}
                          onPress={() => removePhotoSlot(i)}
                        >
                          <Ionicons name="close" size={14} color="#FFFFFF" />
                        </TouchableOpacity>
                        {i === 0 ? (
                          <View style={styles.photoCoverTag}>
                            <Text style={styles.photoCoverText}>Cover</Text>
                          </View>
                        ) : null}
                        {isNew ? (
                          <View style={styles.photoNewTag}>
                            <Text style={styles.photoNewText}>New</Text>
                          </View>
                        ) : null}
                      </>
                    ) : (
                      <TouchableOpacity
                        style={styles.photoAdd}
                        onPress={() => pickPhotoForSlot(i)}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="camera-outline" size={22} color={BRAND_GREEN} />
                        <Text style={styles.photoAddText}>
                          {i === 0 ? 'Cover' : `Photo ${i + 1}`}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>

            {error ? (
              <View style={styles.errorRow}>
                <Ionicons name="alert-circle-outline" size={15} color="#D45454" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Danger zone */}
            <View style={styles.dangerZone}>
              <Text style={styles.dangerTitle}>Danger zone</Text>
              <Text style={styles.dangerHint}>
                Deleting removes this listing from the feed and search. This cannot be undone.
              </Text>
              <TouchableOpacity
                style={[styles.deleteBtn, deleting && { opacity: 0.6 }]}
                onPress={confirmDelete}
                disabled={deleting || saving}
                activeOpacity={0.85}
              >
                {deleting ? (
                  <ActivityIndicator color="#D45454" />
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={18} color="#D45454" />
                    <Text style={styles.deleteBtnText}>Delete listing</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>

          {/* Fixed footer */}
          <View style={[styles.footer, { paddingBottom: bottomInset }]}>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => router.back()}
              disabled={saving || deleting}
              activeOpacity={0.85}
            >
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.primaryBtn, (saving || deleting) && styles.disabled]}
              onPress={save}
              disabled={saving || deleting}
              activeOpacity={0.85}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Text style={styles.primaryBtnText}>Save changes</Text>
                  <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* SUCCESS MODAL */}
      <Modal visible={successVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.successCircle}>
              <Ionicons name="checkmark" size={40} color="#FFFFFF" />
            </View>
            <Text style={styles.modalTitle}>Changes saved</Text>
            <Text style={styles.modalMessage}>
              Your listing has been updated.
            </Text>
            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={() => { setSuccessVisible(false); router.back(); }}
              activeOpacity={0.85}
            >
              <Text style={styles.modalPrimaryText}>Back to listing</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* DELETE CONFIRM MODAL */}
      <Modal
        visible={deleteVisible}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!deleting) setDeleteVisible(false); }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.deleteCircle}>
              <Ionicons name="trash-outline" size={36} color="#FFFFFF" />
            </View>
            <Text style={styles.modalTitle}>Delete this listing?</Text>
            <Text style={styles.modalMessage}>
              {original?.title ? `"${original.title}" ` : ''}will be removed from
              the feed and search results. This action cannot be undone.
            </Text>

            <View style={styles.modalRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setDeleteVisible(false)}
                disabled={deleting}
                activeOpacity={0.85}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalDeleteBtn, deleting && { opacity: 0.6 }]}
                onPress={doDelete}
                disabled={deleting}
                activeOpacity={0.85}
              >
                {deleting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.modalDeleteText}>Delete</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* ---------- Field ---------- */
function Field({
  label,
  value,
  onChange,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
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
          placeholderTextColor="#9AA9A0"
          keyboardType={keyboardType}
          autoCapitalize="none"
        />
      </View>
    </View>
  );
}

/* ---------- Styles ---------- */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  centerText: { color: '#728077', fontSize: 13 },

  scroll: { paddingHorizontal: 24, paddingTop: 20 },

  field: { marginTop: 16 },
  label: { color: '#263D31', fontSize: 14, fontWeight: '700', marginBottom: 8 },
  inputContainer: {
    height: 54,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2EAE5',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  input: { flex: 1, color: '#163225', fontSize: 15 },
  textArea: { height: 110, alignItems: 'flex-start', paddingVertical: 12 },
  textAreaInput: { minHeight: 80 },
  row2: { flexDirection: 'row', gap: 12 },

  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#263D31',
    marginTop: 24,
    marginBottom: 4,
  },
  sectionHint: { fontSize: 12, color: '#728077', marginBottom: 12, lineHeight: 17 },

  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2EAE5',
    backgroundColor: '#FFFFFF',
  },
  chipActive: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },
  chipText: { fontSize: 12.5, color: '#2A4034', fontWeight: '700' },
  chipTextActive: { color: '#FFFFFF' },

  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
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
  photoAdd: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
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
  photoCoverText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  photoNewTag: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#D78A22',
  },
  photoNewText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },

  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    padding: 12,
    backgroundColor: '#FBEDED',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F4D4D4',
  },
  errorText: { color: '#D45454', fontSize: 13, fontWeight: '600', flex: 1 },

  /* Danger zone */
  dangerZone: {
    marginTop: 32,
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#F4D4D4',
  },
  dangerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#D45454',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  dangerHint: {
    fontSize: 12.5,
    color: '#A05A5A',
    lineHeight: 18,
    marginBottom: 14,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D45454',
  },
  deleteBtnText: {
    color: '#D45454',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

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
    height: 54,
    paddingHorizontal: 20,
    borderRadius: 16,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: BRAND_GREEN, fontSize: 15, fontWeight: '800' },
  primaryBtn: {
    flex: 1,
    height: 54,
    borderRadius: 16,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  disabled: { opacity: 0.6 },

  lockedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  lockedTitle: { fontSize: 18, fontWeight: '800', color: '#102A1C' },
  lockedBtn: {
    marginTop: 8,
    height: 50,
    paddingHorizontal: 30,
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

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
  },
  deleteCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#D45454',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#102A1C', textAlign: 'center' },
  modalMessage: {
    fontSize: 14,
    color: '#728077',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
    lineHeight: 20,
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
  modalPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  modalRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#F1F5F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { color: '#4B6156', fontSize: 14, fontWeight: '800' },
  modalDeleteBtn: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#D45454',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modalDeleteText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});