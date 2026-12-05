/**
 * SellerStack Firestore Security Rules Test Cases (Specification & Emulator Matrix)
 * Mirrors the invariants defined in security_spec.md and enforced by firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: 'anonymous' | 'owner' | 'otherUser';
  expected: 'ALLOW' | 'DENY';
  description: string;
}

export const FIRESTORE_SECURITY_TEST_MATRIX: SecurityTestCase[] = [
  {
    id: 'deny-anon-user-read',
    collection: '/users/{uid}',
    operation: 'get',
    actor: 'anonymous',
    expected: 'DENY',
    description: 'Unauthenticated clients cannot read user profiles or trial state.',
  },
  {
    id: 'deny-cross-tenant-read',
    collection: '/users/{otherUid}',
    operation: 'get',
    actor: 'otherUser',
    expected: 'DENY',
    description: 'Authenticated users cannot read another seller profile or PII.',
  },
  {
    id: 'allow-owner-trial-create',
    collection: '/users/{uid}',
    operation: 'create',
    actor: 'owner',
    expected: 'ALLOW',
    description: 'Verified owner can initialize a 15-day trialing profile with server timestamps.',
  },
  {
    id: 'deny-forged-long-trial',
    collection: '/users/{uid}',
    operation: 'create',
    actor: 'owner',
    expected: 'DENY',
    description: 'Creating a profile with trialEndsAt > 16 days from request.time is rejected.',
  },
  {
    id: 'deny-forged-active-signup',
    collection: '/users/{uid}',
    operation: 'create',
    actor: 'owner',
    expected: 'DENY',
    description: 'Creating a profile directly with planStatus="active" is rejected.',
  },
  {
    id: 'deny-trial-date-mutation',
    collection: '/users/{uid}',
    operation: 'update',
    actor: 'owner',
    expected: 'DENY',
    description: 'Mutating immutable trialStartedAt, trialEndsAt, uid, or createdAt is rejected.',
  },
  {
    id: 'deny-profile-delete',
    collection: '/users/{uid}',
    operation: 'delete',
    actor: 'owner',
    expected: 'DENY',
    description: 'Users cannot delete their own billing profile to reset the 15-day trial.',
  },
  {
    id: 'allow-atomic-subscription-activation',
    collection: '/users/{uid}',
    operation: 'update',
    actor: 'owner',
    expected: 'ALLOW',
    description: 'Owner can activate Rs.49/month plan when atomically writing a valid payments/{paymentId} doc.',
  },
  {
    id: 'deny-subscription-without-payment',
    collection: '/users/{uid}',
    operation: 'update',
    actor: 'owner',
    expected: 'DENY',
    description: 'Activating planStatus="active" without an accompanying payment doc fails existsAfter.',
  },
  {
    id: 'deny-payment-mutation',
    collection: '/users/{uid}/payments/{paymentId}',
    operation: 'update',
    actor: 'owner',
    expected: 'DENY',
    description: 'Payment records are strictly immutable once created.',
  },
  {
    id: 'allow-owner-filing-summary-create',
    collection: '/users/{uid}/filings/{filingId}',
    operation: 'create',
    actor: 'owner',
    expected: 'ALLOW',
    description: 'Verified owner can persist bounded GST build summary metadata.',
  },
  {
    id: 'deny-other-user-filing-read',
    collection: '/users/{otherUid}/filings/{filingId}',
    operation: 'list',
    actor: 'otherUser',
    expected: 'DENY',
    description: 'Another user cannot list or inspect another seller filing summaries.',
  },
];
