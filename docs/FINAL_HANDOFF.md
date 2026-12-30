# DETAILS: final handoff

Start here. Audit date: 30 December 2026.

DETAILS is an Arabic (right to left) learning platform for Java courses at Imam University: Java 1 (CS1140), Java 2 (CS1241) and Java 3 (CS1242). It has a visitor site, a student area and an admin panel.

**This is not a frontend prototype.** Accounts, sessions, permissions, content, quizzes, question bank, progress, orders, coupons, refunds, invoices and the admin panel all run on a real PostgreSQL backend inside one Next.js app. Do not rebuild them. What is missing is external: SMS, email, live payment, video host, production hosting, backups, monitoring.

| Document                                                 | Use it for                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| **FINAL_HANDOFF.md**                                     | Overview, architecture, workflows, how to run                      |
| [PRODUCTION_SETUP.md](PRODUCTION_SETUP.md)               | Hosting, database, environment variables, deploy, backup, rollback |
| [INTEGRATIONS_CHECKLIST.md](INTEGRATIONS_CHECKLIST.md)   | SMS, email, payment, video, push, scheduled jobs                   |
| [DATABASE_AND_API.md](DATABASE_AND_API.md)               | Tables, relations, migrations, endpoints, business rules           |
| [FINAL_QA_REPORT.md](FINAL_QA_REPORT.md)                 | What was tested, what was fixed, what was not tested               |
| [DEVELOPER_TODO.md](DEVELOPER_TODO.md)                   | Your work list, in order                                           |
| [API.md](API.md)                                         | Every operation with its input, generated from the code            |
| [HANDOFF.md](HANDOFF.md)                                 | Longer notes on design decisions, feature by feature               |

## 1. Run it in ten minutes

You need Node 22 or newer, PostgreSQL 16 or 17, and ffmpeg (only for local video).

```bash
cp .env.example .env     # set DATABASE_URL, SESSION_SECRET, CRON_SECRET, ADMIN_PHONE
npm install
npm run db:migrate       # creates the tables
npm run db:setup         # 3 courses, Java 2 question bank, admin account. Safe to repeat
npm run db:demo          # sample content. Refused when APP_ENV=production
npm run dev              # http://localhost:3000
```

- **Admin login the first time:** open the login page, press «نسيت كلمة المرور», enter `ADMIN_PHONE`, take the 4 digits from the server log, set a password.
- **Student login:** sign up with any number `0500000XXX`. Its code shows on the screen. This works only outside production and only while `SMS_PROVIDER=console`.
- **Every UI state** that depends on a server reply is at `/states` (closed in production).

These exact steps were run from a clean copy of the project on 30 December 2026. See the QA report.

## 2. Stack

| Part       | Choice                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| Framework  | Next.js 16 App Router, React 19, TypeScript (strict)                                                                       |
| Database   | PostgreSQL through Drizzle ORM and `postgres`                                                                              |
| Validation | zod, on every operation                                                                                                    |
| Styles     | Plain CSS with variables. `src/app/globals.css`, `src/app/bank.css`. No CSS framework                                      |
| Video      | hls.js in the player. ffmpeg for local conversion, or Bunny Stream                                                         |
| Files      | Local disk, or any S3-compatible storage (Cloudflare R2)                                                                   |
| PDF        | pdf-lib (name stamp, invoice), pdfjs-dist (viewer). `qpdf` binary opens edit-locked PDFs                                   |
| Java       | A **separate service** that compiles and runs students' code. Source: branch `exams` of the same repository. Set `JAVA_URL` |

About 48,000 lines of TypeScript. There is no ESLint setup. `npm run format:check` and `npm run typecheck` are the style and type gates.

## 3. Architecture

```
Browser ──► src/proxy.ts            CSP nonce, HSTS, no-store, login redirect
        ├─► src/app/**/page.tsx     server components: check access, read data, render
        ├─► POST /api/a/<name>      193 operations ─► src/actions/*.ts
        └─► /api/{stream,file,html,pic,invoice,export,upload,payments,cron,health}
src/actions/define.ts   login + role + permission + zod, before any operation runs
src/lib/*               rules and data reading, no interface
src/db/schema.ts        the tables                 drizzle/   28 migrations
Outside:  payment · SMS · email · Bunny · S3 · Java service · scheduler
```

Four rules keep the code safe. Keep them:

1. **Permission is declared, not remembered.** An operation is `action(need, input, run)`. Without a `need` it does not compile.
2. **Pages protect themselves.** The redirect in `proxy.ts` is a convenience. The real check is inside each page.
3. **Money opens access in one place only:** `settle()` in `src/lib/pay.ts`.
4. **Hidden means hidden everywhere.** Use `itemOff()` and `sectionOff()` in any new student query.

## 4. Directories

| Path                                           | Content                                                                      |
| ---------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/app`                                      | Pages and API routes                                                         |
| `src/components`, `src/components/admin`       | Student and admin interface                                                  |
| `src/actions`                                  | Every write. `index.ts` is the registry                                      |
| `src/lib`                                      | `auth`, `perms`, `pay`, `stream`, `media`, `messaging`, `jobs`, `content`, `quiz`, `bank`, `undo` |
| `src/integrations`                             | Two client functions that send the contact and waiting list forms            |
| `src/mock`                                     | Sample data, used by `/states` only                                          |
| `scripts`                                      | migrate, setup, demo, cron, load test, API doc generator                     |
| `scripts/data`                                 | The Java 2 bank: 383 questions and 8 exams                                   |
| `tests`                                        | `unit`, `providers` (simulated Stream, Moyasar, Bunny, SMS, email), `api` (83 end-to-end tests) |
| `Dockerfile`, `docker-compose.yml`, `Caddyfile` | One-server deployment                                                       |
| `vercel.json`                                  | Cron entry for Vercel                                                        |

## 5. Accounts and sessions

- Login is phone or email plus password. Passwords are hashed with scrypt (`src/lib/password.ts`) in their own table.
- A code is needed to sign up, to sign in from a new device, to reset a password, and to add a phone or email. It has 4 digits, lasts 5 minutes, allows 3 tries, then locks for 10 minutes. A code works for one purpose only.
- The session is a random token in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` outside development. The database stores only its hash. It renews with use and ends after 60 idle days.
- **Two devices per account.** A third one shows a warning, then signs out the oldest. A row lock prevents two parallel logins from passing the limit.
- Wrong password: 5 tries per account and address, then 10 minutes. There are wider limits per account and per address.
- Suspending an account, removing a device or changing the password ends the affected sessions at once.
- 4 devices or 3 cities within 48 hours puts a flag on the student in the admin panel. It does not block anything.

## 6. Permissions

| Role        | Access                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `student`   | Own data, free lessons, and courses with an active enrolment                                                                               |
| `assistant` | Admin sections granted one by one in `staff_permissions`                                                                                   |
| `admin`     | Everything. Groups, coupons, sales, reports, marketers, refunds, assistants and settings can never be given to an assistant (`adminOnly`)   |

Defined in `src/lib/perms.ts`, enforced in `src/actions/define.ts`. "Preview as student" (`details_preview` cookie) works only for staff and cannot buy or change an account.

## 7. Main workflows

**Buy.** `/checkout/[course]` → `checkout` creates the order and returns the gateway's address → the student pays there → webhook, result page and scheduled job each call `reconcile()` → it **asks the gateway's server** about status, amount and currency → `settle()` marks the order paid and opens the course in one transaction. Returning from the gateway proves nothing and opens nothing.

**Group price.** Each student pays the lower price for himself. The course opens for all of them when enough have paid, or when the admin activates the group.

**Lesson.** The page checks access. `video` returns a signed address tied to the student's session. The player reports position every 10 seconds (`beat`).

**Quiz.** `quizStart` → answers saved on the device at once and on the server with `quizSave` → `quizSubmit`. The server grades and enforces the time limit. Correct answers never reach the browser before the attempt ends.

**Question bank.** `bankStart` or `bankExamStart` → `bankCheck` per question or `bankFinish` at the end. Code answers run on the Java service. If it is down, the student compares by eye and nothing breaks.

**Student question.** `ask` → admin answers → `answer` notification → `/questions`.

**Refund.** Admin → gateway → access closed → notification → invoice marked refunded.

**Undo.** Most admin operations run in one transaction with triggers that log the old rows. The undo bar shows for 12 seconds. Money operations are excluded on purpose.

## 8. Commands

| Command                              | What it does                                                               |
| ------------------------------------ | -------------------------------------------------------------------------- |
| `npm run dev`                        | Development server                                                         |
| `npm run build`, `npm start`         | Production build and server                                                |
| `npm run typecheck`                  | TypeScript                                                                 |
| `npm run format`                     | Prettier                                                                   |
| `npm test`                           | 18 unit tests                                                              |
| `npm run test:providers`             | 19 tests with simulated providers. Needs a database with `db:setup`         |
| `npm run test:e2e`                   | 83 tests over HTTP. Needs a running build and a database with `db:demo`     |
| `npm run test:load -- 200 60`        | 200 students for 60 seconds. Refused in production                         |
| `npm run db:generate -- --name x`    | New migration after editing `schema.ts`                                    |
| `npm run docs:api`                   | Regenerates API.md. Fails if an operation is missing                       |

Run the end-to-end tests on a **throwaway database**. They create users and orders, and they clear the rate limits. The suite passes with and without the Java service. Without `JAVA_URL` the part that runs real Java is skipped.

```bash
createdb details_test
export DATABASE_URL=postgres://…/details_test SITE_URL=http://localhost:3005
npm run db:migrate && npm run db:setup && npm run db:demo
npm run build && npx next start -p 3005 &
npm run test:e2e
```

## 9. Known limitations

| Limitation                                                                                                             | Detail                                    |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Bunny video addresses work for anyone who has them, until they expire (2 hours).** Local video is tied to the session | [Checklist, section 4](INTEGRATIONS_CHECKLIST.md) |
| No DRM. A determined person can record the screen, and offline video is protection against casual copying only          | same                                      |
| Real payment, SMS, email and Bunny were never exercised against the real services                                       | [QA report](FINAL_QA_REPORT.md)           |
| Backups, monitoring and error tracking are not set up on any host                                                       | [Setup](PRODUCTION_SETUP.md)              |
| The scheduled job is ready but switched on nowhere                                                                      | [Checklist, section 8](INTEGRATIONS_CHECKLIST.md) |
| Terms, privacy and refund texts are drafts. In production they stay hidden until the owner approves them                | Admin, settings, policies                 |
| Not tested by us on a physical iPhone or Android phone, in Firefox or Edge, or with a real screen reader user           | [QA report](FINAL_QA_REPORT.md)           |
| Sign-up tells whether a phone or email already has an account. Login and password reset do not                          | by design                                 |
| One admin deletes, another edits the same thing: the last write wins                                                    | undo refuses when the row changed since   |
