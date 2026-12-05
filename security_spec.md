# SellerStack Firestore Security Specification

## Phase 0: Data Invariants & Access Matrix

1. **Private User Ownership (`/users/{userId}`)**:
   - Every user profile contains PII (`email`, `displayName`) and billing entitlement fields (`planStatus`, `trialStartedAt`, `trialEndsAt`, `subscriptionEndsAt`).
   - Only the authenticated, email-verified owner (`request.auth.uid == userId`) can read, create, or update their profile.
   - No user may read, list, or modify another user's profile.
   - Users cannot delete their profile (prevents trial reset abuse).
2. **Trial Integrity**:
   - On creation, `planStatus` MUST be `'trialing'`, `trialStartedAt` MUST equal `request.time`, and `trialEndsAt` MUST be strictly bounded between `request.time + 14 days` and `request.time + 16 days`.
   - `uid`, `createdAt`, `trialStartedAt`, and `trialEndsAt` are strictly immutable after creation.
3. **Subscription & Payment Ledger Integrity (`/users/{userId}/payments/{paymentId}`)**:
   - Payment records are immutable (create-only, no update, no delete).
   - Every payment record must match `amountInr == 49`, `currency == 'INR'`, `planCode == 'sellerstack_all_access_monthly'`, `status == 'captured'`, and `createdAt == request.time`.
   - Updating `/users/{userId}` to `planStatus == 'active'` requires an atomic write (`existsAfter`) proving a matching `payments/{lastPaymentId}` document exists in the same transaction/batch, and bounds `subscriptionEndsAt` to at most 35 days from `request.time`.
4. **Filing History Isolation (`/users/{userId}/filings/{filingId}`)**:
   - Contains only numeric/metadata summaries (zero raw customer PII or uploaded files).
   - Owner-only read, create (with strict schema, string length caps, and `createdAt == request.time`), and delete; immutable once created (no update).
5. **Default Deny**:
   - All unmatched paths (`/{document=**}`) deny read and write unconditionally.

## Dirty Dozen Adversarial Attack Payloads (Must Fail)
1. Unauthenticated read on `/users/{uid}`.
2. Cross-tenant read/list on `/users/{otherUid}` or `/users/{otherUid}/filings`.
3. Trial extension forgery: creating `/users/{uid}` with `trialEndsAt = now + 365 days`.
4. Instant active plan forgery on signup: creating `/users/{uid}` with `planStatus = 'active'`.
5. Trial reset via update: modifying `trialEndsAt` or `trialStartedAt` on `/users/{uid}`.
6. Trial reset via delete: deleting `/users/{uid}` to re-create a fresh 15-day trial.
7. Subscription activation without payment doc: updating `planStatus = 'active'` without atomically writing `/users/{uid}/payments/{lastPaymentId}`.
8. Unbounded subscription forgery: setting `subscriptionEndsAt = now + 10 years`.
9. Forging arbitrary payment amount (`amountInr = 0`) or modifying/deleting an existing payment record.
10. Field injection / mass assignment: passing unexpected keys like `isAdmin: true` or `role: 'superadmin'` on create or update.
11. Oversized string DoS: passing a 50KB `displayName` or `sellerGstin`.
12. Backdated/future `createdAt` or `updatedAt` timestamp spoofing (`createdAt != request.time`).
