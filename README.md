# TripSplit student POC

A shared trip planner with multi-stop routes, fair expense splits, and minimum-payment settlement. Includes a beginner guide with eight AI prompts at `/guide.html`.

**Vercel deployment:** follow [DEPLOY_VERCEL.md](DEPLOY_VERCEL.md). This version supports Vercel Functions + hosted Neon Postgres. The local SQLite option still works.

Production website: **Not deployed yet. Add your verified URL.**

GitHub repository: **Add your repository URL.**

## Run locally

Requires Node.js 24.x. PowerShell:

```powershell
cd C:\work\COBOL\src\cbl\tripsplit-poc
node server.mjs
```

Open http://127.0.0.1:3000 and choose **Explore a ready-made demo**, or create a trip. Leave the terminal open. Ctrl+C stops it. Without DATABASE_URL, the server uses the existing `data/trips.sqlite`; this offline option does not require installing packages.

Install dependencies and run all default tests:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
```

Use `npm.cmd` in Windows PowerShell if execution policy blocks `npm.ps1`. Elsewhere, use `npm`.

For local Neon use, install dependencies, create a private `.env` from `.env.example`, replace its placeholder DATABASE_URL with your connection string, apply `schema.sql`, then run `node --env-file=.env server.mjs`. The regular start command does not automatically load `.env`.

## Architecture

- `public/`: HTML/CSS/JavaScript frontend and student guide.
- `app.mjs`: shared request handling, validation, roles, and application logic.
- `storage.mjs`: asynchronous storage interface; Neon HTTP driver in the cloud and SQLite locally.
- `api/index.mjs`: Vercel entry point, including parsed-body and rewritten-route handling.
- `server.mjs`: local HTTP listener. Not the Vercel entry point.
- `money.mjs`: deterministic integer money and settlement functions.
- `schema.sql`: create Postgres tables once in Neon SQL Editor.
- `vercel.json`: static output, API rewrites, headers, and function duration.

Vercel serves `public/`; `/api/*` requests go to the function. With DATABASE_URL set, data is stored in Neon, shared across instances and deployments. Missing DATABASE_URL on Vercel fails clearly instead of using temporary SQLite. Database errors return a safe 503 message without connection details. `/api/health` checks connectivity and reports the storage kind.

## Features

Create/invite/join; admin/member permissions; recorded join times and admin-set leaving times; shared refresh-based data; editable/reorderable routes; six per-leg modes; stop timestamps, notes, and calculated stay duration; equal/exact selected-person splits; fixed costs; participation overrides; balances; category/day charts; minimum-payment settlement; closing. Supports up to 10 members and 50 stops.

Extra conveniences: independent demos, conflict detection, browser access restoration, responsive layout, and educational guide. No maps, AI API, payment processing, or real-time sync.

## Money and participation

Amounts are integer minor units (paise/cents), never LLM calculations. Equal splits assign remainder cents to the first selected members in displayed order. Exact positive shares must total the bill; exclude someone to give a zero share. Payer participation in a split is optional.

Default participation: `joinedAt <= expenseTime < leftAt`. Active members have no leaving boundary. Only an admin may override it explicitly. Fixed bookings use service time and selected people; the fixed label does not bypass validation. Participation date corrections do not rewrite confirmed shares. Delete and re-enter an incorrect bill.

Paid minus consumed is net balance. Exact search finds the minimum payment count. Its zero-sum groups are converted to direct debtor-to-creditor transfers. Worst-case time is exponential, hence the 10-member cap. Transfers are suggestions; the app does not execute or record payments.

Dates are UTC internally. Input and expense labels use browser local time; the day chart groups by UTC date. INR/USD/EUR/GBP use two decimal places; no currency conversion.

## Shared changes and access

Invite someone using another browser/private window. Members Refresh for updates. Tabs in one profile share an identity.

Each write checks its previous revision atomically. A stale save returns HTTP 409 and preserves newer data. Trip creation and joining also create the access session atomically, preventing half-created joins. There is no automatic merging: record unsaved values before refreshing and re-enter them.

Browser storage holds a private bearer access key, not trip data. Keep the browser profile or privately save the key before switching. No passwords or account recovery. Local, Preview, and Production domains have separate browser identities. Local SQLite trips are not automatically copied to Neon.

## Validation

`npm.cmd test` runs 15 checks including subtests: precision, total conservation, participation, payer own share, circular cancellation, settlement, SQLite persistence/roles/conflicts, PostgreSQL atomic writes/concurrency, Neon driver serialization, Vercel parsed-body/routing, and safe database failures. SQL is tested with PGlite (real PostgreSQL in WASM). The Neon transport is intercepted in offline tests; no live Neon account is contacted.

`npm.cmd run build` checks syntax, required files, and function import without creating a database or requiring secrets.

`node browser-check.mjs` is an optional local Chrome smoke test against a running app. It checks demo, analysis, route insertion, participation defaults, expense submit, and mobile overflow. APP_URL overrides the target. The fresh headless browser disables Chromium sandboxing for this restricted Windows environment; do not repurpose it for untrusted websites.

For an optional live Neon test, apply schema.sql to a dedicated test database, set TEST_DATABASE_URL in a private `.env`, then run `npm.cmd run test:neon`. It creates/removes only its uniquely named test trip and skips if the variable is absent. Live Neon connectivity and actual Vercel deployment still need verification with your accounts.

## Demo and screenshots

Demo total: INR 12,600. Paid: Aman 9,000; Riya 2,400; Karan 1,200; Neha 0. Consumed: 4,100 / 4,100 / 4,100 / 300. Net: +4,900 / -1,700 / -2,900 / -300. Three direct payments to Aman settle it.

Replace screenshots with final deployment images before submission.

![Landing screen](screenshots/landing.png)
![Analysis and settlement](screenshots/settlement.png)

## Environment variables

| Variable | Use |
| --- | --- |
| DATABASE_URL | Required on Vercel: private Neon connection string. Selects Neon when set locally too. |
| TEST_DATABASE_URL | Optional dedicated Neon database for opt-in cloud tests. |
| DATA_DIR | Local SQLite only. Defaults to `data/` beside server code. |
| HOST | Local listener only. Default `127.0.0.1`. |
| PORT | Local listener only. Default `3000`. |

Upload `.env.example`, never a real `.env`. No credentials belong in `public/`. Ignore data, node_modules, environment files, and tooling caches. Never upload SQLite: it contains trip data and access keys.

## Submission and limitations

Submit the Production URL and GitHub URL. Keep Vercel and Neon active through evaluation. Complete the public create/demo/join checks in DEPLOY_VERCEL.md before claiming a live deployment.

This learning POC has bearer access, no expiring invitations, no recovery, and no payment tracking. Wider use needs stronger authentication, invitation controls, abuse limits, backups, and security review.

The PDF calls for solo work, event-window code, and declared boilerplate. This starter is AI-assisted. Confirm permitted use and disclose assistance/reused material as required. The student should understand and adapt her submission.
