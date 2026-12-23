# ObhijogHub Mobile

Expo/React Native mobile app for ObhijogHub — a Bangla-first prototype for confidential cyberbullying reports in Bangladesh. This is a student prototype, not an emergency or police service.

This app is the mobile counterpart to the [ObhijogHub web app](../ObhijogHub/apps/web): same features, same backend. It does not have, and does not need, its own backend — it talks to the existing FastAPI API in `../ObhijogHub/apps/api`.

## Local setup

1. Set up and start the backend first, following [the main repo's README](../ObhijogHub/README.md). You need the API running (default `http://localhost:8000`) before this app is useful for anything beyond browsing static screens.
2. Install dependencies: `npm install`.
3. Point the app at your backend (see **Backend configuration** below) if it is not on `http://localhost:8000`.
4. Start the dev server: `npx expo start`.
   - Press `w` for web, `a` for Android, `i` for iOS, or scan the QR code with Expo Go.
   - `npm run web` / `npm run android` / `npm run ios` do the same directly.

### Backend configuration

The API base URL is resolved in `src/config.ts`, in this order:

1. `EXPO_PUBLIC_API_URL` — an environment variable, read at build/start time. This is the one to use day to day:

   ```
   EXPO_PUBLIC_API_URL=http://192.168.1.23:8000 npx expo start
   ```

   Use your machine's LAN IP (not `localhost`) when testing on a physical device or emulator, since those don't share the host machine's network namespace. Web and most simulators can use `localhost` directly.

2. `expo.extra.apiUrl` in `app.json` — for a fixed value per build (e.g. an EAS build profile pointed at a Render-hosted backend).
3. Falls back to `http://localhost:8000` if neither is set.

Android release builds block plain `http://` by default. `app.config.js` allows it only when `EXPO_PUBLIC_API_URL` starts with `http://`; use an `https://` backend for anything beyond LAN testing.

### Native builds

This project uses Continuous Native Generation (CNG) — there are no `ios/`/`android/` folders to open in Xcode/Android Studio directly. For a build with native modules (anything beyond what Expo Go bundles), run `npx expo run:ios` / `npx expo run:android` locally, or use EAS (`npx eas-cli@latest build`). See `AGENTS.md` for the project's Expo/EAS conventions.

## Checks

```
npx tsc --noEmit     # typecheck
npx expo lint         # lint
npx expo-doctor       # dependency/config diagnostics
```

Run all three before considering a change done.

## Feature overview

Full feature parity with the web app, across both citizen-facing and staff-facing sides:

**Citizen** (`src/app/(tabs)/`, plus modal-style routes):
- Home, report filing (`report.tsx` → `create-report.tsx`), case tracking (`track.tsx` → `case-detail.tsx`)
- Account / NID onboarding (`account.tsx`, `onboarding.tsx`), citizen sign-in (`citizen-auth.tsx`)
- Exposure-check (breach monitoring) tab (`exposure.tsx`)
- Witness statement portal (`witness-statement.tsx`), support directory (`support-directory.tsx`), AI assistant chat (`assistant-chat.tsx`)

**Staff** (`src/app/staff/`), gated by role (reviewer / officer / supervisor / administrator), signed in with email + password + TOTP:
- Reviewer: queue with search/severity/status/overdue filters and pagination, case detail with decision/severity, AI-prediction review, note/message threads, false-report flagging, draft generation, witness statements, evidence reveal with forensics (risk score, model checks, reverse-image-search guidance, error-level map), and a pending-appeals list with decide/overturn (`staff/home.tsx`, `staff/reviewer-case/[caseId].tsx`, `staff/appeal/[appealId].tsx`)
- Police pilot: claim/advance case status, consent-gated identity reveal, witness contact reveal, evidence reveal + forensics, and a graceful "pilot disabled" state when the partner workflow isn't configured (`staff/police-case/[caseId].tsx`)
- Admin: unit management and case routing to the pilot queue, staff account creation (one-time TOTP setup secret) and listing, support-directory CRUD, review response-time targets with a manual overdue-escalation sweep, audit log, and analytics (`staff/admin/*.tsx`)

The evidence "reveal" views never download or share the underlying image — they show it inline and discard it again on "hide", and every reveal is audited server-side, matching the web app's privacy model.

## Known limitations

- No automated test suite yet (the backend's `pytest` suite is the closest coverage for shared business rules).
- Native builds (iOS/Android) have been exercised only through Expo Go / Metro web during development; EAS builds have not been produced.
- `expo-secure-store` has no web implementation, so `src/storage/secureStorage.ts` falls back to `localStorage` on web — fine for local development, not meant for a public web deployment of this app.
