# ObhijogHub Mobile

Expo/React Native mobile app for ObhijogHub — a Bangla-first prototype for confidential cyberbullying reports in Bangladesh. This is a student prototype, not an emergency or police service.

The app and its backend both live in this repository. The backend is separate from the [ObhijogHub web project](https://github.com/Mdsadmansakib/ObhijogHub): it has its own database, keys and port, so either project can change without breaking the other.

| Part | Folder | Address on this computer |
|---|---|---|
| App (Expo, React Native) | `src/` | `http://localhost:8081` |
| API (FastAPI) | `backend/` | `http://localhost:8010` |
| Database (PostgreSQL 16 in Docker) | `backend/docker-compose.yml` | `localhost:5433` |

## Setup

You need Node.js, Python 3.11 or newer, and Docker Desktop (running).

### 1. Start the backend

```
cd backend
python scripts/create_env.py
docker compose up -d --build
docker compose exec api python scripts/seed_demo_data.py
docker compose exec api python scripts/seed_demo_legal_rules.py
```

- `create_env.py` writes `backend/.env` with new random keys. Keep a private copy somewhere else: without those keys, stored evidence and identities cannot be read, not even from a backup. Git ignores the file.
- The API creates and updates its own tables when it starts.
- The two seed scripts add abuse types, safety rules, helplines and sample law references. They add no personal data. A qualified lawyer must check the law references before real use.

Check that it runs: `http://localhost:8010/api/v1/health`. All endpoints are listed at `http://localhost:8010/docs`.

### 2. Create the first administrator

Choose a password of at least 16 characters. In PowerShell, from `backend/`:

```
$env:BOOTSTRAP_ADMIN_PASSWORD = "your-long-password"
docker compose exec -e BOOTSTRAP_ADMIN_PASSWORD api python scripts/bootstrap_admin.py --email you@example.com
Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD
```

It prints a setup secret once. Add it to an authenticator app as a time-based code. Sign in from **Account → Staff sign-in**, then add units and other staff in the app.

### 3. Start the app

From the repository's main folder:

```
npm install
npx expo start
```

Press `w` for web or `a` for Android, or scan the QR code.

### Using a phone

A phone cannot reach `localhost` on your computer. Give the app your computer's Wi-Fi address (`ipconfig` shows it), with both devices on the same network:

```
$env:EXPO_PUBLIC_API_URL = "http://192.168.0.29:8010"
npx expo start
```

If the phone cannot connect, allow port 8010 through Windows Firewall on private networks. APK builds use the address in `eas.json`, now the online API on Render.

The address is read from `EXPO_PUBLIC_API_URL`, then `expo.extra.apiUrl` in `app.json`, then `http://localhost:8010` (`src/config.ts`).

Android release builds block plain `http://` by default. `app.config.js` allows it only when `EXPO_PUBLIC_API_URL` starts with `http://`; use an `https://` backend for anything beyond LAN testing.

### Native builds

This project uses Continuous Native Generation (CNG) — there are no `ios/`/`android/` folders to open in Xcode/Android Studio directly. For a build with native modules (anything beyond what Expo Go bundles), run `npx expo run:ios` / `npx expo run:android` locally, or use EAS (`npx eas-cli@latest build`). See `AGENTS.md` for the project's Expo/EAS conventions.

## Moving to a cloud database

1. Create a PostgreSQL database with any provider and copy its connection URL.
2. Put it in `backend/.env`: `DATABASE_URL=postgresql://user:password@host/database?sslmode=require`
3. Restart with `docker compose up -d`. The API creates the tables in the new database.

Existing data is not copied; use `pg_dump` and `pg_restore` for that, and keep the same keys in `.env`. Evidence files are stored on the API's disk (the `storage` Docker volume), not in the database, so move them separately.

## Free demo on Render and Neon

`render.yaml` runs the API on [Render](https://render.com)'s free plan. The database is a free [Neon](https://neon.com) project, which does not expire. Use made-up data only:

- Uploaded files are deleted whenever the service sleeps (after 15 minutes without use), restarts or is redeployed. Case text and accounts stay in the database.
- The first request after a sleep takes about a minute. Other requests take a few seconds.
- Phone codes are shown in the app, files are not scanned for viruses, and there are no backups of our own.

1. In Neon, create a project in AWS Asia Pacific (Singapore). Under **Connect**, turn **Connection pooling** off and copy the connection string. Keep it secret.
2. Create the tables, starting data and administrator from this computer. In PowerShell, from `backend/`:

```
$env:DATABASE_URL = 'paste-the-neon-address-here'
$env:BOOTSTRAP_ADMIN_PASSWORD = 'your-long-password'
docker compose build api
docker compose run --rm --no-deps -e DATABASE_URL api alembic upgrade head
docker compose run --rm --no-deps -e DATABASE_URL api python scripts/seed_demo_data.py
docker compose run --rm --no-deps -e DATABASE_URL -e BOOTSTRAP_ADMIN_PASSWORD api python scripts/bootstrap_admin.py --email you@example.com
Remove-Item Env:DATABASE_URL, Env:BOOTSTRAP_ADMIN_PASSWORD
```

   The sample law references are left out on purpose: that script only runs on a local database, because a lawyer has not checked them. An administrator can add checked ones in the app.

3. Push the project to GitHub. In Render choose **New → Blueprint** and select the repository. Enter the Neon address as `DATABASE_URL`, and copy the five keys from `backend/.env`. They must be the same keys, or the administrator cannot sign in.
4. When the service is live, open `https://YOUR-SERVICE.onrender.com/api/v1/health`.
5. Put the `https://….onrender.com` address in `eas.json` as `EXPO_PUBLIC_API_URL`, then build the APK.

The internet connection check needs `CLIENT_IP_HEADER=CF-Connecting-IP` there (already in `render.yaml`), because Render's proxy otherwise hides each person's address from the API.

## Putting the API online

You need a server with Docker and a domain name that points to it. In `backend/.env` set:

```
APP_ENV=production
DOMAIN=api.example.com
API_BIND=127.0.0.1
FORWARDED_ALLOW_IPS=172.16.0.0/12
DEV_OTP_ENABLED=false
```

Then start the API with HTTPS and the virus scanner:

```
docker compose --profile https --profile scan up -d --build
```

- Caddy gets and renews the certificate, redirects `http://` to `https://`, and accepts only TLS 1.2 and 1.3.
- `FORWARDED_ALLOW_IPS` lets the API see each person's own address, which the internet connection check needs. Never use `*`: anyone could then fake their address.
- With `APP_ENV=production`, uploads are refused until the scanner is set (`CLAMAV_HOST=clamav`) and a timestamp service is set (`TIMESTAMP_URL`).
- Build the app with the new address: change `EXPO_PUBLIC_API_URL` in `eas.json` to `https://api.example.com`.

## Optional services

Everything works without these. An administrator can see which ones are ready in **Staff dashboard → Modules and services**. Settings go in `backend/.env`; run `docker compose up -d` afterwards.

| Service | What it adds | How to turn it on |
|---|---|---|
| Trusted timestamps | Independent proof of when a file was sealed (RFC 3161). Only a hash is sent | On by default through DigiCert: `TIMESTAMP_URL` |
| Virus scanner | Checks every upload. Needs about 1.5 GB of memory | `CLAMAV_HOST=clamav`, then `docker compose --profile scan up -d` |
| SMS | Phone codes and case updates | `SMS_URL`, `SMS_BODY`, `SMS_HEADERS` from your SMS company |
| Email | Email codes and case updates | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` |
| Image and voice models | Extra signs of nudity, face swaps, AI-made pictures and cloned voices | See below |
| Connect your Page | Finds abusive comments on a person's own Facebook Page and hides them on request | A Meta app that passed App Review: `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `PUBLIC_API_URL`. Then turn the module on in the app |
| Help assistant | Free-text answers. Without it the app gives written answers | `CHAT_GROQ_API_KEY` or `CHAT_GEMINI_API_KEY`, with the model name |

Case updates by SMS or email never say what the case is about. They only say that something is new.

### Image and voice models

The download is about 1.5 GB, once. The models then run on your own server and send nothing out. From `backend/`:

```
python -m pip install huggingface_hub
python ml-service/scripts/download_forensic_models.py
```

Set `ML_SERVICE_URL=http://ml:8020` in `.env`, then run `docker compose --profile ai up -d --build`. The first build also downloads PyTorch.

The results are only signs for a person to consider, never proof.

### National ID

The requirements say no National ID is collected, so this is off. `NATIONAL_ID_ENABLED=true` brings back the optional check that the web project has.

## Backups

The `backup` service copies the database and the encrypted evidence files to `backend/backups/` every day and keeps 14 days. Once a month it restores the newest copy into a temporary database and writes the result to `restore-test-….txt` there. Copy that folder to another computer or a private cloud folder as well: a copy on the same disk is lost with it.

Make a backup now, and test it:

```
docker compose run --rm -T backup sh /deploy/backup.sh once
docker compose run --rm -T backup sh /deploy/restore-test.sh
```

To restore on a new computer, copy this project, your old `.env` and the `backups` folder there. Start only the database, restore, then start the rest:

```
docker compose up -d db
docker compose run --rm -T -v obhijoghub-mobile_storage:/restore backup sh /deploy/restore.sh 2026-12-24_152558
docker compose up -d
```

It refuses to write over a database or folder that already has data.

## Backend

People stay signed in for 30 days and staff for 12 hours, also after closing the app. Change this with `CITIZEN_SESSION_DAYS` and `STAFF_SESSION_HOURS`.

Endpoints under `/api/v1` keep the same paths as the web project's API. One is stricter: closing a police case also needs a `reason_code` from `/police/closure-reasons`.

Added for the mobile app:

| Area | What it does |
|---|---|
| Reporting | Report without an account; type, platform, links and district; a daily limit per device; safe retry after a lost connection |
| Evidence | Files up to 25 MB (MP4 video up to 100 MB) sent in parts that continue after a lost connection, independent timestamps, virus scan, private evidence vault |
| Reporter | Updates by SMS or email, reports by a guardian or school, next steps with a safety plan, platform reporting steps, account recovery, rights, message check, witness invitations without an account, optional training consent |
| Reviewer | Questions to the reporter, internal flags, related cases, merging duplicates |
| Police | Case details for the assigned officer, messages, reassignment, GD or case number, closing reasons, closed cases (`/police/queue?closed=true`), escalation of unclaimed cases. A case can be closed before the last step only with a "no action" reason, which flags it for reviewers |
| PDF downloads | `POST /cases/access-card`, `/cases/draft/pdf`, `/cases/progress-pdf`, `/vault/access-card`; the same draft and progress PDFs for staff under `/review/cases/{id}`; evidence pack, progress and a Bangla GD application (`gd-application`) for the assigned officer under `/police/cases/{id}`. Staff downloads are written to the audit log |
| Administrator | Module switches, staff changes and access reset, abuse types, severity and law rules, legal hold, archiving, audit log check, statistics |
| Volunteer | Sends a supportive message by case ID and sees nothing about the case |

Settings are explained in `backend/.env.example`. For example, `REQUIRE_CITIZEN_LOGIN` and `REQUIRE_IDENTITY_VERIFICATION` control whether people need an account or a National ID to report.

Everyday commands, from `backend/`:

```
docker compose logs -f api      # watch the API
docker compose up -d --build    # apply code changes
docker compose stop             # stop; data is kept
```

`docker compose down -v` deletes the database and all evidence.

## Checks

```
npm run typecheck
npm run lint
npm test              # texts in both languages, contrast, uploads, notifications, error messages
npx expo-doctor       # dependency/config diagnostics
```

Backend tests, from `backend/` (they use a temporary database, not yours):

```
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"
.venv/Scripts/python -m pytest
```

Run these before considering a change done. GitHub runs them on every push and pull request (`.github/workflows/verify.yml`), with a fresh PostgreSQL database for the migrations.

Speed, measured on a development computer with Docker: 95% of new reports were saved within 0.10 seconds one at a time, and within 0.52 seconds with 10 people reporting at once. The target is 0.5 seconds.

## Feature overview

**Citizen** (`src/app/(tabs)/`, plus modal-style routes):
- Home, report filing (`report.tsx` → `create-report.tsx`), case tracking (`track.tsx` → `case-detail.tsx`)
- Account / NID onboarding (`account.tsx`, `onboarding.tsx`), citizen sign-in (`citizen-auth.tsx`)
- Exposure tab (`exposure.tsx`): email breach check and monitoring, password leak check, and internet connection (IP) check
- Private evidence vault (`vault.tsx`): keeps sealed files without a report, and adds chosen ones to a report later
- In-app camera: keeps the time, phone model and, only if the person agrees, the location with the picture
- Safety mode (`safety.tsx`): app lock with fingerprint or face, hidden screen in the app switcher, and deleting temporary files. Quick exit and the 999 and 109 buttons are on every screen
- Phone notifications (`src/notifications/`), switched on per case under **Track → Notifications**, or on the staff home screen. The text never mentions a case or abuse. The phone asks the server itself, using a code that can only answer "is anything new?", so no push company is involved. **Safety mode** turns them all off
- Connect your Page (`connect-page.tsx`), off until an administrator turns it on
- Screenshot tool (`capture.tsx`): reads Bangla and English text, suggests abuse types, blurs names and faces, and packs the approved messages into one PNG
- Android only: share a picture, link or text from another app to ObhijogHub (`+native-intent.ts`)
- Witness statement portal (`witness-statement.tsx`), support directory (`support-directory.tsx`), help and rights (`help-guides.tsx`), message check for received and unsent messages (`text-check.tsx`), public statistics (`statistics.tsx`), AI assistant chat (`assistant-chat.tsx`)

**Staff** (`src/app/staff/`), gated by role (reviewer / officer / supervisor / volunteer / administrator), signed in with email + password + TOTP:
- Reviewer: queue with search/severity/status/overdue filters and pagination, case detail with decision/severity, AI-prediction review, note/message threads, false-report flagging, complaint drafts with their approval state, witness statements, evidence reveal with forensics (risk score, model checks, reverse-image-search guidance, error-level map), and a pending-appeals list with decide/overturn (`staff/home.tsx`, `staff/reviewer-case/[caseId].tsx`, `staff/appeal/[appealId].tsx`)
- Police pilot: claim/advance/close cases, case timeline, evidence-pack and progress PDFs, closed-case list, consent-gated identity reveal, witness contact reveal, evidence reveal + forensics, and a graceful "pilot disabled" state when the partner workflow isn't configured (`staff/police-case/[caseId].tsx`)
- Admin: optional modules and service status, unit management and case routing to the pilot queue, staff account creation (one-time TOTP setup secret) and listing, support-directory CRUD, review response-time targets with a manual overdue-escalation sweep, audit log, and analytics (`staff/admin/*.tsx`)

The evidence "reveal" views never download or share the underlying image — they show it inline and discard it again on "hide", and every reveal is audited server-side, matching the web app's privacy model.

### Outside services used by the checks

- Password check: the phone sends the first 5 characters of the password's SHA-1 hash to Have I Been Pwned. The password and the full hash stay on the phone.
- Internet connection check: the API sends the person's public IP address to Shodan InternetDB, only after they tap the button.
- Screenshot tool: sends nothing. Its files come from `backend/app/static/capture/` (see the README there) and the work happens on the phone, so the picture reaches the server only when the person uploads it.

## Known limitations

- Phone notifications arrive within a minute while the app is open. When it is closed, Android checks about every 15 minutes at best, later when saving battery, and not at all after "Force stop" until the app is opened again. Instant delivery would need a push service such as Firebase.
- Receiving shares needs an installed build; it does not work in Expo Go. It is not set up for iOS, which first needs a bundle identifier and an Apple developer account.
- The face finder misses small faces such as profile pictures, and text reading makes mistakes. People must check the result before approving it.
- Phone and email codes are shown in the app during development. Real messages need an SMS or email company.
- The text model suggests abuse types and can raise severity, but never lowers it. A person makes every decision. On examples it had not seen, its score (macro F1) was 0.735 for Bangla, below the 0.80 target, and 0.703 for Bangla written in English letters, above the 0.70 target. It found 88% of threats; the target was 85%.
- The facts kept by the in-app camera come from the phone, so they support a picture but do not prove it is real.
- The law references are samples until a qualified lawyer checks them, and the safety advice needs a counsellor's review.
- The daily report limit uses a random ID stored by the app, so clearing the app's data resets it.
- Cases escalated to the district head are shown to administrators; there is no separate district account.
- "Police" features are a pilot inside this system. Nothing is sent to real police or platforms.
- `expo-secure-store` has no web implementation, so `src/storage/secureStorage.ts` uses `localStorage` on web. That is fine for local development, not for a public website.
- PDFs are saved through `modules/save-file`, a small Android module that opens the system "Save to" screen. It needs a new app build; Expo Go and iPhones use the share sheet instead.
