// components/LoginPrompt.tsx
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
};

const BENEFITS: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
}[] = [
  {
    icon: 'add-circle-outline',
    text: 'Post your products and reach buyers near you',
  },
  {
    icon: 'chatbubble-ellipses-outline',
    text: 'Send inquiries directly to farmers',
  },
  {
    icon: 'heart-outline',
    text: 'Save and track your favorite listings',
  },
  {
    icon: 'shield-checkmark-outline',
    text: 'Get a verified farmer or buyer badge',
  },
  {
    icon: 'stats-chart-outline',
    text: 'Follow daily market prices in your district',
  },
];

export default function LoginPrompt({
  visible,
  onClose,
  title = 'Join AgroLink',
  message = 'Create a free account to unlock these features.',
}: Props) {
  const goLogin = () => {
    onClose();
    router.push('/login');
  };

  const goCreate = () => {
    onClose();
    router.push('/createuser');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          {/* Handle */}
          <View style={styles.handle} />

          {/* Icon */}
          <View style={styles.iconWrap}>
            <View style={styles.iconInner}>
              <Ionicons name="leaf" size={32} color="#FFFFFF" />
            </View>
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          {/* Benefits */}
          <View style={styles.benefits}>
            {BENEFITS.map((b) => (
              <View key={b.text} style={styles.benefitRow}>
                <View style={styles.benefitIcon}>
                  <Ionicons name={b.icon} size={16} color="#0B7A43" />
                </View>
                <Text style={styles.benefitText}>{b.text}</Text>
              </View>
            ))}
          </View>

          {/* Primary CTA */}
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={goCreate}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>Create Free Account</Text>
            <Ionicons name="arrow-forward" size={19} color="#FFFFFF" />
          </TouchableOpacity>

          {/* Secondary CTA */}
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={goLogin}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryBtnText}>
              Already have an account? Sign In
            </Text>
          </TouchableOpacity>

          {/* Dismiss */}
          <TouchableOpacity style={styles.laterBtn} onPress={onClose}>
            <Text style={styles.laterText}>Maybe later</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 30, 18, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 28,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D9E3DD',
    alignSelf: 'center',
    marginBottom: 18,
  },
  iconWrap: {
    alignItems: 'center',
    marginBottom: 14,
  },
  iconInner: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#0B7A43',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B7A43',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  title: {
    color: '#102A1C',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  message: {
    color: '#728077',
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  benefits: {
    backgroundColor: '#F4F9F5',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2EAE5',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  benefitIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#E3F1E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitText: {
    flex: 1,
    color: '#2A4034',
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
  },
  primaryBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: '#0B7A43',
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#0B7A43',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryBtn: {
    height: 52,
    borderRadius: 16,
    backgroundColor: '#EAF6EE',
    borderWidth: 1,
    borderColor: '#CFE7D6',
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: '#0B7A43',
    fontSize: 14.5,
    fontWeight: '700',
  },
  laterBtn: {
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 8,
  },
  laterText: {
    color: '#8C9A93',
    fontSize: 13,
    fontWeight: '600',
  },
});