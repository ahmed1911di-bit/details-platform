# Backend handoff

Read this first: **this project is not frontend only.** The database, accounts, sessions, permissions, course content, quizzes, progress, orders, coupons, refunds and the whole admin panel already run on a real PostgreSQL backend inside the same Next.js app. Please do not rebuild them. What is missing is listed in section 2.

Stack: Next.js 16 (App Router), React 19, TypeScript, PostgreSQL with Drizzle, zod. The interface is Arabic, right to left.

## 1. What is real and what is not

| Area | State today | Where |
|---|---|---|
| Accounts, passwords, sessions, 2-device limit, lockout | Works | `src/actions/auth.ts`, `src/lib/auth.ts` |
| Roles and permissions (admin, assistant, student) | Works, checked on the server for every action | `src/actions/define.ts`, `src/lib/perms.ts` |
| Courses, chapters, lessons, files, exams, quizzes, plans | Works | `src/actions/content.ts`, `src/lib/content.ts` |
| Progress, notes, favourites, mistakes, student questions | Works | `src/actions/student.ts` |
| Orders, coupons, group price, refunds, invoices | Works with a **test gateway** | `src/lib/pay.ts` |
| In-site notifications | Works | `src/lib/messaging.ts` |
| SMS | **Not connected.** Codes go to the server log | `sendSms` in `src/lib/messaging.ts` |
| Email | **Not connected.** Goes to the server log | `sendEmail` in `src/lib/messaging.ts` |
| Real payment | **Not connected.** Moyasar code is written, tested only against simulated replies | `src/lib/pay.ts` |
| Video hosting | Local disk. Bunny Stream code is written, tested only against simulated replies | `src/lib/media.ts` |
| Stronger video protection | **Not built** (section 2.4) | |
| Backups | **None configured** on the trial host | |
| "Notify me when it opens" list | **Interface only** | `src/integrations/waitlist.ts` |
| Contact form with no WhatsApp or email set | **Interface only** | `src/integrations/contact.ts` |

## 2. What you need to do

### 2.1 SMS and email

- Set `SMS_PROVIDER=taqnyat` and `EMAIL_PROVIDER=resend` with their keys, or replace the body of `sendSms(phone, body)` and `sendEmail(to, subject, text, cta?)`. Nothing else calls the providers.
- While SMS is off, only numbers `0500000XXX` show their code on screen. This stops by itself once a real provider is set, and always in production.
- The interface expects: code of 4 digits, valid 300 s, resend after 45 s, 3 wrong tries then a lock with `429` and `{ locked: true }`.

### 2.2 Payment

- Set `PAYMENT_PROVIDER=moyasar`, `MOYASAR_SECRET_KEY`, `MOYASAR_WEBHOOK_SECRET`. Webhook: `POST /api/payments/moyasar`.
- For another gateway, change `createCheckout(order, title)`, which returns the URL to send the student to, and `reconcile(orderId)`, which asks the gateway for the real status.
- Access opens only in `settle()`, after the server confirms amount and currency. Never open access from the browser return.
- Test with real sandbox keys: success, decline, close the page mid-payment, webhook sent twice, full refund.
- `checkout` still accepts a course with no published lessons. The page hides the button, the server does not refuse. Add the check: `if (readiness(await publicTree(c)).soon) throw bad(...)`.

### 2.3 Notifications

- Types: `content`, `ann`, `expiry` (these three follow the student's settings), `reply`, `answer`, `refund` (always delivered).
- A row is `{ type, text, link, readAt, createdAt }`. To add one, call `notify(userIds, type, text, link)`.
- `answer` fires once, when a teacher's answer first becomes visible to the student. `refund` fires in `applyRefund`.
- Browser push needs the `VAPID_*` keys. There is no email for `answer` yet.
- New lesson and expiry notices need the scheduled job: call `GET /api/cron` every 10 minutes with `Authorization: Bearer CRON_SECRET`.

### 2.4 Video access

The interface shows access states. It does not protect anything by itself.

- Today: `video` checks access and returns `{ url, duration }`. The URL is signed and lasts 2 hours, but **it works for anyone who has it**.
- Needed: tie the URL to the session or device, shorten it, and renew it during playback. With Bunny, use token authentication and disable MP4 fallback.
- There is no visible watermark, by the owner's decision (section 11 of the requirements). Do not add one over the video. Protection has to come from the link and, if needed, DRM from the video host.
- The player reads the HTTP status of `video`: 401 signed out, 403 no subscription, 410 link expired or revoked, 429 too many, 0 offline. 410 is not sent today; use it if you add revocation.

### 2.5 Interface-only features

Both functions return `{ state: "not-connected" }`, and the page then says that nothing was saved. Return `{ state: "done" }` or `{ state: "failed", message }` and the page shows the right screen. No component change is needed.

| Function | Input | Must do |
|---|---|---|
| `joinWaitlist` | `{ courseId, contact }` | Store once per course and contact, rate limit, then notify when the first lesson is published |
| `sendContact` | `{ topic, name, reply, message }` | Store or email it, rate limit by IP |

### 2.6 Operations

- Daily database backup and one tested restore. Back up uploaded media too.
- `APP_ENV=production` refuses the test gateway and console messages, turns on HSTS and lets search engines in.
- Load test before exam week. This was not done.

## 3. How the frontend talks to the server

- Every operation is `POST /api/a/<name>` with JSON, sent by `call(name, input)` in `src/components/client.tsx`. The full list with inputs is in [API.md](API.md), generated from the code.
- Errors are `{ "error": "message" }`. The message is shown to the user as it is, so keep it Arabic and plain.
- Pages read data on the server through `src/lib/content.ts`. `useAct().run()` handles the busy state, the message and the refresh.
- Requests from another origin get 403. Bodies that are not JSON get 415.

## 4. Flows

**Sign up:** `registerSend` → code screen → `register` → `/my`, or back to checkout when `next` was set. A visitor who comes from "Subscribe" on a new device lands on the sign-up tab.

**Sign in:** `login` → signed in, or `code` (new device) → `loginCode` → signed in, or `confirm` (third device) → `confirmDevice`.

**Buy:** `/checkout/[course]` → optional `coupon` → `checkout` returns `{ url }` → gateway → `/checkout/result?order=` → polls `orderStatus` while pending → paid, failed, cancelled (`back=1`) or refunded.

**Ask:** `ask` → admin "Student questions" → `askSave` → `answer` notification → `/questions`. Status `new` = waiting, `published` or `archived` with an answer = answered, `archived` without one = closed. A draft answer on a `new` question is never shown to the student.

**Quiz:** `quizStart` → each answer is kept on the device at once and sent with `quizSave` half a second later → `quizSubmit`. On reload, answers that never reached the server are restored from the device and sent again.

**Refund:** admin → `refund` → gateway → access closed → `refund` notification → invoice marked refunded.

## 5. Screens for every server state

Open `/states` on any non-production copy. It shows every state that depends on a server reply: code screens, payment results, video errors, notifications, question states and the interface-only forms. Its data is in `src/mock` and is used nowhere else.

## 6. Course readiness

`readiness(tree)` in `src/lib/content.ts` returns `{ live, total, soon, full }`. Surveys and the "Start here" section do not count. `soon` means no lesson is published: the course shows "Coming soon" and "Notify me" in place of the buy button.

## 7. Known limits

- In the admin course tree, section headers contain buttons. They work by keyboard, but some screen readers may not announce them well.
- Sign-up reveals that a number or email is already registered. Sign-in and password reset do not.
- Not tested: Firefox, Edge, physical phones, a real screen reader user, real payment, real SMS, real email.

## 8. Run and test

```bash
cp .env.example .env && npm install
npm run db:migrate && npm run db:setup && npm run db:demo
npm run dev
npm test && npm run test:providers
npm run build && npm start   # then, in another terminal:
npm run test:e2e
```

## بنك الأسئلة

- سؤال البنك صف في `questions` فيه `course_id` و`item_id` فاضي. وإذا انضاف لكويز تنعمل له نسخة فيها `bank_id`، وتعديل الأصل يعدّل كل نسخه (`spread` في `src/lib/question.ts`).
- التصحيح كله في الخادم: `bank-q.ts` يقارن بالنص، و`jgrade.ts` يجرب اللي يختلف على خدمة Java (`JAVA_URL`). إذا ما ردت الخدمة ما ينكسر شيء: الطالب يقارن بنفسه، وكود الكويز ينتظر المدرس.
- الجواب والشرح ما يروحون للمتصفح إلا بعد «شوف الجواب» أو نهاية المحاولة (`runView` و`reveal`).
- غير المشترك يفتح تشابترات `courses.bank_free` والاختبارات اللي عليها `is_free` بس، والفحص في `gate`.
- صور الأسئلة في جدول `pics`، والمتصفح يصغرها قبل الرفع. الخادم يتأكد من نوعها الفعلي.
