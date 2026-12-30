# Backend handoff: detailed notes

Start with [FINAL_HANDOFF.md](FINAL_HANDOFF.md). This file is the longer companion: why things work the way they do, feature by feature. If the two differ, FINAL_HANDOFF and its five companions are newer (30 December 2026).

**this project is not frontend only.** The database, accounts, sessions, permissions, course content, quizzes, progress, orders, coupons, refunds and the whole admin panel already run on a real PostgreSQL backend inside the same Next.js app. Please do not rebuild them. What is missing is listed in section 2.

Stack: Next.js 16 (App Router), React 19, TypeScript, PostgreSQL with Drizzle, zod. The interface is Arabic, right to left.

## 1. What is real and what is not

| Area                                                     | State today                                                                      | Where                                              |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------- |
| Accounts, passwords, sessions, 2-device limit, lockout   | Works                                                                            | `src/actions/auth.ts`, `src/lib/auth.ts`           |
| Roles and permissions (admin, assistant, student)        | Works, checked on the server for every action                                    | `src/actions/define.ts`, `src/lib/perms.ts`        |
| Courses, chapters, lessons, files, exams, quizzes, plans | Works                                                                            | `src/actions/content.ts`, `src/lib/content.ts`     |
| Progress, notes, favourites, mistakes, student questions | Works                                                                            | `src/actions/student.ts`                           |
| Orders, coupons, group price, refunds, invoices          | Works with a **test gateway**                                                    | `src/lib/pay.ts`                                   |
| In-site notifications                                    | Works. Notices about a lesson that was deleted or unpublished are not listed     | `src/lib/messaging.ts`, `src/lib/notifs.ts`        |
| Question bank with real Java grading                     | Works. Needs the separate Java service (`JAVA_URL`)                              | `src/lib/bank-q.ts`, `src/lib/jgrade.ts`           |
| Offline video                                            | Works in the browser, no app needed (section 10)                                 | `src/lib/offline.ts`, `public/sw.js`               |
| SMS                                                      | **Not connected.** Codes go to the server log                                    | `sendSms` in `src/lib/messaging.ts`                |
| Email                                                    | **Not connected.** Goes to the server log                                        | `sendEmail` in `src/lib/messaging.ts`              |
| Real payment                                             | **Not connected.** Stream code is written, tested only against simulated replies | `src/lib/stream.ts`, `src/lib/pay.ts`              |
| Video hosting                                            | Local disk. Bunny Stream code is written, tested only against simulated replies  | `src/lib/media.ts`                                 |
| Video link tied to the student                           | Works for videos served by this app. **Not for Bunny** (section 2.4)             | `sessionHolds` in `src/lib/auth.ts`                |
| Backups                                                  | **None configured** on the trial host                                            |                                                    |
| "Notify me when it opens" list                           | Works. SMS and email go out once a provider is set                               | `waitlistJoin`, `tellWaiting` in `src/lib/jobs.ts` |
| Contact form                                             | Works. Messages land in Admin > "الرسائل والطلبات"                               | `contactSend`, `src/app/admin/inbox`               |

## 2. What you need to do

### 2.1 SMS and email

- Set `SMS_PROVIDER=taqnyat` and `EMAIL_PROVIDER=resend` with their keys, or replace the body of `sendSms(phone, body)` and `sendEmail(to, subject, text, cta?)`. Nothing else calls the providers.
- While SMS is off, only numbers `0500000XXX` show their code on screen. This stops by itself once a real provider is set, and always in production.
- The interface expects: code of 4 digits, valid 300 s, resend after 45 s, 3 wrong tries then a lock with `429` and `{ locked: true }`.

### 2.2 Payment (Stream, streampay.sa)

Ahmed already has an active Stream account. The code is written (`src/lib/stream.ts`, `src/lib/pay.ts`, `src/app/api/payments/stream`, `src/app/checkout/return`) from docs.streampay.sa and the types in their official SDK. **It has only run against simulated replies, never against Stream itself.** What is left:

1. In the Stream dashboard switch to the **sandbox** organisation first. Create a key pair (`app.streampay.sa/settings/api-keys`) and a webhook (`/settings/webhooks`) to `https://<domain>/api/payments/stream` for the `PAYMENT_*` events.
2. Set `PAYMENT_PROVIDER=stream`, `STREAM_API_KEY`, `STREAM_API_SECRET`, `STREAM_WEBHOOK_SECRET`. `SITE_URL` must be the public address.
3. Run the checks below with [their test cards](https://docs.streampay.sa/testing-cards/), then replace the four values with the live organisation's.

How it works:

- `createCheckout()` finds or creates the customer (name, phone, email), reuses one product per course and price, and creates a payment link: one payment, valid one hour, no instalments, no bank transfer. If the customer step fails, the student types their details on Stream's page.
- Our coupons and group prices are applied before the link is made, so Stream always gets the final amount.
- `reconcile()` asks `GET /invoices?payment_link_id=…&include_payments=true`. Access opens only in `settle()`, after a `SUCCEEDED` or `SETTLED` payment with the exact amount in SAR. The browser return and the webhook body are never trusted.
- Webhooks are checked with `X-Webhook-Signature`. Old timestamps are accepted because Stream retries for hours, and a webhook only triggers a new question to Stream. Events for Ahmed's other payment links get `200` and are ignored.
- The scheduled job asks again about unpaid orders from the last 24 hours. Starting a new checkout closes the old link.
- Refunds go through `POST /payments/{id}/refund` from **الاستردادات**, or from Stream's dashboard through the `PAYMENT_REFUNDED` webhook. A partial refund does not remove access.

Check in the sandbox, because the documentation does not settle these:

- Success, decline, decline then success on the same page, closing the page after paying, webhook sent twice, full refund.
- mada and Apple Pay appear on the page. The link options list Visa and Mastercard but not mada.
- Which event types and secret the webhook screen gives, and that `payment_link.id` is in the payload.
- What the Stream invoice shows for VAT. Ahmed charges no VAT; the total sent is final either way.
- Whether Stream sends the student its own messages, so they do not get two invoices.

Moyasar code is still there (`PAYMENT_PROVIDER=moyasar`) and is not needed if Stream is used. For any other gateway change `createCheckout` and `reconcile`. `checkout` and `groupCreate` refuse a course with no published lessons (`sellable` in `src/actions/student.ts`).

### 2.3 Notifications

- Types: `content`, `ann` (these two follow the student's settings; the expiry reminder and the student's major were removed at Ahmed's request, so the columns `users.major`, `users.notify_expiry` and `enrollments.reminded_at` are no longer used), `reply`, `answer`, `refund` (always delivered).
- A row is `{ type, text, link, readAt, createdAt }`. To add one, call `notify(userIds, type, text, link)`.
- `answer` fires once, when a teacher's answer first becomes visible to the student. `refund` fires in `applyRefund`.
- Browser push needs the `VAPID_*` keys. There is no email for `answer` yet.
- **Scheduled job: this is yours to switch on. It is not running yet.** Call `GET /api/cron` every 10 minutes with `Authorization: Bearer CRON_SECRET`.
  - On Railway the `details-cron` service is already prepared as a staged change (every 15 minutes). It only needs a deploy. On another host, use that host's own scheduler.
  - Until it runs: scheduled lessons do not change to published in the database (students still see them on their date), and there are no new-lesson notices, "tell me when it is out" messages, or clean-up of old rows.
  - Before the first run, decide about lessons that are already out: the first run sends one notice per course for all of them. To skip that, run `update items set notified_at = now() where status = 'published' and notified_at is null;` once.

### 2.4 Video access

The interface shows access states. It does not protect anything by itself.

- `video` checks access and returns `{ url, duration }`. The URL is signed, lasts 2 hours, and carries a fingerprint of the student's session. Every playlist and segment request must come with the same session cookie. Another student, a signed-out browser, or a removed device gets 403 (within 30 seconds at most, the session check is cached that long).
- Guests get an untied link, only for lessons that are free for everyone.
- **This does not carry over to Bunny.** Bunny never sees our cookie, so `bunnyUrl` links work for anyone until they expire. Options, in order of strength: MediaCage DRM, a Bunny edge rule or middleware that asks this app before serving, or a shorter `PLAY_TTL`. Always turn on token authentication and disable MP4 fallback.
- A refund closes access to new links at once. A link already open keeps working until it expires.
- There is no visible watermark, by the owner's decision (section 11 of the requirements). Do not add one over the video. Protection has to come from the link and, if needed, DRM from the video host.
- The player reads the HTTP status of `video`: 401 signed out, 403 no subscription, 410 link expired or revoked, 429 too many, 0 offline. 410 is not sent today; use it if you add revocation.

### Hiding content

- `contentHide({ kind: "section" | "folder" | "item" | "plan", ids, hidden })` sets `hidden` on the row. The publish status does not change, so showing it again restores it as it was. It can be undone from the admin bar.
- A tab is a section of kind `head`. Hiding it hides every section under it, up to the next tab.
- "Hidden by itself or by anything above it" is decided in one place: the database functions `item_off(id)` and `section_off(id)` (migration `0023_hide`). Use `itemOff()` and `sectionOff()` from `src/db/schema.ts` in any new student query.
- The server enforces it: course tree, search, counts, sitemap, direct lesson link, video and file actions, offline check, plans, notifications, and the interactive exam linked to a hidden paper.

### 2.5 Waiting list and contact messages

- `waitlist` keeps one row per course and contact. `tellWaiting()` runs inside the scheduled job. When the first lesson is published it sends an in-site notice to people with an account, and an SMS or email to everyone once a real provider is set. With the console provider nothing is marked as sent, so nobody is lost. Three failed tries stop a row.
- `contact_messages` holds messages from the contact page. If the site has an email in settings, a copy goes there too.
- Limits per IP: 20 waiting list requests and 6 messages an hour. Rows are deleted with the student's account, 30 days after the waiting list message is sent, and a year after a contact message is answered.

### Admin control, group links, devices, invoices, media folders

- **Home page.** Content lives in the `home` setting (`src/lib/home.ts`), plus five older fields in `site` (hero title and text, short bio, intro video and its place). `homeSave` publishes. `homePreview` stores `homeDraft` and sets a cookie; `siteNow()` merges the draft only for a user who can edit settings, so the cookie alone shows nothing. The last 8 versions are kept in `homePast`.
- **Group links.** Every link is listed with its owner, URL, dates, payments and unfinished checkouts. A link that anyone paid through cannot be deleted, only closed. There is no "visits" number because visits are not recorded.
- **Devices.** `devices.ua` stores the user agent at sign-in and refreshes with `last_seen_at`. `src/lib/device.ts` turns it into type, system and browser. Browsers do not report the iPhone model, Windows 10 and 11 look the same, and iPad can look like a Mac, so the page says so. Older rows fill in on the next visit.
- **Invoices.** `/admin/sales` lists and filters them, `/admin/invoices/[id]` is one invoice with print. Both need the `sales` permission. PDF is made by the browser's print dialog.
- **Media folders.** `media_folders`, two levels. A folder is only a place in the library: moving or deleting it never changes a lesson, and deleting it moves its files up.
- **Undo.** The server sends `x-undo` only when the action changed rows that can be put back. The bar shows for 12 seconds after that action, and nowhere else. A new table needs the `undo_log` trigger, and its actions must be listed in `UNDOABLE`.
- **Study plan steps** have a `kind` (chapter, lessons, lab, quiz, bank, review, task, head). `ordered` locks a step until the previous one is ticked. This guides the student. It is not access control: lesson access still depends on the subscription only.

### 2.6 Operations

- Daily database backup and one tested restore. Back up uploaded media too.
- `APP_ENV=production` refuses the test gateway and console messages, turns on HSTS and lets search engines in.
- Load test on your host before exam week: `npm run test:load -- 200 60` (students, seconds). It creates temporary students, then deletes them. It refuses to run with `APP_ENV=production`. Run it from another machine.
- Last result (30 December 2026) on a 2-core machine that also ran the database and the test itself: 100 students, 95% of requests under 0.16 s. 200 students, under 1.8 s. No errors. Those are very active students, so real numbers per student are lower. An earlier run with 300 gave under 4.5 s.
- One Node process does all the page rendering, so a faster core helps more than extra cores. To go further, move files to S3 and Bunny, then run more than one instance.
- The course tree is shared in memory for 5 seconds (`TREE_CACHE_SECONDS`, 0 turns it off) and cleared on every admin edit. With several instances an edit can take up to 5 seconds to show on the others.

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

Open `/states` on any non-production copy. It shows every state that depends on a server reply: code screens, payment results, video errors, notifications, question states and form errors. Its data is in `src/mock` and is used nowhere else.

## 6. Course readiness

`readiness(tree)` in `src/lib/content.ts` returns `{ live, total, soon, full }`. Surveys and the "Start here" section do not count. `soon` means no lesson is published: the course shows "Coming soon" and "Notify me" in place of the buy button.

## 7. Known limits

- In the admin course tree, section headers contain buttons. They work by keyboard, but some screen readers may not announce them well.
- Sign-up reveals that a number or email is already registered. Sign-in and password reset do not.
- Tested in Chromium and in the WebKit engine that Safari uses, both on Linux. Not tested: Firefox, Edge, a systematic pass on physical phones, a real screen reader user, real payment, real SMS, real email.

## 8. Run and test

```bash
cp .env.example .env && npm install
npm run db:migrate && npm run db:setup && npm run db:demo
npm run dev
npm test && npm run test:providers
npm run build && npm start   # then, in another terminal:
npm run test:e2e
```

## 9. Frontend map

| Folder                 | What is in it                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `src/app`              | One folder per page. Pages are server components: they read data, check access and pass plain props down |
| `src/components`       | Student and visitor interface. Files marked `"use client"` hold the interaction                          |
| `src/components/admin` | Admin interface                                                                                          |
| `src/actions`          | Every write, one function per operation. Input checked with zod, permission checked in `define.ts`       |
| `src/lib`              | Rules and data reading, no interface                                                                     |
| `src/integrations`     | Two small functions that send the waiting list and contact forms                                         |
| `src/mock`             | Sample data for `/states` only                                                                           |

Styles are plain CSS: `src/app/globals.css` (tokens at the top, light and dark through `light-dark()`) and `src/app/bank.css` (questions, quizzes, mistakes). There is no CSS framework. Reuse these before writing new ones:

| Need                                      | Use                                                                                                                           |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Arabic text that contains code or English | `Rich` in `qx.tsx`. It splits the text with `runs()` so `"a".compareTo("b")` keeps its order. For titles use `Bd` in `ui.tsx` |
| Code with line numbers inside a question  | `Numbered` in `code.tsx`. Long lines wrap                                                                                     |
| Fill-in-the-blank code                    | `CodeBlanks` in `blanks.tsx`                                                                                                  |
| Java solution files with tabs             | `CodeView` in `code.tsx`                                                                                                      |
| Anything that opens and closes            | A native `<details>`. `folds.tsx` animates all of them                                                                        |
| A button that calls the server            | `useAct().run()` in `client.tsx`                                                                                              |
| Dialog, bottom sheet                      | `Modal` in `client.tsx`, `Sheet` in `sheet.tsx`                                                                               |
| Exam countdown and daily pace             | `Countdown` in `course.tsx`, numbers from `paceOf()` in `src/lib/pace.ts`                                                     |

Rules worth keeping:

- Wrap question cards in `bk`. That class makes code follow the light or dark theme.
- A form keeps its submit button enabled and shows the problem under the field (`.ferr`). See sign-up in `login.tsx`.
- The mobile lesson bar (`.lbar`) hides itself while a quiz is running.
- The daily pace only shows when the exam date is linked to a study plan. Without a plan the site cannot know what the exam covers.

## 10. Offline video

- The student saves a video from the lesson page, or several from the course page. `offlineSizes` gives sizes first, `offlineGet` checks access and returns the video URL and an `until` time: the end of the subscription, 30 days at most since the device was last online.
- The video is encrypted on the device with a key the browser will not export, and stored in the site's own storage. It never becomes a file. It plays only inside the site.
- Each time the device is online, `offlineCheck` renews `until`, or removes videos the student may no longer watch.
- The admin can switch the feature off in settings (`offline.on`).
- **It downloads the HLS parts from the video host.** When you move to Bunny, allow the site's origin (CORS) on the playlist and the parts, and keep the token valid long enough to finish a download.
- This stops casual copying. It is not DRM, and a determined person can still record the screen.
- iOS may clear site storage when the phone is full or the site is unused for a long time. The student then downloads again.

## 11. Question bank

- A bank question is a row in `questions` with `course_id` set and `item_id` empty. Adding it to a quiz makes a copy with `bank_id`. Editing the original updates every copy (`spread` in `src/lib/question.ts`).
- Grading is on the server. `bank-q.ts` compares text, and `jgrade.ts` runs what differs on the Java service. If the service is down nothing breaks: the student compares by eye, and quiz code waits for the teacher.
- The answer and explanation reach the browser only after "Show answer" or the end of the attempt (`runView`, `reveal`).
- A student without a subscription opens only the chapters in `courses.bank_free` and exams marked `is_free`. The check is in `gate`.
- Past and mock papers are lesson items of type `exam` with a row in `past_exams` (paper, answer sheet, videos, minutes for a mock). `past_exams.bank_exam_id` points to the interactive version of the same exam in `bank_exams`. `/exams/[slug]?t=past` and `?t=mock` use one list, `ExamList` in `exam-list.tsx`, grouped by `kind`. An interactive exam with no paper shows on its own under `bank_exams.exam_kind`.
- Question pictures are in the `pics` table. The browser shrinks them before upload and the server checks their real type.

- `courses.bank_ctl` (set in Admin, Question bank, "Student page") holds hidden chapters, their order, their names, the parts of the page that are off, and a note. `bankList` applies the hidden chapters, so they are also refused in a direct request.
- "My mistakes" is `src/lib/mistakes.ts`: one group per chapter, from lesson quizzes and the bank together. `mistakeStart` turns a group into a normal bank run (`key = mis`). A right answer to a lesson-quiz question closes it in `mistakes`; it does not touch `bank_stats`.

### Study plans

- One plan per exam. There are no periods or days any more. Steps are in `study_plans.steps`, and `planPhases` in `src/lib/plan-view.ts` builds the page and the lesson strip.
- Every lesson has its own tick. For a published lesson it is the same record as "done" (`progress.completed_at`). For one not published yet it is a `plan_ticks` row with step `i:<item id>`.
- The bar at the top counts finished steps, not lessons. A step is finished when all its lessons are ticked.
- `/lesson/<id>?plan=<plan id>` follows the plan order for previous and next.
- `scripts/plans.ts` writes the owner's ten plans as steps, once (`settings.plansV2`). It skips a plan the owner edited, and keeps the old text in the same setting.

### Invoice file

- `/api/invoice/<id>` returns a PDF made on the server (`src/lib/invoice-pdf.ts`). Access: the buyer, or staff with the sales permission. Update the seller details there if you register for VAT.

## 12. Order of work for launch

1. Production database with daily backup, and one restore you tried yourself.
2. SMS provider, then test sign-up, new device and password reset with a real number.
3. Payment sandbox, then the checks in section 2.2.
4. Video host, playback, then the offline download from that host on a real iPhone.
5. Protection of Bunny links (section 2.4).
6. Switch on the scheduled job for `/api/cron` (section 2.3), then the load test on the new host.
7. `APP_ENV=production` and the domain.
