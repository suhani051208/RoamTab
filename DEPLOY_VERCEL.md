# Deploy TripSplit on Vercel + Neon

This version includes a Vercel function and a Neon Postgres storage adapter. You do not need to rewrite the app. You need your own GitHub, Vercel, and Neon accounts. Review their current plan limits before creating resources. No deployment or cloud database has been created by this project.

## 1. Put the updated files on GitHub

Upload the contents of `tripsplit-poc`, keeping folders intact. At the repository root, you should see:

```text
api/index.mjs
public/                    # index.html, app.js, style.css, guide.html
scripts/check-build.mjs
screenshots/
app.mjs
storage.mjs
money.mjs
server.mjs
schema.sql
vercel.json
package.json
package-lock.json
.env.example
.gitignore
README.md
DEPLOY_VERCEL.md
test.mjs
deployment.test.mjs
neon.test.mjs
browser-check.mjs
```

Do not upload `data/`, `node_modules/`, `.npm-cache/`, `.vercel/`, a real `.env`, or access keys. The `.env.example` contains dummy values and should be uploaded. A GitHub web upload does not protect you from manually choosing a secret file: select files carefully.

If the whole project is inside a `tripsplit-poc` subfolder on GitHub, that is fine: select that subfolder as Vercel's Root Directory in step 3.

## 2. Create a Neon database and its tables

1. Sign in at https://console.neon.tech and create a project for TripSplit.
2. Choose a region near your Vercel function region when practical.
3. Open **SQL Editor**, selecting the database/branch you will use for this app.
4. Open the supplied `schema.sql` file, copy all its SQL, and run it in the editor.
5. It creates `trips` and `sessions`. Running this SQL again is safe; it does not delete existing trips.
6. Open **Connect**, select the same database/branch, and copy its Postgres connection string. The pooled string is suitable. Keep all connection options Neon supplies, including SSL settings.

Example shape only:

```text
postgresql://USER:PASSWORD@ep-YOUR-PROJECT-pooler.REGION.aws.neon.tech/neondb?sslmode=require
```

Treat the actual string like a password. Do not send it in chat, include it in screenshots, or commit it to GitHub.

You may instead provision Neon through Vercel Marketplace. Still run `schema.sql` on the connected database and ensure the app receives a variable named exactly `DATABASE_URL`.

## 3. Import into Vercel

1. Sign in at https://vercel.com using your GitHub account.
2. Choose **Add New > Project**, then import your repository.
3. Choose the Root Directory containing `package.json`, `vercel.json`, and the `api` folder.
4. Framework Preset: **Other**.
5. Node.js Version: **24.x**. The package also pins the major version.
6. Leave configuration overrides off so `vercel.json` supplies the build settings. If you must enter them manually, use:

| Setting | Value |
| --- | --- |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `public` |

There is no `node server.mjs` start command on Vercel. Vercel invokes `api/index.mjs` for requests; the local server file is for your computer only. The build validates source files and does not require a running database.

## 4. Add the database environment variable

Before clicking Deploy, add:

| Name | Value | Environment |
| --- | --- | --- |
| `DATABASE_URL` | The real Neon connection string | Production |

The variable must be server-side. Do not prefix it with `NEXT_PUBLIC_` or put it in `public/app.js`. You do not need `DATA_DIR`, `HOST`, or a custom `PORT` on Vercel.

If using Preview deployments, connect them to a separate Neon test database/branch, run `schema.sql` there, and set a Preview-scoped `DATABASE_URL`. Keeping preview tests separate avoids changing your evaluation data.

If the project was already deployed before adding/changing this setting, redeploy so a new deployment receives it.

## 5. Deploy and verify connectivity

Click **Deploy**. After it finishes, open the Production URL, for example `https://YOUR-PROJECT.vercel.app`.

Then open:

```text
https://YOUR-PROJECT.vercel.app/api/health
```

Expected response:

```json
{"ok":true,"database":"postgres"}
```

This endpoint checks database connectivity and the trips table. It never returns the connection string. Do not submit until the full create/demo/join flow works too: the health check alone does not prove all tables and permissions are correct.

## 6. Test the deployed app

1. Open the app in a normal browser and click **Explore a ready-made demo**.
2. Confirm the total is INR 12,600, Neha's share is INR 300, and three direct payments settle the trip.
3. Copy the invite and open it in an independent/private browser window. Join with another name.
4. Add a route stop or expense in one browser. Refresh the other and verify the shared change.
5. Test exact amounts, late joining, leaving times, and admin-only closing.
6. Redeploy the same GitHub code, then reopen the same production domain. Your saved trip should remain because it is in Neon. Browser access keys are tied to the domain; switching from a Preview URL to Production does not copy your browser identity.
7. Test on a phone or narrow browser window.
8. Open the Production URL in a private window and confirm evaluators can access the app without your Vercel account. If deployment protection blocks it, adjust protection for this evaluation deployment according to your account settings.

Local SQLite trips are not automatically migrated. Start a new trip or click the demo on the deployed app. Do not upload the SQLite database to Vercel.

## 7. Finish the submission

Add your actual Production URL and GitHub URL at the top of `README.md`. Replace or update screenshots with images from the final deployed app. Submit those two URLs through the organizers' form, with the optional two-minute video. Keep Vercel and Neon active through the confirmed evaluation end date.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Homepage 404 | Correct Root Directory; `public/index.html` uploaded; Other preset; output `public`. |
| `/api/health` 404 or HTML | `api/index.mjs`, `app.mjs`, `storage.mjs`, and `vercel.json` uploaded; rewrite/build settings not overridden. |
| Health returns 503 | Production `DATABASE_URL` set; redeployed after setting it; correct Neon database/branch; `schema.sql` applied; database reachable. |
| Demo fails but health works | Both tables must exist. Run all of `schema.sql`, including `sessions`. Check database write permissions. |
| Neon connection errors | Use a Neon connection string, preserve SSL options, and confirm the database is active. This adapter uses the Neon HTTP driver and is not a generic arbitrary-Postgres adapter. |
| Import/module errors | All source files and package-lock uploaded; Node 24.x; install dependencies with `npm ci`. Inspect deployment logs without sharing credentials. |
| Stale trip error | Someone else saved first. Record your unsaved values, Refresh, and re-enter the change. |
| Old trip missing | Local SQLite and hosted Neon are separate. Also check the database/branch and browser domain. |

## Optional local cloud test

For normal offline use, `node server.mjs` still uses SQLite when `DATABASE_URL` is absent. It preserves the original `data/trips.sqlite`.

To run locally against Neon instead, create a private `.env` containing your real `DATABASE_URL`, then:

```powershell
npm.cmd ci
node --env-file=.env server.mjs
```

For an optional real database storage smoke test, use a **dedicated test database** with `schema.sql` applied. Add its connection string as `TEST_DATABASE_URL` in your private `.env`, then run:

```powershell
npm.cmd run test:neon
```

This creates a uniquely named test trip and removes that trip afterward. It skips when `TEST_DATABASE_URL` is absent. It is separate from the default test suite, which runs locally without cloud credentials.

## Official references

- https://vercel.com/docs/functions/runtimes/node-js
- https://vercel.com/docs/functions/runtimes#file-system-support
- https://vercel.com/docs/marketplace-storage
- https://vercel.com/docs/environment-variables
- https://neon.com/docs/serverless/serverless-driver
