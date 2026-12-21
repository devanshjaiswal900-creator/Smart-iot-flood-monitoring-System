# Smart IoT Flood Monitoring System

IoT-Based Real-Time Flood Detection & Early Warning System. All sensors and the ESP32 are simulated in JavaScript.

## Run on Windows
1. Install Node.js LTS from https://nodejs.org
2. Open PowerShell in this folder
3. `npm install`
4. `npm run dev` (opens http://localhost:5173)

Production build: `npm run build` then `npm run preview`.

## Structure
```
src/
  simulation/   virtual hardware (ultrasonic, rain, flow, river physics, ESP32 firmware logic)
  services/     telemetry service contract + alert storage  <- swap point for Firebase
  context/      MonitoringContext: state, alert engine wiring, operator actions
  lib/          constants (risk thresholds), formulas, alert rules, formatting
  components/   layout, charts, UI primitives
  pages/        Dashboard, LiveSensors, FloodSimulation, Analytics, AlertHistory, SystemArchitecture, About
```

## Ultrasonic formulas (src/lib/waterMetrics.js, src/simulation/ultrasonicSensor.js)
- distance (cm) = echo time (µs) × speed of sound (cm/µs) ÷ 2, speed of sound = 331.3 + 0.606 × T(°C) m/s
- water height (cm) = sensor mount height (550) − distance
- water level % = water height ÷ 500 × 100

## Flood detection (Phase 3) - src/lib/constants.js
Classification uses the water-level percentage only (rainfall and flow are shown as extra information):
- GREEN / Normal: below 50 %
- YELLOW / Warning: 50 % to 75 % inclusive
- RED / Critical: above 75 %

Alerts are raised only when the category changes (no repeats while it stays the same). Leaving and re-entering a
category within the cooldown (450 simulated seconds = 15 s at 1x) re-opens the previous alert instead of duplicating it.
Moving to a lower category records a RECOVERY entry. Monitoring frequency: GREEN every 4 s, YELLOW every 2 s, RED every 1 s.

## Simulation modes (Flood Simulation page)
- Quick scenarios: Normal (30 %, 5 mm/h), Warning (65 %, 40 mm/h), Critical (85 %, 100 mm/h) - applied and held immediately
- Manual readings: sliders for level (0-100 %), rainfall (mm/h), flow (m/s), then "Apply manual readings"
- Automatic flood event: calm -> rain -> heavy rain -> flood peak -> recovery, driven by the river physics
- Start / Pause / Resume / Reset, speed 1x-10x

## Analytics, history, alerts and notifications (Phase 4)
- **Readings**: every ESP32 sample becomes one compact record (time, level %, level cm, rain, flow, risk). Duplicates are ignored by id; the newest 5000 are kept.
- **Analytics** (`/analytics`): Last 5 / 15 / 30 / 60 minutes filters select readings by timestamp. Charts: water level (% and cm), rainfall, flow, risk distribution (time-weighted doughnut), trend (rising / falling / stable with rate) and rate of change.
- **Historical Data** (`/history`): sortable, filterable, paginated table with CSV export.
- **Alert History** (`/alerts`): the Phase 3 alert engine's alerts with search, GREEN/YELLOW/RED filter, sort and a confirmation dialog for clearing.
- **Notification centre**: bell in the header (unread badge) plus `/notifications`. Notifications are created from the same Phase 3 alerts. They are in-app only; mobile push is not implemented.
- **Persistence**: localStorage keys `floodmon.readings`, `.alerts`, `.notifications`, `.prefs` (versioned envelope `{v, savedAt, data}`). Writes are debounced (readings every 10 s, others ~0.3 s), skipped when nothing changed, and flushed when the page is hidden. Corrupt data is discarded with a notice; unavailable or full storage never crashes the app.
- **Architecture**: `src/store/monitoringStore.js` owns all state and wiring (service -> readings -> alert engine -> notifications -> storage). React reads it through `useSyncExternalStore`.

## Firebase cloud storage (Phase 5)
Firebase is **optional**. Without `.env` values the app runs in local mode exactly as in Phase 4.
With them, Firestore becomes the primary store for readings, alerts, notifications and settings.
Step-by-step instructions: **FIREBASE_SETUP.md**. Security rules: **firestore.rules**.

- `src/firebase/config.js` reads `VITE_FIREBASE_*` variables (see `.env.example`)
- `src/firebase/cloudSync.js` is the only code that talks to Firestore (SDK injected, so it is testable)
- `src/firebase/bootstrap.js` handles SDK loading, sign-in and the sync lifecycle
- `src/store/monitoringStore.js` keeps the Phase 3 alert logic; it only queues changes for CloudSync
- The header chip shows Connected / Connecting / Offline / Error (Connected only after the server answered)
- Writes are throttled (storage interval), batched and idempotent; reads are limited to the last 60 minutes plus on-demand pages

## Tests
`npm test` runs tests/phase3.test.js, phase4.test.js and phase5.test.js with vitest (72 tests): the 7 required level tests plus alert, cooldown, monitoring, automatic-event, persistence, corruption, quota, notification, filter, trend and cloud-sync checks.
The Phase 3 tests use a seeded random generator, so results are identical on every run.

### What the tests prove, and what they do not
| Check | How it was done | Real Firebase? |
|---|---|---|
| Alert, risk, cooldown and persistence logic | vitest + a real headless browser run of the production build | n/a |
| Sync, offline queue, reconnect, permission-denied recovery, rules-style validation | vitest against an in-memory Firestore stand-in (tests/helpers/fakeFirebase.js) | **No (simulated)** |
| App behaviour when Firebase cannot be reached | Production build with a fake project id in a real browser: the real Firebase SDK loads, shows OFFLINE, the dashboard keeps running | **No (unreachable on purpose)** |
| `firestore.rules` | Read and compared with the document shapes the app writes. NOT run in the Firebase emulator. | **No** |
| Writing to and reading from your real Firestore | **Not tested.** Follow FIREBASE_SETUP.md, then press "Test connection" on the Cloud & Settings page: it writes a document and reads it back from the server. | You must run this |

## Adding Firebase later
Create a class with the same contract as `SimulatedTelemetryService` (`on('packets'|'serial'|'state'|'reset')`, `start`, `stop`, `getHistory`, control methods), then return it from `src/services/index.js`. Replace the three functions in `services/alertStore.js` with Firestore calls. No page changes needed.
