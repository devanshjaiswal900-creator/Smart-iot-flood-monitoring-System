# Firebase setup guide (beginner friendly)

This guide takes you from nothing to a working cloud database. You do **not** need to know Firebase.
It takes about 15 minutes. The Firebase **Spark (free) plan** is enough; no credit card is needed.

> The Firebase website changes its layout from time to time, so a menu may sit slightly elsewhere.
> The names in **bold** are what to look for.

## What you will get
* Every reading, alert and notification is saved in **Firebase Firestore** (Google's cloud database).
* After you refresh the page (or open the app on another computer) the data is still there.
* The top bar shows **Cloud: Connected / Connecting / Offline / Error**.
* Without Firebase the app still works in **Local mode** (data stays in your browser).

---

## 1. Create a Firebase project
1. Open <https://console.firebase.google.com> and sign in with a Google account.
2. Click **Create a project** (or **Add project**).
3. Type a name, for example `flood-monitor`. Click **Continue**.
4. Google Analytics is not needed: switch it **off**, then click **Create project**. Wait, then click **Continue**.

## 2. Add a Web App to the project
1. On the project's home page click the **Web** icon, which looks like `</>` ("Add app").
2. App nickname: `flood-monitor-web`.
3. Leave **Firebase Hosting** unticked. Click **Register app**.
4. A block of code appears with `const firebaseConfig = { ... }`. **Keep this page open** (or click **Continue to console**; you can find it again in step 5).

## 3. Enable Firestore Database
1. Left menu: **Build > Firestore Database**, then **Create database**.
2. **Location**: choose the region closest to you (for India `asia-south1 (Mumbai)`). **You cannot change this later.**
3. Choose **Start in production mode** (this locks the database; step 7 adds the right rules). Click **Create** and wait.

## 4. Configure Authentication
The app signs in so that Firestore rules can tell "my app" from "a stranger".

Left menu: **Build > Authentication > Get started > Sign-in method**.

**Option A: Anonymous (easiest, for a private demo)**
1. Click **Anonymous**, switch **Enable** on, **Save**.
2. Keep `VITE_FIREBASE_AUTH_MODE=anonymous` in your `.env`.
3. Understand the risk: anyone who can open your running app gets access to your data. Fine on `localhost` for a demo; not for a public website.

**Option B: Email / Password (recommended)**
1. Click **Email/Password**, switch the first **Enable** on, **Save**.
2. Open the **Users** tab > **Add user**. Type your email and a password, **Add user**.
3. Copy the **User UID** shown in the table (you need it in step 7 for production rules).
4. Open **Settings** (tab next to Users) > **User actions** and **untick "Enable create (sign-up)"**, then **Save**. Now nobody can register new accounts; only the user you made can sign in.
5. In your `.env` set `VITE_FIREBASE_AUTH_MODE=password`. The app will show a sign-in page.

## 5. Copy the Firebase configuration values
1. Click the **gear icon** next to **Project Overview** > **Project settings**.
2. Stay on **General**, scroll to **Your apps**, pick your web app.
3. Under **SDK setup and configuration** choose **Config**. You will see:

| Value shown in Firebase | Put it in `.env` as |
|---|---|
| `apiKey` | `VITE_FIREBASE_API_KEY` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `VITE_FIREBASE_PROJECT_ID` |
| `storageBucket` | `VITE_FIREBASE_STORAGE_BUCKET` |
| `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` |
| `appId` | `VITE_FIREBASE_APP_ID` |

These values are **not secrets** (they only say which project to talk to). The protection comes from the Security Rules and sign-in. **Never** paste a "service account" or "private key" file into this project.

## 6. Create your `.env` file
1. In the project folder, copy `.env.example` to `.env`.
   * Windows PowerShell: `copy .env.example .env`
   * Or copy and rename in File Explorer (make sure the name is exactly `.env`).
2. Open `.env` in Notepad/VS Code and replace each placeholder with your values.
   * No quotes, no spaces around `=`.
   * Example: `VITE_FIREBASE_PROJECT_ID=flood-monitor-1a2b3`
3. Save. **Restart `npm run dev` whenever you change `.env`.**

## 7. Configure Firestore Security Rules
1. Firestore Database > **Rules** tab.
2. Delete everything in the editor, paste the full content of **`firestore.rules`** from this project, click **Publish**.

What the rules do:

| Rule | Meaning |
|---|---|
| Only signed-in users can read or write | strangers are blocked |
| Reading/alert/notification documents must have the right fields and ranges | broken data is rejected (e.g. water level 250 %) |
| Only `system_settings/app` and `connection_test` can be written | nothing else can be created there |
| Everything else is denied | closed by default |

**Development / demo (default in the file):** any signed-in user. With anonymous sign-in, that means any visitor of your app.

**Production (recommended):** use email/password auth and, in `firestore.rules`, switch to the second `allowed()` line:
```
function allowed() { return signedIn() && request.auth.uid == 'PASTE_YOUR_USER_UID_HERE'; }
```
(use the UID from step 4B), then publish again. Only your account can then touch the data.

**Never use** `allow read, write: if true;` or Firebase **Test mode** rules: the whole database is public and anyone can read or delete it.

## 8. Run the project
```
npm install
npm run dev
```
Open the address shown (normally http://localhost:5173). The top bar chip should go
`Cloud: Connecting` → `Cloud: Connected`. It says **Connected only after the Firebase server has really answered**.

## 9. Test that cloud storage works
1. Open **Flood Simulation** and click **Warning Condition**, then **Critical Flood Condition**.
2. In Firebase Console > Firestore Database > **Data** you should see the collections `alerts`, `notifications`, `sensor_readings` (readings appear a few seconds later) and `system_settings`.
3. Open **Cloud & Settings** in the app and press **Test connection**: it writes and reads a test document on the server and shows the time it took.
4. **Refresh the browser (F5).** Your alerts, notifications and readings are loaded back from Firestore.
5. Offline test: browser DevTools (F12) > **Network** > switch to **Offline**. The chip turns **Offline**, the app keeps working, and new items are marked `local`. Switch back to **No throttling**; they upload automatically, once.

## 10. Keep storage and cost small
* **Cloud & Settings > Save one reading every...** (5 / 10 / 30 / 60 s). Default 10 s ≈ 8,640 readings per day when the simulation runs all day. The free plan allows 20,000 writes/day. Changes of risk level are always saved immediately.
* **Automatic deletion:** every reading has an `expireAt` date. Create a TTL policy once: Firestore Database > **Time-to-live** (or **TTL**) tab > **Create policy**: collection group `sensor_readings`, timestamp field `expireAt`. Firestore then deletes old readings for free.
* The app only reads the **last 60 minutes** of readings at start-up. Older ones load on demand with **Load older readings from cloud** on the Historical Data page.

## 11. Troubleshooting

| What you see | What to do |
|---|---|
| Chip says **Local mode** | `.env` missing or still has placeholders. Fill it in and **restart** `npm run dev`. |
| **Permission denied** banner | Rules not published (step 7), or you are not signed in. Publish `firestore.rules`; check step 4. If you used the UID rule, check the UID. Press **Retry**. |
| **Sign-in method is disabled** | Step 4: enable Anonymous (or Email/Password) in Authentication > Sign-in method. |
| **Wrong email or password** | Use the user from Authentication > Users. |
| **Firestore database not found** | Step 3: create the database; check `VITE_FIREBASE_PROJECT_ID`. |
| **Invalid API key** | Re-copy `VITE_FIREBASE_API_KEY`; no quotes or spaces; restart the dev server. |
| Chip stuck on **Connecting** or **Offline** | Check internet. Ad-blockers, VPNs, school/office firewalls can block `firestore.googleapis.com`; disable them for localhost. |
| **Quota exceeded** | You hit the free daily limit. Raise the storage interval (Cloud & Settings). It resets daily. |
| Data from earlier (local) use is missing | Cloud mode starts empty. Cloud & Settings > **Upload local data** copies old browser data once. |
| Changes in `.env` ignored | Stop the server (Ctrl+C) and run `npm run dev` again. |
| Opened on a real website domain and sign-in fails | Authentication > Settings > **Authorized domains**: add your domain (`localhost` is already allowed). |

## Firestore data model

| Collection | One document per | Main fields |
|---|---|---|
| `sensor_readings` | stored reading | `t`, `waterLevelPct`, `waterLevelCm`, `rainfallMmH`, `flowMs`, `risk`, `riskLabel`, `simulation{status,detail}`, `simTimeSec`, `expireAt` |
| `alerts` | alert | `t`, `type`, `risk`, `severity`, `title`, `message`, `waterLevelPct`, `rainfallMmH`, `flowMs`, `acknowledged`, `resolvedAt` |
| `notifications` | in-app notification | `t`, `alertId`, `title`, `message`, `risk`, `severity`, `read` |
| `system_settings` | `app` (and `connection_test`) | `storageIntervalSec`, `retentionDays`, `stationId` |

Document ids are deterministic (for example `1764000000000-12`), so a retry after a network problem can never create a duplicate.

## Good to know
* Run the simulation in **one browser tab** at a time. Two tabs would both generate simulated readings.
* The sensors are still simulated in software; Firebase only stores their data.
* In-app notifications are not mobile push notifications (that is a later phase).
