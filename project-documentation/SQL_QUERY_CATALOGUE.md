# SQL query source index

apps/api/src/index.ts:20
```sql
SELECT value_json FROM settings WHERE key=?
```

apps/api/src/index.ts:23
```sql
SELECT id FROM properties WHERE state='APPROVED' AND free_preview=1 AND property_type IN ('House','Plot')
```

apps/api/src/index.ts:28
```sql
SELECT id,property_id,public_key,sort_order,category,free_visible FROM property_images WHERE property_id=? AND status='PUBLISHED' ORDER BY sort_order,id
```

apps/api/src/index.ts:46
```sql
SELECT value_json FROM settings WHERE key='public_cover_photo'
```

apps/api/src/index.ts:82
```sql
SELECT p.*,${coverSql} FROM properties p WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?
```

apps/api/src/index.ts:83
```sql
SELECT COUNT(*) total FROM properties p WHERE ${where}
```

apps/api/src/index.ts:92
```sql
SELECT locality,COUNT(*) total FROM properties WHERE state='APPROVED' AND property_type IN ('House','Plot') GROUP BY lower(locality) ORDER BY total DESC,locality LIMIT 100
```

apps/api/src/index.ts:102
```sql
SELECT p.*,${coverSql} FROM properties p WHERE p.id IN (${ids.map(()=>'?').join(',')}) AND p.state='APPROVED' AND p.property_type IN ('House','Plot')
```

apps/api/src/index.ts:110
```sql
SELECT p.*,u.display_name owner_name,u.phone owner_phone,${coverSql} FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.slug=? AND p.state='APPROVED'
```

apps/api/src/index.ts:113
```sql
SELECT 1 ok FROM favourites WHERE user_uid=? AND property_id=?
```

apps/api/src/index.ts:118
```sql
SELECT key,value_json FROM settings WHERE key IN ('district','customer_free_unlocks','owner_free_quota','owner_listing_limit_enabled','max_property_images','public_cover_photo','free_photo_count','initial_property_credits')
```

apps/api/src/index.ts:124
```sql
SELECT id,name,description,price_minor,duration_days,access_mode,listing_allowance,credit_limit FROM plans WHERE archived_at IS NULL AND active=1 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE') ORDER BY price_minor
```

apps/api/src/index.ts:129
```sql
SELECT phone,listing_restricted FROM users WHERE firebase_uid=?
```

apps/api/src/index.ts:135
```sql
UPDATE users SET ${updates.join(',')},updated_at=? WHERE firebase_uid=?
```

apps/api/src/index.ts:136
```sql
SELECT display_name,phone FROM users WHERE firebase_uid=?
```

apps/api/src/index.ts:143
```sql
SELECT p.*,COALESCE(g.last_unlocked_at,g.created_at) unlocked_at FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE ${where} ORDER BY COALESCE(g.last_unlocked_at,g.created_at) DESC,p.id LIMIT ? OFFSET ?
```

apps/api/src/index.ts:144
```sql
SELECT COUNT(*) n FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE ${where}
```

apps/api/src/index.ts:152
```sql
SELECT s.id,s.status,s.starts_at,s.expires_at,s.allowance_total,s.allowance_used,p.id plan_id,COALESCE(s.purchased_name,p.name) plan_name,COALESCE(s.purchased_mode,p.access_mode) access_mode,CAST(ROUND((julianday(s.expires_at)-julianday(s.starts_at))) AS INTEGER) duration_days,pay.amount_minor,COALESCE(pay.provider_payment_id,pay.razorpay_payment_id) razorpay_payment_id,COALESCE(pay.provider_order_id,pay.razorpay_order_id) razorpay_order_id,pay.provider,pay.status payment_status,pay.created_at paid_at FROM subscriptions s JOIN plans p ON p.id=s.plan_id LEFT JOIN payments pay ON pay.id=s.payment_id WHERE s.user_uid=? ORDER BY s.created_at DESC LIMIT 50
```

apps/api/src/index.ts:158
```sql
SELECT p.owner_uid,u.phone FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE'
```

apps/api/src/index.ts:165
```sql
SELECT listing_restricted FROM users WHERE firebase_uid=?
```

apps/api/src/index.ts:165
```sql
UPDATE users SET role='OWNER',updated_at=? WHERE firebase_uid=? AND role='CUSTOMER'
```

apps/api/src/index.ts:166
```sql
SELECT p.*,${coverSql} FROM favourites f JOIN properties p ON p.id=f.property_id WHERE f.user_uid=? AND p.state='APPROVED' ORDER BY f.created_at DESC LIMIT 100
```

apps/api/src/index.ts:166
```sql
SELECT 1 FROM properties WHERE id=? AND state='APPROVED'
```

apps/api/src/index.ts:166
```sql
INSERT OR IGNORE INTO favourites(user_uid,property_id,created_at) VALUES(?,?,?)
```

apps/api/src/index.ts:166
```sql
DELETE FROM favourites WHERE user_uid=? AND property_id=?
```

apps/api/src/index.ts:167
```sql
SELECT e.id,e.message,e.status,e.created_at,p.title,p.slug FROM enquiries e JOIN properties p ON p.id=e.property_id WHERE e.${column}=? ORDER BY e.created_at DESC LIMIT 100
```

apps/api/src/index.ts:169
```sql
SELECT owner_uid FROM properties WHERE id=? AND state='APPROVED'
```

apps/api/src/index.ts:169
```sql
INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,status,created_at,updated_at) VALUES(?,?,?,?,?,'OPEN',?,?)
```

apps/api/src/index.ts:172
```sql
SELECT listing_restricted FROM users WHERE firebase_uid=?
```

apps/api/src/index.ts:173
```sql
SELECT id,slug,title,locality,state,rejection_reason,price_minor,updated_at FROM properties WHERE owner_uid=? ORDER BY updated_at DESC LIMIT 100
```

apps/api/src/index.ts:174
```sql
SELECT value_json FROM settings WHERE key='owner_free_quota'
```

apps/api/src/index.ts:174
```sql
SELECT COUNT(*) total FROM properties WHERE owner_uid=? AND state!='ARCHIVED'
```

apps/api/src/index.ts:174
```sql
SELECT s.id FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.user_uid=? AND s.status='ACTIVE' AND s.expires_at>? AND s.allowance_used<s.allowance_total AND p.access_mode='LISTING_ALLOWANCE' ORDER BY s.expires_at LIMIT 1
```

apps/api/src/index.ts:175
```sql
SELECT phone FROM users WHERE firebase_uid=?
```

apps/api/src/index.ts:175
```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,furnishing,facing,open_sides,${DETAIL_COLUMNS.join(',')},state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${DETAIL_COLUMNS.map(()=>'?').join(',')},?,?,?)
```

apps/api/src/index.ts:175
```sql
UPDATE subscriptions SET allowance_used=allowance_used+1,updated_at=? WHERE id=? AND allowance_used<allowance_total AND status='ACTIVE' AND expires_at>?
```

apps/api/src/index.ts:176
```sql
SELECT * FROM properties WHERE id=? AND owner_uid=?
```

apps/api/src/index.ts:176
```sql
SELECT phone FROM users WHERE firebase_uid=?
```

apps/api/src/index.ts:176
```sql
UPDATE properties SET title=?,description=?,purpose=?,property_type=?,price_minor=?,bedrooms=?,bathrooms=?,area_sqft=?,locality=?,private_address=?,furnishing=?,facing=?,open_sides=?,${DETAIL_COLUMNS.map(c=>`${c}=?
```

apps/api/src/index.ts:176
```sql
UPDATE property_images SET category=CASE WHEN ?='Plot' THEN 'LAND' ELSE 'OTHER' END WHERE property_id=? AND status!='DELETED' AND (?='Plot' OR category='LAND')
```

apps/api/src/index.ts:177
```sql
UPDATE properties SET state='ARCHIVED',updated_at=? WHERE id=? AND owner_uid=? AND state!='ARCHIVED'
```

apps/api/src/index.ts:181
```sql
SELECT 1 FROM properties WHERE id=? AND owner_uid=? AND state IN ('DRAFT','REJECTED')
```

apps/api/src/index.ts:183
```sql
SELECT id FROM property_images WHERE property_id=? AND owner_uid=? AND status!='DELETED'
```

apps/api/src/index.ts:185
```sql
UPDATE property_images SET sort_order=?,updated_at=? WHERE id=? AND property_id=? AND owner_uid=?
```

apps/api/src/index.ts:189
```sql
SELECT state,property_type FROM properties WHERE id=? AND owner_uid=?
```

apps/api/src/index.ts:189
```sql
SELECT COUNT(*) total FROM property_images WHERE property_id=? AND status!='DELETED'
```

apps/api/src/index.ts:189
```sql
SELECT value_json FROM settings WHERE key='max_property_images'
```

apps/api/src/index.ts:189
```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,sort_order,content_type,bytes,width,height,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'STAGED',?,?)
```

apps/api/src/index.ts:189
```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```

apps/api/src/index.ts:189
```sql
UPDATE property_images SET category=? WHERE id=?
```

apps/api/src/index.ts:191
```sql
SELECT 1 FROM users WHERE role='ADMIN'
```

apps/api/src/index.ts:191
```sql
UPDATE users SET role='ADMIN',updated_at=? WHERE firebase_uid=?
```

apps/api/src/index.ts:193
```sql
SELECT COUNT(*) value FROM properties WHERE state='PENDING_REVIEW'
```

apps/api/src/index.ts:193
```sql
SELECT COUNT(*) value FROM properties WHERE state='APPROVED'
```

apps/api/src/index.ts:193
```sql
SELECT COUNT(*) value FROM users
```

apps/api/src/index.ts:193
```sql
SELECT COUNT(*) value FROM payments WHERE status='CAPTURED'
```

apps/api/src/index.ts:194
```sql
SELECT p.id,p.title,p.locality,p.property_type,p.purpose,p.price_minor,p.created_at,u.display_name owner_name,u.email owner_email FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.state='PENDING_REVIEW' ORDER BY p.created_at LIMIT 100
```

apps/api/src/index.ts:195
```sql
SELECT state,owner_uid FROM properties WHERE id=?
```

apps/api/src/index.ts:195
```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```

apps/api/src/index.ts:195
```sql
UPDATE properties SET state='REJECTED',rejection_reason=?,updated_at=? WHERE id=? AND state='PENDING_REVIEW'
```

apps/api/src/index.ts:195
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PROPERTY_REJECTED','property',?,?,?)
```

apps/api/src/index.ts:196
```sql
SELECT id,staging_key,content_type FROM property_images WHERE property_id=? AND status='STAGED'
```

apps/api/src/index.ts:196
```sql
UPDATE property_images SET public_key=?,status='PUBLISHED',updated_at=? WHERE id=?
```

apps/api/src/index.ts:196
```sql
UPDATE property_images SET public_key=?,status='PUBLISHED',updated_at=? WHERE id=?
```

apps/api/src/index.ts:197
```sql
UPDATE properties SET state='APPROVED',approved_at=?,published_revision=revision,rejection_reason=NULL,updated_at=? WHERE id=? AND state='PENDING_REVIEW'
```

apps/api/src/index.ts:197
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PROPERTY_APPROVED','property',?,?)
```

apps/api/src/index.ts:200
```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```

apps/api/src/index.ts:203
```sql
UPDATE users SET status='BLOCKED',sessions_valid_after=?,updated_at=? WHERE firebase_uid=? AND role!='ADMIN'
```

apps/api/src/index.ts:203
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'USER_BLOCKED','user',?,?)
```

apps/api/src/index.ts:204
```sql
UPDATE users SET status='ACTIVE',updated_at=? WHERE firebase_uid=?
```

apps/api/src/index.ts:204
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'USER_UNBLOCKED','user',?,?)
```

apps/api/src/index.ts:205
```sql
UPDATE users SET role=?,updated_at=? WHERE firebase_uid=? AND role!=\'ADMIN\'
```

apps/api/src/index.ts:205
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'USER_ROLE_CHANGED','user',?,?,?)
```

apps/api/src/index.ts:206
```sql
INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at) VALUES(?,?,?,?,'INR',?,?,1,?,?)
```

apps/api/src/index.ts:207
```sql
INSERT INTO settings(key,value_json,updated_by_uid,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by_uid=excluded.updated_by_uid,updated_at=excluded.updated_at
```

apps/api/src/index.ts:207
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'SETTING_CHANGED','setting',?,?)
```

apps/api/src/index.ts:209
```sql
SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1 AND price_minor>0 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE')
```

apps/api/src/index.ts:209
```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit) VALUES(?,?,?,?,?,'INR','CREATED',?,?,?,?,?,?,?)
```

apps/api/src/index.ts:210
```sql
SELECT id FROM payments WHERE provider='RAZORPAY' AND razorpay_order_id=? AND user_uid=?
```

apps/api/src/index.ts:214
```sql
SELECT processing_status FROM payment_events WHERE event_id=?
```

apps/api/src/index.ts:214
```sql
INSERT INTO payment_events(event_id,event_type,payload_sha256,processing_status,received_at) VALUES(?,?,?,'RECEIVED',?)
```

apps/api/src/index.ts:214
```sql
UPDATE payment_events SET processing_status='IGNORED',processed_at=? WHERE event_id=?
```

apps/api/src/index.ts:215
```sql
UPDATE payment_events SET processing_status='FAILED',error_redacted='missing entity',processed_at=? WHERE event_id=?
```

apps/api/src/index.ts:215
```sql
SELECT p.*,pl.listing_allowance,pl.duration_days FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.razorpay_payment_id=?
```

apps/api/src/index.ts:215
```sql
SELECT p.*,pl.listing_allowance,pl.duration_days FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.razorpay_order_id=?
```

apps/api/src/index.ts:215
```sql
UPDATE payment_events SET processing_status='FAILED',error_redacted='order validation failed',processed_at=? WHERE event_id=?
```

apps/api/src/index.ts:217
```sql
UPDATE payment_events SET payment_id=?,processing_status='IGNORED',error_redacted='access explicitly revoked',processed_at=? WHERE event_id=?
```

apps/api/src/index.ts:224
```sql
UPDATE payments SET razorpay_payment_id=?,status='CAPTURED',updated_at=? WHERE id=? AND access_revoked_at IS NULL AND status NOT IN ('CAPTURED','REFUNDED')
```

apps/api/src/index.ts:225
```sql
INSERT OR IGNORE INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at) SELECT ?,?,?,?,?,?,?,'ACTIVE',?,? WHERE EXISTS (SELECT 1 FROM payments WHERE id=? AND status='CAPTURED' AND access_revoked_at IS NULL)
```

apps/api/src/index.ts:226
```sql
UPDATE subscriptions SET purchased_name=COALESCE(purchased_name,?),purchased_mode=COALESCE(purchased_mode,?) WHERE payment_id=?
```

apps/api/src/index.ts:227
```sql
INSERT OR IGNORE INTO credit_lots(id,user_uid,payment_id,source,total,remaining,expires_at,created_at)
        SELECT 'purchase-'||s.payment_id,s.user_uid,s.payment_id,'PURCHASE',s.allowance_total,s.allowance_total,s.expires_at,? FROM subscriptions s JOIN payments p ON p.id=s.payment_id WHERE s.payment_id=? AND s.purchased_mode='PROPERTY_CREDITS' AND s.status='ACTIVE' AND p.access_revoked_at IS NULL
```

apps/api/src/index.ts:230
```sql
UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?
```

apps/api/src/index.ts:235
```sql
UPDATE payments SET status='FAILED',updated_at=? WHERE id=? AND status IN ('CREATED','AUTHORIZED')
```

apps/api/src/index.ts:236
```sql
UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?
```

apps/api/src/index.ts:241
```sql
UPDATE payments SET status='REFUNDED',updated_at=? WHERE id=? AND ?=1
```

apps/api/src/index.ts:242
```sql
UPDATE credit_lots SET revoked_at=? WHERE payment_id=? AND ?=1
```

apps/api/src/index.ts:243
```sql
UPDATE subscriptions SET status='REFUNDED',updated_at=? WHERE payment_id=? AND ?=1
```

apps/api/src/index.ts:244
```sql
UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?
```

apps/api/src/index.ts:251
```sql
SELECT * FROM payments WHERE user_uid=? AND (provider_order_id=? OR (provider='RAZORPAY' AND razorpay_order_id=?))
```

apps/api/src/index.ts:254
```sql
SELECT p.status,p.purchased_mode,p.provider,s.expires_at,s.status subscription_status FROM payments p LEFT JOIN subscriptions s ON s.payment_id=p.id WHERE p.id=?
```

apps/api/src/index.ts:264
```sql
INSERT INTO contact_messages(id,name,email,phone,topic,message,user_uid,status,ip_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'NEW',?,?,?)
```

apps/api/src/index.ts:270
```sql
SELECT i.*,p.state,p.owner_uid property_owner FROM property_images i JOIN properties p ON p.id=i.property_id WHERE i.public_key=? AND i.status='PUBLISHED' AND p.state='APPROVED'
```

apps/api/src/index.ts:279
```sql
SELECT data FROM property_image_data WHERE image_id=?
```

apps/api/src/index.ts:290
```sql
UPDATE subscriptions SET status='EXPIRED',updated_at=? WHERE status='ACTIVE' AND expires_at<=?
```

apps/api/src/index.ts:290
```sql
DELETE FROM audit_logs WHERE created_at < datetime('now','-730 days')
```

apps/api/src/management.ts:13
```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```

apps/api/src/management.ts:19
```sql
SELECT role FROM users WHERE firebase_uid=?
```

apps/api/src/management.ts:24
```sql
SELECT state FROM account_deletions WHERE user_uid=?
```

apps/api/src/management.ts:28
```sql
INSERT OR IGNORE INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES(?,?,?,?)
```

apps/api/src/management.ts:30
```sql
UPDATE account_deletions SET state='COMPLETE',completed_by_uid=?,completed_at=? WHERE user_uid=? AND state='PENDING'
```

apps/api/src/management.ts:38
```sql
SELECT role FROM users WHERE firebase_uid=?
```

apps/api/src/management.ts:42
```sql
INSERT OR IGNORE INTO credit_adjustments(id,user_uid,actor_uid,delta,reason,created_at) VALUES(?,?,?,?,?,?)
```

apps/api/src/management.ts:44
```sql
SELECT user_uid,actor_uid,delta,reason FROM credit_adjustments WHERE id=?
```

apps/api/src/management.ts:46
```sql
SELECT COALESCE(SUM(remaining),0) n FROM credit_lots WHERE user_uid=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)
```

apps/api/src/management.ts:57
```sql
SELECT g.*,COALESCE(g.last_unlocked_at,g.created_at) unlocked_at,u.display_name user_name,u.email user_email,u.phone user_phone,u.role user_role,
 p.title,p.slug,p.locality,p.property_type,p.price_minor,p.state property_state,p.free_preview,p.credit_cost,p.owner_uid,
 ou.display_name owner_name FROM property_unlocks g JOIN users u ON u.firebase_uid=g.user_uid JOIN properties p ON p.id=g.property_id JOIN users ou ON ou.firebase_uid=p.owner_uid
 WHERE ${where} ORDER BY COALESCE(g.last_unlocked_at,g.created_at) DESC,g.user_uid,g.property_id LIMIT ? OFFSET ?
```

apps/api/src/management.ts:61
```sql
SELECT COUNT(*) n FROM property_unlocks g JOIN users u ON u.firebase_uid=g.user_uid JOIN properties p ON p.id=g.property_id WHERE ${where}
```

apps/api/src/management.ts:68
```sql
SELECT g.unlock_version,g.locked_at,p.owner_uid,u.role FROM property_unlocks g JOIN properties p ON p.id=g.property_id JOIN users u ON u.firebase_uid=g.user_uid WHERE g.user_uid=? AND g.property_id=?
```

apps/api/src/management.ts:72
```sql
UPDATE property_unlocks SET locked_at=?,locked_by_uid=? WHERE user_uid=? AND property_id=? AND unlock_version=? AND locked_at IS NULL
```

apps/api/src/management.ts:73
```sql
SELECT locked_at FROM property_unlocks WHERE user_uid=? AND property_id=?
```

apps/api/src/management.ts:82
```sql
SELECT unlock_version,locked_at,unlocked_by_uid FROM property_unlocks WHERE user_uid=? AND property_id=?
```

apps/api/src/management.ts:86
```sql
UPDATE property_unlocks SET locked_at=NULL,locked_by_uid=NULL,unlocked_by_uid=?,unlock_version=unlock_version+1,last_unlocked_at=? WHERE user_uid=? AND property_id=? AND unlock_version=? AND locked_at IS NOT NULL
```

apps/api/src/management.ts:91
```sql
SELECT key,value_json FROM settings WHERE key IN ('owner_free_quota','max_property_images','customer_free_unlocks')
```

apps/api/src/management.ts:95
```sql
SELECT p.*,u.display_name owner_name,u.email owner_email,u.phone owner_phone,(SELECT COUNT(*) FROM property_images i WHERE i.property_id=p.id AND i.status!='DELETED') photo_count FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE (?='' OR p.state=?) AND (?='' OR instr(lower(p.title||' '||p.locality||' '||u.email),lower(?))>0) ORDER BY p.updated_at DESC LIMIT 200
```

apps/api/src/management.ts:98
```sql
SELECT firebase_uid,email,display_name,phone,role,status,listing_restricted,created_at,EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid AND d.state='PENDING') deletion_pending,COALESCE((SELECT SUM(remaining) FROM credit_lots l WHERE l.user_uid=u.firebase_uid AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0) available_credits,(SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid AND p.state='APPROVED') approved_listing_count,(SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid AND p.state!='ARCHIVED') listing_count FROM users u WHERE NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid AND d.state='COMPLETE') ORDER BY created_at DESC LIMIT 200
```

apps/api/src/management.ts:99
```sql
SELECT p.id,p.amount_minor,p.status,p.provider,p.refunded_minor,p.razorpay_order_id,p.razorpay_payment_id,COALESCE(p.provider_order_id,p.razorpay_order_id) provider_order_id,COALESCE(p.provider_payment_id,p.razorpay_payment_id) provider_payment_id,p.created_at,u.email,COALESCE(p.purchased_name,pl.name) plan_name FROM payments p JOIN users u ON u.firebase_uid=p.user_uid JOIN plans pl ON pl.id=p.plan_id ORDER BY p.created_at DESC LIMIT 200
```

apps/api/src/management.ts:100
```sql
SELECT s.id,s.starts_at,s.expires_at,s.status,u.email,p.name plan_name FROM subscriptions s JOIN users u ON u.firebase_uid=s.user_uid JOIN plans p ON p.id=s.plan_id ORDER BY s.created_at DESC LIMIT 200
```

apps/api/src/management.ts:101
```sql
SELECT a.id,a.action,a.target_type,a.target_id,a.created_at,u.email actor_email FROM audit_logs a LEFT JOIN users u ON u.firebase_uid=a.actor_uid ORDER BY a.created_at DESC LIMIT 100
```

apps/api/src/management.ts:102
```sql
SELECT key,value_json FROM settings WHERE key NOT IN ('free_owner_contact_limit','intro_validity_days','customer_free_unlocks')
```

apps/api/src/management.ts:107
```sql
INSERT INTO settings(key,value_json,updated_by_uid,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by_uid=excluded.updated_by_uid,updated_at=excluded.updated_at
```

apps/api/src/management.ts:107
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'SETTINGS_UPDATED','settings','marketplace',?,?)
```

apps/api/src/management.ts:109
```sql
SELECT id,name,description,price_minor,duration_days,active,access_mode,listing_allowance,credit_limit,(SELECT COUNT(*) FROM payments WHERE plan_id=plans.id) purchases FROM plans WHERE archived_at IS NULL AND access_mode IN ('LISTING_ALLOWANCE','PROPERTY_CREDITS') ORDER BY access_mode,price_minor
```

apps/api/src/management.ts:112
```sql
SELECT access_mode FROM plans WHERE id=? AND archived_at IS NULL
```

apps/api/src/management.ts:116
```sql
UPDATE plans SET name=?,description=?,price_minor=?,duration_days=?,active=?,listing_allowance=CASE WHEN access_mode=\'LISTING_ALLOWANCE\' AND ? IS NOT NULL THEN ? ELSE listing_allowance END,credit_limit=COALESCE(?,credit_limit),updated_at=? WHERE id=?
```

apps/api/src/management.ts:116
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PLAN_UPDATED','plan',?,?)
```

apps/api/src/management.ts:119
```sql
SELECT state,owner_uid FROM properties WHERE id=?
```

apps/api/src/management.ts:120
```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```

apps/api/src/management.ts:123
```sql
UPDATE properties SET state=?,rejection_reason=?,updated_at=? WHERE id=?
```

apps/api/src/management.ts:123
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)
```

apps/api/src/management.ts:127
```sql
SELECT p.*,u.phone owner_phone,u.email owner_email,u.display_name owner_name FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND (p.owner_uid=? OR ?=1)
```

apps/api/src/management.ts:128
```sql
SELECT id,status,content_type,width,height,category,free_visible FROM property_images WHERE property_id=? AND status!='DELETED' ORDER BY sort_order,id
```

apps/api/src/management.ts:131
```sql
SELECT d.data,i.content_type,i.staging_key,i.public_key FROM property_images i JOIN properties p ON p.id=i.property_id LEFT JOIN property_image_data d ON d.image_id=i.id WHERE i.id=? AND i.status!='DELETED' AND (p.owner_uid=? OR ?=1)
```

apps/api/src/management.ts:136
```sql
SELECT id FROM properties WHERE id=? AND owner_uid=? AND state IN ('DRAFT','REJECTED')
```

apps/api/src/management.ts:137
```sql
DELETE FROM property_image_data WHERE image_id IN (SELECT id FROM property_images WHERE id=? AND property_id=?)
```

apps/api/src/management.ts:137
```sql
UPDATE property_images SET status='DELETED',updated_at=? WHERE id=? AND property_id=?
```

apps/api/src/management.ts:139
```sql
SELECT e.*,p.title,p.slug,cu.display_name customer_name,ou.display_name owner_name FROM enquiries e JOIN properties p ON p.id=e.property_id JOIN users cu ON cu.firebase_uid=e.customer_uid JOIN users ou ON ou.firebase_uid=e.owner_uid WHERE e.customer_uid=? OR e.owner_uid=? ORDER BY e.updated_at DESC LIMIT 100
```

apps/api/src/management.ts:140
```sql
UPDATE enquiries SET status=?,updated_at=? WHERE id=? AND owner_uid=?
```

apps/api/src/management.ts:141
```sql
SELECT p.id,p.title,p.slug,p.locality,p.property_type,p.price_minor,g.created_at FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE g.user_uid=? AND g.locked_at IS NULL AND p.state='APPROVED' ORDER BY g.created_at DESC
```

apps/api/src/management.ts:142
```sql
SELECT id,name,email,phone,topic,message,status,created_at FROM contact_messages ORDER BY status=\'HANDLED\',created_at DESC LIMIT 200
```

apps/api/src/management.ts:143
```sql
UPDATE contact_messages SET status=?,updated_at=? WHERE id=?
```

apps/api/src/management.ts:143
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'CONTACT_MESSAGE_UPDATED','contact_message',?,?)
```

apps/api/src/management.ts:155
```sql
INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at,access_mode,credit_limit) VALUES(?,?,?,?,'INR',?,?,?,?,?,?,?)
```

apps/api/src/management.ts:156
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PLAN_CREATED','plan',?,?,?)
```

apps/api/src/management.ts:163
```sql
SELECT access_mode,(SELECT COUNT(*) FROM payments WHERE plan_id=plans.id)+(SELECT COUNT(*) FROM subscriptions WHERE plan_id=plans.id) uses FROM plans WHERE id=?
```

apps/api/src/management.ts:169
```sql
DELETE FROM plans WHERE id=?
```

apps/api/src/management.ts:170
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PLAN_DELETED','plan',?,?)
```

apps/api/src/management.ts:179
```sql
SELECT state FROM properties WHERE id=?
```

apps/api/src/management.ts:186
```sql
UPDATE properties SET free_preview=?,updated_at=updated_at WHERE id=?
```

apps/api/src/management.ts:187
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,?,\'property\',?,?)
```

apps/api/src/management.ts:196
```sql
SELECT 1 FROM properties WHERE id=?
```

apps/api/src/management.ts:197
```sql
UPDATE properties SET credit_cost=? WHERE id=?
```

apps/api/src/management.ts:197
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PROPERTY_CREDIT_COST_UPDATED','property',?,?,?)
```

apps/api/src/management.ts:206
```sql
UPDATE users SET listing_restricted=?,updated_at=? WHERE firebase_uid=? AND role!='ADMIN'
```

apps/api/src/management.ts:208
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,?,\'user\',?,?)
```

apps/api/src/management.ts:215
```sql
SELECT title,owner_uid,state FROM properties WHERE id=?
```

apps/api/src/management.ts:217
```sql
SELECT staging_key,public_key FROM property_images WHERE property_id=?
```

apps/api/src/management.ts:220
```sql
DELETE FROM enquiries WHERE property_id=?
```

apps/api/src/management.ts:221
```sql
DELETE FROM property_image_data WHERE image_id IN (SELECT id FROM property_images WHERE property_id=?)
```

apps/api/src/management.ts:222
```sql
DELETE FROM property_images WHERE property_id=?
```

apps/api/src/management.ts:223
```sql
DELETE FROM favourites WHERE property_id=?
```

apps/api/src/management.ts:224
```sql
DELETE FROM property_access_grants WHERE property_id=?
```

apps/api/src/management.ts:225
```sql
DELETE FROM properties WHERE id=?
```

apps/api/src/management.ts:226
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'LISTING_DELETED','property',?,?,?)
```

apps/api/src/management.ts:236
```sql
UPDATE property_images SET free_visible=?,updated_at=? WHERE id=? AND property_id=? AND status!='DELETED'
```

apps/api/src/management.ts:239
```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PHOTO_VISIBILITY_CHANGED','image',?,?,?)
```

apps/api/src/management.ts:246
```sql
SELECT property_type FROM properties WHERE id=? AND owner_uid=?
```

apps/api/src/management.ts:248
```sql
UPDATE property_images SET category=?,updated_at=? WHERE id=? AND property_id=? AND owner_uid=? AND status!='DELETED' AND EXISTS(SELECT 1 FROM properties WHERE id=? AND state IN ('DRAFT','REJECTED'))
```

apps/api/src/lib/access.ts:6
```sql
SELECT value_json FROM settings WHERE key=?
```

apps/api/src/lib/access.ts:9
```sql
SELECT owner_uid,free_preview,credit_cost FROM properties WHERE id=? AND state='APPROVED'
```

apps/api/src/lib/access.ts:12
```sql
SELECT property_id,locked_at,unlock_version FROM property_unlocks WHERE user_uid=?
```

apps/api/src/lib/access.ts:19
```sql
SELECT l.*,p.purchased_name name FROM credit_lots l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.user_uid=? AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>?) ORDER BY l.expires_at
```

apps/api/src/lib/access.ts:20
```sql
SELECT COUNT(*) n FROM property_unlocks WHERE user_uid=? AND locked_at IS NULL
```

apps/api/src/lib/access.ts:27
```sql
UPDATE property_unlocks SET locked_at=NULL,locked_by_uid=NULL,unlocked_by_uid=NULL,unlock_version=unlock_version+1,last_unlocked_at=?,
 credits_spent=credits_spent+(SELECT CASE WHEN free_preview=1 THEN 0 ELSE credit_cost END FROM properties WHERE id=?)
 WHERE user_uid=? AND property_id=? AND locked_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE' AND length(u.phone)>0)
```

apps/api/src/lib/access.ts:32
```sql
INSERT OR IGNORE INTO property_unlocks(user_uid,property_id,credits_spent,created_at)
 SELECT ?,p.id,CASE WHEN p.free_preview=1 THEN 0 ELSE p.credit_cost END,? FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE' AND length(u.phone)>0
```

apps/api/src/lib/access.ts:35
```sql
SELECT e.credits_spent FROM property_unlock_events e JOIN property_unlocks g ON g.user_uid=e.user_uid AND g.property_id=e.property_id AND g.unlock_version=e.unlock_version WHERE g.user_uid=? AND g.property_id=?
```

apps/api/src/lib/access.ts:41
```sql
SELECT COUNT(*) n FROM property_images WHERE property_id=? AND status='PUBLISHED'
 AND (sort_order<? OR (sort_order=? AND id<?))
```

apps/api/src/lib/access.ts:54
```sql
SELECT COUNT(*) n FROM property_images WHERE property_id=? AND status='PUBLISHED'
    AND (sort_order<? OR (sort_order=? AND id<?))
```

apps/api/src/lib/cashfree.ts:34
```sql
UPDATE payments SET refunded_minor=MIN(amount_minor,(SELECT COALESCE(SUM(r.amount_minor),0) FROM cashfree_refunds r WHERE r.payment_id=payments.id AND r.cf_payment_id=payments.provider_payment_id)),updated_at=? WHERE id=?
```

apps/api/src/lib/cashfree.ts:35
```sql
UPDATE payments SET status='REFUNDED' WHERE id=? AND provider_payment_id IS NOT NULL AND refunded_minor>=amount_minor
```

apps/api/src/lib/cashfree.ts:36
```sql
UPDATE subscriptions SET status='REFUNDED',updated_at=? WHERE payment_id=? AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='REFUNDED')
```

apps/api/src/lib/cashfree.ts:37
```sql
UPDATE credit_lots SET revoked_at=COALESCE(revoked_at,?) WHERE payment_id=? AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='REFUNDED')
```

apps/api/src/lib/cashfree.ts:45
```sql
UPDATE payments SET provider_payment_id=?,status='CAPTURED',updated_at=? WHERE id=? AND provider='CASHFREE' AND status NOT IN ('CAPTURED','REFUNDED') AND access_revoked_at IS NULL
```

apps/api/src/lib/cashfree.ts:47
```sql
INSERT OR IGNORE INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at,purchased_name,purchased_mode)
      SELECT ?,p.user_uid,p.plan_id,p.id,p.purchased_limit,?,?,'ACTIVE',?,?,p.purchased_name,p.purchased_mode FROM payments p JOIN users u ON u.firebase_uid=p.user_uid
      WHERE p.id=? AND p.status='CAPTURED' AND p.provider_payment_id=? AND p.access_revoked_at IS NULL AND u.status='ACTIVE'
      AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=p.user_uid)
```

apps/api/src/lib/cashfree.ts:52
```sql
INSERT OR IGNORE INTO credit_lots(id,user_uid,payment_id,source,total,remaining,expires_at,created_at)
      SELECT 'purchase-'||p.id,p.user_uid,p.id,'PURCHASE',s.allowance_total,s.allowance_total,s.expires_at,? FROM payments p JOIN subscriptions s ON s.payment_id=p.id
      WHERE p.id=? AND p.status='CAPTURED' AND p.access_revoked_at IS NULL AND s.status='ACTIVE' AND s.purchased_mode='PROPERTY_CREDITS'
```

apps/api/src/lib/cashfree.ts:63
```sql
SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1 AND price_minor>0 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE')
```

apps/api/src/lib/cashfree.ts:66
```sql
SELECT value_json FROM settings WHERE key='owner_listing_limit_enabled'
```

apps/api/src/lib/cashfree.ts:69
```sql
SELECT firebase_uid,email,display_name,phone FROM users WHERE firebase_uid=? AND status='ACTIVE'
```

apps/api/src/lib/cashfree.ts:76
```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit,provider,provider_order_id,cashfree_mode)
    VALUES(?,?,?,?,?,'INR','CREATED',?,?,?,?,?,?,?,'CASHFREE',?,?)
```

apps/api/src/lib/cashfree.ts:98
```sql
UPDATE payments SET provider_checked_at=? WHERE id=? AND (provider_checked_at IS NULL OR provider_checked_at<?)
```

apps/api/src/lib/cashfree.ts:108
```sql
UPDATE payments SET status='FAILED',updated_at=? WHERE id=? AND status IN ('CREATED','AUTHORIZED')
```

apps/api/src/lib/cashfree.ts:122
```sql
SELECT * FROM payments WHERE provider='CASHFREE' AND provider_order_id=?
```

apps/api/src/lib/cashfree.ts:125
```sql
SELECT processing_status FROM payment_events WHERE event_id=?
```

apps/api/src/lib/cashfree.ts:127
```sql
INSERT OR IGNORE INTO payment_events(event_id,event_type,payment_id,payload_sha256,processing_status,received_at) VALUES(?,?,?,?,'RECEIVED',?)
```

apps/api/src/lib/cashfree.ts:134
```sql
SELECT payment_id,cf_payment_id,amount_minor FROM cashfree_refunds WHERE cf_refund_id=?
```

apps/api/src/lib/cashfree.ts:137
```sql
INSERT OR IGNORE INTO cashfree_refunds(cf_refund_id,payment_id,cf_payment_id,amount_minor,created_at) VALUES(?,?,?,?,?)
```

apps/api/src/lib/cashfree.ts:142
```sql
UPDATE payment_events SET processing_status='IGNORED',processed_at=? WHERE event_id=?
```

apps/api/src/lib/cashfree.ts:144
```sql
UPDATE payment_events SET processing_status='PROCESSED',processed_at=? WHERE event_id=?
```

apps/api/src/lib/db.ts:4
```sql
SELECT value_json FROM settings WHERE key='district'
```

apps/api/src/lib/security.ts:15
```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```

apps/api/src/lib/security.ts:18
```sql
SELECT firebase_uid,email,display_name,role,status,sessions_valid_after FROM users WHERE firebase_uid=?
```

apps/api/src/lib/security.ts:21
```sql
INSERT OR IGNORE INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES(?,?,?,'CUSTOMER','ACTIVE',?,?)
```

apps/api/src/lib/security.ts:22
```sql
SELECT firebase_uid,email,display_name,role,status,sessions_valid_after FROM users WHERE firebase_uid=?
```

apps/api/test/cashfree.test.ts:16
```sql
SELECT * FROM users WHERE firebase_uid=?
```

apps/api/test/cashfree.test.ts:62
```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,1,?,?,'Villupuram','Private address 12',?,?,?,?)
```

apps/api/test/cashfree.test.ts:66
```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES(?,?,'owner',?,?,?,'image/jpeg',100,?,?,?)
```

apps/api/test/cashfree.test.ts:75
```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```

apps/api/test/cashfree.test.ts:107
```sql
UPDATE credit_lots SET total=0,remaining=0 WHERE user_uid='customer'
```

apps/api/test/cashfree.test.ts:120
```sql
SELECT * FROM payments WHERE provider_order_id=?
```

apps/api/test/cashfree.test.ts:131
```sql
SELECT SUM(remaining) n FROM credit_lots WHERE user_uid='customer' AND revoked_at IS NULL
```

apps/api/test/cashfree.test.ts:138
```sql
SELECT COUNT(*) n FROM payments
```

apps/api/test/cashfree.test.ts:157
```sql
UPDATE users SET phone=NULL WHERE firebase_uid='customer'
```

apps/api/test/cashfree.test.ts:169
```sql
SELECT COUNT(*) n FROM subscriptions
```

apps/api/test/cashfree.test.ts:175
```sql
SELECT * FROM subscriptions WHERE payment_id=?
```

apps/api/test/cashfree.test.ts:178
```sql
SELECT COUNT(*) n FROM credit_lots WHERE source='PURCHASE'
```

apps/api/test/cashfree.test.ts:179
```sql
UPDATE plans SET credit_limit=999,price_minor=1,duration_days=100 WHERE id='contact-1'
```

apps/api/test/cashfree.test.ts:194
```sql
SELECT COUNT(*) n FROM subscriptions
```

apps/api/test/cashfree.test.ts:214
```sql
SELECT COUNT(*) n FROM subscriptions WHERE status='ACTIVE'
```

apps/api/test/cashfree.test.ts:214
```sql
SELECT COUNT(*) n FROM property_unlocks
```

apps/api/test/cashfree.test.ts:219
```sql
SELECT COUNT(*) n FROM property_unlocks
```

apps/api/test/cashfree.test.ts:223
```sql
SELECT COUNT(*) n FROM subscriptions
```

apps/api/test/cashfree.test.ts:229
```sql
UPDATE payments SET access_revoked_at=? WHERE id=?
```

apps/api/test/cashfree.test.ts:230
```sql
INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('customer','admin',?,'deleted@example.invalid')
```

apps/api/test/cashfree.test.ts:230
```sql
SELECT COUNT(*) n FROM subscriptions
```

apps/api/test/land.test.ts:11
```sql
SELECT * FROM users WHERE firebase_uid=?
```

apps/api/test/land.test.ts:29
```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```

apps/api/test/land.test.ts:43
```sql
SELECT * FROM properties
```

apps/api/test/land.test.ts:43
```sql
SELECT * FROM property_images
```

apps/api/test/land.test.ts:43
```sql
SELECT * FROM credit_lots
```

apps/api/test/land.test.ts:44
```sql
SELECT * FROM properties
```

apps/api/test/land.test.ts:44
```sql
SELECT * FROM property_images
```

apps/api/test/land.test.ts:44
```sql
SELECT * FROM credit_lots
```

apps/api/test/land.test.ts:53
```sql
SELECT * FROM properties WHERE id=?
```

apps/api/test/land.test.ts:59
```sql
SELECT * FROM properties WHERE id=?
```

apps/api/test/land.test.ts:60
```sql
UPDATE properties SET land_type=NULL,road_access=NULL WHERE id=?
```

apps/api/test/land.test.ts:61
```sql
SELECT * FROM properties WHERE id=?
```

apps/api/test/land.test.ts:64
```sql
UPDATE properties SET free_preview=1 WHERE id=?
```

apps/api/test/land.test.ts:66
```sql
SELECT category FROM property_images WHERE property_id=?
```

apps/api/test/land.test.ts:66
```sql
SELECT free_preview FROM properties WHERE id=?
```

apps/api/test/land.test.ts:67
```sql
SELECT land_type,road_access FROM properties WHERE id=?
```

apps/api/test/land.test.ts:67
```sql
SELECT category FROM property_images WHERE property_id=?
```

apps/api/test/land.test.ts:77
```sql
SELECT land_type FROM properties WHERE id=?
```

apps/api/test/land.test.ts:80
```sql
SELECT COUNT(*) n FROM property_images WHERE property_id=? AND category=?
```

apps/api/test/land.test.ts:81
```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,content_type,bytes,status,created_at,updated_at) SELECT 'extra',property_id,owner_uid,'unique-extra',content_type,bytes,status,created_at,updated_at FROM property_images WHERE property_id=? LIMIT 1
```

apps/api/test/land.test.ts:88
```sql
SELECT slug FROM properties WHERE id=?
```

apps/api/test/land.test.ts:88
```sql
SELECT COUNT(*) n FROM property_unlocks
```

apps/api/test/marketplace.test.ts:16
```sql
SELECT * FROM users WHERE firebase_uid=?
```

apps/api/test/marketplace.test.ts:62
```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,1,?,?,'Villupuram','Private address 12',?,?,?,?)
```

apps/api/test/marketplace.test.ts:66
```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES(?,?,'owner',?,?,?,'image/jpeg',100,?,?,?)
```

apps/api/test/marketplace.test.ts:75
```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```

apps/api/test/marketplace.test.ts:109
```sql
INSERT INTO users(firebase_uid,email,display_name,created_at,updated_at) VALUES('old-owner','old@example.com','Existing owner',?,?)
```

apps/api/test/marketplace.test.ts:110
```sql
UPDATE settings SET value_json='2' WHERE key='customer_free_unlocks'
```

apps/api/test/marketplace.test.ts:111
```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at,free_preview) VALUES(?,'old-owner',?,?,'Preserved description','SALE','House',123456,1200,'Town','Villupuram','Private location','APPROVED',?,?,?,?)
```

apps/api/test/marketplace.test.ts:113
```sql
SELECT COUNT(*) n FROM properties
```

apps/api/test/marketplace.test.ts:114
```sql
SELECT COUNT(*) n FROM properties WHERE free_preview=1
```

apps/api/test/marketplace.test.ts:115
```sql
SELECT price_minor,description,private_address FROM properties WHERE id='p0'
```

apps/api/test/marketplace.test.ts:116
```sql
SELECT remaining FROM credit_lots WHERE user_uid='old-owner'
```

apps/api/test/marketplace.test.ts:132
```sql
SELECT COUNT(*) n FROM credit_adjustments
```

apps/api/test/marketplace.test.ts:138
```sql
SELECT actor_uid,target_id,details_json FROM audit_logs WHERE action='CREDITS_ADDED'
```

apps/api/test/marketplace.test.ts:140
```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='CREDITS_ADDED'
```

apps/api/test/marketplace.test.ts:149
```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('paid','customer','PURCHASE',3,3,?,?)
```

apps/api/test/marketplace.test.ts:150
```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('expired','customer','PURCHASE',100,100,'2000-01-01T00:00:00.000Z',?)
```

apps/api/test/marketplace.test.ts:153
```sql
SELECT total,remaining,expires_at FROM credit_lots WHERE id='paid'
```

apps/api/test/marketplace.test.ts:154
```sql
SELECT remaining FROM credit_lots WHERE id='expired'
```

apps/api/test/marketplace.test.ts:155
```sql
SELECT SUM(amount) n FROM credit_adjustment_spends
```

apps/api/test/marketplace.test.ts:159
```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='CREDITS_REMOVED'
```

apps/api/test/marketplace.test.ts:164
```sql
UPDATE properties SET credit_cost=2 WHERE id='b'
```

apps/api/test/marketplace.test.ts:167
```sql
SELECT MIN(remaining) n FROM credit_lots
```

apps/api/test/marketplace.test.ts:173
```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566','CUSTOMER','ACTIVE',?,?)
```

apps/api/test/marketplace.test.ts:174
```sql
UPDATE credit_lots SET total=?,remaining=? WHERE user_uid='customer' AND source='INITIAL'
```

apps/api/test/marketplace.test.ts:226
```sql
SELECT COUNT(*) n FROM property_unlocks
```

apps/api/test/marketplace.test.ts:227
```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('extra','customer','PURCHASE',2,2,?,?)
```

apps/api/test/marketplace.test.ts:229
```sql
SELECT SUM(amount) n FROM property_credit_spends
```

apps/api/test/marketplace.test.ts:237
```sql
SELECT COUNT(*) n FROM property_unlocks
```

apps/api/test/marketplace.test.ts:238
```sql
SELECT SUM(amount) n FROM property_credit_spends
```

apps/api/test/marketplace.test.ts:241
```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```

apps/api/test/marketplace.test.ts:241
```sql
UPDATE property_images SET free_visible=0 WHERE id=?
```

apps/api/test/marketplace.test.ts:252
```sql
UPDATE properties SET owner_uid='customer' WHERE id='own'
```

apps/api/test/marketplace.test.ts:252
```sql
UPDATE users SET phone=NULL WHERE firebase_uid='owner'
```

apps/api/test/marketplace.test.ts:264
```sql
SELECT COUNT(*) n FROM credit_lots WHERE source='PURCHASE'
```

apps/api/test/marketplace.test.ts:265
```sql
SELECT * FROM credit_lots WHERE source='PURCHASE'
```

apps/api/test/marketplace.test.ts:269
```sql
UPDATE credit_lots SET expires_at='2000-01-01T00:00:00.000Z' WHERE source='PURCHASE'
```

apps/api/test/marketplace.test.ts:276
```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit) VALUES('p','customer','contact-1','o',4900,'INR','CREATED','r',?,?,'Property credits','PROPERTY_CREDITS',1,2)
```

apps/api/test/marketplace.test.ts:283
```sql
UPDATE payments SET access_revoked_at=? WHERE id='p'
```

apps/api/test/marketplace.test.ts:304
```sql
UPDATE settings SET value_json='0' WHERE key='customer_free_unlocks'
```

apps/api/test/marketplace.test.ts:347
```sql
SELECT display_name,phone FROM users WHERE firebase_uid='customer'
```

apps/api/test/marketplace.test.ts:369
```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay1','customer','gold','order_1',19900,'INR','CREATED','r1',?,?)
```

apps/api/test/marketplace.test.ts:379
```sql
SELECT COUNT(*) total FROM subscriptions WHERE status='ACTIVE'
```

apps/api/test/marketplace.test.ts:387
```sql
SELECT COUNT(*) total FROM subscriptions
```

apps/api/test/marketplace.test.ts:393
```sql
SELECT status FROM payments WHERE id='pay1'
```

apps/api/test/marketplace.test.ts:397
```sql
UPDATE payments SET razorpay_payment_id='pay_ok' WHERE id='pay1'
```

apps/api/test/marketplace.test.ts:400
```sql
SELECT status FROM payments WHERE id='pay1'
```

apps/api/test/marketplace.test.ts:401
```sql
SELECT COUNT(*) total FROM subscriptions WHERE status='ACTIVE'
```

apps/api/test/marketplace.test.ts:408
```sql
INSERT INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES(?,?,?,'CUSTOMER','ACTIVE',?,?)
```

apps/api/test/marketplace.test.ts:469
```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay-g','customer','gold','order_g',19900,'INR','CAPTURED','rg',?,?)
```

apps/api/test/marketplace.test.ts:471
```sql
SELECT COUNT(*) total FROM audit_logs WHERE action IN ('PLAN_CREATED','PLAN_DELETED')
```

apps/api/test/marketplace.test.ts:497
```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES('gone-img',X'FFD8FFD9',?)
```

apps/api/test/marketplace.test.ts:498
```sql
INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,status,created_at,updated_at) VALUES('enq-gone','gone','customer','owner','Is this still available please?','OPEN',?,?)
```

apps/api/test/marketplace.test.ts:504
```sql
SELECT COUNT(*) total FROM ${table} WHERE ${column}='gone'
```

apps/api/test/marketplace.test.ts:506
```sql
SELECT COUNT(*) total FROM property_image_data WHERE image_id='gone-img'
```

apps/api/test/marketplace.test.ts:507
```sql
SELECT details_json FROM audit_logs WHERE action='LISTING_DELETED' AND target_id='gone'
```

apps/api/test/marketplace.test.ts:517
```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,razorpay_payment_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay-s','customer','silver','order_s','pay_rzp_s',9900,'INR','CAPTURED','rs',?,?)
```

apps/api/test/marketplace.test.ts:518
```sql
INSERT INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at) VALUES('sub-s','customer','silver','pay-s',1,?,?,'ACTIVE',?,?)
```

apps/api/test/marketplace.test.ts:562
```sql
SELECT COUNT(*) n FROM payments
```

apps/api/test/marketplace.test.ts:570
```sql
SELECT COUNT(*) n FROM payments
```

apps/api/test/marketplace.test.ts:585
```sql
SELECT facing,open_sides FROM properties WHERE id=?
```

apps/api/test/marketplace.test.ts:593
```sql
UPDATE properties SET facing='NORTH', open_sides='FRONT,BACK,RIGHT' WHERE id='old'
```

apps/api/test/marketplace.test.ts:605
```sql
SELECT facing,open_sides FROM properties WHERE id=?
```

apps/api/test/marketplace.test.ts:607
```sql
SELECT facing,open_sides FROM properties WHERE id=?
```

apps/api/test/marketplace.test.ts:609
```sql
SELECT facing,open_sides FROM properties WHERE id=?
```

apps/api/test/marketplace.test.ts:620
```sql
SELECT facing,open_sides FROM properties WHERE id=?
```

apps/api/test/marketplace.test.ts:625
```sql
UPDATE properties SET facing='UP' WHERE id='db'
```

apps/api/test/marketplace.test.ts:626
```sql
UPDATE properties SET open_sides='FRONT;DROP' WHERE id='db'
```

apps/api/test/marketplace.test.ts:666
```sql
UPDATE properties SET ${sql} WHERE id='dbx'
```

apps/api/test/marketplace.test.ts:672
```sql
UPDATE properties SET furnishing='Semi-furnished',tenant_preference='FAMILY',pets_allowed=1,parking='CAR_BIKE',amenities='LIFT,CCTV',deposit_minor=4000000,available_from='2026-11-01' WHERE id='fam'
```

apps/api/test/marketplace.test.ts:674
```sql
UPDATE properties SET furnishing='Unfurnished',tenant_preference='ANYONE',pets_allowed=0,parking='BIKE',amenities='CCTV',deposit_minor=9000000,available_from='2026-12-15' WHERE id='any'
```

apps/api/test/marketplace.test.ts:711
```sql
UPDATE properties SET deposit_minor=1000000 WHERE id='fav'
```

apps/api/test/marketplace.test.ts:739
```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```

apps/api/test/marketplace.test.ts:747
```sql
SELECT SUM(amount) n FROM property_credit_spends
```

apps/api/test/marketplace.test.ts:748
```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_LOCKED_FOR_USER'
```

apps/api/test/marketplace.test.ts:749
```sql
SELECT locked_at FROM property_unlock_events WHERE property_id=?
```

apps/api/test/marketplace.test.ts:757
```sql
SELECT credits_spent,unlock_version FROM property_unlocks
```

apps/api/test/marketplace.test.ts:757
```sql
SELECT COUNT(*) n FROM property_unlock_events
```

apps/api/test/marketplace.test.ts:757
```sql
SELECT SUM(amount) n FROM property_reunlock_spends
```

apps/api/test/marketplace.test.ts:758
```sql
UPDATE properties SET credit_cost=2 WHERE id='a'
```

apps/api/test/marketplace.test.ts:762
```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('paid','customer','PURCHASE',1,1,?,?)
```

apps/api/test/marketplace.test.ts:763
```sql
UPDATE properties SET credit_cost=3 WHERE id='a'
```

apps/api/test/marketplace.test.ts:764
```sql
SELECT remaining FROM credit_lots WHERE id='paid'
```

apps/api/test/marketplace.test.ts:764
```sql
SELECT COUNT(*) n FROM property_reunlock_spends
```

apps/api/test/marketplace.test.ts:767
```sql
UPDATE properties SET free_preview=1 WHERE id='a'
```

apps/api/test/marketplace.test.ts:767
```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```

apps/api/test/marketplace.test.ts:780
```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```

apps/api/test/marketplace.test.ts:792
```sql
SELECT SUM(amount) n FROM property_credit_spends
```

apps/api/test/marketplace.test.ts:795
```sql
SELECT SUM(amount) n FROM property_credit_spends
```

apps/api/test/marketplace.test.ts:795
```sql
SELECT credits_spent,unlock_version FROM property_unlocks
```

apps/api/test/marketplace.test.ts:796
```sql
SELECT credits_spent FROM property_unlock_events WHERE unlock_version=2
```

apps/api/test/marketplace.test.ts:797
```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_ACCESS_RESTORED' AND actor_uid='admin'
```

apps/api/test/marketplace.test.ts:848
```sql
INSERT INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES('admin2','admin2@example.com','Admin 2','ADMIN','ACTIVE',?,?)
```

apps/api/test/marketplace.test.ts:849
```sql
SELECT COUNT(*) n FROM account_deletions
```

apps/api/test/marketplace.test.ts:852
```sql
SELECT status,email FROM users WHERE firebase_uid='customer'
```

apps/api/test/marketplace.test.ts:852
```sql
SELECT COUNT(*) n FROM account_deletions
```

apps/api/test/marketplace.test.ts:857
```sql
SELECT state FROM account_deletions WHERE user_uid='customer'
```

apps/api/test/marketplace.test.ts:857
```sql
SELECT email,status FROM users WHERE firebase_uid='customer'
```

apps/api/test/marketplace.test.ts:859
```sql
SELECT display_name,phone,status FROM users WHERE firebase_uid='customer'
```

apps/api/test/marketplace.test.ts:860
```sql
SELECT email FROM users WHERE firebase_uid='customer'
```

apps/api/test/marketplace.test.ts:861
```sql
SELECT state FROM properties WHERE id='owned'
```

apps/api/test/marketplace.test.ts:861
```sql
SELECT state FROM properties WHERE id='other'
```

apps/api/test/marketplace.test.ts:862
```sql
SELECT remaining,revoked_at FROM credit_lots WHERE user_uid='customer'
```

apps/api/test/marketplace.test.ts:863
```sql
SELECT COUNT(*) n FROM property_unlocks
```

apps/api/test/marketplace.test.ts:863
```sql
SELECT COUNT(*) n FROM property_credit_spends
```

apps/api/test/marketplace.test.ts:863
```sql
SELECT COUNT(*) n FROM favourites
```

apps/api/test/marketplace.test.ts:866
```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETED'
```

apps/api/test/marketplace.test.ts:869
```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('late-payment','customer','PURCHASE',2,2,?,?)
```

apps/api/test/marketplace.test.ts:869
```sql
SELECT revoked_at FROM credit_lots WHERE id='late-payment'
```

apps/api/test/marketplace.test.ts:873
```sql
SELECT email,status FROM users WHERE firebase_uid='customer'
```

apps/api/test/marketplace.test.ts:873
```sql
SELECT state FROM account_deletions
```

apps/api/test/marketplace.test.ts:875
```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETION_STARTED'
```

apps/api/test/marketplace.test.ts:875
```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETED'
```

apps/api/test/marketplace.test.ts:878
```sql
INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('removed','admin',?,'removed@deleted.vilha.invalid')
```

apps/api/test/marketplace.test.ts:879
```sql
INSERT INTO users(firebase_uid,email,display_name,created_at,updated_at) VALUES('removed','again@example.com','Again',?,?)
```

apps/api/test/workspace.test.ts:11
```sql
SELECT * FROM users WHERE firebase_uid=?
```

apps/api/test/workspace.test.ts:29
```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```

apps/api/test/workspace.test.ts:47
```sql
SELECT COUNT(*) total FROM audit_logs WHERE action='SETTINGS_UPDATED'
```

apps/api/test/workspace.test.ts:55
```sql
SELECT state FROM properties WHERE id=?
```

apps/api/test/workspace.test.ts:74
```sql
SELECT price_minor FROM plans WHERE id='silver'
```
