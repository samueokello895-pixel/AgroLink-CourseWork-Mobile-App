// lib/types.ts
// TypeScript mirror of the 5 AgroLink MariaDB tables.

export type UserRole = 'farmer' | 'buyer';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type AccountStatus = 'active' | 'suspended' | 'blocked';
export type ProductStatus = 'active' | 'inactive';
export type Availability = 'available' | 'limited' | 'out_of_stock' | 'sold';
export type ListingStatus =
  | 'draft'
  | 'pending'
  | 'published'
  | 'rejected'
  | 'paused'
  | 'expired';
export type InquiryStatus = 'new' | 'read' | 'responded' | 'closed';
export type ContactMethod = 'phone' | 'whatsapp' | 'chat';
export type TransactionType =
  | 'listing_fee'
  | 'featured_listing'
  | 'promotion'
  | 'renewal'
  | 'refund';
export type TransactionStatus =
  | 'pending'
  | 'processing'
  | 'successful'
  | 'failed'
  | 'cancelled'
  | 'refunded';

// 1. agrousers
export interface AgroUser {
  id: string;
  phone: string;
  email?: string | null;
  firstName: string;
  lastName?: string | null;
  profilePhoto?: string | null;
  role: UserRole;
  businessName?: string | null;
  farmName?: string | null;
  farmDescription?: string | null;
  alternativePhone?: string | null;
  country: string;
  region?: string | null;
  district?: string | null;
  county?: string | null;
  subcounty?: string | null;
  parish?: string | null;
  village?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  isVerified: boolean;
  verificationStatus: VerificationStatus;
  status: AccountStatus;
  phoneVerified: boolean;
  emailVerified: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

// 2. agroproducts
export interface AgroProduct {
  id: string;
  name: string;
  category: string;
  description?: string | null;
  imageUrl?: string | null;
  defaultUnit?: string | null;
  status: ProductStatus;
  createdAt?: string;
  updatedAt?: string;
}

// 3. agrolistings
export interface AgroListing {
  id: string;
  farmerId: string;
  productId: string;
  title: string;
  description?: string | null;
  quantity?: number | null;
  quantityUnit?: string | null;
  price: number;
  currency: string;
  priceUnit?: string | null;
  minimumQuantity?: number | null;
  country: string;
  region?: string | null;
  district?: string | null;
  subcounty?: string | null;
  parish?: string | null;
  village?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  images: string[];
  availability: Availability;
  status: ListingStatus;
  views: number;
  inquiries: number;
  favorites: number;
  publishedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

// 4. agroinquiries
export interface AgroInquiry {
  id: string;
  listingId: string;
  buyerId: string;
  farmerId: string;
  message: string;
  quantity?: number | null;
  quantityUnit?: string | null;
  contactMethod: ContactMethod;
  status: InquiryStatus;
  createdAt: string;
  updatedAt?: string;
}

// 5. agrotransactions
export interface AgroTransaction {
  id: string;
  userId: string;
  listingId?: string | null;
  reference: string;
  transactionType: TransactionType;
  amount: number;
  currency: string;
  paymentMethod?: string | null;
  paymentProvider?: string | null;
  status: TransactionStatus;
  externalReference?: string | null;
  metadata?: Record<string, unknown> | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

// UI helpers
export type JoinedListing = AgroListing & {
  farmer?: AgroUser;
  product?: AgroProduct;
};

export type JoinedInquiry = AgroInquiry & {
  listing?: AgroListing;
  product?: AgroProduct;
  buyer?: AgroUser;
  farmer?: AgroUser;
};

export type MarketPrice = {
  productId: string;
  name: string;
  category: string;
  unit: string;
  averagePrice: number;
  listingCount: number;
  trend: 'up' | 'down' | 'stable';
};