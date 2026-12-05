# 日本語 Year 5

A mobile-friendly study site for **みんなの日本語 中級Ⅱ**. Lessons 13–20 provide vocabulary, grammar, reading, listening, flashcards, quizzes, history, and mixed review.

## Run locally

Lessons 13 and 14 are available without signing in. Both use collapsed teacher-note panels and include their study content in the optional offline package. Google sign-in is used for progress sync. The earlier access trial is recorded in [the trial notes](TEACHER_ACCESS_TRIAL.md).
When ignored migration material is present, use `node scripts/serve-public.mjs`
for a preview that serves only public release files.

No application build step is required. Local tests use the development dependencies.

```bash
node scripts/serve-public.mjs
```

Then open <http://localhost:8000>.

## Optional offline use and updates

The default is online mode. Opening or installing the app does **not** download an offline package. Normal page requests and browser HTTP caching still work as usual. Open **離線設定** in the header (under **工具** on the homepage and article pages). Choose **下載離線內容** to save all study pages, including the articles, lesson text, vocabulary, exercises and required local assets. The dialog displays the package size, file progress, completion and actionable errors. Keep it open until **離線已就緒** appears.

**All PDFs (including same-origin PDFs), external links, all MP3 audio (including same-origin recordings) and Google sync require internet and are excluded.** Links and audio players are labelled accordingly. Device pronunciation also requires an installed local Japanese voice; test it before relying on it offline.

Updates download only when selected. The small service worker/inventory can update automatically, and the dialog reports when the saved package has a newer version available. The updater checks cached files against the new release's SHA-256 hashes and reuses matching files, including from older packages without per-file hash metadata. It downloads and verifies the remaining files with up to four requests at a time. The dialog shows how many files were checked, reused and downloaded. Text line endings are normalized for Windows/Git portability.

The complete saved package stays active while the verified replacement is prepared. **取消下載**, an interrupted connection or a storage or integrity error leaves the saved package available. Both packages may occupy browser storage during an update. Choose **重新載入新版本** after an update to reload the current page. Reload other open lesson tabs to use the new version there.

**移除離線內容** cancels any download and removes only this app scope's offline package, metadata and legacy precache entries. It does not clear localStorage, IndexedDB, cookies, login state, learning progress, quiz drafts or unrelated app caches. Existing users move to the online default when the new worker activates and can explicitly enable offline use. Old automatically downloaded files are not treated as consent or as a verified new package; they are retained until an explicit download succeeds or the user selects removal. Existing Home Screen shortcuts need not be reinstalled.

### iPhone / Safari

Keep the app in the foreground during downloads. An interrupted download can be retried; partial content is never reported as ready. Browsers can reclaim website storage, and private browsing or insufficient space can prevent downloads. Reconnect and download again if the dialog reports incomplete content. Do not clear website data to troubleshoot, as that can delete learning progress. Safari's storage policy and eviction behavior are described in [WebKit's storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/). Real iPhone/Safari background suspension, Home Screen and device voice checks remain release-device checks, separate from the automated Edge suite.

### Contributor checks

After changing pages or assets, regenerate the checked-in inventory. The generator excludes PDFs even when placed under assets or linked locally. It includes local source-audit text linked by study pages. No external SDK is required for local study; optional Google sync needs internet.

```bash
node scripts/generate-offline-manifest.mjs
node scripts/test-pwa.mjs
node scripts/test-offline-manifest.mjs
node scripts/test-offline-mode.mjs
node scripts/test-flashcard-prompts-layout.mjs
node scripts/test-flashcard-update.mjs
```

The browser suite requires Playwright and an installed Edge (or set JPY5_BROWSER_CHANNEL). It uses isolated profiles, a local server and no live accounts. It covers the online default, download/retry/cancellation, persistent-profile cold start, all study pages offline, PDFs/external links, incremental downloads, integrity failures, removal/re-enabling, partial eviction and scoped legacy-cache cleanup. Set `JPY5_OFFLINE_BASELINE_REF` to a prior Git revision to benchmark its service worker, or `JPY5_OFFLINE_BENCHMARK_ONLY=1` to benchmark the current worker. Both benchmark modes perform three single-file updates and log request count, response-body bytes, peak concurrent requests and elapsed time. `JPY5_OFFLINE_BENCHMARK_DELAY` controls the simulated server delay per asset in milliseconds and defaults to 20.

The adverb update suite exercises explicit package update from published revision `2cb386d9fe158d8ccc18b6d43c3f09d93afd8fee`; override `JPY5_PREVIOUS_REF` only when testing another prior release. The older teacher-exercise migration suite uses the pre-opt-in worker.

## Structure

The dependency-free static site has a homepage, lesson hubs, study pages, and an article archive. Shared data and scripts live under `assets/`. The homepage activity chooser starts at the current class lesson. When the class advances, update `classLesson` in `assets/lesson-quick-switcher.js` and the matching fallback links and text in `index.html`. The homepage also remembers the last lesson hub or activity opened on the same device, separately from study progress and Google sync.

### Publishing a study article

1. Keep drafts outside the root HTML files and `assets/`, which are inputs to the public inventory.
2. When the article is ready to publish through a site update, use an existing reader as the template for a root `article-<slug>.html`. Use a unique lowercase hyphenated slug, a Traditional Chinese title and summary, and working links to relevant study pages.
3. Add the entry to `assets/posts.json` with `slug`, `title`, `summary`, `category`, `publishedAt` (Hong Kong date in YYYY-MM-DD), and `readingMinutes`. Keep the original `publishedAt` for edits. Use the optional `updatedAt` and show the revision date in the reader when applicable. Keep the metadata, reader heading, and dates in agreement. Add optional `topic` as `grammar` (文法詞彙), `conversation` (會話聆聽), `reading` (閱讀理解), `writing` (寫作練習), or `study` (學習方法), and optional `lesson` as a positive integer. Omit `lesson` for general articles. Keep `category` as the original editorial label. Missing or invalid optional fields display as 其他 / 通用 without blocking the archive.
4. Update the static fallback cards in `articles.html` (all articles) and `index.html` (latest three). Sort by publication date descending, then by slug ascending for equal dates. With JavaScript and valid metadata, each homepage load selects up to three distinct articles at random from the newest 15; the selection stays stable while that document is open. Failed metadata or disabled JavaScript keeps the static latest-three cards. In archive rows, keep `data-topic`, `data-lesson` (`general` when omitted), and visible topic/lesson metadata in agreement with the JSON. Place the title, complete summary, then metadata inside each link. The archive filters work on these fallback rows even if the data request fails; without JavaScript all articles remain readable. Topic and lesson counts are derived automatically; no separate count updates are needed.
5. Run the checks below before previewing. Restart a running public preview after regenerating the inventory because the server reads the allowlist at startup. Verify the reader, summary, dates, and related lesson links in the preview.

```bash
node scripts/generate-offline-manifest.mjs
node scripts/test-home-navigation.mjs
node scripts/test-pwa.mjs
node scripts/test-offline-manifest.mjs
node scripts/serve-public.mjs
```

### Article answers and explanations

Exercise articles load `assets/article-answers.css?v=1` and the deferred `assets/article-answers.js?v=1`. Assign each question a unique number across the whole article, including split lists, and explicitly point to its corresponding answer. Keep the existing answer list or disclosure as the source of truth. For example, pair `<li data-article-question="2" data-answer-id="article-answer-2">` with `<li id="article-answer-2" data-article-answer>`. Each answer ID must be unique in the document and inside the same `.reader-article`.

Wrap only the actual blank characters in `<span data-answer-blank>＿＿</span>`, or wrap the original fullwidth spaces inside the parentheses. Preserve the original characters, surrounding Japanese spans, options and list numbering. Multiple blanks in a question share one complete answer. Questions without a blank receive an `答案與解釋` button automatically. The feature clones only the explicitly linked answer into one reusable native dialog. Keep a concise Traditional Chinese explanation beside each source answer, preserve reference-answer labels, and mark Japanese phrases with `lang="ja"`. Do not copy answers into JavaScript. Existing answer sections remain usable with JavaScript disabled or native dialogs unavailable. These pop-ups do not score or save progress.

After editing, run `node scripts/generate-offline-manifest.mjs` and `node scripts/test-article-answers.mjs`, followed by the navigation and offline checks above. The focused suite compares the original 24 exercise articles against Git revision `35b33d9` independently of the new annotations, permits append-only explanations, derives counts from that source, and checks future annotated articles generically. `JPY5_ARTICLE_BASELINE_REF` may select a compatible unannotated historical revision. The suite covers every question/control, fallback answer access, keyboard focus, mobile light/dark layout, a fresh optional offline package and updating the installed package from the baseline while retaining a progress sentinel. Screenshots go to the temporary `jpy5-article-answers` folder, or `JPY5_ARTICLE_SCREENSHOTS`.

### Chapter 13 complete edition

- Vocabulary: 191 entries: the original 159-entry bank plus 32 source-linked textbook 問題 vocabulary entries, with stable original IDs, searchable/filterable lists, two-way cards, keyboard controls, retained random order, marking, starred and targeted review queues, and saved progress. Lesson 14 similarly retains its original 208 IDs and appends 18 問題 entries plus 生産 for 227 entries; the original handbooks do not contain all newly appended entries.
- Grammar: eight source-grounded patterns, 25 source examples, formation rules, usage notes, contrasts, 33 flashcards, two directions, review queues, and saved progress
- Quiz: 40 questions, practice/exam modes, grammar filters, incorrect retry, starring, and saved history
- Reading: the complete `ゲッキョク株式会社` text and official reading audio, Traditional Chinese translation, full furigana and font controls, 13 comprehension questions, answer-finding, vocabulary cards, mock exam, and mistake review
- Textbook/listening: the complete Chapter 13 `3. もう一度聞こう` dialogue and official audio, seven source-aligned comprehension questions, five clickable underlined expressions with reading/meaning/usage popups, focused replay, flashcards, multiple choice, sentence ordering, dialogue fill-in, exact dictation, and mistake review
- Experience: responsive layout, automatic/light/dark themes, and app icons for browser/iPhone shortcuts

### Lesson 13 teacher additions (3–10 October 2026)

The [17 OCT revised handout audit](LESSON13_OCT17_SOURCE_AUDIT.md) maps a later 27-page grammar source to five additional collapsed grammar notes, 26 existing vocabulary entries, eleven annotations inside existing hidden answers, and two open-response instructions. Original notes/questions and saved progress remain intact; Review links point to the matching modules. Run `node scripts/test-lesson13-oct17.mjs` for source parity, responsive interactions and fresh-tab offline checks.

The Grammar Notes page also places all 21 textbook response items from PDF pages 9-12 beside their matching eight grammar patterns, after the examples. Each exercise group is collapsed by default like the teacher supplements, and each answer has its own keyboard-accessible disclosure, closed initially and after reload. Japanese prompts, choices, models, word banks and answers include hiragana ruby using the existing teacher-supplement rendering convention. Open answers are labelled as suggestions; the two personal-response activities have explicitly non-official example responses. The exercises do not score or write progress. Their text is included only in an explicitly requested offline package; linked PDFs remain online-only. Run `node scripts/test-lesson13-textbook-exercises.mjs` after changing these exercises.

The existing modules include source-linked teacher notes for all eight grammar patterns, seven conversation explanations, six role-play hints, and twelve vocabulary usage notes. Reading activities include the teacher's presentation framework and an approximately 400-character writing exercise with a saved draft and character count. Open answers remain ungraded; existing vocabulary IDs, quiz records, and audio timing are preserved. The Review page links directly to the additions.

Teacher content and PDF page references live in `assets/ch13-teacher-additions.js`. Duplicate scans are consolidated with their corresponding handouts. Where the reading slides simplify the ending, a labelled note preserves the original text's distinction between Ikebukuro and Aomori. Run `node scripts/test-lesson13-additions.mjs` with Playwright available, alongside the existing Lesson 13 checks, after changing these additions.

All 35 added notes and the writing task were checked against their sources on 2026-10-13. [Lesson 13 source audit](LESSON13_SOURCE_AUDIT.md) records corrections, qualifications, and independent dictionary/research references. The modules label these as `校對補充`, distinguish a teacher's contextual interpretation from a general grammar rule, and display source cautions beside simplified reading questions and answers.

### Lesson 14 teacher additions (24–31 October 2026)

The four updated teacher PDFs are mapped to the matching modules, following Lesson 13: seven reading notes, eight dialogue notes, seven hidden-answer response exercises, 104 annotations on existing vocabulary entries, and reading/discussion/writing guidance. Review links lead directly to the additions. Original questions, word IDs, audio and saved progress remain intact. See [the source mapping and validation](LESSON14_OCTOBER_SOURCE_AUDIT.md).

Lesson 14’s eleven public grammar supplements use the same collapsed panels as Lesson 13 and include 75 Japanese examples and practice fragments with Traditional Chinese explanations and source references. Run `node scripts/test-lesson14-october.mjs` for study-content and rendering checks, and `node scripts/test-textbook-exercises-offline.mjs` for cold offline navigation.

### Textbook grammar exercises for Lessons 14-20

Grammar Notes now place 199 textbook response items in 110 collapsed sections beside 69 grammar groups, with separate hidden answers, hiragana ruby, printed exercise models, and source-page links. Fixed official answers, answer-book examples, and fourteen omitted personal-response keys are distinguished. Lesson 17's source-only 上（じょう） check appears in an unscored appendix; existing quiz banks and saved progress are preserved. The public text/code can be saved in the optional offline package; linked PDFs require internet and private source scans are excluded. See [the textbook exercise audit](TEXTBOOK_EXERCISES_14_20_AUDIT.md) for per-lesson coverage, answer policy, and completed local validation. Run `npm run test:textbook-renderer`, `npm run test:textbook-14-20`, and `npm run test:textbook-offline` alongside the existing Lesson 13 and offline checks. All 199 items passed integration and fresh-tab offline checks; existing quiz, offline, and protected-content regressions also passed. These results are local and unpublished; no Firebase, authentication, or protection settings were changed.

### Teacher exercises for Lessons 14-20

Each lesson's Review page includes **老師 Exercise**, following Lesson 13's worksheet layout. The seven teacher PDFs (41 pages) are transcribed in source order with hidden answers, labelled suggested responses for open questions, and contextual Traditional Chinese word-bank help. These exercises do not change scores or saved progress. Each page links its source PDF and identifies source inconsistencies beside the affected questions.

[Exercise source audit](LESSONS14_20_EXERCISE_AUDIT.md) records page coverage, answer review and source cautions. Browser checks cover all seven lessons at mobile, tablet and desktop widths, answer disclosure, word help, accessibility and progress retention:

```bash
node scripts/test-lessons14-20-teacher.mjs
node scripts/test-lesson13-teacher.mjs
node scripts/generate-offline-manifest.mjs
node scripts/test-pwa.mjs
```

`scripts/test-teacher-exercise-update.mjs` checks the real service-worker update from a prior published revision, progress retention, and all seven updated pages offline. Set `JPY5_PREVIOUS_REF=HEAD` before committing this release, or select the preceding published commit after committing. Browser checks require Playwright and an installed browser, using `JPY5_BROWSER_CHANNEL=msedge` on Windows when needed.

### Teacher adverbs for Lessons 13–20

Every Vocabulary page includes **老師副詞 · 例句・語感・練習**. All eight lessons share the same responsive cards, Traditional Chinese meanings and translations, teacher-source disclosures, comparison notes, cross-lesson links and hidden practice answers. The full eight-page handout contributes 34 grouped cards, 73 example blocks and 50 practice prompts. Lesson 13 now uses the shared format too. Ambiguous questions and simplified source rules are qualified beside the relevant content; reference answers are labelled as learning additions.

Edit `scripts/adverb-notes-data.mjs`, then run `node scripts/generate-adverb-notes.mjs` and `node scripts/generate-offline-manifest.mjs`. [Adverb source audit](ADVERB_SOURCE_AUDIT.md) records coverage and qualifications. Validate with `node scripts/test-adverb-notes.mjs`, `node scripts/test-lesson13-teacher.mjs`, `node scripts/test-pwa.mjs` and `node scripts/test-adverb-update.mjs` (defaults to the preceding published adverb release). Existing vocabulary counts and saved progress are unchanged.

## Audio hosting

The 16 main Reading and Listening recordings for lessons 13–20 are hosted under `assets/audio/reading/` and `assets/audio/listening/` on GitHub Pages, with original filenames and bytes preserved. Full-track, sentence and paragraph playback use the same local recordings. The ten additional exercise tracks not supplied locally retain their original external links. All MP3s remain online-only and are excluded from the optional offline package.

Run `node scripts/test-hosted-audio.mjs` for file/link checks, native playback, sentence/paragraph seeking, preview-server byte ranges, and offline/protected-file exclusions. It starts the public preview on port 8000 and uses Edge (or `JPY5_BROWSER_CHANNEL`).

## Source

Most lesson material and audio are adapted for study use from [ttrw.jp](https://ttrw.jp/). Textbook PDF links are maintained centrally in `assets/common.js`:

- Lesson 13: [大家的日语中级2第13课](https://ttrw.jp/static/textbook//1027/%E5%A4%A7%E5%AE%B6%E7%9A%84%E6%97%A5%E8%AF%AD%E4%B8%AD%E7%BA%A72%E7%AC%AC13%E8%AF%BE.pdf)
- Lesson 14: [大家的日语中级2第14课](https://ttrw.jp/static/textbook//1028/%E5%A4%A7%E5%AE%B6%E7%9A%84%E6%97%A5%E8%AF%AD%E4%B8%AD%E7%BA%A72%E7%AC%AC14%E8%AF%BE.pdf)
- Lesson 15: [大家的日语中级2第15课](https://ttrw.jp/static/textbook//1029/%E5%A4%A7%E5%AE%B6%E7%9A%84%E6%97%A5%E8%AF%AD%E4%B8%AD%E7%BA%A72%E7%AC%AC15%E8%AF%BE.pdf)
- Lesson 16: [大家的日语中级2第16课](https://ttrw.jp/static/textbook//1030/%E5%A4%A7%E5%AE%B6%E7%9A%84%E6%97%A5%E8%AF%AD%E4%B8%AD%E7%BA%A72%E7%AC%AC16%E8%AF%BE.pdf)
# Optional Google progress sync

JPY5 works without an account and retains progress in browser localStorage. Google login is optional; after first login the app merges the existing local records with the account's cloud records, keeps a local guest snapshot for sign-out, and writes future changes locally first before batching them to Firestore. Cloud state is one owner-only document at `jpy5Users/{uid}` with `schemaVersion`, `progress` (the existing localStorage payloads keyed by their original localStorage keys), and a server `updatedAt` timestamp.

Guest and account sessions keep separate local progress and unfinished quizzes. On upgrading an older installation with a guest backup but no recorded owner, the app keeps the previous device snapshot in localStorage under `jpy5-sync-recovery-before-owner-tracking` and restores the known guest snapshot.

Sync includes Lessons 13–20. Returning logins merge offline records, writes use a Firestore transaction, and an account listener receives other-device progress. Histories merge by attempt ID, bookmarks retain the existing conservative union behavior, and dated quiz results resolve stale wrong-answer flags without removing unattempted mistakes. Theme preferences and unfinished quiz drafts remain device-local. The existing schema version, account path and owner-only rules are unchanged.

Quiz pages for Lessons 13–20 offer **繼續未完成測驗** and **開始新測驗**. A device keeps one unfinished run per lesson, including its mode, ordered question IDs, question signatures, answers and current position. Answers and navigation save immediately. Starting a new quiz replaces only that lesson's draft; finishing writes one history record with the run ID and clears its draft. Practice/exam and Lessons 18–20 no-hint mode share this lifecycle. An incompatible question-bank change or malformed draft shows a recovery message, while completed records remain intact. Revision checks reject stale-tab writes, and supported browsers serialize completion with Web Locks.

Local regression commands (browser suites require Playwright and an installed Edge, or `JPY5_BROWSER_CHANNEL`):

```bash
node scripts/test-quiz-reliability.mjs
node scripts/test-progress-sync-reliability.mjs
node scripts/test-firebase-sync.mjs
node scripts/test-grammar-no-hint.mjs
node scripts/test-pwa.mjs
```

The sync regression uses two isolated storage fixtures and a mocked Firestore service; it never logs in or writes real account progress. A live two-device Google account check is still a separate release verification.

Before releasing, enable Google in Firebase Authentication, add `yuktun.github.io` as an authorized domain, and deploy `firestore.rules` from this repository. The web configuration is public by design; Firebase Authentication and the owner-only Firestore rules enforce access control.

### Lesson 14 Quiz② (26A)

`chapter-14-review.html#lesson14-quiz2` adds the supplied five-page worksheet after Teacher Exercise, following Lesson 13 Quiz①: 11 parts, 43 question groups, 100 source marks. Text and independently compiled model answers with Traditional Chinese explanations are available offline; answers are hidden until requested. Native text/radio drafts use only `jpy5.lesson14.quiz2.26a.drafts.v1` in this browser and do not enter scored quiz history or sync. Open responses are examples, not unique or official answers.

The original PDF (`assets/worksheets/lesson14-quiz2-26a.pdf`) is downloadable online. The exact supplied MP3 (`assets/audio/lesson14-quiz2-dictation.mp3`) uses the existing approved-account player, shared playback speeds and access clearing/retry behavior. These files are public assets, excluded from the offline package; UI approval does not protect direct file access. The local public preview allowlists these exact two paths; the historical Lesson 13 quiz recording exclusion remains unchanged.

Dictation models are based on two machine transcriptions, each agreeing across three repetitions, with the homophone シュート normalized to 首都 from context. No human listening or official key is claimed. XI retains the supplied passage's years/figures for reading comprehension and does not present them as verified current statistics.

Run `node scripts/test-lesson14-quiz2.mjs` for source, drafts, answer disclosure, layout, online assets and offline checks; `node scripts/test-quiz14-audio.mjs` exercises real supplied audio with injected approval/denial fixtures. Shared worksheet rendering lives in `assets/teacher-quiz-renderer.js`; Lesson 13 retains its data, anchors, DOM class contracts and draft key.

### Lesson 15 teacher notes · 28 November 2026

The 40-page reading handout is integrated into `chapter-15-reading.html?mode=teacher`, existing textbook activities, 48 searchable vocabulary notes and 6 existing grammar patterns, with review shortcuts. Source slide pages, Chinese explanations and optional Japanese ruby follow the existing teacher-note format. Existing passages/audio, 146 vocabulary cards, 15 draft fields and scored quizzes remain intact. Teacher answers and differing App examples are attributed separately. The exact original PDF is downloadable online and excluded from the offline package; new notes work offline. See `LESSON15_NOV28_SOURCE_AUDIT.md` and run `node scripts/test-lesson15-nov28.mjs`.
