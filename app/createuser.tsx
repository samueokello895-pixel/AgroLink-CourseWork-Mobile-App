// app/createuser.tsx
// • A4-document look: flat white fields, thin hairline dividers, no cards/shadows
// • Calendar picker for Date of Birth (native wheel on iOS, dialog on Android)
// • Gender dropdown selector (custom modal, no extra dependency)
// • Email, Date of Birth, and Gender are MANDATORY
// • Red asterisks (*) on every required field label
// • Inline red borders + error messages when a field fails validation
// • Footer hugs the phone's bottom nav (never floats high, never cut off)
// • Custom success card + compressed images + production error codes.
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../lib/store';
import { saveSession } from '../lib/session';
import type { AgroUser, UserRole } from '../lib/types';

/* ---------- endpoints ---------- */
const CREATE_USER_URL  = 'https://communitybuzzspace.com/agrocreateuser.php';
const UPLOAD_PHOTO_URL = 'https://communitybuzzspace.com/agrouploadphoto.php';

/* ---------- brand ---------- */
const BRAND_GREEN = '#0F7A48';
const BRAND_RED   = '#D45454';
const HAIRLINE    = '#E4E9E6';

/* =========================================================
   RAW USER
========================================================= */
type RawUser = {
  id: string;
  phone: string;
  email: string | null;
  first_name: string;
  last_name: string | null;
  profile_photo: string | null;
  role: UserRole;
  business_name: string | null;
  farm_name: string | null;
  farm_description: string | null;
  alternative_phone: string | null;
  country: string;
  region: string | null;
  district: string | null;
  county: string | null;
  subcounty: string | null;
  parish: string | null;
  village: string | null;
  address: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  gender: string | null;
  date_of_birth: string | null;
  is_verified: number | string;
  verification_status: 'pending' | 'verified' | 'rejected';
  status: 'active' | 'suspended' | 'blocked';
  phone_verified: number | string;
  email_verified: number | string;
  last_login_at?: string | null;
  created_at: string;
  updated_at?: string | null;
};

function mapUser(raw: RawUser): AgroUser {
  return {
    id: raw.id,
    phone: raw.phone,
    email: raw.email ?? null,
    firstName: raw.first_name,
    lastName: raw.last_name ?? null,
    profilePhoto: raw.profile_photo ?? null,
    role: raw.role,
    businessName: raw.business_name ?? null,
    farmName: raw.farm_name ?? null,
    farmDescription: raw.farm_description ?? null,
    alternativePhone: raw.alternative_phone ?? null,
    country: raw.country ?? 'Uganda',
    region: raw.region ?? null,
    district: raw.district ?? null,
    county: raw.county ?? null,
    subcounty: raw.subcounty ?? null,
    parish: raw.parish ?? null,
    village: raw.village ?? null,
    address: raw.address ?? null,
    latitude: raw.latitude != null ? Number(raw.latitude) : null,
    longitude: raw.longitude != null ? Number(raw.longitude) : null,
    gender: raw.gender ?? null,
    dateOfBirth: raw.date_of_birth ?? null,
    isVerified: Boolean(Number(raw.is_verified)),
    verificationStatus: raw.verification_status,
    status: raw.status,
    phoneVerified: Boolean(Number(raw.phone_verified)),
    emailVerified: Boolean(Number(raw.email_verified)),
    lastLoginAt: raw.last_login_at ?? null,
    createdAt: raw.created_at,
  };
}

/* =========================================================
   STEP CONFIG
========================================================= */
type Step = 0 | 1 | 2 | 3 | 4;
const STEP_LABELS = ['Personal', 'Role', 'Farm', 'Location', 'Photo'];

/* =========================================================
   FIELD ERROR TYPES
========================================================= */
type FieldErrors = Record<string, string | undefined>;

/* =========================================================
   SCREEN
========================================================= */
export default function CreateUserScreen() {
  const { setUser } = useAuth();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView | null>(null);

  const [step, setStep] = useState<Step>(0);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(false);
  const [successVisible, setSuccessVisible] = useState(false);
  const [createdUser, setCreatedUser] = useState<AgroUser | null>(null);

  // Step 1 — personal
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  // Date picker
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [tempDate, setTempDate] = useState<Date>(new Date(2000, 0, 1));

  // Gender picker
  const [showGenderPicker, setShowGenderPicker] = useState(false);

  // Step 2 — role
  const [role, setRole] = useState<UserRole>('farmer');

  // Step 3 — farm
  const [farmName, setFarmName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [farmDescription, setFarmDescription] = useState('');

  // Step 4 — location
  const [country, setCountry] = useState('Uganda');
  const [region, setRegion] = useState('');
  const [district, setDistrict] = useState('');
  const [county, setCounty] = useState('');
  const [subcounty, setSubcounty] = useState('');
  const [parish, setParish] = useState('');
  const [village, setVillage] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');

  // Step 5 — photo
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  /* ---------- clear a single field's error as the user types ---------- */
  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  /* =========================================================
     VALIDATION
  ========================================================= */
  const validateStep = (s: Step): string | null => {
    const errs: FieldErrors = {};

    if (s === 0) {
      if (!firstName.trim()) errs.firstName = 'First name is required';
      if (phone.trim().length < 9) errs.phone = 'Enter a valid phone number';
      if (!email.trim()) errs.email = 'Email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
        errs.email = 'Enter a valid email address';
      if (!gender.trim()) errs.gender = 'Please select your gender';
      if (!dateOfBirth.trim()) errs.dateOfBirth = 'Date of birth is required';
      if (password.length < 6) errs.password = 'At least 6 characters';
      if (!confirmPassword) errs.confirmPassword = 'Confirm your password';
      else if (password !== confirmPassword)
        errs.confirmPassword = 'Passwords do not match';
    }
    if (s === 1) {
      if (role !== 'farmer' && role !== 'buyer') errs.role = 'Please choose a role';
    }
    if (s === 2) {
      if (role === 'farmer' && !farmName.trim() && !businessName.trim())
        errs.farmName = 'Farmers must provide a farm or business name';
    }
    if (s === 3) {
      if (!country.trim()) errs.country = 'Country is required';
      if (!district.trim()) errs.district = 'District is required';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return Object.values(errs)[0] || 'Please fix the highlighted fields.';
    }
    setFieldErrors({});
    return null;
  };

  const goNext = () => {
    const err = validateStep(step);
    if (err) return setError(err);
    setError('');

    if (step === 1 && role === 'buyer') {
      setStep(3);
      return;
    }
    setStep((s) => (s + 1) as Step);
  };

  const goBack = () => {
    setError('');
    setFieldErrors({});
    if (step === 3 && role === 'buyer') {
      setStep(1);
      return;
    }
    if (step === 0) {
      router.back();
      return;
    }
    setStep((s) => (s - 1) as Step);
  };

  /* =========================================================
     DATE PICKER
  ========================================================= */
  const openDatePicker = () => {
    if (dateOfBirth) {
      const parsed = new Date(dateOfBirth);
      if (!isNaN(parsed.getTime())) setTempDate(parsed);
    }
    setShowDatePicker(true);
  };

  const onDateChange = (_: any, selected?: Date) => {
    if (Platform.OS === 'android') setShowDatePicker(false);
    if (!selected) return;
    setTempDate(selected);
    const iso = selected.toISOString().split('T')[0];
    setDateOfBirth(iso);
    clearFieldError('dateOfBirth');
    if (error) setError('');
  };

  const confirmDateIOS = () => {
    const iso = tempDate.toISOString().split('T')[0];
    setDateOfBirth(iso);
    clearFieldError('dateOfBirth');
    setShowDatePicker(false);
    if (error) setError('');
  };

  const dateDisplay = dateOfBirth || '';

  /* =========================================================
     GENDER PICKER
  ========================================================= */
  const chooseGender = (g: string) => {
    setGender(g);
    clearFieldError('gender');
    setShowGenderPicker(false);
    if (error) setError('');
  };

  /* =========================================================
     PHOTO PICKING (compressed)
  ========================================================= */
  const pickFromLibrary = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      setError('Photo permission is required to upload a picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      exif: false,
    });
    if (!result.canceled && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
      setError('');
    }
  };

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      setError('Camera permission is required to take a photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      exif: false,
    });
    if (!result.canceled && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
      setError('');
    }
  };

  /* =========================================================
     SUBMIT
  ========================================================= */
  const submit = async () => {
    setError('');
    setLoading(true);

    try {
      const createRes = await fetch(CREATE_USER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          phone: phone.trim(),
          password,
          first_name: firstName.trim(),
          last_name: lastName.trim() || null,
          email: email.trim() || null,
          role,
          alternative_phone: altPhone.trim() || null,
          gender: gender.trim() || null,
          date_of_birth: dateOfBirth.trim() || null,

          farm_name: role === 'farmer' ? farmName.trim() || null : null,
          business_name: role === 'farmer' ? businessName.trim() || null : null,
          farm_description: role === 'farmer' ? farmDescription.trim() || null : null,

          country: country.trim() || 'Uganda',
          region: region.trim() || null,
          district: district.trim() || null,
          county: county.trim() || null,
          subcounty: subcounty.trim() || null,
          parish: parish.trim() || null,
          village: village.trim() || null,
          address: address.trim() || null,
          latitude: latitude.trim() || null,
          longitude: longitude.trim() || null,
        }),
      });

      const createText = await createRes.text();
      let createJson: any = null;
      try { createJson = JSON.parse(createText); } catch { createJson = null; }

      if (!createRes.ok || !createJson?.success || !createJson?.user) {
        let reason: string;
        if (createJson?.message) reason = createJson.message;
        else if (createRes.status === 409)
          reason = 'That phone number or email is already registered.';
        else if (createRes.status === 400)
          reason = 'Please check the form and try again.';
        else if (createRes.status >= 500)
          reason = 'Server error. Please try again in a moment.';
        else if (createText) reason = createText.slice(0, 140);
        else reason = `Could not create account (${createRes.status}).`;

        console.warn('[createUser] failed', createRes.status, createText);
        setLoading(false);
        setError(reason);
        return;
      }

      let user = mapUser(createJson.user as RawUser);

      if (photoUri) {
        try {
          const fromUri = (photoUri.split('.').pop() || '').toLowerCase();
          const ext = ['jpg', 'jpeg', 'png', 'webp'].includes(fromUri)
            ? (fromUri === 'jpeg' ? 'jpg' : fromUri)
            : 'jpg';
          const safeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;

          const formData = new FormData();
          formData.append('user_id', user.id);
          formData.append('photo', {
            uri: photoUri,
            type: safeType,
            name: `profile_${user.id}.${ext}`,
          } as any);

          const uploadRes = await fetch(UPLOAD_PHOTO_URL, {
            method: 'POST',
            body: formData,
            headers: { Accept: 'application/json' },
          });
          const uploadText = await uploadRes.text();
          let uploadJson: any = null;
          try { uploadJson = JSON.parse(uploadText); } catch { uploadJson = null; }

          if (uploadRes.ok && uploadJson?.success && uploadJson.profile_photo) {
            user = { ...user, profilePhoto: uploadJson.profile_photo };
          } else {
            console.warn('[uploadPhoto] failed', uploadRes.status, uploadText);
          }
        } catch (e) {
          console.warn('[uploadPhoto] network error', e);
        }
      }

      await saveSession(user);
      setUser(user);
      setCreatedUser(user);
      setLoading(false);
      setSuccessVisible(true);
    } catch (e: any) {
      setLoading(false);
      setError(e?.message ?? 'Network error. Please try again.');
    }
  };

  const isLastStep = step === 4;

  /* =========================================================
     RENDER
  ========================================================= */
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />

      {/* FIXED GREEN HEADER */}
      <View style={[styles.greenHeader, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={goBack} activeOpacity={0.85}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.headerStep}>Step {step + 1} of 5</Text>
            <Text style={styles.headerTitle}>{STEP_LABELS[step]}</Text>
          </View>
          <View style={styles.headerIcon}>
            <Ionicons name="leaf" size={18} color={BRAND_GREEN} />
          </View>
        </View>

        <View style={styles.progressWrap}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View
              key={i}
              style={[styles.progressBar, i <= step && styles.progressBarActive]}
            />
          ))}
        </View>
      </View>

      {/* BODY */}
      <KeyboardAvoidingView
        style={styles.body}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          {/* ============ STEP 1 — PERSONAL ============ */}
          {step === 0 ? (
            <>
              <View style={styles.docHeader}>
                <Text style={styles.docTitle}>Tell us about you</Text>
                <Text style={styles.docSubtitle}>
                  Basic details to set up your AgroLink account. Fields marked
                  <Text style={{ color: BRAND_RED, fontWeight: '800' }}> * </Text>
                  are required.
                </Text>
              </View>

              <Text style={styles.sectionTitle}>Personal</Text>
              <View style={styles.docBlock}>
                <LineField
                  label="First name"
                  required
                  value={firstName}
                  onChangeText={(v) => { setFirstName(v); clearFieldError('firstName'); if (error) setError(''); }}
                  placeholder="John"
                  error={fieldErrors.firstName}
                />
                <LineField
                  label="Last name"
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Okello"
                />
                <LineField
                  label="Phone number"
                  required
                  value={phone}
                  onChangeText={(v) => { setPhone(v); clearFieldError('phone'); if (error) setError(''); }}
                  keyboardType="phone-pad"
                  placeholder="0770 000 000"
                  error={fieldErrors.phone}
                />
                <LineField
                  label="Alternative phone"
                  value={altPhone}
                  onChangeText={setAltPhone}
                  keyboardType="phone-pad"
                  placeholder="0750 000 000"
                />
                <LineField
                  label="Email"
                  required
                  value={email}
                  onChangeText={(v) => { setEmail(v); clearFieldError('email'); if (error) setError(''); }}
                  keyboardType="email-address"
                  placeholder="you@example.com"
                  error={fieldErrors.email}
                />
                <DateLineField
                  label="Date of birth"
                  required
                  value={dateDisplay}
                  placeholder="Tap to choose"
                  onPress={openDatePicker}
                  error={fieldErrors.dateOfBirth}
                  last
                />
              </View>

              <Text style={styles.sectionTitle}>Gender</Text>
              <View style={styles.docBlock}>
                <SelectLineField
                  label="Gender"
                  required
                  value={gender}
                  placeholder="Tap to select"
                  onPress={() => setShowGenderPicker(true)}
                  error={fieldErrors.gender}
                  last
                />
              </View>

              <Text style={styles.sectionTitle}>Security</Text>
              <View style={styles.docBlock}>
                <PasswordLineField
                  label="Password"
                  required
                  value={password}
                  onChangeText={(v) => { setPassword(v); clearFieldError('password'); if (error) setError(''); }}
                  placeholder="At least 6 characters"
                  show={showPassword}
                  onToggle={() => setShowPassword((s) => !s)}
                  error={fieldErrors.password}
                />
                <PasswordLineField
                  label="Confirm password"
                  required
                  value={confirmPassword}
                  onChangeText={(v) => { setConfirmPassword(v); clearFieldError('confirmPassword'); if (error) setError(''); }}
                  placeholder="Re-enter password"
                  show={showConfirm}
                  onToggle={() => setShowConfirm((s) => !s)}
                  error={fieldErrors.confirmPassword}
                  last
                />
              </View>
            </>
          ) : null}

          {/* ============ STEP 2 — ROLE ============ */}
          {step === 1 ? (
            <>
              <View style={styles.docHeader}>
                <Text style={styles.docTitle}>How will you use AgroLink?</Text>
                <Text style={styles.docSubtitle}>Pick one. You can't change this later.</Text>
              </View>

              <View style={styles.roleGrid}>
                <RoleCard
                  active={role === 'farmer'}
                  icon="leaf-outline"
                  title="I am a Farmer"
                  description="Post produce, manage listings, and receive inquiries."
                  onPress={() => setRole('farmer')}
                />
                <RoleCard
                  active={role === 'buyer'}
                  icon="cart-outline"
                  title="I am a Buyer"
                  description="Browse listings, contact farmers, and follow prices."
                  onPress={() => setRole('buyer')}
                />
              </View>
            </>
          ) : null}

          {/* ============ STEP 3 — FARM ============ */}
          {step === 2 ? (
            <>
              <View style={styles.docHeader}>
                <Text style={styles.docTitle}>Your farm or business</Text>
                <Text style={styles.docSubtitle}>Buyers will see this on your listings.</Text>
              </View>

              <Text style={styles.sectionTitle}>Identity</Text>
              <View style={styles.docBlock}>
                <LineField
                  label="Farm name"
                  required={role === 'farmer'}
                  value={farmName}
                  onChangeText={(v) => { setFarmName(v); clearFieldError('farmName'); if (error) setError(''); }}
                  placeholder="Okello Mixed Farm"
                  error={fieldErrors.farmName}
                />
                <LineField
                  label="Business name"
                  value={businessName}
                  onChangeText={setBusinessName}
                  placeholder="Okello Produce Ltd"
                  last
                />
              </View>

              <Text style={styles.sectionTitle}>About the farm</Text>
              <View style={styles.docBlock}>
                <LineField
                  label="Description"
                  value={farmDescription}
                  onChangeText={setFarmDescription}
                  placeholder="What do you grow or sell?"
                  multiline
                  last
                />
              </View>
            </>
          ) : null}

          {/* ============ STEP 4 — LOCATION ============ */}
          {step === 3 ? (
            <>
              <View style={styles.docHeader}>
                <Text style={styles.docTitle}>Where are you located?</Text>
                <Text style={styles.docSubtitle}>Helps buyers and farmers find you nearby.</Text>
              </View>

              <Text style={styles.sectionTitle}>Region</Text>
              <View style={styles.docBlock}>
                <LineField label="Country" required value={country} onChangeText={(v) => { setCountry(v); clearFieldError('country'); if (error) setError(''); }} placeholder="Uganda" error={fieldErrors.country} />
                <LineField label="Region" value={region} onChangeText={setRegion} placeholder="Northern" />
                <LineField label="District" required value={district} onChangeText={(v) => { setDistrict(v); clearFieldError('district'); if (error) setError(''); }} placeholder="Lira" error={fieldErrors.district} />
                <LineField label="County" value={county} onChangeText={setCounty} placeholder="Erute" last />
              </View>

              <Text style={styles.sectionTitle}>Locality</Text>
              <View style={styles.docBlock}>
                <LineField label="Subcounty" value={subcounty} onChangeText={setSubcounty} placeholder="Adyel" />
                <LineField label="Parish" value={parish} onChangeText={setParish} />
                <LineField label="Village" value={village} onChangeText={setVillage} last />
              </View>

              <Text style={styles.sectionTitle}>Address</Text>
              <View style={styles.docBlock}>
                <LineField
                  label="Landmark / plot / road"
                  value={address}
                  onChangeText={setAddress}
                  placeholder="Plot number, landmark, road..."
                  multiline
                  last
                />
              </View>

              <Text style={styles.sectionTitle}>Coordinates</Text>
              <View style={styles.docBlock}>
                <LineField
                  label="Latitude"
                  value={latitude}
                  onChangeText={setLatitude}
                  keyboardType="numeric"
                  placeholder="2.2499"
                />
                <LineField
                  label="Longitude"
                  value={longitude}
                  onChangeText={setLongitude}
                  keyboardType="numeric"
                  placeholder="32.8998"
                  last
                />
              </View>
            </>
          ) : null}

          {/* ============ STEP 5 — PHOTO ============ */}
          {step === 4 ? (
            <>
              <View style={styles.docHeader}>
                <Text style={styles.docTitle}>Add a profile photo</Text>
                <Text style={styles.docSubtitle}>
                  Optional but recommended. Farmers with a photo get more inquiries.
                </Text>
              </View>

              <View style={styles.photoWrap}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.photo} />
                ) : (
                  <View style={styles.photoPlaceholder}>
                    <Ionicons name="person" size={56} color="#CFD9D3" />
                  </View>
                )}
              </View>

              <TouchableOpacity style={styles.photoBtn} onPress={pickFromLibrary} activeOpacity={0.85}>
                <Ionicons name="images-outline" size={18} color={BRAND_GREEN} />
                <Text style={styles.photoBtnText}>Choose from library</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.photoBtn} onPress={takePhoto} activeOpacity={0.85}>
                <Ionicons name="camera-outline" size={18} color={BRAND_GREEN} />
                <Text style={styles.photoBtnText}>Take a photo</Text>
              </TouchableOpacity>

              {photoUri ? (
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => setPhotoUri(null)}
                  activeOpacity={0.85}
                >
                  <Ionicons name="trash-outline" size={16} color={BRAND_RED} />
                  <Text style={styles.removeText}>Remove photo</Text>
                </TouchableOpacity>
              ) : null}

              <Text style={styles.sectionTitle}>Summary</Text>
              <View style={styles.docBlock}>
                <SummaryRow label="Name" value={`${firstName} ${lastName}`.trim()} />
                <SummaryRow label="Phone" value={phone} />
                <SummaryRow label="Email" value={email} />
                <SummaryRow label="Gender" value={gender} />
                <SummaryRow label="Birth date" value={dateOfBirth} />
                <SummaryRow label="Role" value={role === 'farmer' ? 'Farmer' : 'Buyer'} />
                {role === 'farmer' ? (
                  <SummaryRow label="Farm" value={farmName || businessName} />
                ) : null}
                <SummaryRow label="District" value={district} last />
              </View>
            </>
          ) : null}

          {error ? (
            <View style={styles.errorRow}>
              <Ionicons name="alert-circle-outline" size={15} color={BRAND_RED} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </ScrollView>

        {/* BOTTOM BAR — hugs the phone's bottom nav */}
        <View
          style={[
            styles.footer,
            { paddingBottom: (insets.bottom > 0 ? insets.bottom : 8) + 6 },
          ]}
        >
          {step > 0 ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={goBack}
              disabled={loading}
              activeOpacity={0.85}
            >
              <Ionicons name="chevron-back" size={18} color={BRAND_GREEN} />
              <Text style={styles.secondaryBtnText}>Back</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[styles.primaryBtn, loading && styles.disabled]}
            onPress={isLastStep ? submit : goNext}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.primaryBtnText}>
                  {isLastStep ? 'Create Account' : 'Continue'}
                </Text>
                <Ionicons
                  name={isLastStep ? 'checkmark' : 'arrow-forward'}
                  size={18}
                  color="#FFFFFF"
                />
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* DATE PICKER — Android native dialog */}
      {Platform.OS === 'android' && showDatePicker ? (
        <DateTimePicker
          value={tempDate}
          mode="date"
          display="default"
          onChange={onDateChange}
          maximumDate={new Date()}
          minimumDate={new Date(1900, 0, 1)}
        />
      ) : null}

      {/* DATE PICKER — iOS bottom-sheet */}
      {Platform.OS === 'ios' ? (
        <Modal
          visible={showDatePicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowDatePicker(false)}
        >
          <View style={styles.pickerModalRoot}>
            <Pressable
              style={styles.pickerBackdrop}
              onPress={() => setShowDatePicker(false)}
            />
            <View style={[styles.pickerSheet, { paddingBottom: insets.bottom + 12 }]}>
              <View style={styles.pickerHeader}>
                <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                  <Text style={styles.pickerCancel}>Cancel</Text>
                </TouchableOpacity>
                <Text style={styles.pickerTitle}>Date of birth</Text>
                <TouchableOpacity onPress={confirmDateIOS}>
                  <Text style={styles.pickerDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={tempDate}
                mode="date"
                display="spinner"
                onChange={onDateChange}
                maximumDate={new Date()}
                minimumDate={new Date(1900, 0, 1)}
                themeVariant="light"
              />
            </View>
          </View>
        </Modal>
      ) : null}

      {/* GENDER PICKER MODAL */}
      <Modal
        visible={showGenderPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowGenderPicker(false)}
      >
        <View style={styles.pickerModalRoot}>
          <Pressable
            style={styles.pickerBackdrop}
            onPress={() => setShowGenderPicker(false)}
          />
          <View style={[styles.genderSheet, { marginBottom: insets.bottom + 24 }]}>
            <Text style={styles.genderTitle}>Select gender</Text>
            {['Male', 'Female', 'Other'].map((g) => {
              const active = gender === g;
              return (
                <TouchableOpacity
                  key={g}
                  style={[styles.genderRow, active && styles.genderRowActive]}
                  onPress={() => chooseGender(g)}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.genderRowText, active && styles.genderRowTextActive]}>
                    {g}
                  </Text>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={20} color={BRAND_GREEN} />
                  ) : (
                    <Ionicons name="ellipse-outline" size={20} color="#C7D2CB" />
                  )}
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={styles.genderCancel}
              onPress={() => setShowGenderPicker(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.genderCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* SUCCESS CARD */}
      <Modal visible={successVisible} transparent animationType="fade" onRequestClose={() => setSuccessVisible(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => {}} />
          <View style={[styles.modalCard, { marginBottom: insets.bottom + 24 }]}>
            <View style={styles.successCircle}>
              <Ionicons name="checkmark" size={40} color="#FFFFFF" />
            </View>

            <Text style={styles.modalTitle}>Account created!</Text>
            <Text style={styles.modalMessage}>
              Welcome to AgroLink, {createdUser?.firstName ?? 'friend'}.
              {createdUser?.role === 'farmer'
                ? ' Start posting your products to reach buyers near you.'
                : ' Start exploring fresh listings from farmers near you.'}
            </Text>

            {createdUser?.profilePhoto ? (
              <Image
                source={{ uri: createdUser.profilePhoto }}
                style={styles.modalAvatar}
              />
            ) : null}

            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={() => {
                setSuccessVisible(false);
                router.replace('/home');
              }}
              activeOpacity={0.9}
            >
              <Text style={styles.modalPrimaryText}>Go to Home</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>

            {createdUser?.role === 'farmer' ? (
              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={() => {
                  setSuccessVisible(false);
                  router.replace('/post');
                }}
                activeOpacity={0.9}
              >
                <Text style={styles.modalSecondaryText}>
                  Post your first product
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* =========================================================
   LINE FIELD
========================================================= */
function LineField({
  label, required, value, onChangeText, placeholder, keyboardType,
  multiline, last, error,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address' | 'numeric';
  multiline?: boolean;
  last?: boolean;
  error?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.lineField,
        focused && !error && styles.lineFieldFocused,
        !!error && styles.lineFieldError,
        last && styles.lineFieldLast,
      ]}
    >
      <View style={styles.lineRow}>
        <Text style={styles.lineLabel}>
          {label}
          {required ? <Text style={styles.requiredStar}> *</Text> : null}
        </Text>
        <TextInput
          style={[
            styles.lineInput,
            multiline && styles.lineInputMultiline,
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#A7B4AC"
          keyboardType={keyboardType}
          autoCapitalize="none"
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </View>
      {error ? (
        <View style={styles.fieldErrorRow}>
          <Ionicons name="alert-circle" size={12} color={BRAND_RED} />
          <Text style={styles.fieldErrorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

/* =========================================================
   DATE LINE FIELD
========================================================= */
function DateLineField({
  label, required, value, placeholder, onPress, error, last,
}: {
  label: string;
  required?: boolean;
  value: string;
  placeholder?: string;
  onPress: () => void;
  error?: string;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        styles.lineField,
        !!error && styles.lineFieldError,
        last && styles.lineFieldLast,
      ]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <View style={styles.lineRow}>
        <Text style={styles.lineLabel}>
          {label}
          {required ? <Text style={styles.requiredStar}> *</Text> : null}
        </Text>
        <View style={styles.lineTapValue}>
          <Text
            style={[
              styles.lineInput,
              !value && styles.lineInputPlaceholder,
              { paddingVertical: 0 },
            ]}
            numberOfLines={1}
          >
            {value || placeholder || 'Tap to choose'}
          </Text>
          <Ionicons name="chevron-down" size={16} color="#8C9A93" />
        </View>
      </View>
      {error ? (
        <View style={styles.fieldErrorRow}>
          <Ionicons name="alert-circle" size={12} color={BRAND_RED} />
          <Text style={styles.fieldErrorText}>{error}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

/* =========================================================
   SELECT LINE FIELD
========================================================= */
function SelectLineField({
  label, required, value, placeholder, onPress, error, last,
}: {
  label: string;
  required?: boolean;
  value: string;
  placeholder?: string;
  onPress: () => void;
  error?: string;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        styles.lineField,
        !!error && styles.lineFieldError,
        last && styles.lineFieldLast,
      ]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <View style={styles.lineRow}>
        <Text style={styles.lineLabel}>
          {label}
          {required ? <Text style={styles.requiredStar}> *</Text> : null}
        </Text>
        <View style={styles.lineTapValue}>
          <Text
            style={[
              styles.lineInput,
              !value && styles.lineInputPlaceholder,
              { paddingVertical: 0 },
            ]}
            numberOfLines={1}
          >
            {value || placeholder || 'Tap to select'}
          </Text>
          <Ionicons name="chevron-down" size={16} color="#8C9A93" />
        </View>
      </View>
      {error ? (
        <View style={styles.fieldErrorRow}>
          <Ionicons name="alert-circle" size={12} color={BRAND_RED} />
          <Text style={styles.fieldErrorText}>{error}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

/* =========================================================
   PASSWORD LINE FIELD
========================================================= */
function PasswordLineField({
  label, required, value, onChangeText, placeholder, show, onToggle, error, last,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  show: boolean;
  onToggle: () => void;
  error?: string;
  last?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.lineField,
        focused && !error && styles.lineFieldFocused,
        !!error && styles.lineFieldError,
        last && styles.lineFieldLast,
      ]}
    >
      <View style={styles.lineRow}>
        <Text style={styles.lineLabel}>
          {label}
          {required ? <Text style={styles.requiredStar}> *</Text> : null}
        </Text>
        <View style={styles.lineTapValue}>
          <TextInput
            style={[styles.lineInput, { flex: 1, paddingVertical: 0 }]}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor="#A7B4AC"
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
          <TouchableOpacity
            onPress={onToggle}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <Ionicons
              name={show ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={focused ? BRAND_GREEN : '#8C9A93'}
            />
          </TouchableOpacity>
        </View>
      </View>
      {error ? (
        <View style={styles.fieldErrorRow}>
          <Ionicons name="alert-circle" size={12} color={BRAND_RED} />
          <Text style={styles.fieldErrorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

/* =========================================================
   ROLE CARD
========================================================= */
function RoleCard({
  active, icon, title, description, onPress,
}: {
  active: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.roleCardBig, active && styles.roleCardBigActive]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={[styles.roleIconWrap, active && styles.roleIconWrapActive]}>
        <Ionicons name={icon} size={26} color={active ? '#FFFFFF' : BRAND_GREEN} />
      </View>
      <Text style={styles.roleTitle}>{title}</Text>
      <Text style={styles.roleDesc}>{description}</Text>

      <View style={[styles.checkCircle, active && styles.checkCircleActive]}>
        {active ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
      </View>
    </TouchableOpacity>
  );
}

/* =========================================================
   SUMMARY ROW
========================================================= */
function SummaryRow({
  label, value, last,
}: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.summaryRow, last && styles.summaryRowLast]}>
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
  root: { flex: 1, backgroundColor: '#FFFFFF' },

  /* Green header */
  greenHeader: {
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  backBtn: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  headerIcon: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  headerStep: {
    fontSize: 11, fontWeight: '700',
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.6, textTransform: 'uppercase',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', marginTop: 2 },
  progressWrap: { flexDirection: 'row', gap: 6, marginTop: 14 },
  progressBar: {
    flex: 1, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  progressBarActive: { backgroundColor: '#FFFFFF' },

  /* Body */
  body: { flex: 1 },
  scroll: { flex: 1, backgroundColor: '#FFFFFF' },
  scrollContent: { paddingTop: 0, paddingBottom: 32 },

  /* Document header */
  docHeader: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: HAIRLINE,
    backgroundColor: '#FFFFFF',
  },
  docTitle: {
    color: '#102A1C', fontSize: 22, fontWeight: '800',
    letterSpacing: -0.3,
  },
  docSubtitle: {
    color: '#728077', fontSize: 13.5, lineHeight: 20,
    marginTop: 6,
  },

  /* Section label */
  sectionTitle: {
    fontSize: 11, fontWeight: '800', color: BRAND_GREEN,
    letterSpacing: 1.2, textTransform: 'uppercase',
    paddingHorizontal: 24,
    marginTop: 24,
    marginBottom: 0,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: HAIRLINE,
    backgroundColor: '#FFFFFF',
  },

  /* Document block */
  docBlock: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
  },

  /* Line field */
  lineField: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: HAIRLINE,
  },
  lineFieldFocused: {
    borderBottomColor: BRAND_GREEN,
    borderBottomWidth: 1.5,
  },
  lineFieldError: {
    borderBottomColor: BRAND_RED,
    borderBottomWidth: 1.5,
  },
  lineFieldLast: { borderBottomWidth: 0 },

  lineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  lineLabel: {
    width: 132,
    fontSize: 12,
    color: '#6E8076',
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    paddingTop: 2,
  },
  requiredStar: { color: BRAND_RED, fontWeight: '900' },

  lineInput: {
    flex: 1,
    fontSize: 15.5,
    color: '#102A1C',
    fontWeight: '600',
    padding: 0,
  },
  lineInputPlaceholder: { color: '#A7B4AC', fontWeight: '500' },
  lineInputMultiline: {
    minHeight: 72,
    paddingTop: 2,
  },
  lineTapValue: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  /* Field error */
  fieldErrorRow: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    marginTop: 6,
    marginLeft: 144,
  },
  fieldErrorText: {
    color: BRAND_RED, fontSize: 11.5, fontWeight: '700',
  },

  /* Role cards */
  roleGrid: { gap: 14, marginTop: 20, paddingHorizontal: 24 },
  roleCardBig: {
    borderRadius: 0,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E2EAE5',
    padding: 18, position: 'relative',
  },
  roleCardBigActive: { borderColor: BRAND_GREEN, backgroundColor: '#F4FBF6' },
  roleIconWrap: {
    width: 52, height: 52, borderRadius: 12,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  roleIconWrapActive: { backgroundColor: BRAND_GREEN },
  roleTitle: { fontSize: 16, fontWeight: '800', color: '#102A1C' },
  roleDesc: { fontSize: 13, lineHeight: 19, color: '#728077', marginTop: 4 },
  checkCircle: {
    position: 'absolute', top: 18, right: 18,
    width: 24, height: 24, borderRadius: 12,
    borderWidth: 2, borderColor: '#E2EAE5',
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkCircleActive: { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN },

  /* Photo step */
  photoWrap: { alignItems: 'center', marginTop: 26, paddingHorizontal: 24 },
  photo: {
    width: 156, height: 156, borderRadius: 78,
    backgroundColor: '#EAF6EE',
  },
  photoPlaceholder: {
    width: 156, height: 156, borderRadius: 78,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#CFE7D6',
    borderStyle: 'dashed',
  },
  photoBtn: {
    marginTop: 14, marginHorizontal: 24,
    height: 52, borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#CFE7D6',
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 8,
  },
  photoBtnText: { color: BRAND_GREEN, fontSize: 14, fontWeight: '800' },
  removeBtn: {
    marginTop: 10, marginHorizontal: 24,
    height: 44, borderRadius: 12,
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 6,
  },
  removeText: { color: BRAND_RED, fontSize: 13, fontWeight: '700' },

  /* Summary */
  summaryRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: HAIRLINE,
  },
  summaryRowLast: { borderBottomWidth: 0 },
  summaryLabel: {
    width: 132,
    fontSize: 12, color: '#6E8076', fontWeight: '700',
    letterSpacing: 0.4, textTransform: 'uppercase',
  },
  summaryValue: {
    flex: 1,
    fontSize: 14.5, color: '#102A1C', fontWeight: '600',
    textAlign: 'right',
  },

  /* Global error banner */
  errorRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 18, marginHorizontal: 24, padding: 12,
    backgroundColor: '#FBEDED',
    borderLeftWidth: 3, borderLeftColor: BRAND_RED,
  },
  errorText: { color: BRAND_RED, fontSize: 13, fontWeight: '600', flex: 1 },

  /* Bottom bar — snug against the phone's bottom nav */
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 24,
    paddingTop: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
    alignItems: 'center',
  },
  secondaryBtn: {
    height: 52, paddingHorizontal: 18, borderRadius: 12,
    backgroundColor: '#F4F9F5',
    borderWidth: 1, borderColor: '#CFE7D6',
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 6,
  },
  secondaryBtnText: { color: BRAND_GREEN, fontSize: 15, fontWeight: '800' },
  primaryBtn: {
    flex: 1, height: 52, borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 10,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800' },
  disabled: { opacity: 0.6 },

  /* Pickers */
  pickerModalRoot: { flex: 1, justifyContent: 'flex-end' },
  pickerBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6,30,18,0.55)',
  },
  pickerSheet: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1, borderTopColor: HAIRLINE,
    paddingTop: 14,
  },
  pickerHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 8,
    borderBottomWidth: 1, borderBottomColor: HAIRLINE,
  },
  pickerTitle: { fontSize: 14, fontWeight: '800', color: '#102A1C' },
  pickerCancel: { color: '#7A8A81', fontSize: 14, fontWeight: '700' },
  pickerDone: { color: BRAND_GREEN, fontSize: 14, fontWeight: '800' },

  /* Gender picker */
  genderSheet: {
    marginHorizontal: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: HAIRLINE,
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 8,
  },
  genderTitle: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    textTransform: 'uppercase', letterSpacing: 0.8,
    paddingHorizontal: 12, paddingBottom: 8,
    borderBottomWidth: 1, borderBottomColor: HAIRLINE,
  },
  genderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: HAIRLINE,
  },
  genderRowActive: { backgroundColor: '#F4FBF6' },
  genderRowText: { fontSize: 15, color: '#102A1C', fontWeight: '600' },
  genderRowTextActive: { color: BRAND_GREEN, fontWeight: '800' },
  genderCancel: {
    marginTop: 8, height: 46,
    alignItems: 'center', justifyContent: 'center',
  },
  genderCancelText: { color: '#7A8A81', fontSize: 14, fontWeight: '700' },

  /* Success card */
  modalRoot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6,30,18,0.55)',
  },
  modalCard: {
    width: '92%', backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: HAIRLINE,
    paddingHorizontal: 22, paddingTop: 26, paddingBottom: 22,
    alignItems: 'center',
  },
  successCircle: {
    width: 78, height: 78, borderRadius: 39,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
  },
  modalTitle: {
    marginTop: 18, fontSize: 18, fontWeight: '800',
    color: '#102A1C', textAlign: 'center', letterSpacing: -0.2,
  },
  modalMessage: {
    marginTop: 8, fontSize: 13.5, lineHeight: 19,
    color: '#4B6156', textAlign: 'center',
  },
  modalAvatar: {
    width: 60, height: 60, borderRadius: 30,
    marginTop: 14, backgroundColor: '#EAF6EE',
  },
  modalPrimaryBtn: {
    width: '100%', height: 52, borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 10, marginTop: 20,
  },
  modalPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  modalSecondaryBtn: {
    width: '100%', height: 50, borderRadius: 12,
    backgroundColor: '#F4F9F5',
    borderWidth: 1, borderColor: '#CFE7D6',
    alignItems: 'center', justifyContent: 'center', marginTop: 10,
  },
  modalSecondaryText: { color: BRAND_GREEN, fontSize: 14, fontWeight: '800' },
});