# Admin account deletion

Admin > People > Delete user removes the selected Firebase Authentication login and the personal Vilha profile. The confirmation identifies the member/email and number of owned listings to archive. Administrator accounts and the acting admin are protected. No existing user is deleted merely by deploying the feature.

The database retains an anonymized user stub for linked payment, credit-spending, listing and audit records. Name becomes Deleted user, phone is removed and email is replaced with a non-deliverable UID hash. Completed accounts disappear from People. This is account/profile removal, not an erasure of all historical business records or archived listing content.

## Consistency and retries

DELETE `/v1/manage/users/:uid` is admin-only and requires `{confirmUid: uid}`. Without valid server credentials it returns 503 without any account changes. Otherwise it first inserts a persistent PENDING deletion record, blocks the account and archives its listings. It then deletes exactly that Firebase UID in the configured project. A missing Firebase account counts as success, so old orphan profiles can also be removed.

After provider confirmation, a single database update and its triggers complete profile anonymization, revoke existing unused credits, remove bookmarks and write an audit event. Historical spending/payments remain. If Firebase fails, the original profile stays visible with Deletion pending and Retry deletion. Pending accounts cannot be unblocked, adjusted, restored or used to sign in. If Firebase succeeds but local finalization fails, a retry accepts the now-absent Firebase account and finishes local cleanup. Completed retries do not delete again or duplicate audit history.

Authentication checks the UID tombstone before looking up or provisioning a profile. Old signed tokens cannot recreate the account. Database guards also prevent recreation, profile reactivation, new listings or republication by a deleted owner. Late payment-credit lots are immediately revoked. A new registration with the same email and a different Firebase UID is a new account; deletion is not an email ban.

Migrations `0018_account_deletion.sql` and `0019_deleted_account_guards.sql` add these structures and guards without altering any existing account until a deletion is requested.

## Server integration

Production uses Worker secret `FIREBASE_ADMIN_SERVICE_ACCOUNT`. Its dedicated identity is `vilha-auth-deletion@vilha-b84ba.iam.gserviceaccount.com`, with custom project role `vilhaAuthUserDeletion` granting only `firebaseauth.users.delete`. It cannot read/create Firebase users. Personal CLI refresh credentials are used only during setup and are never deployed. No private key is committed or written to the workspace. The browser receives no privileged credential.

The server signs a service-account OAuth assertion and calls the official [Firebase account deletion endpoint](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/delete) with both UID and project. Background information: [Firebase admin user management](https://firebase.google.com/docs/auth/admin/manage-users#delete_a_user).

`scripts/provision-firebase-deletion.mjs` uses the existing operator connection to create the dedicated role/identity, runs a live provider test on one temporary QA identity, and pipes the new credential directly to the production Worker secret. The temporary identity is deleted and verified absent. An unused new credential is revoked on setup failure. Rerunning provisions a new key; rotation/retirement of previously deployed keys is a separate maintenance action.

Staging deliberately has no production Firebase deletion credential because it currently shares the production Firebase project. Its deletion endpoint fails closed until an isolated Firebase project is configured. Unit/fixture tests exercise its success and failure paths; the opt-in provider test exercises the production Firebase integration with a temporary test identity only.

## Validation

87 automated API/security tests pass, including synchronized cleanup, protected admins/self, missing credentials, provider failure/retry, retained history, profile guards, old tokens and orphan accounts. The additional opt-in live Firebase provider test passes. Browser fixtures at 375/1440px cover confirmation/cancel, pending/retry, disabled unblock and removal alongside existing property/credit scenarios. No real member is deleted during verification.
