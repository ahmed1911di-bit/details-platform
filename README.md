# منصة ديتيلز

منصة شروحات Java: موقع الطالب، ولوحة تحكم من 18 صفحة، ودفع، وفيديو محمي.
Next.js 16 + TypeScript + PostgreSQL (Drizzle).

**لمبرمج الباك إند:** ابدأ من [docs/HANDOFF.md](docs/HANDOFF.md)، وكل العمليات في [docs/API.md](docs/API.md).

## التشغيل على جهازك

المتطلبات: Node 22 أو أحدث، وPostgreSQL، وffmpeg (للفيديو المحلي).

```bash
cp .env.example .env      # عبّ DATABASE_URL و SESSION_SECRET و CRON_SECRET و ADMIN_PHONE
npm install
npm run db:migrate        # ينشئ الجداول
npm run db:setup          # المواد الثلاث وفصولها، وبنك أسئلة Java 2، وحساب المدير
npm run db:demo           # اختياري: محتوى تجريبي (ممنوع في الإنتاج)
npm run dev               # http://localhost:3000
```

الدخول بالجوال أو البريد مع كلمة مرور، ورمز تحقق عند إنشاء الحساب أو الدخول من جهاز جديد. حساب المدير أول مرة: «نسيت كلمة المرور» ثم عيّن كلمة مرور. مع `SMS_PROVIDER=console` الرمز ينطبع في نافذة الأوامر.

## النشر

### الخيار 1: سيرفر واحد (Docker)

سيرفر Ubuntu عليه Docker، ونطاق يأشر عليه:

```bash
cp .env.example .env      # APP_ENV=production، و SITE_URL، و DOMAIN، و DB_PASSWORD، ومفاتيح الخدمات
docker compose up -d --build
```

يشغّل الموقع وقاعدة البيانات وHTTPS والمهام الدورية ونسخة احتياطية يومية في مجلد `backups`. انسخ هذا المجلد خارج السيرفر بانتظام.

### الخيار 2: Vercel + قاعدة بيانات مُدارة (Neon أو Supabase)

- لازم `VIDEO_PROVIDER=bunny` و `STORAGE_PROVIDER=s3`، لأن Vercel ما عنده قرص دائم.
- شغّل `npm run db:migrate` و `npm run db:setup` من جهازك على قاعدة الإنتاج.
- المهام الدورية معرّفة في `vercel.json` كل 10 دقائق، وتحتاج خطة تسمح بهذا التكرار. وإلا استدعِ `/api/cron` من أي خدمة جدولة بالترويسة `Authorization: Bearer CRON_SECRET`.
- فعّل النسخ الاحتياطي اليومي من مزوّد قاعدة البيانات.

### ربط الخدمات

| الخدمة           | المتغيرات                                                                                 | وش تسوي في لوحتها                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| ستريم (Stream)   | `PAYMENT_PROVIDER=stream`، `STREAM_API_KEY`، `STREAM_API_SECRET`، `STREAM_WEBHOOK_SECRET` | أضف Webhook على `https://نطاقك/api/payments/stream` لأحداث `PAYMENT_*`. جرّب بمفاتيح الحساب التجريبي أولًا. التفاصيل في docs/HANDOFF.md قسم 2.2      |
| Moyasar          | `PAYMENT_PROVIDER=moyasar`، `MOYASAR_SECRET_KEY`، `MOYASAR_WEBHOOK_SECRET`                | أضف Webhook على `https://نطاقك/api/payments/moyasar` لأحداث الدفع والاسترداد، بنفس السر. فعّل مدى وApple Pay. جرّب بمفاتيح `sk_test` أولًا            |
| Taqnyat          | `SMS_PROVIDER=taqnyat`، `TAQNYAT_TOKEN`، `TAQNYAT_SENDER`                                 | سجّل اسم مرسل معتمد                                                                                                                                 |
| Resend           | `EMAIL_PROVIDER=resend`، `RESEND_API_KEY`، `EMAIL_FROM`                                   | وثّق النطاق                                                                                                                                         |
| Bunny Stream     | `VIDEO_PROVIDER=bunny`، `BUNNY_*`                                                         | من إعدادات الـ Pull Zone التابع للمكتبة فعّل Token Authentication وانسخ مفتاحها إلى `BUNNY_TOKEN_KEY`، وعطّل MP4 Fallback، وفعّل جودات 360 و720 و1080 |
| Cloudflare R2    | `STORAGE_PROVIDER=s3`، `S3_*`                                                             | حاوية خاصة، مع CORS يسمح لنطاقك بـ `GET` و `PUT` والترويسة `content-type`                                                                          |
| تصحيح أكواد Java | `JAVA_URL`                                                                                | خدمة منفصلة (فرع `exams`، المسار `/api/java`). بدونها الطالب يقارن بنفسه والمدرس يصحح                                                              |
| إشعارات المتصفح  | `VAPID_*`                                                                                 | `npx web-push generate-vapid-keys`                                                                                                                 |

`APP_ENV=production` يرفض بوابة الدفع الوهمية والرسائل الوهمية. `APP_ENV=staging` لبيئة التجربة، ويمنع محركات البحث.

خلف Cloudflare أو Vercel تنقرأ المدينة وعنوان IP من ترويساتهم. إذا الموقع مكشوف بدون وسيط ضع `TRUST_PROXY=0`.

## الاختبارات

```bash
npm run format            # يرتب شكل الكود تلقائيًا، شغّله قبل كل رفع
npm test                  # التصحيح والتلوين وExcel والصيغ
npm run test:providers    # الدفع والفيديو والرسائل بردود محاكاة
npm run build && npm start   # في نافذة، ثم:
npm run test:e2e          # معايير القبول عبر HTTP (على بيئة تجربة فيها db:demo)
```

## هيكل الكود

- `src/db/schema.ts` الجداول، و`drizzle/` ترحيلاتها. بعد أي تعديل: `npm run db:generate`
- `src/actions/` كل عمليات الكتابة. كل عملية تعلن الصلاحية المطلوبة، والفحص في `define.ts`
- `src/lib/` الدخول، والدفع `pay.ts`، والفيديو والملفات `media.ts`، والتصحيح `grade.ts`، والمهام الدورية `jobs.ts`
- `src/app/` الصفحات، و`src/components/` المكونات

### الجداول

| المجموعة    | الجداول                                                                                                                     |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| الحسابات    | users, staff_permissions, devices, sessions, login_events, otp_codes, rate_limits                                           |
| المحتوى     | courses, sections, folders, items, media_assets, item_files, timestamps, java_files, past_exams, exam_videos                |
| الاختبارات  | quizzes, questions, attempts, answers, pending_reviews, mistakes                                                            |
| بنك الأسئلة | questions (بـ course_id بدل item_id), pics, bank_exams, bank_runs, bank_stats                                               |
| الشراء      | terms, coupons, orders, payment_events, refunds, enrollments                                                                |
| النشاط      | progress, favorites, notes, watch_days, replay_events (بدون أي ربط بالطالب)                                                 |
| التواصل     | announcements, study_plans, exam_dates, survey_questions, survey_responses, testimonials, notifications, push_subscriptions |
| الإدارة     | audit_log (قاعدة البيانات ترفض تعديله أو حذفه), settings                                                                    |

## الخطوط

IBM Plex Sans Arabic وJetBrains Mono (رخص مفتوحة). خط ثمانية غير مدمج لأن ترخيصه يمنع رفع ملفاته بشكل قابل للتنزيل.
