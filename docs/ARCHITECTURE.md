# Architecture

```text
Browser ── Firebase Auth ── Google
   │
   ├── HTTPS ── Cloudflare Pages (React/Vite)
   │
   └── Bearer token ── Cloudflare Worker (Hono)
                         ├── D1: marketplace records
                         ├── R2: staged/private and published photos
                         ├── Durable Object: fixed-window rate limits
                         ├── Google JWKS: Firebase signature verification
                         └── Razorpay: orders and signed webhooks
```

The web app never receives server secrets. Every protected API action verifies the Firebase ID token and loads the authoritative role, block status and local session-revocation timestamp from D1. Firebase Security Rules do not protect D1 or R2.

The environments are isolated by separate Pages projects, Workers, D1 databases and R2 buckets. Preview frontends must point only to development or staging. Production bindings are never used by preview builds.

Property photos are written under `staging/<uid>/<property>/<uuid>.<ext>`. They cannot be read through the public image route. Approval copies validated files to immutable `public/<property>/<uuid>.<ext>` keys, updates D1, and exposes only those keys. Rejection leaves staging objects private.

Money is stored as integer paise. Timestamps are UTC ISO-8601 strings. IDs are random UUIDs. Queries are parameterized and result pages are capped at 24.

## State transitions

`DRAFT → PENDING_REVIEW → APPROVED | REJECTED`; rejected records may be edited and resubmitted. Any material edit to an approved listing must create a new revision and move it back to `PENDING_REVIEW`; the public published revision should remain unchanged in a future revision-snapshot table. The current code blocks photo changes outside draft/rejected states; the full approved-edit snapshot flow remains listed as a deployment blocker.
