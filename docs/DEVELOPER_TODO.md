# Developer to-do

In order of priority. Tick items as you go. **Nothing in section 1 may be skipped.**

## 1. Must be done before the first real student

- [ ] **1.1 Production database** with a daily backup outside the server, and one restore you tried yourself. [Setup, sections 3 and 7](PRODUCTION_SETUP.md)
- [ ] **1.2 Backup of uploaded files** (`/data` or the bucket)
- [ ] **1.3 SMS.** Request the sender name first, it takes time. `sendSms` in `src/lib/messaging.ts`
- [ ] **1.4 Payment sandbox**, the 7 checks in [Checklist 3.1](INTEGRATIONS_CHECKLIST.md), then live keys and one real purchase and refund. `src/lib/stream.ts`, `src/lib/pay.ts`
- [ ] **1.5 Video host** and its settings: token authentication on, MP4 fallback off, CORS. [Checklist 4.2](INTEGRATIONS_CHECKLIST.md)
- [ ] **1.6 Decide on video protection** with the owner. Section 3.1 below
- [ ] **1.7 Scheduled job.** Decide about the first-run notice first. [Checklist 8](INTEGRATIONS_CHECKLIST.md)
- [ ] **1.8 Domain, HTTPS, `APP_ENV=production`, `SITE_URL`, `TRUST_PROXY`**
- [ ] **1.9 New secrets.** Generate `SESSION_SECRET` and `CRON_SECRET` for production. Do not reuse the trial site's
- [ ] **1.10 Policy texts** approved by the owner: Admin, settings, policies. Hidden in production until then
- [ ] **1.11 Real phones:** sign up, pay, watch, download, on one iPhone and one Android
- [ ] **1.12 Launch day list**, [Setup, section 10](PRODUCTION_SETUP.md)

## 2. Integrations

- [ ] 2.1 Email and its DNS records. `sendEmail` in `src/lib/messaging.ts`
- [ ] 2.2 S3 or R2, if the host has no permanent disk. `src/lib/media.ts`
- [ ] 2.3 Java service in its own isolated container, `JAVA_URL`. Branch `exams`
- [ ] 2.4 Browser push keys. Optional at launch. Do not change them later

## 3. Security

- [ ] **3.1 Bunny addresses are not tied to a student.** Choose DRM, an edge check, or a shorter life. `bunnyUrl`, `PLAY_TTL`, `playbackUrl` in `src/lib/media.ts`. Compare with `sessionHolds` in `src/lib/auth.ts`
- [ ] **3.2 Code abuse.** Add a challenge such as Cloudflare Turnstile to `registerSend` and `forgotSend` (`src/actions/auth.ts`), plus a daily spending cap at the SMS provider. If you add one, allow its host in the CSP (`src/proxy.ts`)
- [ ] 3.3 Ask for the password before changing the phone or email, and tell the old one. `linkSend`, `linkContact` in `src/actions/auth.ts`, form in `src/components/account.tsx`
- [ ] 3.4 Two-step login for the admin account on every login, not only on new devices. `login` in `src/actions/auth.ts`
- [ ] 3.5 Send `forgotSend` messages after answering, so the time does not reveal an account
- [ ] 3.6 An outside penetration test before a large launch
- [ ] 3.7 Keep packages updated. `drizzle-kit` carries an old `esbuild` (development only)

## 4. Infrastructure and monitoring

- [ ] 4.1 Uptime check on `/api/health`
- [ ] 4.2 Error tracking, and alerts on the lines listed in [Setup, section 9](PRODUCTION_SETUP.md)
- [ ] 4.3 Alert when the scheduled job stops
- [ ] 4.4 A staging copy with its own database, separate from production
- [ ] 4.5 CI that runs `typecheck`, `format:check`, `test`, `test:providers`, `build` and `test:e2e` on a throwaway database. There is no pipeline today
- [ ] 4.6 Build the Docker image once and start the full compose set. Not done in the audit

## 5. Payment details to add

- [ ] 5.1 Tell the admin about a payment with the wrong amount. Today it is only logged. `reconcile` in `src/lib/pay.ts`
- [ ] 5.2 Tell the admin if a student pays twice for one course. Very unlikely now, but nothing reports it. `settle` in `src/lib/pay.ts`
- [ ] 5.3 VAT, if the owner registers: seller details in `src/lib/invoice-pdf.ts` and `src/components/invoice.tsx`, and e-invoicing rules with an accountant

## 6. Performance

- [ ] 6.1 Load test on the real host before exam week: `npm run test:load -- 200 60` against a staging copy
- [ ] 6.2 With more than about 150 very active students at once, use a faster core, or move files out and run two instances
- [ ] 6.3 Local video conversion uses the web process. Avoid it on exam days, or use Bunny
- [ ] 6.4 Exam attempts and `progress` grow every term. Check slow queries after the first term

## 7. Later, only if the owner asks

- [ ] 7.1 Remove unused columns. They are listed in [DATABASE_AND_API.md](DATABASE_AND_API.md), section 1.2
- [ ] 7.2 Split `src/app/globals.css` (over 9,000 lines) by area
- [ ] 7.3 Add ESLint
- [ ] 7.4 Bring the browser checks into the project as Playwright tests
- [ ] 7.5 Email for an answered question. Today it is a site notice and a push
