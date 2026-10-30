# Account setup required before this security release

The security release is deployed as of 30 October 2026 after the client confirmed Firebase TOTP enabled. Production Worker `c6aa713a-a5db-4619-bad3-a48eb9e0fb80`, Pages `1f4aa4ea`, migration 0024. Real authenticated enrollment/recovery remains client acceptance, and the dedicated automated-backup token/first database run is still pending. Source and workflow changes are saved in the private GitHub repository; no provider settings or GitHub secrets were changed by this deployment. The checklist below remains the account-setup and recovery guide. Cashfree stays current.

## 1. Firebase administrator two-step verification

1. Open [Firebase Console](https://console.firebase.google.com/), select the Vilha project and confirm its project ID (the current web configuration uses `vilha-b84ba`).
2. In Authentication/Google Cloud Identity Platform, check whether Authentication with Identity Platform is enabled. Review its billing terms before upgrading; no upgrade is performed by this code.
3. Enable TOTP at project level using Google's supported Admin SDK or project-configuration REST API. Preserve existing providers/configuration. This is a provider setting; the website cannot enable it through a public client API. [Firebase's TOTP setup](https://firebase.google.com/docs/auth/web/totp-mfa) describes the supported configuration.
4. Open [Account security](https://vilha.in/account-security). Verify the administrator's email, enter the current password (Google accounts confirm with Google), and choose **Add authenticator**. The button reauthenticates before generating setup details. Scan the locally generated QR code, or enter the private setup key manually with Time-based selected, then confirm the six-digit code. The key is held only in page memory; no external QR service is used.
5. Sign out and sign in again. Finish the authenticator-code dialog. Confirm an invalid code is rejected and a completed second factor permits admin access. After ten minutes, sensitive writes require **Confirm sign-in again** on Account security, including a fresh second factor. Refreshing an ID token alone does not count as a fresh sign-in.
6. Verify recovery with a separately secured administrator/provider recovery procedure. Do not distribute a shared bootstrap token, downgrade MFA checks or use unverified email matching as recovery. This implementation supports TOTP enrollment and challenges; an existing SMS-only factor needs an explicitly supported recovery/enrollment path before migration.

Provider enablement must be done by a project administrator. For an account administrator using the supported Firebase Admin SDK, the relevant operation has this form; authenticate the SDK securely and first read/merge the existing `multiFactorConfig`:

```javascript
await getAuth().projectConfigManager().updateProjectConfig({
  multiFactorConfig: {
    ...existingMultiFactorConfig,
    providerConfigs: [
      ...existingProviderConfigs.filter(p => !p.totpProviderConfig),
      {state: 'ENABLED', totpProviderConfig: {adjacentIntervals: 1}},
    ],
  },
});
```

Do not paste credentials or authenticator setup keys into chat. The displayed snippet is a configuration example, not a script executed by this task. See also [Google's Identity Platform guidance](https://docs.cloud.google.com/identity-platform/docs/admin/enabling-totp-mfa).

## 2. Dedicated Cloudflare database-backup token

1. Sign in to the Vilha Cloudflare account. Open **My Profile → API Tokens → Create Token → Create Custom Token**.
2. Name it **Vilha D1 backup**. Set permission **Account ? D1 ? Read**, and scope account resources to the Vilha account only. Cloudflare's [query API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/) explicitly accepts D1 Read. The job only reads metadata, runs SELECT statements and exports SQL. Never use a Global API Key or grant Workers deployment/DNS permissions for this job. Validate metadata/query/export access in the first run; if permission is denied, confirm the token/account scope rather than silently broadening permissions. [Cloudflare permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) and [D1 export API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/export/) describe the interfaces.
3. Open the private repository [istin-dev/vilha-production](https://github.com/istin-dev/vilha-production) → **Settings → Secrets and variables → Actions → New repository secret**.
4. Add **CLOUDFLARE_API_TOKEN** with the token value. Keep **CLOUDFLARE_ACCOUNT_ID** and **VILHA_BACKUP_KEY** configured; do not replace the recovery key without preserving old keys for old backups. The latter must decode to 32 bytes and be escrowed separately from encrypted artifacts.
5. The updated release workflow is in the private repository. Open **Actions → Verified encrypted backups → Run workflow → main**. The updated database job runs on main and reports missing credentials as a failed job; it no longer silently skips due to `DATABASE_BACKUPS_ENABLED=false`. The previous repository variable is no longer used by this workflow. Changing a repository variable alone does not install this new workflow.
6. Confirm both source and database jobs succeeded. Download the encrypted database artifact into a private directory outside Git. Run `scripts/backup/verify-backup.mjs` with the matching manifest/key; perform a separate approved disposable-cloud restore drill if edge recovery needs current verification. Never import a test restore over production.
7. Confirm the next scheduled backup (01:35 UTC / 07:05 IST), 30-day artifact retention and GitHub Actions failure notifications for the responsible administrator. Also monitor missed schedules and key/token expiry. A workflow file or green source-only job does not prove current database protection.

No Cloudflare token was supplied, so token permissions, the first database artifact and alert delivery remain unverified. Do not mark S-07 operationally closed until those checks pass.

## 3. Review and release order

1. Review the implementation and local evidence in [README.md](README.md), including the deliberate email/MFA requirements and 64 KiB JSON / 128 KiB webhook limits.
2. Complete provider setup and test login, enrollment and recovery with isolated identities first. Use Node 24 for the supported clean-install/CI environment.
3. Preserve a fresh encrypted database backup/bookmark. Review migration `0024_contact_privacy.sql`: it clears obsolete contact IP fingerprints, adds retention holds and protects all pre-existing support records with a hold. No records are deleted by that migration.
4. After separate deployment approval, apply the migration and deploy matching API/frontend together. Production hard-enforces verified sensitive actions and administrator MFA; setting a false environment flag does not disable those production checks.
5. In Admin → Messages, review old held messages and release holds only when they no longer need dispute/evidence preservation. New unheld messages expire after 365 days without updates by default; Admin Settings supports 30–3650 days. Held records survive cleanup. Daily retention starts only after deploying the updated Worker.
6. Finish the real provider acceptance checks. Local mocked identity/MFA/provider responses are not proof of successful Google enrollment, real Cashfree delivery or off-device D1 backup execution.

The High Cashfree-key rotation finding remains separate and unresolved. These Medium/Low fixes do not revoke the exposed credential. The source report's other external configuration/penetration-test exclusions also remain unverified.
