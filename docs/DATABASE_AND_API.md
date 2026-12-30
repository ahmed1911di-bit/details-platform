# Database and API

## 1. Database

PostgreSQL 16 or 17. Schema in `src/db/schema.ts`, 28 migrations in `drizzle/`. 62 tables, 95 foreign keys, 118 indexes.

**Conventions.** Money is an integer in halalas (19900 = 199.00 SAR). Times are `timestamptz`. Plain dates (`expires_on`, `ends_on`) are Riyadh days and include the last day. IDs are random UUIDs.

### 1.1 Tables

| Group         | Tables                                                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts      | `users`, `passwords`, `staff_permissions`, `devices`, `sessions`, `login_events`, `otp_codes`, `rate_limits`                                        |
| Content       | `courses`, `terms`, `sections`, `folders`, `dividers`, `items`, `item_files`, `timestamps`, `java_files`, `past_exams`, `exam_videos`               |
| Media         | `media_assets`, `media_folders`, `pics` (question pictures, stored as bytes)                                                                        |
| Quizzes       | `quizzes`, `questions`, `attempts`, `answers`, `pending_reviews`, `mistakes`, `drills`                                                              |
| Question bank | `questions` (with `course_id` and no `item_id`), `bank_exams`, `bank_runs`, `bank_stats`, `bank_saves`                                              |
| Sales         | `coupons`, `marketers`, `groups`, `orders`, `payment_events`, `refunds`, `enrollments`                                                              |
| Activity      | `progress`, `favorites`, `notes`, `html_states`, `watch_days`, `replay_events` (no link to a student)                                               |
| Study plans   | `study_plans`, `plan_ticks`, `exam_dates`                                                                                                           |
| Messages      | `announcements`, `notifications`, `push_subscriptions`, `lesson_questions`, `waitlist`, `contact_messages`, `survey_questions`, `survey_responses`, `testimonials` |
| Admin         | `settings`, `audit_log`, `undo_ops`, `undo_rows`                                                                                                    |

### 1.2 Main relations

```
users ─┬─ passwords (1:1)      ├─ devices ── sessions
       ├─ staff_permissions    ├─ progress, notes, favorites, mistakes, attempts ── answers
       └─ orders ─┬─ refunds (at most one)
                  └─ enrollments (one per user and course)
courses ─┬─ sections ─┬─ folders (two levels)
         │            └─ items ─┬─ media_assets, item_files, timestamps, java_files
         │                      ├─ quizzes ── questions
         │                      └─ past_exams ── bank_exams
         ├─ study_plans ── plan_ticks, exam_dates
         └─ groups ── orders
```

**On delete**

- A course, section or item takes its content and the students' activity on it with it.
- A folder or a media file is only unlinked (`set null`), except `item_files` and `exam_videos`, whose rows go with the file.
- **Orders, refunds, groups and their users, courses, terms and coupons cannot be deleted while linked.** The interface refuses first, with a clear message.
- An account is never removed. `deleteAccount` clears name, phone and email, deletes the student's rows, and keeps orders for the accounts. His lesson questions stay without a name.

**Rules the database itself enforces**

| Rule                                               | How                                                    |
| -------------------------------------------------- | ------------------------------------------------------ |
| One account per phone, one per email               | `users_phone_unique`, `users_email_unique`             |
| One enrolment per student and course               | `enrollments_user_course`                              |
| One refund per order                               | `refunds_order_id_unique`                              |
| One open attempt per student and quiz              | `attempts_one_open`, partial                           |
| One payment event per provider and ID              | `payment_events_unique`                                |
| One waiting list row per course and contact        | `waitlist_once`                                        |
| One survey answer per student and course           | `survey_once`                                          |
| A question belongs to a quiz or to a bank          | check `questions_home`                                 |
| The audit log can only grow                        | trigger `audit_log_guard`                              |

**Functions:** `item_off(id)` and `section_off(id)` decide whether something is hidden by itself or by a parent. `undo_apply` and `redo_apply` run the undo.

**Columns without a foreign key, on purpose:** `payment_events.order_id`, `login_events.device_id`, `audit_log.actor_id`, `items.solution_item_id`. JSON columns also hold IDs (`questions.lesson_ids`, `bank_exams.secs`, `study_plans.steps`). An integrity check found no broken reference in them.

**Columns no longer used:** `users.major`, `users.notify_expiry`, `enrollments.reminded_at`, `quizzes.pass_percent`, `attempts.passed`, `coupons.marketer`, `questions.lesson_item_id`, `study_plans.item_ids`. Left in place because removing them deletes data.

### 1.3 Migrations

- Edit `src/db/schema.ts`, run `npm run db:generate -- --name what`, read the SQL, commit both.
- A new table that admins can undo needs the `undo_log` trigger, and its operations must be in `UNDOABLE` (`src/lib/undo.ts`).
- **Enum trap.** All pending files run in one transaction. PostgreSQL 16 refuses a new enum value inside the transaction that added it. Compare as text (`kind::text = 'head'`), as `0023_hide.sql` does. This broke fresh installs on 16 until this audit.
- `0001`, `0008`, `0010`, `0012`, `0019`, `0020`, `0023` and `0025` contain hand-written functions or triggers. Drizzle does not know about them.

`npx drizzle-kit check` passes.

## 2. API

### 2.1 Operations

`POST /api/a/<name>`, JSON in, JSON out. 193 operations. **[API.md](API.md) lists every one with its permission and input.** It is generated from the code.

**A request must have**

| Part             | Value                                                                              |
| ---------------- | ---------------------------------------------------------------------------------- |
| `Origin`         | The site itself. Otherwise `403`                                                   |
| `Content-Type`   | `application/json`. Otherwise `415`                                                |
| Cookie           | `details_sid`, `HttpOnly`, set at login                                            |
| Body             | 8 MB at most, 60 MB for staff operations that carry files. Otherwise `413`         |

**Reply**

- Success: `200` with the operation's object. Most writes return `{ "ok": true }`.
- Failure: `{ "error": "Arabic sentence" }`, shown to the user as it is. Extra fields may follow: `locked`, `expired`, `restart`, `exists`.
- An admin change that can be undone adds the header `x-undo` (URL-encoded JSON with `id` and `label`).

| Status | Meaning                                                      |
| ------ | ------------------------------------------------------------ |
| 400    | Wrong input or a refused rule                                |
| 401    | Not signed in, or the session ended                          |
| 403    | No permission, no subscription, suspended, or another origin |
| 404    | Not found, hidden, or belongs to someone else                |
| 409    | Conflict: account exists, price changed, second checkout     |
| 413, 415 | Too large, not JSON                                        |
| 429    | Rate limit. `locked: true` means a lock of 10 minutes        |
| 502    | SMS, email or payment provider did not answer                |
| 500    | Our error. Details in the log only                           |

**Permission column in API.md:** `any` (visitor too), `user` (signed in), `student`, `perm: x` (admin, or an assistant with `x`). Two operations marked `user` check inside: `picUp` and `codeTry` need `bank` or `quizzes`.

### 2.2 Replies worth knowing

| Operation                                      | Success reply                                                                                         |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `registerSend`, `forgotSend`                   | `{ sent, demo? }`. `demo` is the code, for test numbers outside production only                       |
| `login`                                        | Signed in `{ ok, role, needsName }`, or `{ code: { via, to, other, ticket }, demo? }`, or `{ confirm: { device, ticket } }` |
| `register`, `loginCode`, `forgotSave`          | `{ ok, role, needsName }` or `{ confirm }`                                                            |
| `forgotCheck`                                  | `{ ticket }`, 15 minutes, one use                                                                     |
| `video`, `introVideo`                          | `{ url, duration }`                                                                                   |
| `file`                                         | `{ url, marked }`                                                                                     |
| `offlineGet`                                   | `{ uid, now, url, duration, title, place, until }`                                                    |
| `quizSave`                                     | `{ saved }`. `false` when the time is over                                                            |
| `quizSubmit`                                   | `{ ok }`, or `{ blank: n }` when questions are empty and `force` was not sent                         |
| `drillCheck`                                   | `{ correct: true, explanation }` or `{ correct: false, tries, near, hint, lessons }`                  |
| `bankStart`, `bankExamStart`, `bankRetry`, `mistakeStart` | `{ id }` of the run                                                                       |
| `bankCheck`, `bankMark`                        | `{ r }`: result, right answer, explanation                                                            |
| `coupon`                                       | `{ code, discount, total }`                                                                           |
| `checkout`                                     | `{ url }`                                                                                             |
| `orderStatus`                                  | `{ status }`: `pending`, `paid`, `failed`, `refunded`                                                 |
| `groupCreate`                                  | `{ code }`                                                                                            |
| `noteAdd`                                      | `{ id, sec, text, at }`                                                                               |
| `uploadStart`                                  | `{ assetId, via: "put" \| "tus", … }`                                                                 |
| `itemAdd`, `planSave`, `quizAdd`, `sectionAdd` | `{ id }`                                                                                              |

### 2.3 Other routes

| Route                                       | Access                                                    | Returns                                                                          |
| ------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `GET /api/stream/<ticket>/<file>`           | Signed 2 h, tied to the session                           | HLS playlist or part                                                             |
| `GET /api/file/<ticket>`                    | Signed 10 min                                             | PDF with the student's name                                                      |
| `GET /api/html/<ticket>`                    | Signed 10 min                                             | HTML in a sandbox with no access to the site's cookies                           |
| `GET /api/pic/<id>`                         | Anyone who has the random ID                              | Question picture                                                                 |
| `GET /api/invoice/<id>`                     | Buyer, or `sales`                                         | PDF                                                                              |
| `GET /api/export/<what>`                    | `sales`, `students` (admin), `survey`, templates          | Excel or CSV                                                                     |
| `PUT /api/upload/<id>?t=`                   | Signed 6 h, given by `uploadStart`                        | `{ ok }`                                                                         |
| `POST /api/payments/stream`                 | HMAC signature                                            | `{ received }`, `401`, `413`, `503` (retry)                                      |
| `POST /api/payments/moyasar`                | Secret, or our signed callback                            | same                                                                             |
| `POST /api/payments/mock`                   | HMAC, test gateway only                                   | same                                                                             |
| `GET /checkout/return/<ok or no>/<order>`   | Anyone                                                    | Redirect to the result page. Trusts nothing                                      |
| `GET /api/cron`                             | Bearer `CRON_SECRET`                                      | Counters                                                                         |
| `GET /api/health`                           | Anyone                                                    | `{ ok }`, `503` when the database is down                                        |

## 3. Business rules

**Access to a lesson** (`accessTo` in `src/lib/content.ts`), in order: staff with `content` → open. Draft or hidden → not found. Not published yet → "soon". Free → open. Active enrolment → open. Otherwise locked. An enrolment is active when it is not revoked and `expires_on` is today or later.

**Price** (`src/lib/price.ts`): the sale price while it is valid, otherwise the base price. The student sends the total he saw. If it changed, `409`.

**Coupons:** percent or amount, optionally for some courses, with a last day and a maximum number of uses. Paid orders, refunded orders and orders pending for less than an hour count as uses. The coupon row is locked during checkout, so two students cannot take the last use together. Not combined with the group price. A result between 0 and 1 riyal is refused. 0 opens the course without the gateway.

**Orders:** `pending → paid → refunded`, or `pending → failed`. A failed order may still become paid if the gateway confirms it later. Starting a new checkout fails the older one and closes its Stream link. Course access ends with the term.

**Selling is refused** when no lesson is published, when there is no current term, when the course is hidden, when the student already has access, or when he already paid in a waiting group.

**Refund:** full amount only, from the admin panel. Closes access. Access granted again by hand after a refund counts as a gift in the reports.

**Groups:** one open link per student and course. Counts paid people, not orders. After activation the link stays open 3 days for late members.

**Grading:** on the server. Text answers are normalised and compared with the accepted list. What differs in code questions runs on Java. "Close" answers go to the teacher for review. Accepting one regrades everyone who wrote it.

**Progress:** a video is complete when it ends or when the student ticks it. A quiz completes on submit. Plan ticks use the same record.

**Notifications:** `content` and `ann` respect the student's switches. `reply`, `answer`, `refund` are always delivered.

**Rate limits** (`rate_limits` table, shared by all instances)

| What                          | Limit                                                     |
| ----------------------------- | --------------------------------------------------------- |
| Login, one account and address | 5 in 10 min                                              |
| Login, one address            | 150 an hour                                               |
| Login, one account            | 50 an hour                                                |
| Codes to one number or email  | 1 in 45 s, 5 an hour, 10 a day                            |
| Codes from one address        | 30 an hour                                                |
| Checkout, coupon              | 12 and 15 in 10 min                                       |
| Question check (bank, practice, mistakes) | 90 a minute                                   |
| Files, offline videos         | 120 in 10 min, 600 an hour                                |
| Lesson questions              | 20 an hour                                                |
| Contact, waiting list         | 6 and 20 an hour per address                              |
