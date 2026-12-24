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
    for (const fileName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const targetPath = path.join(targetDir, fileName);
      if (fs.existsSync(targetPath)) {
        fs.copyFileSync(sourceFile, targetPath);
      }
    }
  }
}

function main() {
  const projectRoot = process.cwd();
  const manifestPath = path.join(projectRoot, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  const resDir = path.join(projectRoot, 'android', 'app', 'src', 'main', 'res');

  if (!fs.existsSync(manifestPath)) {
    throw new Error(`AndroidManifest.xml not found at ${manifestPath}. Run "npx cap add android" first.`);
  }

  const original = fs.readFileSync(manifestPath, 'utf8');
  const updated = injectAndroidPermissions(original);
  if (updated !== original) {
    fs.writeFileSync(manifestPath, updated, 'utf8');
    console.log('Injected Android notification and alarm permissions into AndroidManifest.xml');
  }

  copyLauncherIcons(projectRoot, resDir);
  console.log('Configured Android APK launcher icons and manifest successfully.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
