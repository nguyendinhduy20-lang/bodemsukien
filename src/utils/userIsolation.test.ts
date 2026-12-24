import assert from 'node:assert/strict';
import test from 'node:test';
import type { CountdownEvent } from '../types/countdown';
import {
  canAccessPrivateEvent,
  filterEventsStrictlyOwnedBy,
  getAccountDisplayName,
  getUserScopedStorageKey,
  isValidUserUid,
} from './userIsolation';

function makeEvent(id: string, ownerId: string): CountdownEvent {
  return {
    id,
    ownerId,
    title: `Sự kiện ${id}`,
    eventDate: '2026-12-30',
    eventTime: '09:00',
    timezone: 'Asia/Ho_Chi_Minh',
    note: '',
    status: 'active',
    notifyEnabled: true,
    reminderMode: 'gentle',
    repeatYearly: false,
    backgroundPreset: '',
    sentMilestones: [],
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
  };
}

test('isValidUserUid accepts safe UIDs and rejects empty or path-traversal strings', () => {
  assert.equal(isValidUserUid('user_alpha_123'), true);
  assert.equal(isValidUserUid('user-beta-456'), true);
  assert.equal(isValidUserUid(''), false);
  assert.equal(isValidUserUid(null), false);
  assert.equal(isValidUserUid('../otherUser'), false);
  assert.equal(isValidUserUid('user/events'), false);
});

test('getUserScopedStorageKey isolates keys per user and returns null when signed out', () => {
  const keyA = getUserScopedStorageKey('moc_event_custom_bg_v2', 'uid_alice');
  const keyB = getUserScopedStorageKey('moc_event_custom_bg_v2', 'uid_bob');

  assert.equal(keyA, 'moc_event_custom_bg_v2::uid_alice');
  assert.equal(keyB, 'moc_event_custom_bg_v2::uid_bob');
  assert.notEqual(keyA, keyB);
  assert.equal(getUserScopedStorageKey('moc_event_custom_bg_v2', null), null);
  assert.equal(getUserScopedStorageKey('moc_event_custom_bg_v2', ''), null);
});

test('canAccessPrivateEvent blocks cross-user and unauthenticated access', () => {
  assert.equal(canAccessPrivateEvent('uid_alice', 'uid_alice'), true);
  assert.equal(canAccessPrivateEvent('uid_alice', 'uid_bob'), false);
  assert.equal(canAccessPrivateEvent('uid_bob', 'uid_alice'), false);
  assert.equal(canAccessPrivateEvent(null, 'uid_alice'), false);
  assert.equal(canAccessPrivateEvent(undefined, 'uid_alice'), false);
  assert.equal(canAccessPrivateEvent('uid_alice', ''), false);
});

test('filterEventsStrictlyOwnedBy returns only the signed-in user events and [] when signed out', () => {
  const mixed = [
    makeEvent('e1', 'uid_alice'),
    makeEvent('e2', 'uid_bob'),
    makeEvent('e3', 'uid_alice'),
    makeEvent('e4', 'local'),
  ];

  const aliceOnly = filterEventsStrictlyOwnedBy(mixed, 'uid_alice');
  assert.deepEqual(
    aliceOnly.map((e) => e.id),
    ['e1', 'e3']
  );

  const bobOnly = filterEventsStrictlyOwnedBy(mixed, 'uid_bob');
  assert.deepEqual(
    bobOnly.map((e) => e.id),
    ['e2']
  );

  assert.deepEqual(filterEventsStrictlyOwnedBy(mixed, null), []);
  assert.deepEqual(filterEventsStrictlyOwnedBy(mixed, ''), []);
});

test('getAccountDisplayName prefers displayName, falls back to email, then default label', () => {
  assert.equal(getAccountDisplayName('Nguyễn Minh', 'minh@example.com'), 'Nguyễn Minh');
  assert.equal(getAccountDisplayName('   ', 'minh@example.com'), 'minh@example.com');
  assert.equal(getAccountDisplayName(null, null), 'Tài khoản cá nhân');
});
