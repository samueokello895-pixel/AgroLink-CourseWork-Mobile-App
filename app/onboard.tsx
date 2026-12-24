// app/onboard.tsx — Onboarding (public entry)
import {
  View,
  Text,
  StyleSheet,
  ImageBackground,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

const { width, height } = Dimensions.get('window');

export default function OnboardScreen() {
  return (
    <View style={styles.container}>
      <ImageBackground
        source={{
          uri: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?auto=format&fit=crop&w=1200&q=85',
        }}
        style={styles.image}
      >
        <LinearGradient
          colors={['rgba(0,35,18,0.55)', 'rgba(0,60,32,0.25)']}
          style={StyleSheet.absoluteFillObject}
        />

        <View style={styles.topBar}>
          <View style={styles.logoRow}>
            <View style={styles.smallLogo}>
              <Ionicons name="leaf" size={20} color="#0A5C32" />
            </View>
            <Text style={styles.logoText}>AgroLink</Text>
          </View>
        </View>

        <View style={styles.content}>
          <Text style={styles.title}>
            Grow with{'\n'}
            your local market
          </Text>

          <Text style={styles.description}>
            Find nearby farmers, compare prices, and connect directly
            with sellers and buyers in your community.
          </Text>

          {/* Now goes straight to Home (public) */}
          <TouchableOpacity
            style={styles.button}
            onPress={() => router.replace('/home')}
            activeOpacity={0.85}
          >
            <Text style={styles.buttonText}>Explore AgroLink</Text>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.replace('/home')}
            style={styles.skip}
          >
            <Text style={styles.skipText}>Skip for now →</Text>
          </TouchableOpacity>
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  image: { flex: 1, width, height, justifyContent: 'space-between' },
  topBar: { paddingHorizontal: 24, paddingTop: 56 },
  logoRow: { flexDirection: 'row', alignItems: 'center' },
  smallLogo: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    marginLeft: 10,
  },
  content: { paddingHorizontal: 24, paddingBottom: 48 },
  title: {
    color: '#FFFFFF',
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  description: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 15,
    lineHeight: 23,
    marginTop: 14,
    maxWidth: 340,
  },
  button: {
    height: 56,
    backgroundColor: '#0F7A48',
    borderRadius: 16,
    marginTop: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#0F7A48',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  skip: { alignItems: 'center', marginTop: 18 },
  skipText: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
    fontWeight: '600',
  },
});