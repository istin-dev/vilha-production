import type { Env } from '../types';

export function cashfreeConfigured(env: Env) {
  return Boolean(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY)
    && ['sandbox','production'].includes(env.CASHFREE_MODE || '')
    && (env.ENVIRONMENT !== 'production' || env.CASHFREE_MODE === 'production');
}

export function checkoutAvailable(env: Env) {
  if(env.PAYMENT_CHECKOUT_ENABLED !== 'true')return false;
  if(env.PAYMENT_PROVIDER === 'CASHFREE')return cashfreeConfigured(env);
  return (env.PAYMENT_PROVIDER || 'RAZORPAY') === 'RAZORPAY' && Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}
