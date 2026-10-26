-- Add provider-neutral references without rebuilding historical payment records.
ALTER TABLE payments ADD COLUMN provider TEXT NOT NULL DEFAULT 'RAZORPAY' CHECK(provider IN ('RAZORPAY','CASHFREE'));
ALTER TABLE payments ADD COLUMN provider_order_id TEXT;
ALTER TABLE payments ADD COLUMN provider_payment_id TEXT;
ALTER TABLE payments ADD COLUMN cashfree_mode TEXT CHECK(cashfree_mode IN ('sandbox','production'));
ALTER TABLE payments ADD COLUMN provider_checked_at TEXT;
ALTER TABLE payments ADD COLUMN refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK(refunded_minor>=0);
UPDATE payments SET provider_order_id=razorpay_order_id,provider_payment_id=razorpay_payment_id,
 refunded_minor=CASE WHEN status='REFUNDED' THEN amount_minor ELSE 0 END;
CREATE UNIQUE INDEX payment_provider_order ON payments(provider,provider_order_id);
CREATE UNIQUE INDEX payment_provider_payment ON payments(provider,provider_payment_id) WHERE provider_payment_id IS NOT NULL;
CREATE TABLE cashfree_refunds (
 cf_refund_id TEXT PRIMARY KEY,
 payment_id TEXT NOT NULL REFERENCES payments(id),
 cf_payment_id TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 created_at TEXT NOT NULL
);
CREATE INDEX cashfree_refunds_payment ON cashfree_refunds(payment_id);
