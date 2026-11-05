const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** Full Indian-format price from paise, e.g. ₹45,00,000. */
export function money(paise: number) {
  return inr.format(Math.round(paise) / 100);
}

/** Compact Indian price from paise using lakh and crore, e.g. ₹45 L, ₹1.25 Cr. */
export function moneyShort(paise: number) {
  const rupees = paise / 100;
  if (rupees >= 1_00_00_000) return `₹${trim(rupees / 1_00_00_000)} Cr`;
  if (rupees >= 1_00_000) return `₹${trim(rupees / 1_00_000)} L`;
  return inr.format(rupees);
}

function trim(value: number) {
  return value.toFixed(2).replace(/\.?0+$/, '');
}

export const SQFT_PER_CENT = 435.6;
export const SQFT_PER_ACRE = 43_560;

/** Area in square feet, with cents/acres for land (common units in Tamil Nadu). */
export function area(sqft: number, isLand = false) {
  const base = `${number.format(sqft)} sq.ft`;
  if (!isLand) return base;
  if (sqft >= SQFT_PER_ACRE) return `${base} · ${number.format(sqft / SQFT_PER_ACRE)} acres`;
  return `${base} · ${number.format(sqft / SQFT_PER_CENT)} cents`;
}

export function date(value?: string | null) {
  return value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

/** "4 Nov 2026, 5:47 pm" in India time — unambiguous, unlike 4/11/2026. */
export function dateTime(value?: string | null) {
  return value ? new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';
}

export function relativeDate(value?: string | null) {
  if (!value) return '';
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  return date(value);
}

export const typeLabel = (type: string) => (type === 'Plot' ? 'Land' : 'House');
export const purposeLabel = (purpose: string) => (purpose === 'RENT' ? 'For rent' : 'For sale');

/** The three things people can look for on Vilha. */
export const searchModes = [
  { id: 'buy-house', label: 'Buy a house', short: 'Houses for sale', purpose: 'SALE', type: 'House' },
  { id: 'rent-house', label: 'Rent a house', short: 'Houses for rent', purpose: 'RENT', type: 'House' },
  { id: 'buy-land', label: 'Buy land', short: 'Land for sale', purpose: 'SALE', type: 'Plot' },
] as const;
export type SearchMode = (typeof searchModes)[number];

/** Budget steps in rupees for each search mode. */
export const budgetSteps = { SALE: [500000, 1000000, 2000000, 3000000, 5000000, 7500000, 10000000, 20000000, 50000000], RENT: [3000, 5000, 8000, 10000, 15000, 20000, 30000, 50000] };

/** House facing directions (houses only). */
export const HOUSE_FACINGS = [
  { value: 'NORTH', label: 'North' },
  { value: 'SOUTH', label: 'South' },
  { value: 'EAST', label: 'East' },
  { value: 'WEST', label: 'West' },
] as const;

/** Sides of a house that can be open (not sharing a wall), in display order. */
export const OPEN_SIDES = [
  { value: 'FRONT', label: 'Front' },
  { value: 'BACK', label: 'Back' },
  { value: 'LEFT', label: 'Left' },
  { value: 'RIGHT', label: 'Right' },
] as const;

export const NOT_SPECIFIED = 'Not Specified';

export function facingLabel(value?: string | null) {
  return HOUSE_FACINGS.find((f) => f.value === value)?.label ?? NOT_SPECIFIED;
}

/** Open positions in display order, e.g. "Front, Left". */
export function openSidesLabel(sides?: readonly string[] | null) {
  const labels = OPEN_SIDES.filter((s) => sides?.includes(s.value)).map((s) => s.label);
  return labels.length ? labels.join(', ') : NOT_SPECIFIED;
}

/** Count of open sides, e.g. "2", or "Not Specified" when none were given. */
export function openSidesCountLabel(sides?: readonly string[] | null) {
  const count = OPEN_SIDES.filter((s) => sides?.includes(s.value)).length;
  return count ? String(count) : NOT_SPECIFIED;
}

/** Who the owner prefers to rent to (houses for rent). */
export const TENANT_PREFERENCES = [
  { value: 'FAMILY', label: 'Family' },
  { value: 'BACHELORS', label: 'Bachelors' },
  { value: 'ANYONE', label: 'Anyone' },
] as const;

/** Age of the building, in ranges owners can answer easily. */
export const PROPERTY_AGES = [
  { value: 'UNDER_1', label: 'Less than 1 year' },
  { value: '1_5', label: '1 to 5 years' },
  { value: '5_10', label: '5 to 10 years' },
  { value: '10_PLUS', label: 'More than 10 years' },
] as const;

export const PARKING_OPTIONS = [
  { value: 'NONE', label: 'No parking' },
  { value: 'BIKE', label: 'Bike only' },
  { value: 'CAR_BIKE', label: 'Car and bike' },
] as const;

export const AMENITIES = [
  { value: 'LIFT', label: 'Lift' },
  { value: 'CCTV', label: 'CCTV' },
  { value: 'GEYSER', label: 'Geyser' },
  { value: 'POWER_BACKUP', label: 'Power backup' },
] as const;

export const NEARBY_PLACES = [
  { value: 'BUS_STOP', label: 'Bus stop' },
  { value: 'BUS_DEPOT', label: 'Bus depot' },
  { value: 'RAILWAY_STATION', label: 'Railway station' },
  { value: 'HOSPITAL', label: 'Hospital' },
  { value: 'SHOPPING_MALL', label: 'Shopping mall' },
] as const;

export const FURNISHING_OPTIONS = ['Unfurnished', 'Semi-furnished', 'Fully furnished'] as const;

const optionLabel = (options: readonly { value: string; label: string }[], value?: string | null) => options.find((o) => o.value === value)?.label ?? NOT_SPECIFIED;
export const tenantLabel = (value?: string | null) => optionLabel(TENANT_PREFERENCES, value);
export const propertyAgeLabel = (value?: string | null) => optionLabel(PROPERTY_AGES, value);
export const parkingLabel = (value?: string | null) => optionLabel(PARKING_OPTIONS, value);
export const petsLabel = (value?: boolean | null) => (value == null ? NOT_SPECIFIED : value ? 'Allowed' : 'Not allowed');
export const depositLabel = (paise?: number | null) => (paise == null ? NOT_SPECIFIED : paise === 0 ? 'No deposit' : money(paise));

/** "Ground floor", "1st floor", "2nd floor"… */
export function floorLabel(value?: number | null) {
  if (value == null) return NOT_SPECIFIED;
  if (value === 0) return 'Ground floor';
  const suffix = value % 100 >= 11 && value % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[value % 10] ?? 'th';
  return `${value}${suffix} floor`;
}

/** Distance such as "500 m" or "2.5 km". */
export function distanceLabel(km?: number | null) {
  if (km == null) return NOT_SPECIFIED;
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${number.format(km)} km`;
}

/** Available-from date (YYYY-MM-DD); dates already passed read "Ready to move in". */
export function availableLabel(value?: string | null) {
  if (!value) return NOT_SPECIFIED;
  const day = new Date(`${value}T00:00:00`);
  if (Number.isNaN(day.getTime())) return NOT_SPECIFIED;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return day <= today ? 'Ready to move in' : `From ${day.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
