# API reference (generated)

Run `npm run docs:api` after you change an action. Do not edit by hand.

Every row is `POST /api/a/<name>` with a JSON body. Success: 200 + JSON. Failure: `{ "error": "Arabic message" }` with 400, 401, 403, 404, 409, 413, 415 or 429.

## Auth

| Action | Who | Input |
|---|---|---|
| `registerSend` | any | `signup` |
| `register` | any | `signup.extend({ code: codeIn })` |
| `login` | any | `{ id: identity, password: pass }` |
| `loginSend` | any | `step2` |
| `loginCode` | any | `step2.extend({ code: codeIn })` |
| `confirmDevice` | any | `{ ticket: string }` |
| `forgotSend` | any | `{ id: identity }` |
| `forgotCheck` | any | `{ id: identity, code: codeIn }` |
| `forgotSave` | any | `{ ticket: string.max(500), password: pass }` |
| `passwordSave` | user | `{ current: string.max(200).default(""), password: pass }` |
| `linkSend` | user | `target` |
| `linkContact` | user | `{ to: target, code: codeIn }` |
| `logout` | any | `{}` |

Shared shapes:

- `target`: `discriminatedUnion("via", [ object({ via: literal("phone"), value: phone }), object({ via: literal("email"), value: email }), ])`
- `identity`: `string.trim.min(1).max(200).transform((s) => (s.includes("@") ? { via: "email", value: s } : { via: "phone", value: s })).pipe(target)`
- `pass`: `string.min(1).max(200)`
- `codeIn`: `string.regex(/^\d{4}$/)`
- `signup`: `object({ name: string.trim.min(2).max(80), email, phone, password: pass })`
- `step2`: `object({ ticket: string.max(500), via: enum(["phone", "email"]) })`

## Student

| Action | Who | Input |
|---|---|---|
| `video` | any | `{ itemId: id, mediaId: id.optional }` |
| `offlineGet` | user | `{ key: vkey }` |
| `offlineSizes` | user | `keysIn` |
| `offlineCheck` | user | `keysIn` |
| `introVideo` | any | `{ mediaId: id }` |
| `file` | any | `{ itemId: id, mediaId: id, download: boolean.default(false) }` |
| `beat` | student | `{ itemId: id, pos: sec, watched: number.int.min(0).max(120), replayed: array(sec).max(60).default([]) }` |
| `opened` | student | `{ itemId: id }` |
| `done` | student | `{ itemId: id, done: boolean }` |
| `htmlLoad` | any | `{ itemId: id }` |
| `htmlSave` | user | `{ itemId: id, data: record(string, string) }` |
| `favorite` | student | `{ itemId: id, on: boolean }` |
| `noteAdd` | student | `{ itemId: id, sec, text: noteText }` |
| `noteEdit` | student | `{ id, text: noteText }` |
| `noteDelete` | student | `{ id }` |
| `quizStart` | student | `{ itemId: id }` |
| `quizSave` | student | `{ attemptId: id, answers: record(string, answer) }` |
| `quizSubmit` | student | `{ attemptId: id, answers: record(string, answer), force: boolean.default(false) }` |
| `mistakeCheck` | student | `{ questionId: id, value: answer }` |
| `drillCheck` | user | `{ itemId: id, questionId: id, value: answer }` |
| `drillShow` | user | `{ itemId: id, questionId: id }` |
| `drillReset` | user | `{ itemId: id }` |
| `planTick` | student | `{ planId: id, step: string.min(1).max(120), on: boolean, set: record(id, boolean).default({}) }` |
| `survey` | student | `{ itemId: id, answers: record(string, string.max(1000)) }` |
| `coupon` | student | `{ courseId: id, code: string.trim.min(1).max(40) }` |
| `checkout` | student | `{ courseId: id, code: string.trim.max(40).default(""), expected: number.int, group: string.max(20).default("") }` |
| `groupCreate` | student | `{ courseId: id }` |
| `ask` | student | `{ itemId: id, sec: sec.nullable, body: string.trim.min(3).max(1500) }` |
| `orderStatus` | student | `{ orderId: id }` |
| `profile` | user | `{ name: string.trim.min(2).max(80) }` |
| `prefs` | user | `{ content: boolean, ann: boolean }` |
| `deviceRemove` | user | `{ id }` |
| `deleteAccount` | student | `{ confirm: literal("حذف") }` |
| `notifsRead` | user | `{ id: id.optional }` |
| `pushOn` | user | `{ endpoint: url.max(1000).refine((u) => u.startsWith("https://") && PUSH_HOSTS.test(new URL(u).hostname)), p256dh: string.max(200), auth: string.max(100) }` |
| `pushOff` | user | `{ endpoint: string.max(1000) }` |
| `waitlistJoin` | any | `{ courseId: id, contact: reach }` |
| `contactSend` | any | `{ topic: string.trim.min(1).max(60), name: string.trim.max(80).default(""), reply: reach, message: string.trim.min(10).max(2000) }` |

Shared shapes:

- `id`: `uuid`
- `sec`: `number.int.min(0).max(100_000)`
- `vkey`: `string.regex(VKEY)`
- `keysIn`: `object({ keys: array(vkey).max(1000) })`
- `noteText`: `string.trim.min(1).max(1000)`
- `reach`: `string.trim.max(200).transform((s, ctx) => { const via = s.includes("@") ? ("email" as const) : ("phone" as const), p = (via === "email" ? email : phone).safeParse(s)`

## Student: question bank

| Action | Who | Input |
|---|---|---|
| `bankStart` | user | `{ courseId: id, mode: enum(["ch", "mix", "scn", "bad", "saved"]), chs: array(number.int.min(0).max(99)).max(40).default([]), kinds: array(enum(QKINDS)).max(QKINDS.length).default([]), diffs: array(enum(DIFF_KEYS)).max(3).default([]), from: enum(["all", "top", "final"]).default("all"), n: number.int.min(1).max(400).default(15), minutes: number.int.min(1).max(300).nullable.default(null) }` |
| `mistakeStart` | student | `{ courseId: id, key: string.max(60).default("") }` |
| `bankExamStart` | user | `{ examId: id, minutes: number.int.min(1).max(300).nullable.default(null) }` |
| `bankKeep` | user | `{ id, on: boolean }` |
| `bankRetry` | user | `{ id }` |
| `bankSave` | user | `{ id, at, ans: record(string.regex(/^\d{1,3}$/), answer).default({}) }` |
| `bankCheck` | user | `{ id, i: at, value: answer }` |
| `bankAgain` | user | `{ id, i: at }` |
| `bankMark` | user | `{ id, i: at, me: record(string.regex(/^\d{1,2}$/), boolean).optional, rub: array(number.int.min(0).max(40)).max(41).optional }` |
| `bankNoTimer` | user | `{ id }` |
| `bankFinish` | user | `{ id, ans: record(string.regex(/^\d{1,3}$/), answer).default({}) }` |

Shared shapes:

- `id`: `uuid`
- `at`: `number.int.min(0).max(500)`

## Admin: content

| Action | Who | Input |
|---|---|---|
| `chapterAdd` | perm: content | `{ courseId: id, title, folders: array(string.trim.min(1).max(60)).max(12).optional, keep: boolean.default(false) }` |
| `sectionAdd` | perm: content | `{ courseId: id, kind: enum(["exams", "tutorials", "head"]), title, before: id.nullable.default(null), tab: string.trim.min(1).max(40).optional, folders: array(string.trim.min(1).max(60)).max(20).optional }` |
| `sectionRename` | perm: content | `{ id, title }` |
| `sectionDelete` | perm: content | `{ id }` |
| `sectionOrder` | perm: content | `{ courseId: id, ids: array(id).max(200) }` |
| `contentHide` | perm: content | `{ kind: enum(["section", "folder", "item", "plan"]), ids: array(id).min(1).max(500), hidden: boolean }` |
| `folderAdd` | perm: content | `{ sectionId: id, names: array(fname).min(1).max(20), parentId: id.nullable.default(null), subs: array(fname).max(12).default([]) }` |
| `folderSave` | perm: content | `{ id, name: fname, parentId: id.nullable }` |
| `folderDelete` | perm: content | `{ id }` |
| `folderOrder` | perm: content | `{ sectionId: id, ids: array(id).max(200) }` |
| `dividerAdd` | perm: content | `{ sectionId: id, folderId: id.nullable.default(null), title: dname, before: id.nullable.default(null) }` |
| `dividerSave` | perm: content | `{ id, title: dname }` |
| `dividerDelete` | perm: content | `{ id }` |
| `itemAdd` | perm: content | `{ sectionId: id, folderId: id.nullable.default(null), type: enum(["video", "pdf", "html", "text", "code", "quiz", "exam"]), title, status: status.default("draft"), mediaId: id.nullable.default(null) }` |
| `itemSave` | perm: content | `{ id, title: title.optional, status: status.optional, publishOn: day.nullable.optional, isFree: boolean.optional, tags: array(string.trim.min(1).max(40)).max(15).optional, body: string.max(50_000).optional, code: string.max(100_000).optional, allowDownload: boolean.optional, mediaId: id.nullable.optional, solutionItemId: id.nullable.optional, badge: enum(BADGE_KEYS).nullable.optional, note: string.trim.max(500).optio …` |
| `itemDelete` | perm: content | `{ id }` |
| `itemsMove` | perm: content | `{ ids: array(id).min(1).max(200), sectionId: id, folderId: id.nullable }` |
| `itemMove` | perm: content | `{ id, sectionId: id, folderId: id.nullable, order: array(id).max(1000) }` |
| `publishMany` | perm: content | `{ ids: array(id).min(1).max(500) }` |
| `stampsSave` | perm: content | `{ itemId: id, text: string.max(10_000) }` |
| `filesSave` | perm: content | `{ itemId: id, files: array({ mediaId: id, label: title })).max(20) }` |
| `javaUpload` | perm: content | `{ itemId: id, files: array({ name: string.max(200), b64: string.max(6_000_000) })).min(1).max(60), exercise: exName.nullable.optional }` |
| `javaSave` | perm: content | `{ id, exercises: array(exName).max(20) }` |
| `codeGroupsSave` | perm: content | `{ itemId: id, groups: array(exName).min(1).max(20).nullable, rename: { from: exName, to: exName }).optional }` |
| `javaOrder` | perm: content | `{ itemId: id, ids: array(id).max(200) }` |
| `javaDelete` | perm: content | `{ id }` |
| `examSave` | perm: content | `{ itemId: id, kind: enum(EXAM_KINDS), minutes: number.int.min(1).max(300).nullable.default(null), termLabel: string.trim.max(60), doctor: string.trim.max(60), chapters: array(number.int.min(1).max(40)).max(40), questionsMediaId: id.nullable, answersMediaId: id.nullable, bankExamId: id.nullable.optional, videos: array({ mediaId: id, title })).max(40) }` |
| `examPack` | perm: content | `{ id }` |
| `cloneCourse` | perm: content | `{ courseId: id, label: string.trim.min(1).max(60) }` |
| `cloneActivate` | perm: content | `{ courseId: id }` |
| `cloneDelete` | perm: content | `{ courseId: id }` |
| `uploadStart` | perm: media | `{ kind: enum(["video", "pdf", "html"]), name: string.min(1).max(200), size: number.positive }` |
| `uploadFinish` | perm: media | `{ assetId: id }` |
| `mediaPlace` | perm: media | `{ files: array({ id, title: string.trim.max(200).default("") })).min(1).max(50), courseIds: array(id).max(50), spots: array({ sectionId: id, folderId: id.nullable.default(null) })).max(20).default([]) }` |
| `assetStatus` | perm: media | `{ ids: array(id).max(50) }` |
| `mediaRename` | perm: media | `{ id, name: title }` |
| `mediaFolderAdd` | perm: media | `{ name: mfName, parentId: id.nullable.default(null), ids: array(id).max(200).default([]) }` |
| `mediaFolderSave` | perm: media | `{ id, name: mfName }` |
| `mediaFolderDelete` | perm: media | `{ id }` |
| `mediaMove` | perm: media | `{ ids: array(id).min(1).max(200), folderId: id.nullable }` |
| `mediaSort` | perm: media | `{}` |
| `mediaOpen` | perm: media | `{ id }` |
| `mediaDelete` | perm: media | `{ id }` |
| `bulkPreview` | perm: bulk | `{ b64: string.max(14_000_000) }` |
| `bulkImport` | perm: bulk | `{ rows: array(array(string.max(5000)).length(BULK_COLS.length)).min(1).max(2000) }` |
| `quizSettings` | perm: quizzes | `{ itemId: id,...how }` |
| `quizAdd` | perm: quizzes | `{ sectionId: id, folderId: id.nullable, title,...how }` |
| `quizPlace` | perm: quizzes | `{ itemId: id, sectionId: id, folderId: id.nullable, title, status: enum(["draft", "published", "soon"]), isFree: boolean.optional }` |
| `questionSave` | perm: quizzes | `{ id: id.optional, itemId: id, points: qPoints,...qBody }` |
| `questionsImport` | perm: quizzes | `{ itemId: id, b64: string.max(14_000_000), save: boolean }` |
| `questionDelete` | perm: quizzes | `{ id }` |
| `questionOrder` | perm: quizzes | `{ itemId: id, ids: array(id).max(200) }` |

Shared shapes:

- `id`: `uuid`
- `title`: `string.trim.min(1).max(200)`
- `status`: `enum(["draft", "published", "scheduled", "soon"])`
- `day`: `iso.date`
- `fname`: `string.trim.min(1).max(60)`
- `dname`: `string.trim.min(1).max(120)`
- `exName`: `string.trim.min(1).max(40)`
- `mfName`: `string.trim.min(1).max(80)`
- `how`: `{ interactive: boolean.default(false), timed: boolean.default(true), minutes: number.int.min(1).max(240).default(10), oneByOne: boolean.default(false) }`

## Admin: question bank

| Action | Who | Input |
|---|---|---|
| `bankQSave` | perm: bank | `{ id: id.optional, courseId: id, chapter, level: enum(LEVEL_KEYS).default("mid"), diff: enum(DIFF_KEYS).default("mid"), sources: array(string.trim.min(1).max(120)).max(12).default([]), inFinal: boolean.default(false), live: boolean.default(true), after: id.optional,...qBody }` |
| `bankQBulk` | perm: bank | `{ courseId: id, ids, level: enum(LEVEL_KEYS).optional, diff: enum(DIFF_KEYS).optional, chapter: chapter.optional, live: boolean.optional, inFinal: boolean.optional, addSrc: string.trim.min(1).max(120).optional, delSrc: string.trim.min(1).max(120).optional }` |
| `bankQCopy` | perm: bank | `{ courseId: id, id }` |
| `bankQDelete` | perm: bank | `{ courseId: id, ids }` |
| `bankToQuiz` | perm: bank | `{ courseId: id, itemId: id, ids }` |
| `quizToBank` | perm: bank | `{ questionId: id, chapter, level: enum(LEVEL_KEYS).default("mid") }` |
| `bankExamSave` | perm: bank | `{ id: id.optional, courseId: id, title: string.trim.min(1).max(200), kind: enum(["mock", "past"]), examKind: enum(EXAM_KINDS).optional, minutes: number.int.min(5).max(300), live: boolean, isFree: boolean, secs: secs.optional }` |
| `bankExamDelete` | perm: bank | `{ id }` |
| `bankToExam` | perm: bank | `{ courseId: id, examId: id, sec: number.int.min(0).max(19), ids }` |
| `bankQMove` | perm: bank | `{ courseId: id, id, to: number.int.min(1).max(2000) }` |
| `bankExamOrder` | perm: bank | `{ courseId: id, ids: array(id).max(300) }` |
| `bankExamSet` | perm: bank | `{ id, live: boolean.optional, isFree: boolean.optional }` |
| `bankExamCopy` | perm: bank | `{ id }` |
| `bankCtl` | perm: bank | `{ courseId: id, hide: array(number.int.min(0).max(99)).max(60), order: array(number.int.min(0).max(99)).max(60), names: record(string.regex(/^\d{1,2}$/), string.trim.max(120)), off: array(enum(["mix", "past", "mock", "scn"])).max(4), note: string.trim.max(1000), free: array(number.int.min(0).max(99)).max(60) }` |
| `bankFree` | perm: bank | `{ courseId: id, chs: array(number.int.min(0).max(99)).max(40) }` |
| `picUp` | user | `{ b64: string.max(6_000_000) }` |
| `codeTry` | user | `{...qBody, prompt: string.max(3000).default("") }` |
| `bankImport` | perm: bank | `{ courseId: id, b64: string.max(14_000_000), save: boolean }` |

Shared shapes:

- `id`: `uuid`
- `chapter`: `number.int.min(0).max(99).nullable`
- `ids`: `array(id).min(1).max(1000)`
- `secs`: `array( object({ t: string.trim.min(1).max(120), qs: array(tuple([id, number.min(0.25).max(100)])).max(150) })).min(1).max(20)`

## Admin: people, sales, settings

| Action | Who | Input |
|---|---|---|
| `annAdd` | perm: announcements | `{ courseId: id.nullable, title: line, body: line("اكتب نص الإعلان", 5000), pinned: boolean, membersOnly: boolean, notify: boolean }` |
| `annSave` | perm: announcements | `{ id, pinned: boolean.optional, title: line.optional, body: line("اكتب نص الإعلان", 5000).optional }` |
| `annDelete` | perm: announcements | `{ id }` |
| `examDateSave` | perm: plans | `{ id: id.optional, courseId: id, name: line("اكتب اسم الاختبار", 80), day, time: hour, planId: id.nullable.default(null) }` |
| `examDateDelete` | perm: plans | `{ id }` |
| `planSave` | perm: plans | `{ id: id.optional, courseId: id, title: line, body: string.trim.max(10_000).default(""), steps: array(step).max(60).default([]), sectionId: id.nullable.default(null), ordered: boolean.default(false) }` |
| `planDelete` | perm: plans | `{ id }` |
| `askSave` | perm: questions | `{ id, body: line("اكتب السؤال", 1500), answer: string.trim.max(5000), status: enum(["new", "published", "archived"]) }` |
| `askDelete` | perm: questions | `{ id }` |
| `groupActivate` | perm: groups | `{ id }` |
| `groupOpen` | perm: groups | `{ id, open: boolean }` |
| `groupEdit` | perm: groups | `{ id, title: string.trim.max(80), note: string.trim.max(500) }` |
| `groupDelete` | perm: groups | `{ id }` |
| `answerAccept` | perm: answers | `{ id }` |
| `answerReject` | perm: answers | `{ id }` |
| `answerAdd` | perm: answers | `{ questionId: id, text: string.min(1).max(5000) }` |
| `answerCase` | perm: answers | `{ questionId: id, caseSensitive: boolean }` |
| `codeGrade` | perm: answers | `{ id, points: number.int.min(0).max(100), feedback: string.trim.max(5000).default("") }` |
| `seen` | perm: home | `{ what: enum(["questions", "answers"]) }` |
| `undo` | perm: home | `{ id }` |
| `preview` | perm: home | `{ mode: enum(["member", "visitor", "off"]) }` |
| `redo` | perm: home | `{ id }` |
| `surveyAdd` | perm: surveys | `{ courseId: id, type: enum(["rating", "choice", "text"]), prompt: line("اكتب السؤال", 500), options: array(line).max(12).default([]) }` |
| `surveyEdit` | perm: surveys | `{ id, prompt: line("اكتب السؤال", 500) }` |
| `surveyDelete` | perm: surveys | `{ id }` |
| `grant` | perm: students | `{ userId: id, courseId: id, until: day }` |
| `revoke` | perm: students | `{ userId: id, courseId: id }` |
| `suspend` | perm: students | `{ userId: id, on: boolean }` |
| `logoutAll` | perm: students | `{ userId: id }` |
| `deviceDrop` | perm: students | `{ userId: id, id }` |
| `clearFlag` | perm: students | `{ userId: id }` |
| `termAdd` | perm: terms | `{ name: line("اكتب اسم الفصل", 80), startsOn: day, endsOn: day }` |
| `termSave` | perm: terms | `{ id, name: line("اكتب اسم الفصل", 80), startsOn: day, endsOn: day }` |
| `extendAll` | perm: terms | `{ courseId: id, until: day }` |
| `extendOne` | perm: terms | `{ contact: string.trim.min(1), courseId: id, until: day }` |
| `marketerSave` | perm: marketers | `{ id: id.optional, name: line("اكتب اسم المسوّق", 80), contact: string.trim.max(120).default(""), rate: number.int.min(0).max(100).default(0), note: string.trim.max(500).default(""), active: boolean.default(true) }` |
| `marketerDelete` | perm: marketers | `{ id }` |
| `couponSave` | perm: coupons | `{ id,...couponBits }` |
| `couponAdd` | perm: coupons | `{ code: string.trim.toUpperCase.regex(/^[A-Z0-9_-]{3,24}$/), type: enum(["pct", "amt"]), value: number.positive,...couponBits }` |
| `couponToggle` | perm: coupons | `{ id, active: boolean }` |
| `refund` | perm: refunds | `{ orderId: id, reason: line }` |
| `assistantAdd` | perm: assistants | `{ name: line("اكتب الاسم", 80), contact: string.trim.min(1), perms }` |
| `assistantPerms` | perm: assistants | `{ userId: id, perms }` |
| `assistantRemove` | perm: assistants | `{ userId: id }` |
| `siteSave` | cfg | `{ heroTitle: opt(80).default(""), heroText: opt(300).default(""), showPath: boolean.default(true), teacher: opt(80), bio: opt(5000), aboutShort: opt(500), introMediaId: id.nullable, introAt: enum(["top", "own"]).default("top"), whatsapp: union([literal(""), phone]), askWhatsapp: union([literal(""), phone]).default(""), email: union([literal(""), email]), telegram: http, x: http }` |
| `homeSave` | cfg | `homeZ` |
| `homePreview` | cfg | `homeZ` |
| `homeDraft` | cfg | `{ to: enum(["save", "edit", "drop"]) }` |
| `homeRestore` | cfg | `{ at: string.max(40) }` |
| `offlineSet` | cfg | `{ on: boolean }` |
| `courseAdd` | cfg | `{...courseBits, price: number.min(0).max(10_000), chapters: array(string.trim.min(1).max(150)).max(40).default([]) }` |
| `courseShow` | cfg | `{ id, hidden: boolean }` |
| `courseDelete` | cfg | `{ id }` |
| `courseSave` | cfg | `{ id, name: courseBits.name.optional, nameAr: courseBits.nameAr.optional, code: courseBits.code.optional, description: opt(600), price: number.min(0).max(10_000), groupUrl: http, alertsUrl: http.optional, introMediaId: id.nullable, groupPrice: number.min(1).max(10_000).nullable.default(null), groupMin: number.int.min(2).max(50).default(5), salePrice: number.min(1).max(10_000).nullable.default(null), saleUntil: iso.da …` |
| `faqSave` | cfg | `{ faq: array({ q: line("اكتب السؤال", 300), a: line("اكتب الجواب", 2000) })).max(30) }` |
| `legalSave` | cfg | `{ terms: opt(30_000), privacy: opt(30_000), refund: opt(30_000), approved: boolean }` |
| `testimonialAdd` | cfg | `{ text: line("اكتب الرأي", 600) }` |
| `testimonialDelete` | cfg | `{ id }` |
| `contactDone` | perm: inbox | `{ id, done: boolean }` |
| `contactDelete` | perm: inbox | `{ id }` |
| `waitlistRemove` | perm: inbox | `{ id }` |

Shared shapes:

- `id`: `uuid`
- `day`: `iso.date`
- `hour`: `string.regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable.default(null)`
- `step`: `object({ title: string.trim.max(200), text: string.trim.max(10_000), itemIds: array(id).max(60), pri: union([literal(1), literal(2), literal(3)]).optional, kind: enum(["chapter", "lessons", "lab", "quiz", "bank", "review", "task", "head"]).optional, k: string.`
- `perms`: `array(enum(ASSIGNABLE.map((a) => a.key) as [string,...string[]])).max(20)`
- `http`: `union([ literal(""), url.refine((u) => /^https:\/\//.test(u)), ])`
- `link`: `string.trim.max(300).refine(okLink)`
- `lines`: `array(object({ t: line("اكتب عنوان السطر", 60), d: opt(200) })).max(8)`
- `sec`: `enum(HOME_KEYS)`
- `homeZ`: `object({ site: object({ heroTitle: opt(80), heroText: opt(300), aboutShort: opt(500), introMediaId: id.nullable, introAt: enum(["top", "own"]) }), home: object({ bar: object({ on: boolean, text: opt(160), url: link, label: opt(30), until: union([literal(""), d`
