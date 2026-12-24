// components/VerifyFarmerCard.tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal, Pressable, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

const BRAND_GREEN = '#0F7A48';
const SOFT_GREEN  = '#EAF6EE';
const SOFT_BORDER = '#CFE7D6';
const INK         = '#1A3326';
const MUTED       = '#7A8A81';
const CARD_BG     = '#FFFFFF';

const SEEN_KEY = 'agrolink.verifyCard.seen.v1';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const BENEFITS: { icon: IoniconName; text: string }[] = [
  { icon: 'shield-checkmark', text: 'Verified badge' },
  { icon: 'trending-up',      text: 'Rank higher' },
  { icon: 'people',           text: 'More trust' },
  { icon: 'cash',             text: 'Get paid' },
];

type Props = {
  /** Gate: set to true only when the farmer is logged in AND not verified. */
  enabled: boolean;
  onClose?: () => void;
  onVerify: () => void;
  firstName?: string | null;
  /** Optional: override storage key if you want a different cadence per screen. */
  storageKey?: string;
};

export default function VerifyFarmerCard({
  enabled,
  onClose,
  onVerify,
  firstName,
  storageKey = SEEN_KEY,
}: Props) {
  const [visible, setVisible] = useState(false);
  const checkedRef = useRef(false);

  // Check the once-gate as soon as the card becomes eligible.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!enabled) {
        setVisible(false);
        return;
      }
      if (checkedRef.current) return;
      checkedRef.current = true;

      try {
        const seen = await AsyncStorage.getItem(storageKey);
        if (!cancelled && !seen) setVisible(true);
      } catch {
        // If storage fails, don't nag — just don't show.
      }
    })();

    return () => { cancelled = true; };
  }, [enabled, storageKey]);

  // Mark seen the moment it's shown so it never repeats.
  useEffect(() => {
    if (!visible) return;
    AsyncStorage.setItem(storageKey, '1').catch(() => {});
  }, [visible, storageKey]);

  const handleClose = useCallback(() => {
    setVisible(false);
    onClose?.();
  }, [onClose]);

  const handleVerify = useCallback(() => {
    setVisible(false);
    onVerify();
  }, [onVerify]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={handleClose}
            hitSlop={8}
            activeOpacity={0.85}
          >
            <Ionicons name="close" size={16} color={MUTED} />
          </TouchableOpacity>

          <View style={styles.iconRing}>
            <Ionicons name="shield-checkmark" size={22} color={BRAND_GREEN} />
          </View>

          <Text style={styles.title} numberOfLines={1}>
            {firstName ? `Almost there, ${firstName}` : 'Almost there'}
          </Text>

          <Text style={styles.subtitle}>
            Verify your seller account to unlock full selling power.
          </Text>

          <View style={styles.grid}>
            {BENEFITS.map((b) => (
              <View key={b.text} style={styles.tile}>
                <Ionicons name={b.icon} size={14} color={BRAND_GREEN} />
                <Text style={styles.tileText} numberOfLines={1}>{b.text}</Text>
              </View>
            ))}
          </View>

          <View style={styles.factRow}>
            <Ionicons name="time-outline" size={12} color={MUTED} />
            <Text style={styles.factText}>~2 minutes · payment proof needed</Text>
          </View>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleVerify}
            activeOpacity={0.9}
          >
            <Ionicons name="shield-checkmark" size={15} color="#FFF" />
            <Text style={styles.primaryBtnText}>Verify now</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={handleClose}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryBtnText}>Maybe later</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(12, 32, 22, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: CARD_BG,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 14,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  closeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F2F7F4',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  iconRing: {
    alignSelf: 'center',
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: SOFT_GREEN,
    borderWidth: 2,
    borderColor: SOFT_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: {
    color: INK,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  subtitle: {
    color: MUTED,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: SOFT_GREEN,
    borderWidth: 1,
    borderColor: SOFT_BORDER,
  },
  tileText: {
    color: INK,
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F5F2',
    marginBottom: 10,
  },
  factText: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '600',
  },
  primaryBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: BRAND_GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  secondaryBtnText: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '700',
  },
});