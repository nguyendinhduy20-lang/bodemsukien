import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatGoogleAuthError,
  isNativeCapacitorPlatform,
  isUserCancelledAuthError,
  NativeGoogleAuthError,
  signInWithNativeGoogle,
  signOutNativeGoogle,
  type CapacitorRuntime,
} from './nativeAuth';

test('isNativeCapacitorPlatform returns false on web and true on native Capacitor', () => {
  assert.equal(isNativeCapacitorPlatform(null), false);
  assert.equal(isNativeCapacitorPlatform({ isNativePlatform: () => false }), false);
  assert.equal(isNativeCapacitorPlatform({ isNativePlatform: () => true }), true);
  assert.equal(isNativeCapacitorPlatform({ getPlatform: () => 'web' }), false);
  assert.equal(isNativeCapacitorPlatform({ getPlatform: () => 'android' }), true);
});

test('signInWithNativeGoogle returns idToken and accessToken from Credential Manager flow', async () => {
  const calls: Array<{ useCredentialManager?: boolean } | undefined> = [];
  const runtime: CapacitorRuntime = {
    isNativePlatform: () => true,
    isPluginAvailable: (name) => name === 'FirebaseAuthentication',
    Plugins: {
      FirebaseAuthentication: {
        async signInWithGoogle(options) {
          calls.push(options);
          return {
            credential: {
              idToken: 'eyJhbGciOiJSUzI1NiJ9.mock-id-token',
              accessToken: 'ya29.mock-access-token',
            },
          };
        },
        async signOut() {},
      },
    },
  };

  const cred = await signInWithNativeGoogle(runtime);
  assert.equal(cred.idToken, 'eyJhbGciOiJSUzI1NiJ9.mock-id-token');
  assert.equal(cred.accessToken, 'ya29.mock-access-token');
  assert.deepEqual(calls, [{ useCredentialManager: true }]);
});

test('signInWithNativeGoogle resolves plugin via Capacitor.registerPlugin when Plugins map is empty', async () => {
  const runtime: CapacitorRuntime = {
    isNativePlatform: () => true,
    isPluginAvailable: (name) => name === 'FirebaseAuthentication',
    registerPlugin<T>(name: string): T {
      assert.equal(name, 'FirebaseAuthentication');
      return {
        async signInWithGoogle() {
          return { credential: { idToken: 'registered-plugin-token' } };
        },
        async signOut() {},
      } as T;
    },
  };

  const cred = await signInWithNativeGoogle(runtime);
  assert.equal(cred.idToken, 'registered-plugin-token');
});

test('signInWithNativeGoogle rejects cleanly when Capacitor reports plugin unavailable', async () => {
  const runtime: CapacitorRuntime = {
    isNativePlatform: () => true,
    isPluginAvailable: () => false,
    registerPlugin<T>() {
      return {
        async signInWithGoogle() {
          return { credential: { idToken: 'should-not-be-called' } };
        },
        async signOut() {},
      } as T;
    },
  };

  await assert.rejects(
    () => signInWithNativeGoogle(runtime),
    (err: unknown) => {
      assert.ok(err instanceof NativeGoogleAuthError);
      assert.equal(err.code, 'native/plugin-unavailable');
      return true;
    }
  );
});

test('signInWithNativeGoogle falls back to legacy Google Sign-In when Credential Manager reports no credentials', async () => {
  const calls: Array<{ useCredentialManager?: boolean } | undefined> = [];
  const runtime: CapacitorRuntime = {
    isNativePlatform: () => true,
    Plugins: {
      FirebaseAuthentication: {
        async signInWithGoogle(options) {
          calls.push(options);
          if (options?.useCredentialManager !== false) {
            throw new Error('NoCredentialException: No credentials available');
          }
          return {
            credential: {
              idToken: 'legacy-google-id-token',
            },
          };
        },
        async signOut() {},
      },
    },
  };

  const cred = await signInWithNativeGoogle(runtime);
  assert.equal(cred.idToken, 'legacy-google-id-token');
  assert.equal(cred.accessToken, undefined);
  assert.deepEqual(calls, [{ useCredentialManager: true }, { useCredentialManager: false }]);
});

test('signInWithNativeGoogle classifies user cancellation without triggering legacy fallback', async () => {
  let callCount = 0;
  const runtime: CapacitorRuntime = {
    isNativePlatform: () => true,
    Plugins: {
      FirebaseAuthentication: {
        async signInWithGoogle() {
          callCount += 1;
          throw new Error('GetCredentialCancellationException: User cancelled');
        },
        async signOut() {},
      },
    },
  };

  await assert.rejects(
    () => signInWithNativeGoogle(runtime),
    (err: unknown) => {
      assert.ok(err instanceof NativeGoogleAuthError);
      assert.equal(err.code, 'native/cancelled');
      assert.equal(isUserCancelledAuthError(err), true);
      assert.equal(formatGoogleAuthError(err, true), null);
      return true;
    }
  );
  assert.equal(callCount, 1);
});

test('signInWithNativeGoogle classifies Android SHA-1 / DEVELOPER_ERROR (code 10) clearly', async () => {
  const runtime: CapacitorRuntime = {
    isNativePlatform: () => true,
    Plugins: {
      FirebaseAuthentication: {
        async signInWithGoogle() {
          throw new Error('ApiException: 10: DEVELOPER_ERROR');
        },
        async signOut() {},
      },
    },
  };

  await assert.rejects(
    () => signInWithNativeGoogle(runtime),
    (err: unknown) => {
      assert.ok(err instanceof NativeGoogleAuthError);
      assert.equal(err.code, 'native/config-mismatch');
      const message = formatGoogleAuthError(err, true);
      assert.ok(message && message.includes('SHA-1'));
      assert.ok(message && message.includes('DEVELOPER_ERROR'));
      return true;
    }
  );
});

test('signInWithNativeGoogle surfaces missing plugin error cleanly', async () => {
  const runtime: CapacitorRuntime = {
    isNativePlatform: () => true,
    Plugins: {},
  };

  await assert.rejects(
    () => signInWithNativeGoogle(runtime),
    (err: unknown) => {
      assert.ok(err instanceof NativeGoogleAuthError);
      assert.equal(err.code, 'native/plugin-unavailable');
      const message = formatGoogleAuthError(err, true);
      assert.ok(message && message.includes('APK'));
      return true;
    }
  );
});

test('signOutNativeGoogle calls native plugin only on native platform', async () => {
  let nativeSignOutCalled = 0;
  const nativeRuntime: CapacitorRuntime = {
    isNativePlatform: () => true,
    Plugins: {
      FirebaseAuthentication: {
        async signInWithGoogle() {
          return {};
        },
        async signOut() {
          nativeSignOutCalled += 1;
        },
      },
    },
  };

  await signOutNativeGoogle({ isNativePlatform: () => false });
  assert.equal(nativeSignOutCalled, 0);

  await signOutNativeGoogle(nativeRuntime);
  assert.equal(nativeSignOutCalled, 1);
});

test('formatGoogleAuthError maps web Firebase auth errors properly', () => {
  assert.equal(formatGoogleAuthError({ code: 'auth/popup-closed-by-user' }, false), null);
  const blocked = formatGoogleAuthError({ code: 'auth/popup-blocked' }, false);
  assert.ok(blocked && blocked.includes('pop-up'));
  const network = formatGoogleAuthError({ code: 'auth/network-request-failed' }, false);
  assert.ok(network && network.includes('mạng'));
});
