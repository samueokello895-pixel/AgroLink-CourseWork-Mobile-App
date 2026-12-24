// app/profile/support.tsx — help & support (detailed AgroLink edition)
// • Quick-contact tiles: WhatsApp, Call, Email, Buzzspace Market
// • Grouped FAQs (Getting started, Selling, Account, Payments)
// • "For farmers" section highlighting verification, listings, inquiries
// • Business hours + response-time card
// • Support ticket CTA at the bottom
import {
  Linking,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { GreenHeader, BRAND_GREEN } from '../../components/GreenHeader';

const SUPPORT_PHONE  = '+256771963183';
const SUPPORT_EMAIL  = 'buzzspaceservicelimited@gmail.com';
const SUPPORT_WA     = '256777638095';
const SUPPORT_HOURS  = 'Mon to Sat, 8:00 to 20:00 EAT';
const RESPONSE_TIME  = 'Usually replies within 2 hours';
const WEBSITE        = 'https://communitybuzzspace.com';

export default function SupportScreen() {
  const insets = useSafeAreaInsets();
  const open = (url: string) => Linking.openURL(url).catch(() => {});

  const openWhatsApp = (msg?: string) => {
    const text = msg ? `?text=${encodeURIComponent(msg)}` : '';
    open(`https://wa.me/${SUPPORT_WA}${text}`);
  };

  const openEmail = (subject?: string) => {
    const subj = subject ? `?subject=${encodeURIComponent(subject)}` : '';
    open(`mailto:${SUPPORT_EMAIL}${subj}`);
  };

  const openCall = () => open(`tel:${SUPPORT_PHONE}`);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader title="Help & support" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: 40 + Math.max(insets.bottom, 12) },
        ]}
      >
        {/* HERO */}
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Ionicons name="chatbubbles" size={28} color="#FFFFFF" />
          </View>
          <Text style={styles.heroTitle}>AgroLink support</Text>
          <Text style={styles.heroText}>
            Buying and selling on AgroLink works best when our team is one tap
            away. Choose the channel that suits you: WhatsApp, phone, email
            or a support ticket.
          </Text>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStat}>
              <Ionicons name="time-outline" size={13} color="#FFFFFF" />
              <Text style={styles.heroStatText}>{RESPONSE_TIME}</Text>
            </View>
          </View>
        </View>

        {/* QUICK CONTACT */}
        <Text style={styles.sectionTitle}>Reach us directly</Text>
        <View style={styles.contactGrid}>
          <ContactTile
            icon="logo-whatsapp"
            tint="#25D366"
            label="WhatsApp"
            hint="Fastest reply"
            onPress={() => openWhatsApp('Hello AgroLink support, I need help with: ')}
          />
          <ContactTile
            icon="call"
            tint="#0F7A48"
            label="Call us"
            hint={SUPPORT_PHONE}
            onPress={openCall}
          />
          <ContactTile
            icon="mail"
            tint="#2E6DB4"
            label="Email"
            hint={SUPPORT_EMAIL}
            onPress={() => openEmail('AgroLink support request')}
          />
          <ContactTile
            icon="storefront"
            tint="#7B4FB5"
            label="Buzzspace Market"
            hint="Browse and buy"
            onPress={() => open(WEBSITE)}
          />
        </View>

        {/* BUSINESS HOURS */}
        <View style={styles.hoursCard}>
          <View style={styles.hoursIcon}>
            <Ionicons name="time" size={18} color={BRAND_GREEN} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.hoursTitle}>Support hours</Text>
            <Text style={styles.hoursText}>{SUPPORT_HOURS}</Text>
            <Text style={styles.hoursSub}>
              WhatsApp is monitored around the clock for urgent listing issues.
            </Text>
          </View>
        </View>

        {/* GETTING STARTED */}
        <Text style={styles.sectionTitle}>Getting started</Text>
        <View style={styles.block}>
          <FAQ
            q="How do I create an AgroLink account?"
            a="Tap Sign in on any screen, enter your phone number, and verify the OTP we send by SMS. Choose Farmer if you sell, or Buyer if you only purchase."
            icon="person-add-outline"
          />
          <FAQ
            q="What is the difference between a Farmer and a Buyer?"
            a="Farmers post listings, receive inquiries and set prices. Buyers browse the market, save listings and contact farmers. Your role is set at sign-up and can be changed by support."
            icon="swap-horizontal-outline"
          />
          <FAQ
            q="Is AgroLink free to use?"
            a="Browsing, saving and messaging are free for everyone. Farmers pay a one-time activation fee of UGX 100,000 via MTN MoMo before their first listing is approved."
            icon="pricetag-outline"
          />
          <FAQ
            q="Which regions does AgroLink cover?"
            a="All of Uganda. Listings and farmers near your district are shown first, and the market price board updates from real trades across the country."
            icon="map-outline"
            last
          />
        </View>

        {/* SELLING & LISTINGS */}
        <Text style={styles.sectionTitle}>Selling & listings</Text>
        <View style={styles.block}>
          <FAQ
            q="How do I post a product?"
            a="From Home tap Post, or go to Profile, then Post a product. Choose the product category, add photos, set the price and quantity, then publish."
            icon="add-circle-outline"
          />
          <FAQ
            q="Why does my new listing say Pending?"
            a="New and edited listings are reviewed before they reach the market. Most are approved within a few hours. You will see the status change on My listings."
            icon="hourglass-outline"
          />
          <FAQ
            q="Can I edit or delete a listing?"
            a="Yes. Open Profile, tap My listings, then tap Edit on any card. To hide a listing from buyers tap Delete. You can always publish it back from the same screen."
            icon="create-outline"
          />
          <FAQ
            q="How do I add more photos?"
            a="While editing a listing, tap any of the five photo slots. Uploads are compressed on the server automatically, so listing pages stay fast even on slow networks."
            icon="images-outline"
          />
          <FAQ
            q="What does the Hidden banner mean?"
            a="A listing marked Hidden is not visible to buyers. Tap Edit, make any change and Save. The listing is automatically published back to the market."
            icon="eye-off-outline"
            last
          />
        </View>

        {/* INQUIRIES & CONTACT */}
        <Text style={styles.sectionTitle}>Inquiries & contacting</Text>
        <View style={styles.block}>
          <FAQ
            q="How do I message a farmer?"
            a="Open any listing and tap Send Inquiry. Buyers can also call or WhatsApp the farmer directly from the same screen. No middlemen, no commission."
            icon="chatbubble-ellipses-outline"
          />
          <FAQ
            q="Where do I see my inquiries?"
            a="Farmers find them under Profile, Inquiries received. Buyers see theirs under Profile, My inquiries. Reply status is tracked per inquiry: New, Read, Replied, Closed."
            icon="mail-unread-outline"
          />
          <FAQ
            q="Can I block a buyer or farmer?"
            a="Yes. Open the inquiry, tap the menu at the top and choose Block. Support can also intervene if you receive abusive or spam messages."
            icon="shield-outline"
            last
          />
        </View>

        {/* SELLER ACTIVATION */}
        <Text style={styles.sectionTitle}>Seller activation</Text>
        <View style={styles.block}>
          <FAQ
            q="How do I become a verified farmer?"
            a="Open Profile, then Seller activation. Pay the one-time fee of UGX 100,000 to merchant Buzzspace Service Limited (code 841443) via MTN MoMo, then submit the transaction reference and a screenshot of your confirmation SMS."
            icon="shield-checkmark-outline"
          />
          <FAQ
            q="Why was my payment rejected?"
            a="The most common causes are a wrong merchant code, an amount different from UGX 100,000, or a reference that does not match your name. Open Seller activation to see the exact reason and resubmit."
            icon="close-circle-outline"
          />
          <FAQ
            q="What do I unlock when verified?"
            a="Unlimited listings, the green verified badge on every post, higher ranking in search and market feeds, and direct inquiries from buyers."
            icon="rocket-outline"
          />
          <FAQ
            q="How long does review take?"
            a="Most submissions are reviewed within 2 business days. You will see the verified badge on your profile the moment it is approved. No further action is needed."
            icon="time-outline"
            last
          />
        </View>

        {/* ACCOUNT & PRIVACY */}
        <Text style={styles.sectionTitle}>Account & privacy</Text>
        <View style={styles.block}>
          <FAQ
            q="How do I change my phone number?"
            a="Go to Profile, then Edit profile. Update the phone field and save. A verification OTP will be sent to the new number."
            icon="call-outline"
          />
          <FAQ
            q="I forgot my password. What do I do?"
            a="On the sign in screen tap Forgot password. You will receive a reset OTP on your registered phone. Support can also help if you no longer have access to that number."
            icon="key-outline"
          />
          <FAQ
            q="How do I delete my AgroLink account?"
            a="Message support from the WhatsApp number on this screen and confirm your phone number. Deletion is completed within 48 hours. Your listings and inquiries are removed permanently."
            icon="trash-outline"
          />
          <FAQ
            q="Where can I read your privacy policy?"
            a="Open Buzzspace Market at communitybuzzspace.com and tap the Privacy Policy link at the bottom of the page. It covers what data we collect, how it is stored, and how to request a copy."
            icon="document-text-outline"
            last
          />
        </View>

        {/* FOR FARMERS HIGHLIGHT */}
        <Text style={styles.sectionTitle}>For farmers</Text>
        <View style={styles.farmerCard}>
          <View style={styles.farmerCardHeader}>
            <View style={styles.farmerCardIcon}>
              <Ionicons name="leaf" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.farmerCardTitle}>Grow faster with AgroLink</Text>
              <Text style={styles.farmerCardSub}>
                Tools built for smallholder farms
              </Text>
            </View>
          </View>

          <FarmerPerk
            icon="trending-up-outline"
            text="Reach buyers in every district of Uganda with no agent fees per sale."
          />
          <FarmerPerk
            icon="chatbubbles-outline"
            text="Buyers contact you directly by call, WhatsApp or in app message."
          />
          <FarmerPerk
            icon="stats-chart-outline"
            text="Track views and inquiries on every listing you publish."
          />
          <FarmerPerk
            icon="shield-checkmark-outline"
            text="Verified badge builds trust and unlocks higher search ranking."
            last
          />
        </View>

        {/* STILL NEED HELP CTA */}
        <View style={styles.ctaCard}>
          <Text style={styles.ctaTitle}>Still need help?</Text>
          <Text style={styles.ctaText}>
            Send us a message with your phone number and a short description.
            Our team will reply on WhatsApp or by call, whichever you prefer.
          </Text>

          <TouchableOpacity
            style={styles.ctaPrimary}
            onPress={() =>
              openWhatsApp(
                'Hello AgroLink support,\n\nI need help with:\n\nMy phone number: ',
              )
            }
            activeOpacity={0.85}
          >
            <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
            <Text style={styles.ctaPrimaryText}>Message us on WhatsApp</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.ctaSecondary}
            onPress={() => openEmail('Support request')}
            activeOpacity={0.85}
          >
            <Ionicons name="paper-plane-outline" size={16} color={BRAND_GREEN} />
            <Text style={styles.ctaSecondaryText}>Send an email instead</Text>
          </TouchableOpacity>
        </View>

        {/* FOOTER */}
        <Text style={styles.footer}>
          AgroLink from Buzzspace Market. Local agriculture, better connections.
        </Text>
      </ScrollView>
    </View>
  );
}

/* =========================================================
   COMPONENTS
========================================================= */
function ContactTile({
  icon,
  tint,
  label,
  hint,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  label: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.contactTile}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={[styles.contactTileIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={20} color="#FFFFFF" />
      </View>
      <Text style={styles.contactTileLabel}>{label}</Text>
      <Text style={styles.contactTileHint} numberOfLines={1}>
        {hint}
      </Text>
    </TouchableOpacity>
  );
}

function FAQ({
  q,
  a,
  icon,
  last,
}: {
  q: string;
  a: string;
  icon: keyof typeof Ionicons.glyphMap;
  last?: boolean;
}) {
  return (
    <View style={[styles.faq, last && styles.faqLast]}>
      <View style={styles.faqHeader}>
        <View style={styles.faqIcon}>
          <Ionicons name={icon} size={15} color={BRAND_GREEN} />
        </View>
        <Text style={styles.faqQ}>{q}</Text>
      </View>
      <Text style={styles.faqA}>{a}</Text>
    </View>
  );
}

function FarmerPerk({
  icon,
  text,
  last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.perkRow, last && { marginBottom: 0 }]}>
      <View style={styles.perkDot}>
        <Ionicons name={icon} size={12} color={BRAND_GREEN} />
      </View>
      <Text style={styles.perkText}>{text}</Text>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },
  scroll: { padding: 20 },

  /* HERO */
  hero: {
    backgroundColor: BRAND_GREEN,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
  },
  heroIcon: {
    width: 64, height: 64, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  heroTitle: { fontSize: 19, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.2 },
  heroText: {
    fontSize: 13, color: 'rgba(255,255,255,0.92)',
    textAlign: 'center', marginTop: 8, lineHeight: 19,
  },
  heroStatsRow: {
    flexDirection: 'row', gap: 6, marginTop: 14,
    justifyContent: 'center', flexWrap: 'wrap',
  },
  heroStat: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
  },
  heroStatText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },

  /* SECTION TITLE */
  sectionTitle: {
    fontSize: 12, fontWeight: '800', color: BRAND_GREEN,
    letterSpacing: 0.8, textTransform: 'uppercase',
    marginTop: 26, marginBottom: 10, marginLeft: 4,
  },

  /* CONTACT GRID */
  contactGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  contactTile: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 6,
  },
  contactTileIcon: {
    width: 40, height: 40, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 4,
  },
  contactTileLabel: { fontSize: 12.5, fontWeight: '800', color: '#1A3326' },
  contactTileHint: {
    fontSize: 10.5, color: '#8C9A93', fontWeight: '600',
    maxWidth: '100%', textAlign: 'center',
  },

  /* HOURS */
  hoursCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    marginTop: 12,
    backgroundColor: '#EAF6EE',
    borderRadius: 14, borderWidth: 1, borderColor: '#CFE7D6',
    padding: 14,
  },
  hoursIcon: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  hoursTitle: { fontSize: 13.5, fontWeight: '800', color: '#102A1C' },
  hoursText: { fontSize: 12, color: '#2A4034', fontWeight: '700', marginTop: 2 },
  hoursSub: {
    fontSize: 11, color: '#4B6156', fontWeight: '600',
    marginTop: 3, lineHeight: 15,
  },

  /* BLOCK */
  block: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16, borderWidth: 1, borderColor: '#E8EFEB',
    paddingHorizontal: 14, overflow: 'hidden',
  },
  faq: {
    paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#F0F5F2',
  },
  faqLast: { borderBottomWidth: 0 },
  faqHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  faqIcon: {
    width: 28, height: 28, borderRadius: 9,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
  },
  faqQ: {
    flex: 1, fontSize: 13.5, fontWeight: '800', color: '#1A3326',
    letterSpacing: -0.1, lineHeight: 18,
  },
  faqA: {
    fontSize: 12.5, color: '#7A8A81',
    marginTop: 8, marginLeft: 38, lineHeight: 18,
  },

  /* FARMER CARD */
  farmerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1, borderColor: '#E8EFEB',
    padding: 16,
  },
  farmerCardHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    marginBottom: 14,
  },
  farmerCardIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center', justifyContent: 'center',
  },
  farmerCardTitle: { fontSize: 14.5, fontWeight: '800', color: '#102A1C' },
  farmerCardSub: {
    fontSize: 11.5, color: '#7A8A81', fontWeight: '600', marginTop: 2,
  },
  perkRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    marginBottom: 10,
  },
  perkDot: {
    width: 22, height: 22, borderRadius: 8,
    backgroundColor: '#EAF6EE',
    alignItems: 'center', justifyContent: 'center',
    marginTop: 1,
  },
  perkText: {
    flex: 1, fontSize: 12.5, color: '#2A4034',
    fontWeight: '600', lineHeight: 18,
  },

  /* CTA */
  ctaCard: {
    marginTop: 26,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1, borderColor: '#E8EFEB',
    padding: 20,
  },
  ctaTitle: {
    fontSize: 16, fontWeight: '800', color: '#102A1C',
    letterSpacing: -0.2,
  },
  ctaText: {
    fontSize: 12.5, color: '#7A8A81',
    marginTop: 6, lineHeight: 18, fontWeight: '600',
  },
  ctaPrimary: {
    marginTop: 16,
    height: 52, borderRadius: 14,
    backgroundColor: '#25D366',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  ctaPrimaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  ctaSecondary: {
    marginTop: 10,
    height: 52, borderRadius: 14,
    backgroundColor: '#EAF6EE',
    borderWidth: 1, borderColor: '#CFE7D6',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  ctaSecondaryText: { color: BRAND_GREEN, fontSize: 14, fontWeight: '800' },

  /* FOOTER */
  footer: {
    textAlign: 'center',
    fontSize: 11, color: '#A0B0A7',
    fontWeight: '600', letterSpacing: 0.3,
    marginTop: 26,
  },
});