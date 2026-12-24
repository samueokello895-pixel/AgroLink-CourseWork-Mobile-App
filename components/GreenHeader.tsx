// components/GreenHeader.tsx — shared green header used by every screen
import { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

export const BRAND_GREEN = '#0F7A48';
export const BRAND_GREEN_DARK = '#0A5C36';

export function GreenHeader({
  title,
  subtitle,
  onBack,
  right,
  backIcon = 'arrow-back',
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  backIcon?: keyof typeof Ionicons.glyphMap;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingTop: insets.top + 10 }]}>
      <TouchableOpacity
        style={styles.iconBtn}
        onPress={onBack ?? (() => router.back())}
        activeOpacity={0.85}
      >
        <Ionicons name={backIcon} size={22} color="#FFFFFF" />
      </TouchableOpacity>

      <View style={styles.center}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.sub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {right ? right : <View style={{ width: 42 }} />}
    </View>
  );
}

export const greenHeaderStyles = StyleSheet.create({
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  sub: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '600',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  center: { flex: 1, alignItems: 'center' },
});

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: BRAND_GREEN,
    gap: 8,
  },
  iconBtn: greenHeaderStyles.iconBtn,
  center: greenHeaderStyles.center,
  title: greenHeaderStyles.title,
  sub: greenHeaderStyles.sub,
});

export const GreenHeaderButton = ({
  icon,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) => (
  <TouchableOpacity
    style={greenHeaderStyles.iconBtn}
    onPress={onPress}
    activeOpacity={0.85}
  >
    <Ionicons name={icon} size={20} color="#FFFFFF" />
  </TouchableOpacity>
);