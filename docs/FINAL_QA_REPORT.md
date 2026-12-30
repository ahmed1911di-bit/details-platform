# Final QA report

Date: 30 December 2026. Scope: the development copy. Nothing was deployed, no production service was contacted, no real money or message was sent.

**Where the tests ran:** Linux, Chromium, and the WebKit engine Safari is built on. **No physical phone was used.**

## 1. Result

- 17 confirmed issues were found and 17 were fixed. The colour change in issue 16 was seen only on the owner's iPhone, so confirm it there. The most serious: **a fresh install failed completely on PostgreSQL 16.**
- No open critical issue is known in the code itself.
- What still blocks launch is external: SMS, email, live payment, video host, hosting, backups. See [DEVELOPER_TODO.md](DEVELOPER_TODO.md).

## 2. Automated results

Run on the final code.

| Command                                                 | Result                                                                                                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                     | No errors                                                                                                                                                           |
| `npm run format:check`                                  | Clean                                                                                                                                                               |
| `npm run build`                                         | Success                                                                                                                                                             |
| `npm test`                                              | 18 of 18                                                                                                                                                            |
| `npm run test:providers`                                | 19 of 19, simulated providers                                                                                                                                       |
| `npm run test:e2e`, PostgreSQL 17                       | 83 of 83                                                                                                                                                            |
| `npm run test:e2e`, without the Java service            | 83 of 83                                                                                                                                                            |
| `npm run test:e2e`, PostgreSQL 16                       | 83 of 83                                                                                                                                                            |
| `npm audit --omit=dev`                                  | 0 vulnerabilities                                                                                                                                                   |
| `npm audit` with development packages                   | 4 moderate, one cause: an old `esbuild` inside `drizzle-kit`. It affects a developer's machine only. The offered fix is a breaking downgrade, so it was not applied |
| `npx drizzle-kit check`                                 | Clean                                                                                                                                                               |
| Clean copy: install, migrate, setup, demo, build, start | Works, following the README word for word                                                                                                                           |
| `npm run test:load -- 100 60`                           | 3,357 requests, median 22 ms, 95% under 162 ms, no errors                                                                                                           |
| `npm run test:load -- 200 60`                           | 5,470 requests, median 137 ms, 95% under 1.8 s, no errors                                                                                                           |

The load test ran on 2 cores shared by the site, the database and the test itself.

**Tests that failed during the audit**

| Failure                                                      | Cause                                                    | Action                   |
| ------------------------------------------------------------ | -------------------------------------------------------- | ------------------------ |
| Migration on PostgreSQL 16: `unsafe use of new value "head"` | Code                                                     | Fixed, issue 1           |
| 4 new end-to-end tests                                       | Code. Written first to prove issues 2 to 6 and 8         | Fixed, all pass          |
| Load test: "attempt not found" 51 times                      | Test script chose a practice quiz, which has no attempts | Script fixed, run again  |
| `pg_dump` refused                                            | Environment: client 16, server 17                        | Rehearsed on a 16 server |

## 3. Issues found and fixed

| #   | Severity | Issue                                                                                                                                                                                           | Fix                                                                                                                         |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | **High** | Fresh install failed on PostgreSQL 16. A migration used an enum value added in the same transaction                                                                                             | `drizzle/0023_hide.sql` compares as text. Existing databases are not touched                                                |
| 2   | Medium   | A coupon limited to one use could be taken by up to 7 students at the same moment                                                                                                               | `checkout` in `src/actions/student.ts` and `findCoupon` in `src/lib/pay.ts` lock the coupon row                             |
| 3   | Medium   | Two parallel checkouts by one student left two payable orders, so he could pay twice                                                                                                            | Same transaction. The older link is closed                                                                                  |
| 4   | Medium   | Per-address rate limits could be bypassed by sending a fake `cf-connecting-ip` header                                                                                                           | `clientInfo` in `src/lib/auth.ts`. The header is read only with `TRUST_PROXY=cloudflare`                                    |
| 5   | Medium   | Request bodies had no size limit. A visitor's 60 MB request was read fully into memory                                                                                                          | `readText` in `src/lib/http.ts`: 8 MB, 60 MB for staff, 1 MB for webhooks                                                   |
| 6   | Medium   | 50 wrong passwords from one machine locked the real owner out of his account for up to an hour                                                                                                  | `login` in `src/actions/auth.ts`. A locked machine no longer counts against the account                                     |
| 7   | Medium   | Moyasar: a partial refund notice closed the course, and the notice was believed without asking the gateway                                                                                      | `moyasarRefunded` in `src/lib/pay.ts`                                                                                       |
| 8   | Low      | Deleting an account left the student's saved bank questions and plan ticks                                                                                                                      | `deleteAccount`. The test now checks every table that has `user_id`                                                         |
| 9   | Low      | After a refund, access granted by hand still showed as paid in the students report                                                                                                              | `grant` in `src/actions/admin.ts`                                                                                           |
| 10  | Low      | Two operations that can run Java had no limit                                                                                                                                                   | `mistakeCheck`, `drillCheck`: 90 a minute                                                                                   |
| 11  | Low      | "Remove from the waiting list" deleted at once, with no question and no undo                                                                                                                    | Confirmation in `src/components/admin/inbox.tsx`                                                                            |
| 12  | Low      | Documentation: API.md missed 29 of 193 operations. `.env.example` missed 3 variables. The permission test skipped the question bank                                                             | All complete. `docs:api` now fails if one is missing                                                                        |
| 13  | Low      | Admin: file names in the upload window and contacts in the waiting list sat on the wrong side, and the remove button fell to a second line on phones                                            | `globals.css`, `inbox/page.tsx`, `upload.tsx`                                                                               |
| 14  | Low      | Missing indexes for webhook lookups and deletes, unused imports, and "null" shown when removing an assistant with no name                                                                       | Migration `0027_lookup_indexes`, cleanup                                                                                    |
| 15  | Low      | Admin side menu on a computer: opening a group made a scrollbar appear and moved the whole menu 10 px sideways. Seen only where scrollbars take space, so the first sweep missed it             | `scrollbar-gutter` on `.sidew .side` in `globals.css`                                                                       |
| 16  | Low      | Phone menu: opening a group also set styles on the page behind it, and on the owner's iPhone the glass header changed colour for a moment. On a computer it touched the content beside the menu | `under` and `slideTo` in `src/components/folds.tsx` stop at the menu and skip what is not below                             |
| 17  | Low      | Menu: the green marker measured its place before the movement ended and landed on another row, covering its text                                                                                | `src/components/glide.ts`. The marker shows only while moving between pages. At rest the colour is the row's own background |

**Database impact:** `0027` adds nine indexes and changes no data. No column or row was removed.

## 4. Student journey

A new account, through the real interface on a 430 × 932 screen. **26 of 26 steps passed, with no script or server error.**

First visit · locked lesson as a visitor · free video plays · sign-up with empty fields · wrong code then right code · return to checkout · wrong coupon · failed payment opens nothing · **opening the result page by hand opens nothing** · successful test payment opens the course · paid video plays and the position is saved · note · favourite · lesson complete · question to the teacher · teacher answers, notice arrives · quiz, answer kept after reload, grade · mistakes · question bank, result kept after reload · study plan tick · invoice page and PDF · **a second student cannot see the video, invoice, notes or admin panel** · **a copied video address returns 403 for him** · second device needs a code · third device warns and signs out the oldest · forgotten password signs out other devices · edit name · sign out · delete account asks for the word «حذف».

**Offline video:** downloaded, connection cut, played. The parts are encrypted and the key cannot be exported. Local video, Chromium only.

## 5. Admin journey

**15 of 15 passed**, checking the effect on the student's side each time.

Announcement (empty refused, appears, delete asks, undo restores) · coupon works then stops · new item is a hidden draft, then published · section delete asks · fake PDF refused, empty search · grant and revoke · suspend signs out at once · **assistant with one permission sees only that section, and loses it when removed** · invoice search and refund closes access · site settings reach visitors · contact message and waiting list · new quiz · new bank question · audit log, reports, Excel.

Every other admin operation is covered by the end-to-end suite over HTTP. **Every distinct visible button on 81 pages was pressed (at most 90 per page): 438 for visitors and students, 754 for admins, with requests blocked so nothing changed. No dead button and no script error.** Java file and divider deletes do not ask, because they show the undo bar.

## 6. Permissions

| Check                                                                                                                                   | Result                   |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Every operation as visitor and as student, every staff operation and admin page with **each single assistant permission**, every export | 2,616 checks, 0 problems |
| Another student's note, order, invoice, attempt, device                                                                                 | `404`                    |
| Null, array, text and wrong types sent to every operation                                                                               | Never a `500`            |

## 7. Security review

| Area                | Finding                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Passwords, sessions | scrypt with salt. Random tokens, only hashes stored. Cookies `HttpOnly`, `Secure`, `SameSite=Lax`                                |
| CSRF                | Origin and `Sec-Fetch-Site` checked on every write, JSON only                                                                    |
| SQL injection       | Drizzle parameters. One query builds a list by hand (`publishMany` in `src/actions/content.ts`) and accepts validated UUIDs only |
| XSS                 | React escaping. The few raw HTML places escape first. CSP with a new nonce per request, no `unsafe-inline` scripts               |
| Uploads             | Real type checked from the content, not the name. HTML runs in a sandbox without the site's cookies                              |
| Payment             | Amount, currency and status come from the gateway's server. The test gateway is refused in production                            |
| Secrets             | None in the repository or the browser bundle. `.env` is ignored by git and Docker. Codes are logged only with console providers  |
| Production mode     | Refuses test providers, hides `/states` and `/pay/mock`, turns on HSTS. Tested                                                   |

**Open points**

| Severity | Point                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **High** | **With Bunny, a signed video address works for anyone until it expires (2 hours).** Local video is tied to the session. The video system must not be called fully protected |
| Medium   | Anyone can make the site send codes to someone else's number (5 an hour, 10 a day), or lock its codes for 10 minutes with wrong tries. Costs money and annoys               |
| Medium   | Offline video is not DRM. Screen recording cannot be stopped by a website                                                                                                   |
| Low      | A signed-in session can change the account's phone or email with a code sent to the **new** one. The old one is not told                                                    |
| Low      | PDF and HTML addresses last 10 minutes and are not tied to the session. PDFs carry the student's name                                                                       |
| Low      | Question pictures open for anyone who has the random address                                                                                                                |
| Low      | Sign-up reveals an existing phone or email                                                                                                                                  |
| Low      | `forgotSend` may answer more slowly for an existing account once a real SMS provider is connected                                                                           |

This was a review by the same assistant that wrote much of the code, not an outside penetration test.

## 8. Visual review

| Check                                                                                                              | Result                                                                                             |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| 81 pages at 320, 390, 768, 1024, 1366 and 1920 px (486 views): overlap, cut text, sideways scroll                  | No real issue. The remaining alerts are the number inside the seek button and two-line text limits |
| Text and icon contrast, 162 views, light and dark                                                                  | Only elements dimmed on purpose (not published yet, switched off)                                  |
| Popups, menu, tabs, both themes                                                                                    | Fine                                                                                               |
| Contact sheets of every page looked at by eye                                                                      | Alignment issues 13 fixed                                                                          |
| Previous fixes: header capsules, menu, page opening position, reload position, plan ring and phrases, theme change | Still working                                                                                      |
| Admin lists opened and closed frame by frame, Chromium and WebKit, with visible scrollbars                         | No movement except the arrow                                                                       |
| WebKit engine: where each page opens and returns                                                                   | 0 problems                                                                                         |

No remaining visual problem was found, so there are no screenshots of open ones.

## 9. Data integrity

After thousands of automated operations: no order whose total differs from price minus discount, no refunded order without a refund, no item in the wrong course or folder, no exam or plan pointing to something missing, no account with more than 2 devices.

**Backup rehearsal:** dump, restore into an empty database, every table count equal, site started from the copy. Test data, PostgreSQL 16.

## 10. Not tested

- Real payment, refund and webhooks at Stream or Moyasar. Apple Pay, mada
- Real SMS and email delivery
- Bunny: upload, playback, expiry, CORS, offline
- S3 or R2
- Browser push with real keys
- A physical iPhone, Android phone or tablet. Safari on iPhone behaves differently from the WebKit engine in some details
- Firefox, Edge, Samsung Internet
- A real screen reader user
- Building the Docker image, and the full `docker compose` set
- Load on the production host, and several instances together
- A long lesson (an hour or more) from start to end, and playback across the expiry of its address
- PostgreSQL 15 and older, or 18
- Admin pages on the live trial site

## 11. Acceptance questions

| #   | Question                                   | Answer                                                                                                            |
| --- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| 1   | Can another developer run it without help? | Yes. Tried from a clean copy                                                                                      |
| 2   | Is the backend understandable?             | Yes, with one warning: **comments in the code are in Arabic**                                                     |
| 3   | Are all integrations identified?           | Yes                                                                                                               |
| 4   | Are all environment variables documented?  | Yes. Compared with the code                                                                                       |
| 5   | Are migrations documented?                 | Yes                                                                                                               |
| 6   | Are payment flows documented?              | Yes. **Not proven against the real gateway**                                                                      |
| 7   | Are login and permissions documented?      | Yes                                                                                                               |
| 8   | Are security limitations documented?       | Yes, section 7                                                                                                    |
| 9   | Can the tests be repeated?                 | Yes. The browser journeys and visual sweeps were run with the auditor's own scripts, which are not in the project |
| 10  | Is the source organized?                   | Yes                                                                                                               |
| 11  | Do earlier interface fixes still work?     | Yes, in Chromium and WebKit. **Not confirmed on a phone by us**                                                   |
| 12  | Are critical issues solved or documented?  | Yes                                                                                                               |

**Is it ready for real students today? No.** Sections 1 and 2 of [DEVELOPER_TODO.md](DEVELOPER_TODO.md) come first.
