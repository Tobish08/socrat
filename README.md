# Digital Socrates

Digital Socrates is a Node.js web app and PWA, with Capacitor Android and Electron desktop wrappers.

## Project map

```text
server/        Node.js API and static-file server
public/
  app/         App entry point, PWA manifest, and service worker
  pages/       Chat and downloads page slices with their own UI
  widgets/     Reusable chat transcript and sidebar conversation list
  features/    User-facing features such as theme and authentication
  entities/    Domain models for conversations, profiles, and languages
  shared/      Shared API config, browser utilities, and icons
www/           Generated web assets used by Capacitor
android/       Native Android project
desktop/       Electron desktop wrapper
scripts/       Build and setup scripts
tests/         Node.js tests
database/      Supabase schema
data/          Local conversation data (ignored by Git)
```

The browser app follows Feature-Sliced Design: code is grouped by layer, then by page, widget, feature, or entity. Keep new code within its slice and expose only the pieces other slices need.

## Run locally

1. Copy `.env.example` to `.env` if `.env` does not already exist. Add your Groq API key as `GROQ_API_KEY`. Supabase settings are optional.
2. Install dependencies with `npm ci`.
3. Start the server with `npm start`.
4. Open <http://localhost:3000>.

The Groq key stays on the server and is not sent to browser code. Never use a Supabase `service_role` key in this app; use the anon/publishable key with Row Level Security enabled.

## Supabase setup

1. Add your project URL and anon/publishable key to `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `.env`.
2. Run [`database/supabase-schema.sql`](./database/supabase-schema.sql) in the Supabase SQL Editor.
3. Configure Google sign-in under Supabase Authentication, then add your local and deployed URLs to the Supabase redirect allowlist.
4. Restart the server.

## Android

Build the web assets and synchronize the native project:

```bash
npm run android:sync
```

Open the native project in Android Studio with `npm run android:open`. A debug APK can be built from the project root with:

```bash
cd android
./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/`. A publishable release APK additionally needs a signing key and a configured signing setup; do not commit signing keys.

## Desktop builds

Desktop installers load the deployed HTTPS app. Set `SOCRATES_APP_URL` to that public address, then run `npm run build:deb` on Linux or `npm run build:exe` on Windows. Artifacts are written to `release-artifacts/`.

## Tests

Run the focused Node.js test suite with:

```bash
npm test
```
# socrat
