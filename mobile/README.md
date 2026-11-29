# BioNexus Android app

A Capacitor 8 app (package `ke.co.bionexus.app`) that opens https://bionexus.co.ke/tools in an in-app WebView, with:

- native splash screen and adaptive launcher icon
- Android back button that goes back inside the app
- links to other sites (PubMed, NCBI, DOIs, email) opening outside the app
- report PDF/Markdown downloads saved to the phone's Downloads folder (`DownloadBridge.java`)
- an offline page when there is no connection
- targets Android 16 (API 36), as Google Play requires for new apps; min Android 7 (API 24)

Because the app loads the live website, **most updates need no new app release**: deploy the website and every installed app gets it. Rebuild only for native changes (icon, name, permissions, Android code).

## Build a release (.aab for Google Play)

Requirements: JDK 21, Android SDK platform 36, Node 20+.

```bash
cd mobile
npm install
npx cap sync android
cd android
# keystore.properties is NOT in git. Point to it:
BIONEXUS_KEYSTORE_PROPS=/path/to/keystore.properties ./gradlew bundleRelease
# → app/build/outputs/bundle/release/app-release.aab
```

`keystore.properties` format:

```
storeFile=/absolute/path/bionexus-upload.jks
storePassword=...
keyAlias=bionexus-upload
keyPassword=...
```

Before each new upload, raise `versionCode` (and `versionName`) in `android/app/build.gradle`.

## Signing

The upload key (`bionexus-upload.jks`) is kept outside this repository. Play App Signing holds the real app-signing key; the upload key only proves uploads come from us. If the upload key is lost, request an upload-key reset in Play Console.

Upload key SHA-256: `AF:51:07:62:82:09:6F:D7:CC:A0:8D:EB:9F:58:F3:26:3A:68:8A:89:6A:45:CC:25:2F:07:E8:7B:CF:26:A5:EC`

## Store listing

See `store/listing.md` for the text, Data safety answers and content rating notes, and `store/` for the icon, feature graphic and screenshots.
