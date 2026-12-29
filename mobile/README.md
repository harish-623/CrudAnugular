# VyroPool mobile app — harish-mobile

This is an Android-first Capacitor app with an iOS-compatible wrapper. It bundles
the existing Angular screens inside a native WebView and uses the same Spring
Boot REST API. It adds a signed-in bottom navigation, mobile driver request
shortcuts, safe-area spacing and user-initiated native location permission for SOS.
It does not create a separate database or duplicate the business logic.

## Prerequisites (Windows Android development)

* Keep your existing Angular dependencies installed at the repository root
  (`npm ci`). Angular 16 was originally developed with Node 18; use Node 20+
  for the separate Capacitor 7 wrapper. If necessary install the web
  dependencies with your existing Angular-supported Node version first.
* Install Android Studio, its Android SDK (API 35), platform tools, a recent Android
  emulator image, and the Android Studio bundled JDK 21. Keep the existing JDK 17
  for the backend. Install a 64-bit AVD from Android Studio Device Manager.
* Start Spring Boot from the backend harish-mobile branch with the existing
  PostgreSQL and private local properties. Add:
  ```properties
  app.mobile.enabled=true
  app.mobile.allow-local-http=true
  server.address=127.0.0.1
  ```
  Keep port 8095, context /vyro and use your development database. See the
  backend MOBILE_SETUP.md for details.

From the frontend repository root:

```powershell
npm ci
cd mobile
npm install
npm run android:emulator
npm run android:open
```

The preparation command builds Angular, adds Android on first run, creates
Capacitor configuration, bundles Bootstrap and the location plugin locally,
then synchronizes generated Android files. In Android Studio wait for Gradle
Sync, choose an emulator and press Run (debug). The emulator reaches the
computer's localhost via http://10.0.2.2:8095/vyro. Do not use localhost as the
emulator's API hostname. Restart the app if you change the backend host, and
rerun the prepare command after frontend changes.

## Android physical phone over USB

Enable Developer options / USB debugging on your own device, connect it and
approve the device authorization prompt. Confirm it with `adb devices` from
Android SDK platform-tools. Run:

```powershell
adb reverse tcp:8095 tcp:8095
npm run android:usb
npm run android:open
```

Select the phone as the target in Android Studio and run debug. The USB profile
uses http://127.0.0.1:8095/vyro through ADB; it does not expose the database or
backend over Wi-Fi. Re-run adb reverse if disconnected.

## Release profiles (not yet production-ready)

The release Angular environment defaults to the existing
https://api.vyropool.info/vyro URL. Verify or replace it with your deployed,
valid HTTPS API in src/environments/environment.mobile.ts before packaging.
Enable app.mobile.enabled=true and disable app.mobile.allow-local-http in the
backend release deployment.

```powershell
npm run android:release
npm run android:open
```

The release profile uses https://localhost as the bundled WebView origin, blocks
mixed content, and the Android Gradle task rejects local-debug web assets when
building a release variant. Never sign or distribute debug builds. Capacitor's
iOS platform requires macOS and Xcode; on a Mac run `npm run ios:prepare` and
`npm run ios:open` (HTTPS only). Native platform project folders and the bundled
www folder are generated locally; commit the wrapper lockfile to your mobile
development branch once npm install resolves tested dependencies.

## Acceptance test

1. Open the app; guests and admins must not see the traveler's bottom navigation.
2. Register or sign in with a controlled account. Wrong password shows only invalid
   credentials; sign out removes traveler navigation. OTP email uses your backend.
3. Search a route, request a booking, view passenger rides and cancel via the
   styled confirmation dialog.
4. Sign in as the driver on the web or a second device. Publish a ride, approve
   the request, verify boarding OTP, start and complete. Check passenger history
   and submit feedback; check the driver's profile for received ratings.
5. Verify an admin can review a test licence image; check uploading on device.
6. With a consenting test emergency contact, explicitly open SOS and grant location
   permission. Denial or disabled location must give an error, not a success.
   Verify Ask Vyro stays above the app tabs.
7. Rotate the device, test keyboard entry, offline/error cases, and Android Back.

The frontend and backend are shared with web. Existing OTP/email and styled
in-app notices are preserved, but native push notifications, secure Keychain/
Keystore session storage, OS-specific permission and file-picker tests, app
icons/splash polish, offline support, signing and store submission are follow-up
work. Use development accounts until the app has passed native device tests and
security hardening. Generated platform files are intentionally excluded from
Git at this stage; this is code and a build workflow, not a compiled APK.
