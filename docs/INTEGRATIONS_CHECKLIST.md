# Integrations checklist

**Status words**

- **Working**: runs against its real service or needs none.
- **Written, simulated only**: the code exists and its requests and replies were tested against imitations (`tests/providers.test.ts`). It has never talked to the real service.
- **Not connected**: test mode is active.

| #   | Integration        | Status                                           | Blocks launch |
| --- | ------------------ | ------------------------------------------------ | ------------- |
| 1   | SMS                | Written, simulated only. Not connected           | Yes           |
| 2   | Email              | Written, simulated only. Not connected           | Yes           |
| 3   | Payment            | Written, simulated only. Test gateway active     | Yes           |
| 4   | Video (Bunny)      | Written, simulated only. Local video works       | Yes           |
| 5   | Files (S3 or R2)   | Written, simulated only. Local disk works        | If no disk    |
| 6   | Browser push       | Written, never tried with real keys              | No            |
| 7   | Contact and waiting list | Working. Outside messages need 1 and 2     | No            |
| 8   | Scheduled jobs     | Working when called. **Nothing calls it yet**    | Yes           |
| 9   | Java service       | Working on the trial site                        | No            |

Use each provider's sandbox first. Real money and real messages need the owner's approval.

---

## 1. SMS (Taqnyat)

- **Credentials:** API token, and a sender name approved for Saudi numbers. Approval takes time, so start early.
- **Variables:** `SMS_PROVIDER=taqnyat`, `TAQNYAT_TOKEN`, `TAQNYAT_SENDER`.
- **Source:** `sendSms(phone, body)` in `src/lib/messaging.ts`. Nothing else calls the provider. Another provider means replacing this one function.
- **Used by:** sign-up, new device, password reset, linking a phone (`sendCode` in `src/actions/auth.ts`), and the waiting list.
- **Endpoint we call:** `POST https://api.taqnyat.sa/v1/messages`, recipient as `9665XXXXXXXX`.

**Test:** sign up with a real number, sign in from a second device, reset the password, then ask for a second code within 45 seconds.

**Success:** the message arrives within seconds. The code no longer appears on screen or in the log.

**Failure**

| Case                       | What the student sees                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| Provider down, no credit   | `502` «تعذّر إرسال الرمز الآن. جرّب بعد دقيقة.» The 45-second wait still applies              |
| Second request too soon    | `429`                                                                                      |
| More than 5 an hour or 10 a day to one number, or 30 an hour from one address | `429`                                   |
| 3 wrong codes              | `429` with `locked: true` for 10 minutes                                                   |

**Watch the cost.** Anyone can make the site send a code to any Saudi number within those limits. Set a daily spending cap and an alert at the provider. See TODO 4.2.

## 2. Email (Resend)

- **Credentials:** API key, and a verified domain (SPF, DKIM, DMARC).
- **Variables:** `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM="ديتيلز <no-reply@domain>"`.
- **Source:** `sendEmail(to, subject, text, cta?)` in `src/lib/messaging.ts`.
- **Used by:** code to a verified email, invoice after payment, group payment notice, waiting list, and a copy of contact messages when the site has an email in settings.

**Test:** link an email in the account page, buy a course, send a contact message.

**Success:** Arabic, right to left, correct links to `SITE_URL`, lands in the inbox and not in spam.

**Failure:** a failed code email returns `502`. A failed invoice or contact email is logged and does not affect the payment or the saved message.

## 3. Payment

### 3.1 Stream (streampay.sa), the owner's choice

He already has an active account.

- **Credentials:** API key and secret (`app.streampay.sa/settings/api-keys`), webhook secret (`/settings/webhooks`). Sandbox organisation first, then live.
- **Variables:** `PAYMENT_PROVIDER=stream`, `STREAM_API_KEY`, `STREAM_API_SECRET`, `STREAM_WEBHOOK_SECRET`. `STREAM_API_URL` only if Stream gives another address.
- **Webhook:** `https://<domain>/api/payments/stream`, all `PAYMENT_*` events.
- **Source:** `src/lib/stream.ts`, `src/lib/pay.ts`, `src/app/api/payments/stream/route.ts`, `src/app/checkout/return/[how]/[id]/route.ts`, `src/app/checkout/result/page.tsx`.

**How access opens.** `settle()` is the only place. For Stream it runs only after `reconcile()` asked Stream's server and found a `SUCCEEDED` or `SETTLED` payment for this order's link, in SAR, with the exact amount.

| Input                     | Trusted?                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| Browser return page       | No. It triggers a question to the gateway. Opening it by hand was tested and opens nothing   |
| Webhook body              | No. The signature is checked, then it only triggers the same question                        |
| Scheduled job             | Asks again about unpaid orders of the last 24 hours                                          |

**Sandbox test**

1. Success, decline, decline then success on the same page.
2. Pay, then close the page before returning. The course must open through the webhook.
3. Send the same webhook twice. One enrolment, one invoice, one notice.
4. Press "Subscribe" in two tabs. Only one link stays payable.
5. Full refund from the admin panel, then one from Stream's dashboard. Both close the course.
6. Partial refund from the dashboard. The course stays open.
7. A 100% coupon opens the course without the gateway. A group payment waits for the group.

**Not settled by their documentation, so check:** mada and Apple Pay on the page (`payment_methods` in `streamLink` lists Visa and Mastercard, and there is no mada switch), the event names, `payment_link.id` in the payload, how the Stream invoice shows VAT, and whether Stream sends its own invoice to the student.

**Failure:** Stream down at checkout gives `502` and marks the order failed, nothing is charged. A webhook that fails returns `503` so Stream retries. An amount mismatch is logged and opens nothing. A refused refund keeps the access and tells the admin.

### 3.2 Moyasar, alternative

- **Variables:** `PAYMENT_PROVIDER=moyasar`, `MOYASAR_SECRET_KEY`, `MOYASAR_WEBHOOK_SECRET`.
- **Webhook:** `https://<domain>/api/payments/moyasar`, same secret.
- **Source:** `src/lib/pay.ts`, `src/app/api/payments/moyasar/route.ts`.
- Same rules as Stream. A refund notice is now checked against Moyasar's server, and a partial refund no longer closes the course (fixed in this audit). An old unpaid Moyasar invoice is not closed when the student starts again. It expires after one hour.

### 3.3 Test gateway

`PAYMENT_PROVIDER=mock`, page `/pay/mock`, route `/api/payments/mock`. Refused in production.

## 4. Video

### 4.1 Local, works today

`VIDEO_PROVIDER=local` needs `ffmpeg` and a persistent disk. Uploads are converted to HLS at 360p, 720p and 1080p (`transcode` in `src/lib/media.ts`). There is no direct MP4. Files are served by `/api/stream/<ticket>/…`.

Each address is signed, lasts 2 hours, and carries a fingerprint of the student's session. **Tested: another student and a signed-out browser get `403`.** A removed session stops within 30 seconds. Free lessons watched without an account have an untied address.

Conversion runs inside the web process and uses the processor heavily. A restart during conversion leaves the file in "processing", so upload it again. For real use, prefer Bunny.

### 4.2 Bunny Stream

- **Credentials:** library ID, library API key, pull zone host, token authentication key.
- **Variables:** `VIDEO_PROVIDER=bunny`, `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_CDN_HOST` (`vz-….b-cdn.net`), `BUNNY_TOKEN_KEY`.
- **Source:** `bunnyUrl`, `startUpload`, `refreshAsset`, `playbackUrl` in `src/lib/media.ts`. Player in `src/components/player.tsx`. CSP hosts in `src/proxy.ts`.
- **Upload:** the browser sends the file straight to Bunny (tus) with a signature we create. The API key never reaches the browser.
- **Ready state:** no webhook. The admin page and the scheduled job ask Bunny for the status.

**Settings on Bunny's side**

| Setting                        | Value                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------- |
| Token authentication           | **On**. Without it the signature means nothing                                                 |
| MP4 fallback                   | **Off**. Otherwise the whole file can be downloaded in one piece                               |
| Direct play and embed          | Off                                                                                            |
| Allowed referrers              | Your domain. Helps a little, easy to fake                                                      |
| CORS                           | Allow `SITE_URL` on `.m3u8` and `.ts`. Needed for the player in some browsers and for offline  |
| Resolutions                    | 360, 720, 1080. Offline takes 720 or lower                                                     |

**What is not protected**

> With Bunny, **anyone who gets a signed address can play that video until it expires, up to 2 hours**, from any device and with no account. Bunny never sees our session cookie. The site limits who can *get* an address, not who can *use* it. Do not describe the video system as fully protected.

Options, strongest first:

1. **DRM** (Bunny MediaCage or similar). The only option that resists tools that save the stream. Costs more, and offline would need a new design.
2. **Edge check.** A Bunny edge script asks this app, or verifies a short token bound to the session, on every playlist and segment. Comes closest to what local video does now. `sessionHolds` in `src/lib/auth.ts` is the logic to copy.
3. **Shorter life.** Lower `PLAY_TTL` in `src/lib/media.ts`. When a request fails, the hls.js path in `src/components/player.tsx` asks for a new address and continues from the same place (4 tries). The native Safari path shows an error with a retry button instead. Read from the code, not measured with a real expiry, so test it before going below the length of your longest lesson.
4. **IP in the token.** Cheap, but phones change address when they move between Wi-Fi and mobile data.

A refund or a removed device stops **new** addresses at once. An address already given keeps working until it expires. There is no visible watermark, by the owner's decision.

**Test:** upload, wait for ready, play on iPhone Safari and Android Chrome, change quality, copy the address to another device (expect it to work until expiry, or `403` once you add option 1 or 2), then wait for expiry.

### 4.3 Offline video

- **Source:** `src/lib/offline.ts`, `src/components/offline.tsx`, `public/sw.js`, operations `offlineGet`, `offlineSizes`, `offlineCheck`.
- The parts are encrypted on the device with a key the browser will not export, and they play only inside the site. They stop at the end of the subscription, or 30 days after the device was last online.
- Tested with local video in Chromium: download, disconnect, play. **Not tested with Bunny.** It needs CORS, and the address must live long enough to finish.
- It stops casual copying. It is not DRM. iOS may clear the storage when the phone is full or the site is unused.
- The admin can switch it off in settings.

## 5. Files (S3 or Cloudflare R2)

- **Variables:** `STORAGE_PROVIDER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
- **Bucket:** private. CORS must allow `PUT` from `SITE_URL` with `content-type`.
- **Source:** `presign`, `startUpload`, `finishUpload`, `fileUrl` in `src/lib/media.ts`.
- PDF and HTML only. Question pictures are stored in the database (`pics`).
- Every PDF a student opens carries his name and phone in small print at the bottom. File addresses last 10 minutes and are not tied to the session.
- **Test:** upload a PDF, an HTML page, a file renamed to `.pdf` (must be refused), then open one as a student.

## 6. Browser push

- **Keys:** `npx web-push generate-vapid-keys`.
- **Variables:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:…`.
- **Source:** `push` in `src/lib/messaging.ts`, `PushToggle` in `src/components/account.tsx`, `public/sw.js`, operations `pushOn`, `pushOff`.
- **Preferences:** new content and announcements follow the student's switches. Replies, answers and refunds are always delivered.
- **iPhone:** works only after the site is added to the home screen.
- **Test:** turn it on in the account page, publish an announcement with "send a notification", press the notice.
- **Failure:** a dead subscription (404 or 410) is deleted. Without keys everything still appears in the site's own notification page. Changing the keys later disconnects every device.

## 7. Contact form and waiting list

| Point       | Contact                                                      | Waiting list                                                                 |
| ----------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Operation   | `contactSend`                                                | `waitlistJoin`                                                               |
| Stored in   | `contact_messages`                                           | `waitlist`, one row per course and contact. A repeat gives the same answer   |
| Shown in    | Admin, "الرسائل والطلبات"                                    | Same page, second tab                                                        |
| Limit       | 6 an hour per address                                        | 20 an hour per address                                                       |
| Message out | Email copy if the site has an email in settings              | Notice in the site, then SMS or email, when the first lesson is published    |
| Deleted     | A year after it is answered, or with the account             | 30 days after sending, or with the account                                   |

With console providers nobody is marked as notified, so nobody is lost. Three failed tries stop a row. **Test:** join twice with the same number, publish the first lesson of a course that has none, run the job, expect one message.

## 8. Scheduled jobs

- **Call:** `GET /api/cron`, header `Authorization: Bearer <CRON_SECRET>`, every 10 minutes. Or `npm run cron`.
- **Source:** `src/app/api/cron/route.ts`, `runJobs` in `src/lib/jobs.ts`.
- **It does:** publish scheduled lessons, send one notice per course for new lessons, ask the gateway about unpaid orders, refresh Bunny status, message the waiting list, close overdue quiz attempts, clean old rows.
- **Hosts:** `docker-compose.yml` has it. `vercel.json` has it (needs a plan that allows this frequency). On the trial Railway project a `details-cron` service is prepared and waits for a deploy.

**Success:** `200` and `{ "published", "closedAttempts", "latePayments", "waitlist" }`. **Failure:** `401` for a wrong secret, `500` for an error. Safe to repeat.

> **Before the first run** on a database that already has published lessons: the first run sends a notice about all of them. To skip it, run once: `update items set notified_at = now() where status = 'published' and notified_at is null;`

## 9. Java service

`JAVA_URL`. Source: `src/lib/jgrade.ts` here, and branch `exams` for the service. Setup and safety notes are in [PRODUCTION_SETUP.md, section 8](PRODUCTION_SETUP.md). **Test:** admin, question bank, open a code question, press the try button. **Failure:** 20 seconds at most, then the student compares by eye and quiz code goes to the teacher.
