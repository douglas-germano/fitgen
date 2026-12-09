// Extends app.json. Everything else stays in app.json.
const fs = require('fs');
const path = require('path');
const { withEntitlementsPlist } = require('expo/config-plugins');

/**
 * Android push (FCM) needs the Firebase app config. Download google-services.json from the Firebase console
 * (Android app com.douglas.fitgen) into mobile/, or point GOOGLE_SERVICES_JSON at it (an EAS file secret).
 * Without it the app still builds; Otto's reminders then arrive as local notifications.
 */
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON
  || (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined);

const withFirebase = (config) => googleServicesFile
  ? { ...config, android: { ...config.android, googleServicesFile } }
  : config;

/**
 * Free Apple ID ("Personal Team") signing can't provision Push Notifications or Sign in with Apple, and Xcode
 * refuses to sign an app that requests them. `FITGEN_FREE_SIGNING=1 FITGEN_APPLE_TEAM_ID=<team> npx expo run:ios --device` builds without the push entitlement;
 * push registration then fails quietly (see use-push-registration) and the Apple button is hidden.
 * EAS / App Store builds keep both.
 */
const withoutPaidEntitlements = (config) =>
  withEntitlementsPlist(config, (mod) => {
    delete mod.modResults['aps-environment'];
    delete mod.modResults['com.apple.developer.applesignin'];
    return mod;
  });

module.exports = ({ config: base }) => {
  const config = withFirebase(base);
  if (process.env.FITGEN_FREE_SIGNING !== '1') return config;
  return {
    ...config,
    // Signing team for local device builds, e.g. FITGEN_APPLE_TEAM_ID=XXXXXXXXXX (your "Personal Team" in Xcode).
    ios: {
      ...config.ios,
      usesAppleSignIn: false,
      ...(process.env.FITGEN_APPLE_TEAM_ID ? { appleTeamId: process.env.FITGEN_APPLE_TEAM_ID } : {}),
    },
    extra: { ...config.extra, appleSignIn: false },
    // Mods run in reverse order, so listing it first makes it run after expo-notifications / apple-authentication.
    plugins: [withoutPaidEntitlements, ...(config.plugins ?? [])],
  };
};
