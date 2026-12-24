// lib/utils.ts
import type {
  AgroListing,
  AgroProduct,
  AgroUser,
  JoinedInquiry,
  JoinedListing,
  MarketPrice,
} from './types';

export function formatUGX(amount: number, currency = 'UGX') {
  return `${currency} ${Math.round(amount).toLocaleString('en-US')}`;
}

export function priceLabel(listing: AgroListing) {
  const unit = listing.priceUnit || listing.quantityUnit;
  return unit
    ? `${formatUGX(listing.price, listing.currency)} / ${unit}`
    : formatUGX(listing.price, listing.currency);
}

export function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function distanceLabel(
  viewer: AgroUser | null | undefined,
  target: { latitude?: number | null; longitude?: number | null },
) {
  if (
    !viewer ||
    viewer.latitude == null ||
    viewer.longitude == null ||
    target.latitude == null ||
    target.longitude == null
  ) {
    return null;
  }
  const km = haversineKm(
    viewer.latitude,
    viewer.longitude,
    target.latitude,
    target.longitude,
  );
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export function placeLabel(item: {
  district?: string | null;
  region?: string | null;
  country?: string;
}) {
  const parts = [item.district, item.region].filter(Boolean);
  return parts.length ? parts.join(', ') : item.country || 'Uganda';
}

export function fullPlaceLabel(item: {
  village?: string | null;
  subcounty?: string | null;
  district?: string | null;
  region?: string | null;
  country?: string;
}) {
  return (
    [item.village, item.subcounty, item.district, item.region]
      .filter(Boolean)
      .join(', ') ||
    item.country ||
    'Uganda'
  );
}

export function joinListing(
  listing: AgroListing,
  users: AgroUser[],
  products: AgroProduct[],
): JoinedListing {
  return {
    ...listing,
    farmer: users.find((u) => u.id === listing.farmerId),
    product: products.find((p) => p.id === listing.productId),
  };
}

export function joinInquiry(
  inquiry: JoinedInquiry,
  listings: AgroListing[],
  users: AgroUser[],
  products: AgroProduct[],
): JoinedInquiry {
  const listing = listings.find((l) => l.id === inquiry.listingId);
  return {
    ...inquiry,
    listing,
    product: listing
      ? products.find((p) => p.id === listing.productId)
      : undefined,
    buyer: users.find((u) => u.id === inquiry.buyerId),
    farmer: users.find((u) => u.id === inquiry.farmerId),
  };
}

export function buildMarketPrices(
  listings: AgroListing[],
  products: AgroProduct[],
  trends: Record<string, 'up' | 'down' | 'stable'> = {},
  limit = 5,
): MarketPrice[] {
  const published = listings.filter(
    (l) => l.status === 'published' && l.availability !== 'sold',
  );

  const groups = new Map<string, AgroListing[]>();
  published.forEach((l) => {
    const bucket = groups.get(l.productId) ?? [];
    bucket.push(l);
    groups.set(l.productId, bucket);
  });

  const result: MarketPrice[] = [];
  groups.forEach((bucket, productId) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const total = bucket.reduce((sum, l) => sum + Number(l.price), 0);
    result.push({
      productId,
      name: product.name,
      category: product.category,
      unit: bucket[0].priceUnit || product.defaultUnit || 'unit',
      averagePrice: total / bucket.length,
      listingCount: bucket.length,
      trend: trends[productId] ?? 'stable',
    });
  });

  return result
    .sort((a, b) => b.listingCount - a.listingCount)
    .slice(0, limit);
}

export function newId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}