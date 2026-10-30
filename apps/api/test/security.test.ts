import { describe, expect, it } from 'vitest';
import { hmacHex, slugify, timingSafeEqual } from '../src/lib/security';
import { enquiryInput, propertyInput, reviewInput } from '../src/lib/validation';

describe('security primitives',()=>{
  it('computes the Razorpay-compatible SHA-256 HMAC',async()=>{expect(await hmacHex('secret','order_1|pay_1')).toBe('52115a0d3400de9e86aade1f1b6eba9e8974604f4e267a9e9a16633a4c8dd2cb')});
  it('compares signatures without early equality exit',()=>{expect(timingSafeEqual('abc','abc')).toBe(true);expect(timingSafeEqual('abc','abd')).toBe(false);expect(timingSafeEqual('a','aa')).toBe(false)});
  it('creates bounded URL slugs',()=>{expect(slugify('Bright 2 BHK @ Lake!')).toMatch(/^bright-2-bhk-lake-[a-f0-9]{8}$/)});
});

describe('input validation',()=>{
  const valid={title:'Bright two bedroom home',description:'A detailed and accurate property description.',purpose:'SALE',propertyType:'House',priceMinor:5000000,bedrooms:2,bathrooms:2,areaSqft:900,locality:'Central',address:'12 private street',submit:true};
  it('accepts a valid listing and rejects client-supplied role/state',()=>{expect(propertyInput.safeParse(valid).success).toBe(true);expect(propertyInput.safeParse({...valid,priceMinor:-1}).success).toBe(false);expect(propertyInput.safeParse({...valid,propertyType:'Apartment'}).success).toBe(false);expect(propertyInput.safeParse({...valid,propertyType:'Plot',purpose:'RENT'}).success).toBe(false);expect(propertyInput.safeParse({...valid,propertyType:'Plot',bedrooms:null,bathrooms:null}).success).toBe(true)});
  it('requires meaningful enquiry text and rejection reasons',()=>{expect(enquiryInput.safeParse({message:'short'}).success).toBe(false);expect(reviewInput.safeParse({revision:1,decision:'REJECT'}).success).toBe(false);expect(reviewInput.safeParse({revision:1,decision:'REJECT',reason:'Duplicate listing'}).success).toBe(true)});
});
