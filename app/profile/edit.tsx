// app/profile/edit.tsx — Edit profile
// • Opens in VIEW mode. Tap Edit to unlock fields, Save changes to persist.
// • Photo upload uses the SAME endpoint as create-user: agrouploadphoto.php
// • After save the store AND local state sync from the API response → instant refresh.
// • Success card includes a guide: if changes don't appear, sign out & back in.
// • Custom styled success cards. Fixed bottom CTA, always safe-area padded.
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useStore } from '../../lib/store';
import { GreenHeader, BRAND_GREEN } from '../../components/GreenHeader';

/* ---------- APIs ---------- */
// Matches create-user flow so the same server file handles both.
const UPLOAD_API = 'https://communitybuzzspace.com/agrouploadphoto.php';
const UPDATE_API = 'https://communitybuzzspace.com/agroupdateuser.php';

type SuccessKind = 'profile' | 'photo';

/* =========================================================
   MAIN
========================================================= */
export default function EditProfileScreen() {
  const { user, signOut } = useAuth();
  const { updateUser } = useStore() as any;
  const insets = useSafeAreaInsets();

  /* mode */
  const [editing, setEditing] = useState(false);
  const [saving, setSaving]   = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  /* local preview while photo uploads */
  const [localPhoto, setLocalPhoto] = useState<string | null>(null);

  /* fields */
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [altPhone, setAltPhone] = useState(user?.alternativePhone ?? '');
  const [farmName, setFarmName] = useState(user?.farmName ?? '');
  const [businessName, setBusinessName] = useState(user?.businessName ?? '');
  const [farmDescription, setFarmDescription] = useState(user?.farmDescription ?? '');
  const [country, setCountry] = useState(user?.country ?? 'Uganda');
  const [region, setRegion] = useState(user?.region ?? '');
  const [district, setDistrict] = useState(user?.district ?? '');
  const [subcounty, setSubcounty] = useState(user?.subcounty ?? '');
  const [parish, setParish] = useState(user?.parish ?? '');
  const [village, setVillage] = useState(user?.village ?? '');

  const isFarmer = user?.role === 'farmer';
  const avatarSource = localPhoto ?? user?.profilePhoto ?? null;

  /* ----- success card state ----- */
  const [successVisible, setSuccessVisible] = useState(false);
  const [successKind, setSuccessKind]       = useState<SuccessKind>('profile');
  const [successTitle, setSuccessTitle]     = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const displayName = useMemo(() => {
    const n = `${firstName} ${lastName}`.trim();
    return n || user?.phone || 'AgroLink user';
  }, [firstName, lastName, user?.phone]);

  /* ---------- auto-sync from store (not while editing) ---------- */
  useEffect(() => {
    if (editing) return;
    setFirstName(user?.firstName ?? '');
    setLastName(user?.lastName ?? '');
    setEmail(user?.email ?? '');
    setAltPhone(user?.alternativePhone ?? '');
    setFarmName(user?.farmName ?? '');
    setBusinessName(user?.businessName ?? '');
    setFarmDescription(user?.farmDescription ?? '');
    setCountry(user?.country ?? 'Uganda');
    setRegion(user?.region ?? '');
    setDistrict(user?.district ?? '');
    setSubcounty(user?.subcounty ?? '');
    setParish(user?.parish ?? '');
    setVillage(user?.village ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user?.firstName, user?.lastName, user?.email, user?.alternativePhone,
    user?.farmName, user?.businessName, user?.farmDescription,
    user?.country, user?.region, user?.district,
    user?.subcounty, user?.parish, user?.village,
    editing,
  ]);

  /* ----- snapshot for cancel ----- */
  const snapshot = () => ({
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    email: user?.email ?? '',
    altPhone: user?.alternativePhone ?? '',
    farmName: user?.farmName ?? '',
    businessName: user?.businessName ?? '',
    farmDescription: user?.farmDescription ?? '',
    country: user?.country ?? 'Uganda',
    region: user?.region ?? '',
    district: user?.district ?? '',
    subcounty: user?.subcounty ?? '',
    parish: user?.parish ?? '',
    village: user?.village ?? '',
  });

  const applySnapshot = () => {
    const s = snapshot();
    setFirstName(s.firstName);
    setLastName(s.lastName);
    setEmail(s.email);
    setAltPhone(s.altPhone);
    setFarmName(s.farmName);
    setBusinessName(s.businessName);
    setFarmDescription(s.farmDescription);
    setCountry(s.country);
    setRegion(s.region);
    setDistrict(s.district);
    setSubcounty(s.subcounty);
    setParish(s.parish);
    setVillage(s.village);
  };

  const onCancel = () => {
    applySnapshot();
    setLocalPhoto(null);
    setEditing(false);
  };

  /* ---------- photo picker ---------- */
  const pickPhoto = async () => {
    if (!editing) return;
    if (!user?.id) {
      Alert.alert('Not signed in', 'Please sign in again.');
      return;
    }

    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Permission needed',
          'Please allow access to your photos to change your profile picture.',
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (result.canceled) return;

      const asset = result.assets?.[0];
      if (!asset?.uri) return;

      setLocalPhoto(asset.uri); // instant preview
      await uploadPhoto(asset.uri, asset.mimeType);
    } catch (e: any) {
      Alert.alert('Could not open photos', e?.message ?? 'Please try again.');
    }
  };

  /* ---------- robust upload ---------- */
  const uploadPhoto = async (uri: string, mime?: string) => {
    if (!user?.id) return;
    setUploadingPhoto(true);

    try {
      const fromUri = (uri.split('.').pop() || '').toLowerCase();
      const fromMime = (mime || '').split('/')[1]?.toLowerCase();
      const rawExt = fromMime || fromUri || 'jpg';
      const ext = ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt)
        ? (rawExt === 'jpeg' ? 'jpg' : rawExt)
        : 'jpg';
      const safeType =
        mime && /^image\/(jpeg|png|webp)$/i.test(mime)
          ? mime
          : `image/${ext === 'jpg' ? 'jpeg' : ext}`;

      const formData = new FormData();
      formData.append('user_id', user.id);
      formData.append('photo', {
        uri,
        type: safeType,
        name: `profile_${user.id}.${ext}`,
      } as any);

      const res = await fetch(UPLOAD_API, {
        method: 'POST',
        body: formData,
        headers: { Accept: 'application/json' },
      });

      const rawText = await res.text();
      let json: any = null;
      try { json = JSON.parse(rawText); } catch { json = null; }

      if (!res.ok || !json?.success || !json?.profile_photo) {
        setLocalPhoto(null);
        let reason: string;
        if (json?.message) reason = json.message;
        else if (res.status === 413) reason = 'That photo is too large. Please choose a smaller one.';
        else if (res.status === 415) reason = 'Only JPG, PNG or WEBP images are allowed.';
        else if (res.status === 404) reason = 'Upload service not found. Please contact support.';
        else if (res.status >= 500) reason = 'Server error. Please try again in a moment.';
        else if (rawText) reason = rawText.slice(0, 140);
        else reason = `Upload failed (${res.status}).`;

        console.warn('[uploadPhoto] failed', res.status, rawText);
        Alert.alert('Upload failed', reason);
        return;
      }

      if (updateUser) {
        await updateUser({ profilePhoto: json.profile_photo });
      }

      setLocalPhoto(null);
      setSuccessKind('photo');
      setSuccessTitle('Photo updated');
      setSuccessMessage('Your new profile picture is live.');
      setSuccessVisible(true);
    } catch (e: any) {
      setLocalPhoto(null);
      console.warn('[uploadPhoto] network error', e);
      Alert.alert('Upload failed', e?.message ?? 'Please check your connection and try again.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  /* ---------- save profile fields ---------- */
  const save = async () => {
    if (!firstName.trim()) {
      Alert.alert('Missing name', 'First name is required.');
      return;
    }
    if (!user?.id) {
      Alert.alert('Not signed in', 'Please sign in again.');
      return;
    }

    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      Alert.alert('Invalid email', 'Please enter a valid email address.');
      return;
    }

    setSaving(true);
    try {
      const body = {
        user_id: user.id,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: trimmedEmail,
        alternative_phone: altPhone.trim(),
        farm_name: farmName.trim(),
        business_name: businessName.trim(),
        farm_description: farmDescription.trim(),
        country: country.trim(),
        region: region.trim(),
        district: district.trim(),
        subcounty: subcounty.trim(),
        parish: parish.trim(),
        village: village.trim(),
      };

      const res = await fetch(UPDATE_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const rawText = await res.text();
      let json: any = null;
      try { json = JSON.parse(rawText); } catch { json = null; }

      if (!res.ok || !json?.success) {
        let reason: string;
        if (json?.message) reason = json.message;
        else if (res.status === 404) reason = 'Account not found. Please sign in again.';
        else if (res.status === 409) reason = 'That email or phone is already in use.';
        else if (res.status >= 500) reason = 'Server error. Please try again in a moment.';
        else if (rawText) reason = rawText.slice(0, 140);
        else reason = `Save failed (${res.status}).`;

        console.warn('[save] failed', res.status, rawText);
        Alert.alert('Could not save', reason);
        return;
      }

      /* 1. Sync store → other screens update instantly */
      if (json.user && updateUser) {
        await updateUser({
          firstName: json.user.first_name,
          lastName: json.user.last_name,
          email: json.user.email,
          profilePhoto: json.user.profile_photo,
          alternativePhone: json.user.alternative_phone,
          farmName: json.user.farm_name,
          businessName: json.user.business_name,
          farmDescription: json.user.farm_description,
          country: json.user.country,
          region: json.user.region,
          district: json.user.district,
          subcounty: json.user.subcounty,
          parish: json.user.parish,
          village: json.user.village,
        });
      }

      /* 2. Local refresh from API response → instant view update */
      if (json.user) {
        setFirstName(json.user.first_name ?? '');
        setLastName(json.user.last_name ?? '');
        setEmail(json.user.email ?? '');
        setAltPhone(json.user.alternative_phone ?? '');
        setFarmName(json.user.farm_name ?? '');
        setBusinessName(json.user.business_name ?? '');
        setFarmDescription(json.user.farm_description ?? '');
        setCountry(json.user.country ?? 'Uganda');
        setRegion(json.user.region ?? '');
        setDistrict(json.user.district ?? '');
        setSubcounty(json.user.subcounty ?? '');
        setParish(json.user.parish ?? '');
        setVillage(json.user.village ?? '');
      }

      setEditing(false);
      setSuccessKind('profile');
      setSuccessTitle('Profile updated');
      setSuccessMessage(json?.message ?? 'Your changes have been saved.');
      setSuccessVisible(true);
    } catch (e: any) {
      console.warn('[save] network error', e);
      Alert.alert('Network error', e?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- primary button ---------- */
  const busy = saving || uploadingPhoto;
  const onPressPrimary = editing ? save : () => setEditing(true);
  const primaryLabel   = editing ? 'Save changes' : 'Edit profile';
  const primaryIcon    = editing ? 'checkmark-outline' : 'create-outline';

  /* ---------- helpers ---------- */
  const displayOr = (v: string | null | undefined, fallback = 'Not set') =>
    v && String(v).trim() ? v : fallback;

  /* ---------- sign out & sign in guide ---------- */
  const onSignOutAndBack = async () => {
    setSuccessVisible(false);
    try {
      if (signOut) await signOut();
    } catch {}
    router.replace('/login' as any);
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader title={editing ? 'Edit profile' : 'Profile details'} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 12) + 120,
          }}
        >
          {/* HERO */}
          <View style={styles.hero}>
            <TouchableOpacity
              activeOpacity={editing ? 0.85 : 1}
              onPress={pickPhoto}
              disabled={!editing || uploadingPhoto}
              style={styles.heroAvatarWrap}
            >
              {avatarSource ? (
                <Image
                  source={{ uri: avatarSource }}
                  style={styles.heroAvatar}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={150}
                />
              ) : (
                <View style={[styles.heroAvatar, styles.heroAvatarFallback]}>
                  <Text style={styles.heroAvatarInitial}>
                    {(firstName?.[0] ?? '').toUpperCase() ||
                      (user?.phone?.[0] ?? 'A').toUpperCase()}
                  </Text>
                </View>
              )}

              {Boolean(Number(user?.isVerified)) && !editing ? (
                <View style={styles.heroVerified}>
                  <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                </View>
              ) : null}

              {editing ? (
                <View style={styles.cameraBadge}>
                  {uploadingPhoto ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Ionicons name="camera" size={16} color="#FFFFFF" />
                  )}
                </View>
              ) : null}
            </TouchableOpacity>

            <Text style={styles.heroName} numberOfLines={1}>{displayName}</Text>
            <View style={styles.heroRoleRow}>
              <Ionicons
                name={isFarmer ? 'leaf' : 'cart-outline'}
                size={11}
                color={BRAND_GREEN}
              />
              <Text style={styles.heroRole}>
                {isFarmer ? 'Farmer' : 'Buyer'}
                {user?.phone ? ` • ${user.phone}` : ''}
              </Text>
            </View>

            {editing ? (
              <Text style={styles.photoHint}>
                Tap the photo to change your profile picture
              </Text>
            ) : null}

            <View style={[styles.modePill, editing && styles.modePillEditing]}>
              <Ionicons
                name={editing ? 'create-outline' : 'lock-closed-outline'}
                size={11}
                color={editing ? '#FFFFFF' : BRAND_GREEN}
              />
              <Text
                style={[styles.modePillText, editing && styles.modePillTextEditing]}
              >
                {editing ? 'Editing — fields unlocked' : 'View only'}
              </Text>
            </View>
          </View>

          {/* PERSONAL */}
          <Text style={styles.sectionTitle}>Personal</Text>
          <View style={styles.block}>
            {editing ? (
              <>
                <EditField label="First name" value={firstName} onChangeText={setFirstName} />
                <EditField label="Last name"  value={lastName}  onChangeText={setLastName} />
                <EditField
                  label="Email"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                <EditField
                  label="Alternative phone"
                  value={altPhone}
                  onChangeText={setAltPhone}
                  keyboardType="phone-pad"
                  last
                />
              </>
            ) : (
              <>
                <ViewField label="First name" value={displayOr(firstName)} />
                <ViewField label="Last name"  value={displayOr(lastName)} />
                <ViewField label="Email"      value={displayOr(email)} />
                <ViewField label="Alternative phone" value={displayOr(altPhone)} last />
              </>
            )}
          </View>

          {/* FARM / BUSINESS */}
          {isFarmer ? (
            <>
              <Text style={styles.sectionTitle}>Farm / business</Text>
              <View style={styles.block}>
                {editing ? (
                  <>
                    <EditField label="Farm name" value={farmName} onChangeText={setFarmName} />
                    <EditField
                      label="Business name"
                      value={businessName}
                      onChangeText={setBusinessName}
                    />
                    <EditField
                      label="About the farm"
                      value={farmDescription}
                      onChangeText={setFarmDescription}
                      multiline
                      last
                    />
                  </>
                ) : (
                  <>
                    <ViewField label="Farm name" value={displayOr(farmName)} />
                    <ViewField label="Business name" value={displayOr(businessName)} />
                    <ViewField
                      label="About the farm"
                      value={displayOr(farmDescription)}
                      last
                    />
                  </>
                )}
              </View>
            </>
          ) : null}

          {/* LOCATION */}
          <Text style={styles.sectionTitle}>Location</Text>
          <View style={styles.block}>
            {editing ? (
              <>
                <EditField label="Country" value={country} onChangeText={setCountry} />
                <EditField label="Region" value={region} onChangeText={setRegion} />
                <EditField label="District" value={district} onChangeText={setDistrict} />
                <EditField label="Subcounty" value={subcounty} onChangeText={setSubcounty} />
                <EditField label="Parish" value={parish} onChangeText={setParish} />
                <EditField label="Village" value={village} onChangeText={setVillage} last />
              </>
            ) : (
              <>
                <ViewField label="Country"   value={displayOr(country)} />
                <ViewField label="Region"    value={displayOr(region)} />
                <ViewField label="District"  value={displayOr(district)} />
                <ViewField label="Subcounty" value={displayOr(subcounty)} />
                <ViewField label="Parish"    value={displayOr(parish)} />
                <ViewField label="Village"   value={displayOr(village)} last />
              </>
            )}
          </View>

          {/* Note */}
          <View style={styles.note}>
            <Ionicons
              name={editing ? 'information-circle-outline' : 'shield-checkmark-outline'}
              size={16}
              color="#4B6156"
            />
            <Text style={styles.noteText}>
              {editing
                ? 'Fields you leave blank will be saved as "Not set". Your phone number cannot be changed here.'
                : 'Your details are read-only. Tap Edit profile below to make changes.'}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* FIXED BOTTOM CTA */}
      <View style={[styles.cta, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity
          style={[styles.saveBtn, busy && { opacity: 0.6 }]}
          onPress={onPressPrimary}
          disabled={busy}
          activeOpacity={0.85}
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name={primaryIcon as any} size={18} color="#FFFFFF" />
              <Text style={styles.saveText}>{primaryLabel}</Text>
            </>
          )}
        </TouchableOpacity>

        {editing ? (
          <TouchableOpacity
            style={styles.secondary}
            onPress={onCancel}
            disabled={busy}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryText}>Cancel</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.secondary}
            onPress={() => router.back()}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryText}>Back</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* SUCCESS CARD */}
      <Modal
        visible={successVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSuccessVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setSuccessVisible(false)}
          />
          <View style={[styles.modalCard, { marginBottom: insets.bottom + 24 }]}>
            <View style={styles.modalCheckRing}>
              <Ionicons
                name={successKind === 'photo' ? 'camera' : 'checkmark'}
                size={34}
                color="#FFFFFF"
              />
            </View>

            <Text style={styles.modalTitle}>{successTitle}</Text>
            <Text style={styles.modalMessage}>{successMessage}</Text>

            {successKind === 'photo' ? (
              <View style={styles.modalPhotoWrap}>
                {avatarSource ? (
                  <Image
                    source={{ uri: avatarSource }}
                    style={styles.modalPhoto}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : null}
              </View>
            ) : (
              <View style={styles.modalUserRow}>
                {avatarSource ? (
                  <Image
                    source={{ uri: avatarSource }}
                    style={styles.modalUserAvatar}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View style={[styles.modalUserAvatar, styles.modalUserAvatarFallback]}>
                    <Text style={styles.modalUserInitial}>
                      {(firstName?.[0] ?? '').toUpperCase() || 'A'}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalUserName} numberOfLines={1}>{displayName}</Text>
                  <Text style={styles.modalUserPhone} numberOfLines={1}>
                    {displayOr(email, user?.phone ?? '')}
                  </Text>
                </View>
              </View>
            )}

            {/* ---- Guide: if it doesn't appear, sign out & back in ---- */}
            <View style={styles.guideBox}>
              <View style={styles.guideIconWrap}>
                <Ionicons name="information-circle-outline" size={16} color={BRAND_GREEN} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.guideTitle}>Not seeing your changes?</Text>
                <Text style={styles.guideText}>
                  Most updates appear right away. If something still looks the
                  same, simply sign out and sign back in — the new profile will
                  load fresh from the server.
                </Text>
                <TouchableOpacity
                  style={styles.guideBtn}
                  onPress={onSignOutAndBack}
                  activeOpacity={0.85}
                >
                  <Ionicons name="log-out-outline" size={14} color={BRAND_GREEN} />
                  <Text style={styles.guideBtnText}>Sign out & sign back in</Text>
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={styles.modalBtn}
              onPress={() => {
                setSuccessVisible(false);
                if (successKind === 'profile') router.back();
              }}
              activeOpacity={0.9}
            >
              <Text style={styles.modalBtnText}>
                {successKind === 'photo' ? 'Continue editing' : 'Done'}
              </Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* =========================================================
   VIEW FIELD
========================================================= */
function ViewField({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const empty = !value || value === 'Not set';
  return (
    <View style={[styles.viewField, last && styles.viewFieldLast]}>
      <Text style={styles.viewFieldLabel}>{label}</Text>
      <Text
        style={[styles.viewFieldValue, empty && styles.viewFieldValueEmpty]}
        numberOfLines={3}
      >
        {value || 'Not set'}
      </Text>
    </View>
  );
}

/* =========================================================
   EDIT FIELD
========================================================= */
function EditField({
  label,
  value,
  onChangeText,
  keyboardType,
  autoCapitalize,
  multiline,
  last,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  keyboardType?: any;
  autoCapitalize?: any;
  multiline?: boolean;
  last?: boolean;
}) {
  return (
    <View style={[styles.editField, last && styles.editFieldLast]}>
      <Text style={styles.editFieldLabel}>{label}</Text>
      <TextInput
        style={[styles.editFieldInput, multiline && styles.editFieldInputMultiline]}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        placeholder="Not set"
        placeholderTextColor="#A0B0A7"
      />
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },

  hero: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1, borderBottomColor: '#E8EFEB',
    paddingHorizontal: 20, paddingTop: 22, paddingBottom: 20,
    gap: 6,
  },
  heroAvatarWrap: { position: 'relative', marginBottom: 6 },
  heroAvatar: {
    width: 92, height: 92, borderRadius: 46,
    backgroundColor: '#EAF0EC',
    borderWidth: 3, borderColor: '#FFFFFF',
  },
  heroAvatarFallback: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: BRAND_GREEN,
  },
  heroAvatarInitial: { color: '#FFFFFF', fontSize: 32, fontWeight: '800' },
  heroVerified: {
    position: 'absolute', right: 0, bottom: 0,
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFFFFF',
  },
  cameraBadge: {
    position: 'absolute', right: -2, bottom: -2,
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  heroName: {
    color: '#1A3326', fontSize: 18, fontWeight: '800',
    letterSpacing: -0.2, maxWidth: '92%', textAlign: 'center',
  },
  heroRoleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroRole: { color: '#7A8A81', fontSize: 12, fontWeight: '600' },
  photoHint: { color: '#7A8A81', fontSize: 11.5, fontWeight: '600', marginTop: 6 },

  modePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 999, marginTop: 8,
  },
  modePillEditing: { backgroundColor: BRAND_GREEN },
  modePillText: { color: BRAND_GREEN, fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  modePillTextEditing: { color: '#FFFFFF' },

  sectionTitle: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    letterSpacing: 0.8, textTransform: 'uppercase',
    paddingHorizontal: 20, marginTop: 22, marginBottom: 8,
  },

  block: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E8EFEB',
    paddingHorizontal: 20,
  },

  viewField: {
    paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#F0F5F2',
  },
  viewFieldLast: { borderBottomWidth: 0 },
  viewFieldLabel: {
    color: '#8C9A93', fontSize: 11, fontWeight: '700',
    letterSpacing: 0.3, textTransform: 'uppercase',
  },
  viewFieldValue: {
    color: '#1A3326', fontSize: 15, fontWeight: '700',
    marginTop: 5, lineHeight: 21,
  },
  viewFieldValueEmpty: { color: '#B9C3BD', fontStyle: 'italic', fontWeight: '600' },

  editField: {
    paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#F0F5F2',
  },
  editFieldLast: { borderBottomWidth: 0 },
  editFieldLabel: { fontSize: 11, color: '#8C9A93', fontWeight: '600' },
  editFieldInput: {
    fontSize: 15, color: '#1A3326', fontWeight: '700',
    marginTop: 4, padding: 0,
  },
  editFieldInputMultiline: { minHeight: 80, paddingTop: 6 },

  note: {
    flexDirection: 'row', gap: 8, alignItems: 'flex-start',
    marginTop: 16, paddingHorizontal: 20,
  },
  noteText: { flex: 1, color: '#4B6156', fontSize: 12, lineHeight: 17 },

  cta: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    paddingHorizontal: 20, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: '#E8EFEB',
    backgroundColor: '#FFFFFF',
  },
  saveBtn: {
    height: 54, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8,
  },
  saveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
  secondary: {
    alignSelf: 'center',
    marginTop: 8, paddingVertical: 8, paddingHorizontal: 16,
  },
  secondaryText: { color: BRAND_GREEN, fontSize: 13, fontWeight: '800' },

  /* Success card */
  modalRoot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6,30,18,0.55)',
  },
  modalCard: {
    width: '92%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 22, paddingTop: 26, paddingBottom: 22,
    alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 }, elevation: 12,
  },
  modalCheckRing: {
    width: 78, height: 78, borderRadius: 39,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: BRAND_GREEN, shadowOpacity: 0.35, shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  modalTitle: {
    marginTop: 18,
    color: '#102A1C', fontSize: 18, fontWeight: '800', letterSpacing: -0.2,
    textAlign: 'center',
  },
  modalMessage: {
    marginTop: 8,
    color: '#4B6156', fontSize: 13.5, lineHeight: 19, textAlign: 'center',
  },

  modalUserRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    alignSelf: 'stretch',
    marginTop: 16, padding: 12,
    backgroundColor: '#F4F9F5',
    borderWidth: 1, borderColor: '#E2EAE5',
    borderRadius: 14,
  },
  modalUserAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EAF0EC' },
  modalUserAvatarFallback: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: BRAND_GREEN,
  },
  modalUserInitial: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  modalUserName: { color: '#1A3326', fontSize: 13.5, fontWeight: '800' },
  modalUserPhone: { color: '#7A8A81', fontSize: 11.5, fontWeight: '600', marginTop: 2 },

  modalPhotoWrap: {
    alignSelf: 'center',
    marginTop: 18,
    padding: 4,
    borderRadius: 60,
    backgroundColor: '#EAF6EE',
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  modalPhoto: {
    width: 112, height: 112, borderRadius: 56,
    backgroundColor: '#EAF0EC',
  },

  /* Guide box inside success card */
  guideBox: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
    padding: 12,
    backgroundColor: '#F4F9F5',
    borderWidth: 1, borderColor: '#DCEAE1',
    borderRadius: 14,
  },
  guideIconWrap: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
    marginTop: 1,
  },
  guideTitle: {
    color: '#102A1C', fontSize: 12.5, fontWeight: '800',
    letterSpacing: 0.1,
  },
  guideText: {
    color: '#4B6156', fontSize: 12, lineHeight: 17, marginTop: 3,
  },
  guideBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#CFE7D6',
  },
  guideBtnText: {
    color: BRAND_GREEN, fontSize: 12, fontWeight: '800',
  },

  modalBtn: {
    marginTop: 16, alignSelf: 'stretch',
    height: 52, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8,
  },
  modalBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
});