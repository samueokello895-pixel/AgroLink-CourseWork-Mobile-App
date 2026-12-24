// app/profile/saved.tsx — saved listings
import { useState } from 'react';
import {
  FlatList,
  Image,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../../lib/store';
import { joinListing, formatUGX, placeLabel } from '../../lib/utils';
import { GreenHeader, BRAND_GREEN } from '../../components/GreenHeader';

export default function SavedListingsScreen() {
  const { listings, users, products, savedIds, toggleSave } = useStore();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);

  const saved = (savedIds ?? [])
    .map((id: string) => listings.find((l) => l.id === id))
    .filter(Boolean)
    .map((l: any) => joinListing(l, users, products));

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <GreenHeader
        title="Saved listings"
        subtitle={`${saved.length} item${saved.length === 1 ? '' : 's'}`}
      />

      {saved.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Ionicons name="heart-outline" size={42} color="#CFD9D3" />
          </View>
          <Text style={styles.emptyTitle}>Nothing saved yet</Text>
          <Text style={styles.emptyText}>
            Tap the heart on any listing to save it here for later.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.push('/home')}
            activeOpacity={0.85}
          >
            <Ionicons name="search-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Browse listings</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={saved}
          keyExtractor={(l) => String(l.id)}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: 24 + Math.max(insets.bottom, 12) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                setTimeout(() => setRefreshing(false), 400);
              }}
              tintColor={BRAND_GREEN}
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.9}
              onPress={() => router.push(`/listing/${item.id}`)}
            >
              {item.coverImage ? (
                <Image source={{ uri: item.coverImage }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, styles.thumbFallback]}>
                  <Ionicons name="image-outline" size={26} color="#CFD9D3" />
                </View>
              )}

              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {placeLabel({
                    district: item.district,
                    region: item.region,
                    country: item.country,
                  })}
                </Text>
                <Text style={styles.price}>
                  {formatUGX(item.price, item.currency)}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.heartBtn}
                onPress={() => toggleSave?.(item.id)}
                activeOpacity={0.85}
              >
                <Ionicons name="heart" size={20} color="#D45454" />
              </TouchableOpacity>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF8' },
  list: { padding: 20, gap: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E8EFEB',
    padding: 12,
  },
  thumb: { width: 68, height: 68, borderRadius: 12, backgroundColor: '#EAF0EC' },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 14, fontWeight: '800', color: '#1A3326', letterSpacing: -0.1 },
  meta: { fontSize: 11.5, color: '#7A8A81', marginTop: 3, fontWeight: '600' },
  price: { fontSize: 13, color: BRAND_GREEN, fontWeight: '800', marginTop: 8 },
  heartBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FBEDED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#EAF0EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#1A3326' },
  emptyText: { fontSize: 13, color: '#7A8A81', textAlign: 'center', maxWidth: 280, lineHeight: 19 },
  primaryBtn: {
    marginTop: 12,
    height: 50,
    paddingHorizontal: 24,
    borderRadius: 14,
    backgroundColor: BRAND_GREEN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800', letterSpacing: 0.2 },
});