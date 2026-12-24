import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type {
  CountdownEvent,
  EventFormValues,
  EventStatus,
  UserPreferences,
} from '../types/countdown';
import { sanitizeBackgroundPreset } from '../utils/backgrounds';
import {
  createNextYearlyOccurrence,
  createSeedEvents,
  getBrowserTimeZone,
  getDueReminders,
  MAX_SENT_MILESTONES,
  sanitizeEventInput,
} from '../utils/countdown';
import {
  canAccessPrivateEvent,
  filterEventsStrictlyOwnedBy,
  getUserScopedStorageKey,
} from '../utils/userIsolation';
import {
  formatGoogleAuthError,
  isNativeCapacitorPlatform,
  signInWithNativeGoogle,
  signOutNativeGoogle,
} from '../utils/nativeAuth';

// Legacy un-scoped keys (read-only for one-time migration after login, then purged)
const LEGACY_LOCAL_EVENTS_KEY = 'moc_countdown_events_v2';
const LEGACY_CUSTOM_BG_KEY = 'moc_event_custom_bg_v1';

// Non-sensitive display theme preference for the sign-in screen
const THEME_ONLY_KEY = 'moc_display_theme_v1';

// Strictly UID-scoped storage prefixes (never shared across accounts)
const SCOPED_PREFS_PREFIX = 'moc_user_prefs_v3';
const SCOPED_CUSTOM_BG_PREFIX = 'moc_user_custom_bg_v3';

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_ONLY_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return prefersDark ? 'dark' : 'light';
}

function getDefaultPreferences(): UserPreferences {
  return {
    timezone: getBrowserTimeZone(),
    reminderCadence: 'daily',
    reminderHour: 8,
    notificationsEnabled: true,
    theme: getInitialTheme(),
  };
}

function loadScopedPreferences(uid: string | null): UserPreferences {
  const key = getUserScopedStorageKey(SCOPED_PREFS_PREFIX, uid);
  if (!key) return getDefaultPreferences();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return getDefaultPreferences();
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      timezone: parsed.timezone || getBrowserTimeZone(),
      reminderCadence:
        parsed.reminderCadence === 'milestones' || parsed.reminderCadence === 'weekly'
          ? parsed.reminderCadence
          : 'daily',
      reminderHour:
        typeof parsed.reminderHour === 'number' &&
        parsed.reminderHour >= 0 &&
        parsed.reminderHour <= 23
          ? Math.floor(parsed.reminderHour)
          : 8,
      notificationsEnabled:
        typeof parsed.notificationsEnabled === 'boolean' ? parsed.notificationsEnabled : true,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return getDefaultPreferences();
  }
}

function loadScopedCustomBackgrounds(uid: string | null): Record<string, string> {
  const key = getUserScopedStorageKey(SCOPED_CUSTOM_BG_PREFIX, uid);
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function readLegacyCustomEvents(): CountdownEvent[] {
  try {
    const raw = localStorage.getItem(LEGACY_LOCAL_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as CountdownEvent[]).filter(
      (e) => e && typeof e.id === 'string' && !e.id.startsWith('seed-')
    );
  } catch {
    return [];
  }
}

function purgeLegacyLocalStorage(): void {
  try {
    localStorage.removeItem(LEGACY_LOCAL_EVENTS_KEY);
    localStorage.removeItem(LEGACY_CUSTOM_BG_KEY);
  } catch {
    // Ignore storage errors
  }
}

function generateValidDocId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `evt_${rand}`.slice(0, 64);
}

function timestampToMs(value: unknown, fallback: number): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

export function useCountdownStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [preferences, setPreferences] = useState<UserPreferences>(() => getDefaultPreferences());
  // Private events strictly belong to the signed-in user; empty whenever signed out
  const [events, setEvents] = useState<CountdownEvent[]>([]);
  const [customBackgrounds, setCustomBackgrounds] = useState<Record<string, string>>({});
  const [isSyncing, setIsSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [firestoreFatalError, setFirestoreFatalError] = useState<Error | null>(null);
  const [localMigrationCount, setLocalMigrationCount] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const dispatchedRef = useRef<Set<string>>(new Set());

  const uid = user?.uid ?? null;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3600);
  }, []);

  // Sync Tailwind v4 `.dark` class on <html> and cache UID-scoped preferences
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_ONLY_KEY, preferences.theme);
      const scopedPrefsKey = getUserScopedStorageKey(SCOPED_PREFS_PREFIX, uid);
      if (scopedPrefsKey) {
        localStorage.setItem(scopedPrefsKey, JSON.stringify(preferences));
      }
    } catch {
      // Ignore storage quota issues
    }
  }, [preferences, uid]);

  // Persist custom card backgrounds strictly under the active user's UID key
  useEffect(() => {
    const scopedBgKey = getUserScopedStorageKey(SCOPED_CUSTOM_BG_PREFIX, uid);
    if (!scopedBgKey) return;
    try {
      localStorage.setItem(scopedBgKey, JSON.stringify(customBackgrounds));
    } catch {
      // Ignore storage quota issues
    }
  }, [customBackgrounds, uid]);

  // Subscribe to Firebase Auth state — immediately wipe in-memory private state on sign-out or user switch
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      dispatchedRef.current.clear();
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setEvents([]);
        setCustomBackgrounds({});
        setLocalMigrationCount(0);
        setIsSyncing(false);
        setPreferences(getDefaultPreferences());
      } else {
        // Immediately isolate state before Firestore listener resolves for nextUser
        setEvents([]);
        setPreferences(loadScopedPreferences(nextUser.uid));
        setCustomBackgrounds(loadScopedCustomBackgrounds(nextUser.uid));
      }
    });
    return unsubscribe;
  }, []);

  const ensureUserDocExists = useCallback(
    async (activeUid: string, initialPrefs: UserPreferences) => {
      const userPath = `users/${activeUid}`;
      const userRef = doc(db, 'users', activeUid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            userId: activeUid,
            timezone: initialPrefs.timezone,
            reminderCadence: initialPrefs.reminderCadence,
            reminderHour: initialPrefs.reminderHour,
            notificationsEnabled: initialPrefs.notificationsEnabled,
            theme: initialPrefs.theme,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
    },
    []
  );

  // Real-time private Firestore sync strictly scoped to `/users/{uid}/events`
  useEffect(() => {
    if (!authReady || !uid) return;

    let cancelled = false;
    let unsubEvents: (() => void) | null = null;
    let unsubPrefs: (() => void) | null = null;

    const bootstrapSync = async () => {
      setIsSyncing(true);
      try {
        const scopedPrefs = loadScopedPreferences(uid);
        await ensureUserDocExists(uid, scopedPrefs);
        if (cancelled) return;

        // Check if legacy pre-login local events exist on this browser for one-time import
        setLocalMigrationCount(readLegacyCustomEvents().length);

        const userRef = doc(db, 'users', uid);
        unsubPrefs = onSnapshot(
          userRef,
          (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            setPreferences({
              timezone: typeof data.timezone === 'string' ? data.timezone : getBrowserTimeZone(),
              reminderCadence:
                data.reminderCadence === 'milestones' || data.reminderCadence === 'weekly'
                  ? data.reminderCadence
                  : 'daily',
              reminderHour: typeof data.reminderHour === 'number' ? data.reminderHour : 8,
              notificationsEnabled:
                typeof data.notificationsEnabled === 'boolean'
                  ? data.notificationsEnabled
                  : true,
              theme: data.theme === 'dark' ? 'dark' : 'light',
            });
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, `users/${uid}`);
            } catch (err) {
              setFirestoreFatalError(err as Error);
            }
          }
        );

        const eventsPath = `users/${uid}/events`;
        const eventsQuery = query(
          collection(db, 'users', uid, 'events'),
          where('ownerId', '==', uid),
          limit(100)
        );

        unsubEvents = onSnapshot(
          eventsQuery,
          (snapshot) => {
            const now = Date.now();
            const synced: CountdownEvent[] = snapshot.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                ownerId: String(d.ownerId ?? ''),
                title: String(d.title ?? ''),
                eventDate: String(d.eventDate ?? ''),
                eventTime: String(d.eventTime ?? '00:00'),
                timezone: String(d.timezone ?? getBrowserTimeZone()),
                note: String(d.note ?? ''),
                status:
                  d.status === 'completed' || d.status === 'archived' ? d.status : 'active',
                notifyEnabled: Boolean(d.notifyEnabled),
                reminderMode: d.reminderMode === 'important' ? 'important' : 'gentle',
                repeatYearly: Boolean(d.repeatYearly),
                backgroundPreset: sanitizeBackgroundPreset(d.backgroundPreset),
                sentMilestones: Array.isArray(d.sentMilestones)
                  ? d.sentMilestones.map(String).slice(0, MAX_SENT_MILESTONES)
                  : [],
                createdAtMs: timestampToMs(d.createdAt, now),
                updatedAtMs: timestampToMs(d.updatedAt, now),
              };
            });
            // Client-side defense-in-depth: never render an event not strictly owned by `uid`
            setEvents(filterEventsStrictlyOwnedBy(synced, uid));
            setIsSyncing(false);
          },
          (error) => {
            setIsSyncing(false);
            try {
              handleFirestoreError(error, OperationType.LIST, eventsPath);
            } catch (err) {
              setFirestoreFatalError(err as Error);
            }
          }
        );
      } catch (err) {
        if (!cancelled) {
          setIsSyncing(false);
          setFirestoreFatalError(err as Error);
        }
      }
    };

    void bootstrapSync();

    return () => {
      cancelled = true;
      if (unsubEvents) unsubEvents();
      if (unsubPrefs) unsubPrefs();
    };
  }, [authReady, uid, ensureUserDocExists]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    const isNative = isNativeCapacitorPlatform();
    try {
      if (isNative) {
        const { idToken, accessToken } = await signInWithNativeGoogle();
        const credential = GoogleAuthProvider.credential(idToken, accessToken);
        await signInWithCredential(auth, credential);
      } else {
        await signInWithPopup(auth, googleProvider);
      }
      showToast('Đã đăng nhập vào không gian sự kiện riêng tư của bạn.');
    } catch (error) {
      const formatted = formatGoogleAuthError(error, isNative);
      if (formatted) {
        setAuthError(formatted);
      }
    }
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    try {
      dispatchedRef.current.clear();
      setEvents([]);
      setCustomBackgrounds({});
      setLocalMigrationCount(0);
      await signOutNativeGoogle();
      await signOut(auth);
      showToast('Đã đăng xuất. Các sự kiện riêng tư của bạn đã được ẩn an toàn.');
    } catch {
      setAuthError('Không thể đăng xuất lúc này.');
    }
  }, [showToast]);

  const migrateLocalEventsToCloud = useCallback(async () => {
    if (!uid) return;
    try {
      const parsed = readLegacyCustomEvents().slice(0, 10);
      if (parsed.length === 0) {
        purgeLegacyLocalStorage();
        setLocalMigrationCount(0);
        return;
      }

      let legacyBgMap: Record<string, string> = {};
      try {
        const rawBg = localStorage.getItem(LEGACY_CUSTOM_BG_KEY);
        if (rawBg) legacyBgMap = JSON.parse(rawBg) as Record<string, string>;
      } catch {
        legacyBgMap = {};
      }

      const batch = writeBatch(db);
      const migratedBg: Record<string, string> = {};
      for (const evt of parsed) {
        const newId = generateValidDocId();
        if (evt.backgroundPreset === 'custom' && legacyBgMap[evt.id]) {
          migratedBg[newId] = legacyBgMap[evt.id];
        }
        const ref = doc(db, 'users', uid, 'events', newId);
        batch.set(ref, {
          ownerId: uid,
          title: evt.title.slice(0, 120),
          eventDate: evt.eventDate,
          eventTime: evt.eventTime || '00:00',
          timezone: evt.timezone || preferences.timezone,
          note: (evt.note || '').slice(0, 300),
          status: evt.status === 'completed' || evt.status === 'archived' ? evt.status : 'active',
          notifyEnabled: Boolean(evt.notifyEnabled),
          reminderMode: evt.reminderMode === 'important' ? 'important' : 'gentle',
          repeatYearly: Boolean(evt.repeatYearly),
          backgroundPreset: sanitizeBackgroundPreset(evt.backgroundPreset),
          sentMilestones: (evt.sentMilestones || []).slice(0, MAX_SENT_MILESTONES),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      if (Object.keys(migratedBg).length > 0) {
        setCustomBackgrounds((prev) => ({ ...prev, ...migratedBg }));
      }
      // Purge un-scoped legacy browser storage so no private events linger outside the user's account
      purgeLegacyLocalStorage();
      setLocalMigrationCount(0);
      showToast(`Đã chuyển ${parsed.length} sự kiện cũ vào tài khoản riêng tư của bạn.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/events`);
    }
  }, [uid, preferences.timezone, showToast]);

  const discardLegacyLocalEvents = useCallback(() => {
    purgeLegacyLocalStorage();
    setLocalMigrationCount(0);
    showToast('Đã xóa dữ liệu tạm cũ khỏi trình duyệt.');
  }, [showToast]);

  const seedCloudDemoEvents = useCallback(async () => {
    if (!uid) return;
    const samples = createSeedEvents(Date.now(), preferences.timezone);
    const batch = writeBatch(db);
    try {
      for (const evt of samples) {
        const newId = generateValidDocId();
        const ref = doc(db, 'users', uid, 'events', newId);
        batch.set(ref, {
          ownerId: uid,
          title: evt.title,
          eventDate: evt.eventDate,
          eventTime: evt.eventTime,
          timezone: evt.timezone,
          note: evt.note,
          status: evt.status,
          notifyEnabled: evt.notifyEnabled,
          reminderMode: evt.reminderMode,
          repeatYearly: evt.repeatYearly,
          backgroundPreset: evt.backgroundPreset,
          sentMilestones: evt.sentMilestones,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast('Đã tạo 4 sự kiện mẫu riêng cho tài khoản của bạn.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/events`);
    }
  }, [uid, preferences.timezone, showToast]);

  const createEvent = useCallback(
    async (rawValues: EventFormValues) => {
      if (!uid) {
        showToast('Vui lòng đăng nhập Google để tạo sự kiện riêng tư.');
        return;
      }
      const clean = sanitizeEventInput(rawValues);
      const id = generateValidDocId();

      if (clean.backgroundPreset === 'custom' && clean.customBackgroundDataUrl) {
        setCustomBackgrounds((prev) => ({
          ...prev,
          [id]: clean.customBackgroundDataUrl!,
        }));
      }

      const eventPath = `users/${uid}/events/${id}`;
      try {
        await setDoc(doc(db, 'users', uid, 'events', id), {
          ownerId: uid,
          title: clean.title,
          eventDate: clean.eventDate,
          eventTime: clean.eventTime,
          timezone: preferences.timezone,
          note: clean.note,
          status: 'active',
          notifyEnabled: clean.notifyEnabled,
          reminderMode: clean.reminderMode,
          repeatYearly: clean.repeatYearly,
          backgroundPreset: clean.backgroundPreset,
          sentMilestones: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Đã lưu và đồng bộ sự kiện riêng tư.');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, eventPath);
      }
    },
    [uid, preferences.timezone, showToast]
  );

  const updateEvent = useCallback(
    async (eventId: string, rawValues: EventFormValues) => {
      if (!uid) return;
      const clean = sanitizeEventInput(rawValues);
      const existing = events.find((e) => e.id === eventId);
      if (!existing || existing.status === 'archived') return;
      if (!canAccessPrivateEvent(uid, existing.ownerId)) return;

      const dateChanged =
        existing.eventDate !== clean.eventDate || existing.eventTime !== clean.eventTime;
      const nextMilestones = dateChanged ? [] : existing.sentMilestones;

      if (clean.backgroundPreset === 'custom' && clean.customBackgroundDataUrl) {
        setCustomBackgrounds((prev) => ({
          ...prev,
          [eventId]: clean.customBackgroundDataUrl!,
        }));
      } else if (clean.backgroundPreset !== 'custom' && customBackgrounds[eventId]) {
        setCustomBackgrounds((prev) => {
          const next = { ...prev };
          delete next[eventId];
          return next;
        });
      }

      const eventPath = `users/${uid}/events/${eventId}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'events', eventId), {
          title: clean.title,
          eventDate: clean.eventDate,
          eventTime: clean.eventTime,
          timezone: preferences.timezone,
          note: clean.note,
          notifyEnabled: clean.notifyEnabled,
          reminderMode: clean.reminderMode,
          repeatYearly: clean.repeatYearly,
          backgroundPreset: clean.backgroundPreset,
          sentMilestones: nextMilestones,
          updatedAt: serverTimestamp(),
        });
        showToast('Đã cập nhật sự kiện.');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, eventPath);
      }
    },
    [events, uid, preferences.timezone, customBackgrounds, showToast]
  );

  // Change lifecycle status; if completing a repeatYearly event, automatically spawn next year's event
  const setEventStatus = useCallback(
    async (eventId: string, status: EventStatus) => {
      if (!uid) return;
      const existing = events.find((e) => e.id === eventId);
      if (!existing || existing.status === 'archived') return;
      if (!canAccessPrivateEvent(uid, existing.ownerId)) return;

      const shouldSpawnYearly =
        status === 'completed' && existing.status === 'active' && existing.repeatYearly;
      const now = Date.now();
      const nextId = shouldSpawnYearly ? generateValidDocId() : '';
      const nextOccurrence = shouldSpawnYearly
        ? createNextYearlyOccurrence(existing, nextId, now)
        : null;

      if (nextOccurrence && existing.backgroundPreset === 'custom' && customBackgrounds[eventId]) {
        setCustomBackgrounds((prev) => ({
          ...prev,
          [nextOccurrence.id]: prev[eventId],
        }));
      }

      const eventPath = `users/${uid}/events/${eventId}`;
      try {
        if (nextOccurrence) {
          const batch = writeBatch(db);
          batch.update(doc(db, 'users', uid, 'events', eventId), {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users', uid, 'events', nextOccurrence.id), {
            ownerId: uid,
            title: nextOccurrence.title,
            eventDate: nextOccurrence.eventDate,
            eventTime: nextOccurrence.eventTime,
            timezone: nextOccurrence.timezone,
            note: nextOccurrence.note,
            status: 'active',
            notifyEnabled: nextOccurrence.notifyEnabled,
            reminderMode: nextOccurrence.reminderMode,
            repeatYearly: true,
            backgroundPreset: nextOccurrence.backgroundPreset,
            sentMilestones: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else {
          await updateDoc(doc(db, 'users', uid, 'events', eventId), {
            status,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, eventPath);
      }

      if (nextOccurrence) {
        const nextYear = nextOccurrence.eventDate.slice(0, 4);
        showToast(`Đã hoàn thành và tự động tạo lại cho năm ${nextYear}.`);
      } else if (status === 'completed') {
        showToast('Đã đánh dấu hoàn thành.');
      } else if (status === 'archived') {
        showToast('Đã lưu trữ sự kiện.');
      } else {
        showToast('Đã khôi phục sự kiện.');
      }
    },
    [events, uid, customBackgrounds, showToast]
  );

  const deleteEvent = useCallback(
    async (eventId: string) => {
      if (!uid) return;
      const existing = events.find((e) => e.id === eventId);
      if (existing && !canAccessPrivateEvent(uid, existing.ownerId)) return;

      if (customBackgrounds[eventId]) {
        setCustomBackgrounds((prev) => {
          const next = { ...prev };
          delete next[eventId];
          return next;
        });
      }

      const eventPath = `users/${uid}/events/${eventId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'events', eventId));
        showToast('Đã xóa sự kiện.');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, eventPath);
      }
    },
    [events, uid, customBackgrounds, showToast]
  );

  const markMilestoneSent = useCallback(
    async (eventId: string, milestoneKey: string) => {
      if (!uid) return;
      const target = events.find((e) => e.id === eventId);
      if (!target || target.status === 'archived') return;
      if (!canAccessPrivateEvent(uid, target.ownerId)) return;
      if (target.sentMilestones.includes(milestoneKey)) return;
      const next = [...target.sentMilestones, milestoneKey].slice(0, MAX_SENT_MILESTONES);

      const eventPath = `users/${uid}/events/${eventId}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'events', eventId), {
          sentMilestones: next,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, eventPath);
      }
    },
    [events, uid]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const next: UserPreferences = { ...preferences, ...patch };
      setPreferences(next);

      if (uid) {
        const userPath = `users/${uid}`;
        try {
          await updateDoc(doc(db, 'users', uid), {
            timezone: next.timezone,
            reminderCadence: next.reminderCadence,
            reminderHour: next.reminderHour,
            notificationsEnabled: next.notificationsEnabled,
            theme: next.theme,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, userPath);
        }
      }
    },
    [preferences, uid]
  );

  // Dispatch Web Notification only for the currently authenticated user's own events
  useEffect(() => {
    if (!uid) return;
    if (!preferences.notificationsEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const ownEvents = filterEventsStrictlyOwnedBy(events, uid);
    const due = getDueReminders(ownEvents, preferences.reminderCadence, Date.now());
    for (const item of due) {
      const guardKey = `${uid}:${item.eventId}:${item.milestoneKey}`;
      if (dispatchedRef.current.has(guardKey)) continue;
      dispatchedRef.current.add(guardKey);

      try {
        new Notification(`Mốc — ${item.eventTitle}`, {
          body: `${item.label}. Nhắc hằng ngày cho đến khi sự kiện diễn ra.`,
          icon: '/pwa-192x192.png',
          tag: guardKey,
        });
        void markMilestoneSent(item.eventId, item.milestoneKey);
      } catch {
        // Ignore notification errors in restricted contexts
      }
    }
  }, [uid, events, preferences.notificationsEnabled, preferences.reminderCadence, markMilestoneSent]);

  if (firestoreFatalError) {
    throw firestoreFatalError;
  }

  return {
    user,
    authReady,
    isSyncing,
    authError,
    events,
    preferences,
    customBackgrounds,
    localMigrationCount,
    toastMessage,
    signInWithGoogle,
    signOutUser,
    migrateLocalEventsToCloud,
    discardLegacyLocalEvents,
    seedCloudDemoEvents,
    createEvent,
    updateEvent,
    setEventStatus,
    deleteEvent,
    updatePreferences,
    showToast,
  };
}
