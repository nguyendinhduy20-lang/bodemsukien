import fs from 'node:fs';
import path from 'node:path';

const REQUIRED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'com.android.alarm.permission.SET_ALARM',
];

/**
 * Idempotently injects required Android notification and alarm permissions
 * into AndroidManifest.xml before building the APK.
 */
export function injectAndroidPermissions(manifestXml) {
  const missing = REQUIRED_PERMISSIONS.filter((perm) => !manifestXml.includes(perm));
  if (missing.length === 0) return manifestXml;

  const lines = missing.map((perm) => `    <uses-permission android:name="${perm}" />`).join('\n');
  if (manifestXml.includes('<application')) {
    return manifestXml.replace('<application', `${lines}\n\n    <application`);
  }
  return manifestXml.replace('</manifest>', `${lines}\n</manifest>`);
}

function escapeXmlValue(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Returns true if google-services.json already contains a Web OAuth client
 * (client_type === 3), in which case the Google Services Gradle plugin will
 * auto-generate `R.string.default_web_client_id`.
 */
export function googleServicesHasWebClient(googleServicesJsonText) {
  try {
    const parsed = JSON.parse(googleServicesJsonText);
    const clients = Array.isArray(parsed?.client) ? parsed.client : [];
    for (const client of clients) {
      const oauthClients = Array.isArray(client?.oauth_client) ? client.oauth_client : [];
      if (oauthClients.some((entry) => entry?.client_type === 3 && Boolean(entry?.client_id))) {
        return true;
      }
      const otherClients =
        client?.services?.appinvite_service?.other_platform_oauth_client ?? [];
      if (
        Array.isArray(otherClients) &&
        otherClients.some((entry) => entry?.client_type === 3 && Boolean(entry?.client_id))
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Idempotently injects `default_web_client_id` into Android `strings.xml` when
 * `google-services.json` is not generating it, so native Google Sign-In always
 * resolves the Firebase project's Web OAuth Client ID.
 */
export function injectWebClientId(stringsXml, webClientId) {
  const trimmed = String(webClientId || '').trim();
  if (!trimmed) return stringsXml;

  const safeValue = escapeXmlValue(trimmed);
  const tag = `    <string name="default_web_client_id" translatable="false">${safeValue}</string>`;
  const existingPattern = /<string\s+name="default_web_client_id"[^>]*>[\s\S]*?<\/string>/;

  if (existingPattern.test(stringsXml)) {
    return stringsXml.replace(existingPattern, tag.trim());
  }
  if (stringsXml.includes('</resources>')) {
    return stringsXml.replace('</resources>', `${tag}\n</resources>`);
  }
  return `${stringsXml}\n${tag}\n`;
}

/**
 * Idempotently injects an environment-variable-driven `signingConfigs.release`
 * block into `android/app/build.gradle` so CI can sign Release APKs with a fixed
 * SHA-1 keystore without ever storing credentials in source files.
 */
export function injectReleaseSigningConfig(appBuildGradle) {
  if (appBuildGradle.includes('ANDROID_KEYSTORE_PATH')) {
    return appBuildGradle;
  }

  const signingBlock = `    signingConfigs {
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {`;

  let next = appBuildGradle;
  if (next.includes('    buildTypes {')) {
    next = next.replace('    buildTypes {', signingBlock);
  } else if (next.includes('buildTypes {')) {
    next = next.replace('buildTypes {', signingBlock.trimStart());
  }

  const releaseBlockPattern = /(buildTypes\s*\{[\s\S]*?release\s*\{)/;
  if (releaseBlockPattern.test(next)) {
    next = next.replace(
      releaseBlockPattern,
      `$1\n            if (System.getenv("ANDROID_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }`
    );
  }

  return next;
}

/**
 * Idempotently enables the Google Sign-In native dependency flag required by
 * `@capacitor-firebase/authentication` v7 inside `android/variables.gradle`.
 */
export function injectFirebaseGoogleGradleVariable(variablesGradle) {
  if (/rgcfaIncludeGoogle\s*=/.test(variablesGradle)) {
    return variablesGradle.replace(/rgcfaIncludeGoogle\s*=\s*(?:true|false)/, 'rgcfaIncludeGoogle = true');
  }
  const lastBrace = variablesGradle.lastIndexOf('}');
  if (lastBrace !== -1) {
    return `${variablesGradle.slice(0, lastBrace)}    rgcfaIncludeGoogle = true\n${variablesGradle.slice(lastBrace)}`;
  }
  return `${variablesGradle}\next {\n    rgcfaIncludeGoogle = true\n}\n`;
}

function readFirebaseWebClientId(projectRoot) {
  const configPath = path.join(projectRoot, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return '';
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return typeof parsed?.oAuthClientId === 'string' ? parsed.oAuthClientId.trim() : '';
  } catch {
    return '';
  }
}

function copyLauncherIcons(projectRoot, androidResDir) {
  const icon512 = path.join(projectRoot, 'public', 'pwa-512x512.png');
  const icon192 = path.join(projectRoot, 'public', 'pwa-192x192.png');
  if (!fs.existsSync(icon512) && !fs.existsSync(icon192)) return;

  const densities = [
    { dir: 'mipmap-mdpi', src: icon192 },
    { dir: 'mipmap-hdpi', src: icon192 },
    { dir: 'mipmap-xhdpi', src: icon192 },
    { dir: 'mipmap-xxhdpi', src: icon512 },
    { dir: 'mipmap-xxxhdpi', src: icon512 },
  ];

  for (const { dir, src } of densities) {
    const sourceFile = fs.existsSync(src) ? src : icon512;
    const targetDir = path.join(androidResDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    for (const fileName of [
      'ic_launcher.png',
      'ic_launcher_round.png',
      'ic_launcher_foreground.png',
    ]) {
      const targetPath = path.join(targetDir, fileName);
      if (fs.existsSync(targetPath)) {
        fs.copyFileSync(sourceFile, targetPath);
      }
    }
  }
}

function main() {
  const projectRoot = process.cwd();
  const androidAppDir = path.join(projectRoot, 'android', 'app');
  const manifestPath = path.join(androidAppDir, 'src', 'main', 'AndroidManifest.xml');
  const resDir = path.join(androidAppDir, 'src', 'main', 'res');
  const stringsPath = path.join(resDir, 'values', 'strings.xml');
  const googleServicesPath = path.join(androidAppDir, 'google-services.json');
  const appBuildGradlePath = path.join(androidAppDir, 'build.gradle');
  const variablesGradlePath = path.join(projectRoot, 'android', 'variables.gradle');

  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      `AndroidManifest.xml not found at ${manifestPath}. Run "npx cap add android" first.`
    );
  }

  const originalManifest = fs.readFileSync(manifestPath, 'utf8');
  const updatedManifest = injectAndroidPermissions(originalManifest);
  if (updatedManifest !== originalManifest) {
    fs.writeFileSync(manifestPath, updatedManifest, 'utf8');
    console.log('Injected Android notification and alarm permissions into AndroidManifest.xml');
  }

  const hasGoogleServicesWebClient =
    fs.existsSync(googleServicesPath) &&
    googleServicesHasWebClient(fs.readFileSync(googleServicesPath, 'utf8'));

  if (!hasGoogleServicesWebClient && fs.existsSync(stringsPath)) {
    const webClientId = readFirebaseWebClientId(projectRoot);
    if (webClientId) {
      const originalStrings = fs.readFileSync(stringsPath, 'utf8');
      const updatedStrings = injectWebClientId(originalStrings, webClientId);
      if (updatedStrings !== originalStrings) {
        fs.writeFileSync(stringsPath, updatedStrings, 'utf8');
        console.log('Injected fallback default_web_client_id into strings.xml');
      }
    }
  } else if (hasGoogleServicesWebClient) {
    console.log(
      'Detected google-services.json with Web OAuth client; Gradle will generate default_web_client_id.'
    );
  }

  if (fs.existsSync(appBuildGradlePath)) {
    const originalGradle = fs.readFileSync(appBuildGradlePath, 'utf8');
    const updatedGradle = injectReleaseSigningConfig(originalGradle);
    if (updatedGradle !== originalGradle) {
      fs.writeFileSync(appBuildGradlePath, updatedGradle, 'utf8');
      console.log('Configured env-based release signingConfig in android/app/build.gradle');
    }
  }

  if (fs.existsSync(variablesGradlePath)) {
    const originalVars = fs.readFileSync(variablesGradlePath, 'utf8');
    const updatedVars = injectFirebaseGoogleGradleVariable(originalVars);
    if (updatedVars !== originalVars) {
      fs.writeFileSync(variablesGradlePath, updatedVars, 'utf8');
      console.log('Enabled rgcfaIncludeGoogle = true in android/variables.gradle');
    }
  }

  copyLauncherIcons(projectRoot, resDir);
  console.log('Configured Android APK manifest, auth strings, Gradle flags, signing, and icons.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
