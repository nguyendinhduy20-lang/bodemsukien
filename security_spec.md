# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership**: A user (`request.auth.uid`) may only read, create, update, or delete their own profile `/users/{userId}` and subcollections `/users/{userId}/events/{eventId}` and `/users/{userId}/devices/{deviceId}`.
2. **Email Verification Mandate**: All write operations require `request.auth.token.email_verified == true`.
3. **Immutable Identity & Timestamps**: `ownerId` / `userId` and `createdAt` can never change after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Strict Volumetric & Format Guards**:
   - `title`: `1..120` chars
   - `eventDate`: exact `YYYY-MM-DD` regex
   - `eventTime`: exact `HH:mm` 24-hour regex
   - `note`: `0..300` chars
   - `sentMilestones`: list with `size() <= 35`
5. **Terminal State Lock**: Events transitioned to `archived` cannot be mutated further via standard edit actions (must be deleted or kept immutable).
6. **Parent Existence (Master Gate)**: Creating an event or device under `/users/{userId}` requires the parent `/users/{userId}` document to exist.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-user read**: User B attempts `get` or `list` on `/users/userA/events`.
2. **Identity spoofing**: User A creates `/users/userA/events/e1` with `ownerId: "userB"`.
3. **Shadow field injection**: User A creates event with extra field `isAdmin: true`.
4. **Unverified email write**: User with `email_verified: false` creates an event.
5. **ID poisoning**: Document ID exceeding 128 chars or containing invalid symbols (`../bad`).
6. **Forged client timestamp**: Create event with `createdAt` != `request.time`.
7. **Immutable field tampering**: Update event attempting to change `ownerId` or `createdAt`.
8. **Invalid date format**: Create event with `eventDate: "2026/13/99"`.
9. **Oversized string / Denial of Wallet**: Create event with `title` of 500 characters or `note` of 2,000 characters.
10. **Unbounded array injection**: Update event with `sentMilestones` containing 50 entries (> 35).
11. **Terminal state mutation**: Update an already `archived` event's `title` or `eventDate`.
12. **Orphaned subcollection write**: Create `/users/userA/events/e1` when parent `/users/userA` does not exist.
