export interface NativeGoogleCredential {
  idToken: string;
  accessToken?: string;
}

export interface CapacitorFirebaseAuthSignInResult {
  credential?: {
    idToken?: string | null;
    accessToken?: string | null;
  } | null;
}

export interface CapacitorFirebaseAuthPlugin {
  signInWithGoogle(options?: {
    useCredentialManager?: boolean;
    scopes?: string[];
  }): Promise<CapacitorFirebaseAuthSignInResult>;
  signOut(): Promise<void>;
}

export interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: <T = unknown>(name: string) => T;
  Plugins?: {
    FirebaseAuthentication?: CapacitorFirebaseAuthPlugin;
  };
}

export type NativeAuthErrorCode =
  | 'native/plugin-unavailable'
  | 'native/cancelled'
  | 'native/missing-id-token'
  | 'native/config-mismatch'
  | 'native/no-credentials'
  | 'native/unknown';

export class NativeGoogleAuthError extends Error {
  readonly code: NativeAuthErrorCode;
  readonly rawMessage: string;

  constructor(code: NativeAuthErrorCode, rawMessage: string) {
    super(rawMessage);
    this.name = 'NativeGoogleAuthError';
    this.code = code;
    this.rawMessage = rawMessage;
  }
}

function getGlobalCapacitor(runtime?: CapacitorRuntime | null): CapacitorRuntime | undefined {
  if (runtime !== undefined) {
    return runtime ?? undefined;
  }
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
}

function resolveFirebaseAuthPlugin(
  cap?: CapacitorRuntime
): CapacitorFirebaseAuthPlugin | undefined {
  if (!cap) return undefined;
  if (
    typeof cap.isPluginAvailable === 'function' &&
    !cap.isPluginAvailable('FirebaseAuthentication')
  ) {
    return undefined;
  }
  if (cap.Plugins?.FirebaseAuthentication) {
    return cap.Plugins.FirebaseAuthentication;
  }
  if (typeof cap.registerPlugin === 'function') {
    try {
      return cap.registerPlugin<CapacitorFirebaseAuthPlugin>('FirebaseAuthentication');
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Returns true only when running inside a native Capacitor Android/iOS shell.
 * Always returns false in standard Web browsers and AI Studio preview iframes.
 */
export function isNativeCapacitorPlatform(runtime?: CapacitorRuntime | null): boolean {
  const cap = getGlobalCapacitor(runtime);
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  if (typeof cap.getPlatform === 'function') {
    const platform = cap.getPlatform();
    return platform === 'android' || platform === 'ios';
  }
  return false;
}

function extractRawErrorMessage(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    const extraCode = (error as { code?: unknown }).code;
    return extraCode ? `${String(extraCode)}: ${error.message}` : error.message;
  }
  if (typeof error === 'object') {
    const obj = error as { code?: unknown; message?: unknown; errorMessage?: unknown };
    const parts = [obj.code, obj.message, obj.errorMessage]
      .filter((part) => typeof part === 'string' || typeof part === 'number')
      .map(String);
    if (parts.length > 0) return parts.join(': ');
  }
  return String(error);
}

function extractShortDiagnosticCode(error: unknown): string {
  const raw =
    error instanceof NativeGoogleAuthError ? error.rawMessage : extractRawErrorMessage(error);
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}

export function isUserCancelledAuthError(error: unknown): boolean {
  if (error instanceof NativeGoogleAuthError && error.code === 'native/cancelled') {
    return true;
  }
  const code = String((error as { code?: unknown })?.code ?? '').toLowerCase();
  const msg = extractRawErrorMessage(error).toLowerCase();
  return (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === '12501' ||
    msg.includes('12501') ||
    msg.includes('canceled') ||
    msg.includes('cancelled') ||
    msg.includes('user_canceled') ||
    msg.includes('getcredentialcancellationexception')
  );
}

function shouldFallbackToLegacyGoogleSignIn(error: unknown): boolean {
  if (isUserCancelledAuthError(error)) return false;
  const msg = extractRawErrorMessage(error).toLowerCase();
  return (
    msg.includes('no credentials available') ||
    msg.includes('nocredentialexception') ||
    msg.includes('credential manager') ||
    msg.includes('credentialmanager') ||
    msg.includes('getcredentialunsupportedexception') ||
    msg.includes('provider configuration') ||
    msg.includes('cannot find a matching credential') ||
    msg.includes('auth_api_credentials_begin_sign_in')
  );
}

function classifyNativeError(error: unknown): NativeGoogleAuthError {
  if (error instanceof NativeGoogleAuthError) return error;
  const raw = extractRawErrorMessage(error);
  const lower = raw.toLowerCase();

  if (isUserCancelledAuthError(error)) {
    return new NativeGoogleAuthError('native/cancelled', raw);
  }
  if (
    lower.includes('not implemented') ||
    lower.includes('plugin is not implemented') ||
    lower.includes('firebaseauthentication') && lower.includes('unimplemented')
  ) {
    return new NativeGoogleAuthError('native/plugin-unavailable', raw);
  }
  if (
    lower.includes('developer_error') ||
    lower.includes('default_web_client_id') ||
    lower.includes('google-services.json') ||
    lower.includes('12500') ||
    /(?:^|[^0-9])10(?:[^0-9]|$)/.test(lower) ||
    lower.includes('sha-1') ||
    lower.includes('sha1') ||
    lower.includes('oauth client')
  ) {
    return new NativeGoogleAuthError('native/config-mismatch', raw);
  }
  if (
    lower.includes('no credentials available') ||
    lower.includes('nocredentialexception') ||
    lower.includes('no google account')
  ) {
    return new NativeGoogleAuthError('native/no-credentials', raw);
  }
  return new NativeGoogleAuthError('native/unknown', raw);
}

/**
 * Invokes the native Android/iOS Google Sign-In sheet via `@capacitor-firebase/authentication`
 * and returns the Google ID token to bridge into Firebase JS SDK `signInWithCredential`.
 */
export async function signInWithNativeGoogle(
  runtime?: CapacitorRuntime | null
): Promise<NativeGoogleCredential> {
  const cap = getGlobalCapacitor(runtime);
  const plugin = resolveFirebaseAuthPlugin(cap);
  if (!plugin || typeof plugin.signInWithGoogle !== 'function') {
    throw new NativeGoogleAuthError(
      'native/plugin-unavailable',
      'FirebaseAuthentication Capacitor plugin is not installed in this APK build.'
    );
  }

  let result: CapacitorFirebaseAuthSignInResult;
  try {
    result = await plugin.signInWithGoogle({ useCredentialManager: true });
  } catch (primaryError) {
    if (shouldFallbackToLegacyGoogleSignIn(primaryError)) {
      try {
        result = await plugin.signInWithGoogle({ useCredentialManager: false });
      } catch (fallbackError) {
        throw classifyNativeError(fallbackError);
      }
    } else {
      throw classifyNativeError(primaryError);
    }
  }

  const idToken = result?.credential?.idToken?.trim();
  if (!idToken) {
    throw new NativeGoogleAuthError(
      'native/missing-id-token',
      'Native Google Sign-In completed without returning an ID token.'
    );
  }

  const accessToken = result?.credential?.accessToken?.trim() || undefined;
  return { idToken, accessToken };
}

/**
 * Best-effort native sign-out so switching Google accounts on Android shows the chooser cleanly.
 */
export async function signOutNativeGoogle(runtime?: CapacitorRuntime | null): Promise<void> {
  if (!isNativeCapacitorPlatform(runtime)) return;
  const plugin = resolveFirebaseAuthPlugin(getGlobalCapacitor(runtime));
  if (!plugin || typeof plugin.signOut !== 'function') return;
  try {
    await plugin.signOut();
  } catch {
    // Ignore native sign-out errors so Firebase JS sign-out always completes
  }
}

/**
 * Formats Firebase/Capacitor Google Sign-In failures into concise, actionable Vietnamese copy.
 * Returns null when the user intentionally cancelled the sign-in flow.
 */
export function formatGoogleAuthError(error: unknown, isNative: boolean): string | null {
  if (isUserCancelledAuthError(error)) {
    return null;
  }

  const detail = extractShortDiagnosticCode(error);
  const detailSuffix = detail ? ` (${detail})` : '';

  if (error instanceof NativeGoogleAuthError) {
    switch (error.code) {
      case 'native/plugin-unavailable':
        return 'Bản APK này chưa tích hợp bộ đăng nhập Google gốc cho Android. Hãy cập nhật bản APK mới nhất từ GitHub Releases.';
      case 'native/config-mismatch':
      case 'native/missing-id-token':
        return `Ứng dụng Android chưa khớp cấu hình Firebase (google-services.json hoặc mã SHA-1 của APK).${detailSuffix}`;
      case 'native/no-credentials':
        return 'Không tìm thấy tài khoản Google trên thiết bị. Hãy kiểm tra đăng nhập Google Play Services trong Cài đặt Android rồi thử lại.';
      default:
        return `Không thể đăng nhập Google trên Android lúc này.${detailSuffix}`;
    }
  }

  const code = String((error as { code?: unknown })?.code ?? '');
  if (code === 'auth/popup-blocked') {
    return 'Trình duyệt đang chặn cửa sổ đăng nhập Google. Hãy cho phép bật cửa sổ bật lên (pop-up) rồi thử lại.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Tên miền hiện tại chưa được cấp phép trong Firebase Authentication (Authorized domains).';
  }
  if (code === 'auth/network-request-failed') {
    return 'Lỗi kết nối mạng khi đăng nhập Google. Vui lòng kiểm tra Internet và thử lại.';
  }
  if (isNative) {
    return `Không thể xác thực tài khoản Google trên ứng dụng Android.${detailSuffix}`;
  }
  return 'Không thể đăng nhập Google lúc này. Vui lòng thử lại.';
}
