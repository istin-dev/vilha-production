import type { LandDetails } from './lib/land';
export type Role = 'CUSTOMER' | 'OWNER' | 'ADMIN';
/** Only houses and land are offered. Older records may still carry other values. */
export type PropertyType = 'House' | 'Plot' | (string & {});
export type ListingState = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED';

export type Property = LandDetails & {
  id: string;
  title: string;
  slug: string;
  locality: string;
  district: string;
  purpose: 'SALE' | 'RENT';
  propertyType: PropertyType;
  priceMinor: number;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqft: number;
  description: string;
  descriptionLocked?: boolean;
  furnishing?: string | null;
  /** House only: NORTH | SOUTH | EAST | WEST, or null when not specified. */
  facing?: string | null;
  /** House only: subset of FRONT, BACK, LEFT, RIGHT. */
  openSides?: string[];
  openSidesCount?: number;
  /** Houses for rent only (null when not specified). availableFrom is YYYY-MM-DD. */
  availableFrom?: string | null;
  depositMinor?: number | null;
  tenantPreference?: string | null;
  petsAllowed?: boolean | null;
  /** Houses only. */
  propertyAge?: string | null;
  floorNumber?: number | null;
  parking?: string | null;
  amenities?: string[];
  /** Houses and land: place → distance in km. */
  nearby?: Record<string, number>;
  imageUrls: string[];
  photos?: { id: string; category: string; locked: boolean; url: string | null }[];
  lockedPhotoCount?: number;
  unlocked?: boolean;
  previouslyUnlocked?: boolean;
  adminLocked?:boolean;
  creditCost?: number;
  createdAt: string;
  locked?: boolean;
  /** Part of the free-to-view set (the same for every account). */
  isFree?: boolean;
  /** Promotion from a referral reward (shown first in search with a badge). */
  isFeatured?: boolean;
  isPromoted?: boolean;
  isFavourite?: boolean;
  isOwner?: boolean;
  ownerName?: string;
  ownerPhone?: string;
};

export type SearchResult = { items: Property[]; total: number; page: number; limit: number; district: string };

export type UserProfile = {
  /** The one administrator who can make or remove other admins. */
  isMainAdmin?: boolean; uid: string; name: string; email: string; role: Role; phone?: string; listingRestricted?: boolean; emailVerified?:boolean; mfaAuthenticated?:boolean; adminMfaRequired?:boolean; adminRecentAuth?:boolean };

export type SiteConfig = {
  district: string;
  freeProperties: number;
  ownerListingLimitEnabled: boolean;
  ownerFreeQuota: number;
  /** New listings need a paid listing fee at their final submit. */
  ownerPackEnabled?: boolean;
  ownerListingFeeMinor?: number;
  maxPropertyImages: number;
  maxUploadBytes: number;
  publicCoverPhoto: boolean;
  initialPropertyCredits?:number;
  freePropertyCount?:number;
  creditModel?:'PROPERTY_CREDITS';
  turnstileRequired: boolean;
  paymentsEnabled: boolean;
  paymentProvider?:'RAZORPAY'|'CASHFREE';
  /** Admin notice shown at the top of every page while switched on. */
  siteNotice?: { text: string; tone: 'info' | 'warning' } | null;
};

export type Plan = {
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  durationDays: number;
  accessMode: 'LIMITED_PROPERTIES' | 'UNLIMITED_PROPERTIES' | 'LISTING_ALLOWANCE' | 'PROPERTY_CREDITS';
  creditLimit?: number | null;
  audience: 'CUSTOMER' | 'OWNER';
  listingAllowance: number | null;
};

export type ActivePlan = { id: string; name: string; startsAt: string; expiresAt: string };
export type AccessSummary = { creditModel:'PROPERTY_CREDITS';availableCredits:number;initialCredits:number;paidCredits:number;unlockedProperties:number;
 packages:{id:string;name:string;total:number;remaining:number;expiresAt:string|null}[];
};

export type PlanPurchase = {
  id: string; planId: string; planName: string; audience: 'CUSTOMER' | 'OWNER'; status: 'ACTIVE' | 'EXPIRED' | 'REFUNDED';
  startsAt: string; expiresAt: string; durationDays: number; creditLimit?: number | null; amountMinor: number | null; paymentId: string | null; orderId: string | null;
  paymentStatus: string | null; paidAt: string | null; listingAllowance: { total: number; used: number } | null;
};
