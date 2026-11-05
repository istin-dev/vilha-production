import { publicLandDetails } from './land';
import type { D1Database } from '@cloudflare/workers-types';

export async function district(db:D1Database){const row=await db.prepare("SELECT value_json FROM settings WHERE key='district'").first<{value_json:string}>();return row?JSON.parse(row.value_json):'CLIENT_DISTRICT'}
const SIDE_ORDER=['FRONT','BACK','LEFT','RIGHT'];
/** Stores open sides as a comma-separated list in a fixed order, or NULL when none are given. */
export function encodeOpenSides(sides?:string[]|null){const set=new Set(sides||[]);const ordered=SIDE_ORDER.filter(s=>set.has(s));return ordered.length?ordered.join(','):null}
export function decodeOpenSides(value:unknown){return typeof value==='string'&&value?value.split(',').filter(s=>SIDE_ORDER.includes(s)):[]}
const AMENITY_ORDER=['LIFT','CCTV','GEYSER','POWER_BACKUP'];
const NEARBY_ORDER=['BUS_STOP','BUS_DEPOT','HOSPITAL','RAILWAY_STATION','SHOPPING_MALL'];
export function decodeAmenities(value:unknown){return typeof value==='string'&&value?value.split(',').filter(s=>AMENITY_ORDER.includes(s)):[]}
/** Nearby places as {PLACE: km}, in a fixed order, skipping unknown keys and bad values. */
export function decodeNearby(value:unknown){if(typeof value!=='string'||!value)return {};try{const raw=JSON.parse(value);const out:Record<string,number>={};for(const key of NEARBY_ORDER){const n=raw?.[key];if(typeof n==='number'&&Number.isFinite(n))out[key]=n}return out}catch{return {}}}
/**
 * Optional details in EXTRA_COLUMNS order, with NULL wherever a detail does not apply:
 * rental terms are for houses for rent, building details for houses, nearby places for all.
 */
export function extraDetails(x:any){const house=x.propertyType==='House',rent=house&&x.purpose==='RENT';const amenities=AMENITY_ORDER.filter(a=>(x.amenities||[]).includes(a));const nearby=Object.fromEntries(NEARBY_ORDER.filter(k=>typeof x.nearby?.[k]==='number').map(k=>[k,Math.round(x.nearby[k]*10)/10]));return [rent?x.availableFrom??null:null,rent?x.depositMinor??null:null,rent?x.tenantPreference??null:null,rent&&typeof x.petsAllowed==='boolean'?(x.petsAllowed?1:0):null,house?x.propertyAge??null:null,house?x.floorNumber??null:null,house?x.parking??null:null,house&&amenities.length?amenities.join(','):null,Object.keys(nearby).length?JSON.stringify(nearby):null,x.latitude??null,x.longitude??null]}
export const EXTRA_COLUMNS=['available_from','deposit_minor','tenant_preference','pets_allowed','property_age','floor_number','parking','amenities','nearby','private_latitude','private_longitude'];
const activeUntil=(value:unknown)=>typeof value==='string'&&value>new Date().toISOString();
export function publicProperty(row:any,images:string[],descriptionUnlocked=false){const openSides=decodeOpenSides(row.open_sides);return {isFeatured:activeUntil(row.featured_until),isPromoted:!activeUntil(row.featured_until)&&activeUntil(row.promoted_until),id:row.id,title:row.title,slug:row.slug,locality:row.locality,district:row.district,purpose:row.purpose,propertyType:row.property_type,priceMinor:row.price_minor,bedrooms:row.bedrooms,bathrooms:row.bathrooms,areaSqft:row.area_sqft,description:descriptionUnlocked?row.description:'',descriptionLocked:!descriptionUnlocked,furnishing:row.furnishing,facing:row.facing??null,openSides,openSidesCount:openSides.length,availableFrom:row.available_from??null,depositMinor:row.deposit_minor??null,tenantPreference:row.tenant_preference??null,petsAllowed:row.pets_allowed==null?null:row.pets_allowed===1,propertyAge:row.property_age??null,floorNumber:row.floor_number??null,parking:row.parking??null,amenities:decodeAmenities(row.amenities),nearby:decodeNearby(row.nearby),imageUrls:images,createdAt:row.created_at,...publicLandDetails(row)}}
