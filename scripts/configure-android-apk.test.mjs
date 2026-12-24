import test from 'node:test';
import assert from 'node:assert/strict';
import {
  googleServicesHasWebClient,
  injectAndroidPermissions,
  injectFirebaseGoogleGradleVariable,
  injectReleaseSigningConfig,
  injectWebClientId,
} from './configure-android-apk.mjs';

test('injectAndroidPermissions adds required permissions idempotently', () => {
  const manifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="Mốc" />
</manifest>`;

  const once = injectAndroidPermissions(manifest);
  assert.ok(once.includes('android.permission.POST_NOTIFICATIONS'));
  assert.ok(once.includes('com.android.alarm.permission.SET_ALARM'));

  const twice = injectAndroidPermissions(once);
  assert.equal(twice, once);
});

test('googleServicesHasWebClient detects client_type 3 web OAuth clients accurately', () => {
  const withWebClient = JSON.stringify({
    client: [
      {
        oauth_client: [
          { client_id: 'android-id.apps.googleusercontent.com', client_type: 1 },
          { client_id: 'web-id.apps.googleusercontent.com', client_type: 3 },
        ],
      },
    ],
  });
  const withoutWebClient = JSON.stringify({
    client: [
      {
        oauth_client: [{ client_id: 'android-id.apps.googleusercontent.com', client_type: 1 }],
      },
    ],
  });

  assert.equal(googleServicesHasWebClient(withWebClient), true);
  assert.equal(googleServicesHasWebClient(withoutWebClient), false);
  assert.equal(googleServicesHasWebClient('not-json'), false);
});

test('injectWebClientId injects and updates default_web_client_id idempotently', () => {
  const stringsXml = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">Mốc</string>
</resources>`;

  const once = injectWebClientId(stringsXml, '12345-abc.apps.googleusercontent.com');
  assert.ok(
    once.includes(
      '<string name="default_web_client_id" translatable="false">12345-abc.apps.googleusercontent.com</string>'
    )
  );

  const twice = injectWebClientId(once, '12345-abc.apps.googleusercontent.com');
  assert.equal(
    (twice.match(/name="default_web_client_id"/g) || []).length,
    1
  );
});

test('injectReleaseSigningConfig wires env-based release signing idempotently', () => {
  const gradle = `android {
    compileSdk rootProject.ext.compileSdkVersion
    buildTypes {
        release {
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }
}`;

  const once = injectReleaseSigningConfig(gradle);
  assert.ok(once.includes('signingConfigs {'));
  assert.ok(once.includes('System.getenv("ANDROID_KEYSTORE_PATH")'));
  assert.ok(once.includes('signingConfig signingConfigs.release'));

  const twice = injectReleaseSigningConfig(once);
  assert.equal(twice, once);
});

test('injectFirebaseGoogleGradleVariable enables rgcfaIncludeGoogle idempotently', () => {
  const vars = `ext {
    minSdkVersion = 23
    compileSdkVersion = 35
}`;

  const once = injectFirebaseGoogleGradleVariable(vars);
  assert.ok(once.includes('rgcfaIncludeGoogle = true'));

  const twice = injectFirebaseGoogleGradleVariable(once);
  assert.equal(twice, once);

  const flipped = injectFirebaseGoogleGradleVariable('ext {\n    rgcfaIncludeGoogle = false\n}');
  assert.ok(flipped.includes('rgcfaIncludeGoogle = true'));
});
