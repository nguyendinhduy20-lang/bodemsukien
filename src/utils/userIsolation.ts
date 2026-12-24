import type { CountdownEvent } from '../types/countdown';

const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

/**
 * Validates that a Firebase UID matches the strict path/ID constraints enforced in firestore.rules.
 */
export function isValidUserUid(uid: unknown): uid is string {
  return typeof uid === 'string' && SAFE_UID_PATTERN.test(uid);
}

/**
 * Builds a strictly user-scoped localStorage key so cached preferences or uploaded card images
 * can never collide or leak between different accounts on a shared browser.
 */
export function getUserScopedStorageKey(prefix: string, uid: string | null | undefined): string | null {
  if (!isValidUserUid(uid)) return null;
  return `${prefix}::${uid}`;
}

/**
 * Pure ownership authorization check mirroring Firestore's owner-only read/write policy.
 */
export function canAccessPrivateEvent(
  requesterUid: string | null | undefined,
  eventOwnerId: string | null | undefined
): boolean {
  if (!isValidUserUid(requesterUid) || !isValidUserUid(eventOwnerId)) return false;
  return requesterUid === eventOwnerId;
}

/**
 * Client-side defense-in-depth filter guaranteeing only events strictly owned by `uid`
 * can enter UI state or notification schedulers.
 */
export function filterEventsStrictlyOwnedBy(
  events: readonly CountdownEvent[],
  uid: string | null | undefined
): CountdownEvent[] {
  if (!isValidUserUid(uid)) return [];
  return events.filter((event) => canAccessPrivateEvent(uid, event.ownerId));
}

/**
 * Formats a concise Vietnamese display label for the currently authenticated user.
 */
export function getAccountDisplayName(
  displayName: string | null | undefined,
  email: string | null | undefined
): string {
  const cleanName = (displayName ?? '').trim();
  if (cleanName) return cleanName;
  const cleanEmail = (email ?? '').trim();
  if (cleanEmail) return cleanEmail;
  return 'Tài khoản cá nhân';
}
