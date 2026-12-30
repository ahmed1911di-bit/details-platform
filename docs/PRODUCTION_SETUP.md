# Production setup

Nothing here has been done on a production host. The clean install, the production mode checks and the backup rehearsal were run on a test machine.

## 1. What the host needs

| Need                          | Detail                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Node.js 22+                   | One long-running process. Rendering is single-threaded, so a faster core helps more than extra cores                                       |
| Memory                        | 1 GB minimum. The process reached 385 MB with 100 very active students and 626 MB with 200                                                 |
| PostgreSQL **16 or 17**       | The full test suite passed on 16.16 and 17.12. Older versions were not tested                                                               |
| `ffmpeg`                      | Only when `VIDEO_PROVIDER=local`                                                                                                           |
| `qpdf`                        | Opens PDFs that are locked against editing. Without it those uploads are refused with a clear message                                       |
| Persistent disk               | Only when `VIDEO_PROVIDER=local` or `STORAGE_PROVIDER=local`                                                                               |
| Java service                  | A second, small container. See section 8                                                                                                   |
| A scheduler                   | Calls `/api/cron` every 10 minutes                                                                                                         |

**Choosing a host**

- **One server with Docker** (`docker-compose.yml`): site, database, HTTPS, scheduler and daily database dump together. Simplest.
- **Railway or any container host**: use the `Dockerfile`, add PostgreSQL, a volume on `/data` and a scheduler.
- **Vercel plus managed PostgreSQL**: needs `VIDEO_PROVIDER=bunny` and `STORAGE_PROVIDER=s3`, because there is no permanent disk. No `ffmpeg` or `qpdf` there. Run migrations from your machine or CI.

The Dockerfile itself was not built during the audit (no Docker daemon). Its steps were run by hand: `npm ci`, build, `npm prune --omit=dev`, migrate, setup, start.

## 2. Environment variables

`.env.example` lists every variable the code reads. Never commit `.env`.

**Always required**

| Variable         | Notes                                                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_ENV`        | `production` on the real site. It refuses test providers, turns on HSTS, lets search engines in, hides `/states`                                             |
| `SITE_URL`       | Public address with `https://`, no slash at the end. Used in emails, SMS, payment return addresses and the origin check                                      |
| `DATABASE_URL`   | Add `?sslmode=require` when the provider asks for it                                                                                                        |
| `SESSION_SECRET` | 32 characters or more. `openssl rand -base64 48`. Changing it cancels every signed address and pending code. Sessions stay                                   |
| `CRON_SECRET`    | Another random value                                                                                                                                        |
| `TRUST_PROXY`    | `1` when the proxy sets `X-Real-IP` (Railway, Vercel, the included Caddy). `cloudflare` when Cloudflare is in front. `0` when there is no proxy. **A wrong value weakens the rate limits** |

**First run:** `ADMIN_PHONE`, `ADMIN_EMAIL`, `ADMIN_NAME`, `DEFAULT_PRICE` (riyals). Read by `db:setup` only.

**Providers:** `PAYMENT_PROVIDER`, `STREAM_API_KEY`, `STREAM_API_SECRET`, `STREAM_WEBHOOK_SECRET`, `STREAM_API_URL` (optional), `MOYASAR_SECRET_KEY`, `MOYASAR_WEBHOOK_SECRET`, `SMS_PROVIDER`, `TAQNYAT_TOKEN`, `TAQNYAT_SENDER`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `VIDEO_PROVIDER`, `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_CDN_HOST`, `BUNNY_TOKEN_KEY`, `STORAGE_PROVIDER`, `STORAGE_DIR`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Explained in [INTEGRATIONS_CHECKLIST.md](INTEGRATIONS_CHECKLIST.md).

**Optional:** `DATABASE_POOL` (connections per instance, default 10), `TREE_CACHE_SECONDS` (default 5), `ASK_WHATSAPP`, `JAVA_URL`.

**Docker compose only:** `DB_PASSWORD`, `DOMAIN`.

With `APP_ENV=production` and a test provider left in place, the site refuses to work with it instead of pretending: login and checkout return 500 and the log names the variable. This was tested. **Open `/login` and one checkout right after every first deploy.**

## 3. Database

```bash
npm run db:migrate    # applies what is missing, in order
npm run db:setup      # courses, bank, admin account. Safe to run on every deploy
```

- Never run `db:demo`, `test:load` or `test:e2e` on production. The first two refuse. **The third does not know**, so keep production's `DATABASE_URL` away from it.
- The app does not need superuser rights. It needs to own its schema.
- Behind PgBouncer: prepared statements are already off (`src/db/index.ts`).
- A failed migration rolls back completely, because all pending files run in one transaction.
- Migration `0027_lookup_indexes` adds nine indexes and changes no data. On a large table `CREATE INDEX` blocks writes while it runs. At this size it takes well under a second.

## 4. Domain, DNS, HTTPS

1. Point the domain at the host: `A`/`AAAA` for a server, `CNAME` for a platform. Choose `www` or the bare domain and redirect the other one.
2. HTTPS: automatic with Caddy, Railway and Vercel.
3. Set `SITE_URL` to the final address, then restart.
4. HSTS turns on by itself in production **for two years and all subdomains**. Make sure every subdomain has HTTPS first, or edit `src/proxy.ts`.
5. Email: add the SPF, DKIM and DMARC records Resend gives you.
6. Update the webhook address at the payment gateway and the allowed origins at Bunny and S3.

## 5. Deploy

**Docker on one server**

```bash
cp .env.example .env     # APP_ENV=production, SITE_URL, DOMAIN, DB_PASSWORD, provider keys
docker compose up -d --build
docker compose logs -f app
```

**Container platform:** build the `Dockerfile`, mount a volume on `/data`, set the variables, set the health check to `/api/health`. The container migrates, runs setup and starts.

**By hand:** `npm ci && npm run build && npm run db:migrate && npm run db:setup && npm start`

**Current trial site.** It runs on Railway from the `main` branch of the owner's private repository. A push to `main` deploys to it. Create your own project for production.

**Rollback.** Redeploy the previous image or commit. Migrations only go forward. The one added in this audit is compatible with the previous code.

**Several instances.** Move files to S3 and video to Bunny first. Rate limits and sessions are already in the database. The course tree cache is per instance, so an edit can take 5 seconds to show on the others.

## 6. Scheduled job

`GET /api/cron` with `Authorization: Bearer <CRON_SECRET>`, every 10 minutes. Details and the first-run warning are in [the checklist, section 8](INTEGRATIONS_CHECKLIST.md). `npm run cron` runs the same work from a shell.

## 7. Backups and restore

**Nothing is backed up today.** Do this before the first real student.

| What            | How                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------- |
| Database        | Daily, kept 30 days, stored **outside** the server. Point-in-time recovery if the host offers it    |
| Uploaded files  | The `/data` volume, or versioning on the S3 bucket                                                  |
| Video originals | Keep the originals yourself. Local conversion deletes the uploaded file after success                |
| Secrets         | A password manager. A database backup without `SESSION_SECRET` is still usable                      |

`docker-compose.yml` writes a daily dump to `./backups` and keeps 30 days. It does not copy it elsewhere, and it does not include `/data`.

```bash
pg_dump -Fc "$DATABASE_URL" > details.dump           # use the same major version as the server
createdb details_restore
pg_restore --no-owner -d postgres://…/details_restore details.dump
DATABASE_URL=postgres://…/details_restore npm start  # then open a course and an invoice
```

This was rehearsed on test data with PostgreSQL 16: every table count matched, triggers and indexes came back, and the site ran from the copy. **Repeat it once with your real backup.**

## 8. Java service

- Source: branch `exams` of the same repository, folder `srv/`, with its own `Dockerfile` (Java 21). It listens on `PORT` (8080 by default) and answers `POST /api/java`. The same container also serves a separate public practice site from `site/`.
- Set `JAVA_URL=http://<host>:<port>/api/java`.
- **It runs code written by students.** It uses an allow list, a separate process, and time and memory limits. Still, keep it in its own container with no secrets, no database access and no outgoing network. Prefer private networking.
- If it is missing or slow, the site keeps working. Students compare their answers by eye and quiz code waits for the teacher.

## 9. Monitoring

Not set up. Minimum before launch:

- Uptime check on `/api/health` (200, or 503 when the database is down).
- Error tracking such as Sentry. Server errors go to `console.error` in `src/lib/http.ts`, `src/lib/pay.ts`, `src/lib/jobs.ts`. If you add a browser SDK, add its host to the CSP in `src/proxy.ts`.
- Alerts on: these log lines `مبلغ الدفع ما يطابق الطلب` (payment amount does not match), `Stream`, `Moyasar`, `Taqnyat`, `Resend`, `transcode`, and on a scheduled job that stops returning 200.
- Disk space, if video or files are local.
- Logs contain phone numbers and codes **only** with console providers, which production refuses.

## 10. Launch day

1. Backup and restore tried.
2. `APP_ENV=production`, real providers, `SITE_URL` final.
3. `/api/health`, `/login`, sign-up with a real phone, second device, password reset.
4. One real payment, its webhook, its invoice, its refund.
5. One uploaded video played on a real iPhone and a real Android phone, then downloaded and played with no connection.
6. The scheduled job returns 200.
7. The owner approved the policy texts in Admin, settings, policies.
8. `/states` and `/pay/mock` return 404. `/robots.txt` allows indexing.
9. Response headers include `strict-transport-security` and `content-security-policy`.
