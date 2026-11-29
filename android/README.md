# BioNexus Android app (Trusted Web Activity)

The website is an installable PWA (manifest, icons, service worker, offline page).
These steps package it for Google Play once **bionexus.co.ke** points at Vercel.

## 1. Point the app at the final domain
Edit `twa-manifest.json` → `host` must be the live domain (no https://).

## 2. Build the Android package (on a computer with Node 18+ and Java 17)
```bash
npm i -g @bubblewrap/cli
cd android
bubblewrap init --manifest https://bionexus.co.ke/manifest.webmanifest   # or: bubblewrap update
bubblewrap build          # produces app-release-bundle.aab + a signing key (KEEP THE KEY SAFE, never commit it)
```
Alternative without installing anything: https://www.pwabuilder.com → enter https://bionexus.co.ke → Android.

## 3. Prove domain ownership (Digital Asset Links)
After uploading the .aab to Play Console, copy the **App signing key SHA-256** from
Play Console → Setup → App signing, put it in `public/.well-known/assetlinks.json`
(see `assetlinks.example.json`), rename the file, commit and push.
Without this, the app shows a browser bar instead of running full-screen.

## 4. Google Play
- One-time US$25 developer account.
- Personal accounts: closed test with ≥12 testers opted in for 14 consecutive days before production.
- Privacy policy URL: https://bionexus.co.ke/privacy
