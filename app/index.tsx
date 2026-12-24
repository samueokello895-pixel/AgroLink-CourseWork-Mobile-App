// app/index.tsx — Splash Screen (session-aware)
import { useEffect } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../lib/store';

const { width, height } = Dimensions.get('window');

// Minimum time to show the splash so it doesn't flicker on fast devices.
const MIN_SPLASH_MS = 1400;

export default function SplashScreen() {
  const { user, isSignedIn, bootLoading } = useAuth();

  useEffect(() => {
    // Wait until the persisted session has been rehydrated.
    if (bootLoading) return;

    const timer = setTimeout(() => {
      if (isSignedIn && user) {
        // Returning user with a live session → straight to home.
        router.replace('/home');
      } else {
        // First launch OR signed out → onboarding.
        router.replace('/onboard');
      }
    }, MIN_SPLASH_MS);

    return () => clearTimeout(timer);
  }, [bootLoading, isSignedIn, user]);

  return (
    <LinearGradient
      colors={['#0A5C32', '#0F7A48', '#EAF5EE']}
      style={styles.container}
    >
      <View style={styles.content}>
        <View style={styles.logoWrapper}>
          <View style={styles.logoCircle}>
            <Ionicons name="leaf" size={56} color="#0A5C32" />
          </View>
        </View>

        <Text style={styles.logo}>AgroLink</Text>

        <View style={styles.divider} />

        <Text style={styles.tagline}>
          Connecting farmers.{'\n'}
          Connecting markets.
        </Text>
      </View>

      <View style={styles.bottom}>
        <Text style={styles.bottomText}>
          Local Agriculture • Better Connections
        </Text>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  content: {
    alignItems: 'center',
  },

  logoWrapper: {
    marginBottom: 24,
  },

  logoCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },

  logo: {
    fontSize: 40,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },

  divider: {
    width: 48,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
    marginTop: 16,
    marginBottom: 16,
  },

  tagline: {
    textAlign: 'center',
    color: 'rgba(255,255,255,0.85)',
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '500',
  },

  bottom: {
    position: 'absolute',
    bottom: 48,
  },

  bottomText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
});