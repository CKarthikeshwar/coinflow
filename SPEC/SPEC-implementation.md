# CoinFlow — Implementation Specification

> **Scope.** Features, workflows, product rules, data model, and system behavior — everything that
> is **not** a screen or a visual element (those are in `SPEC-UI-UX.md`). Screen references below
> use the names and section numbers from that document.
>
> **Status: FROZEN (v1) — 2026-09-01.** Part I (§1–§15, product / behavior) and Part II
> (§16–§35, technical design per `SPEC/PLAN.md` §8) are complete and consistent with
> `SPEC-UI-UX.md` (v1 frozen) and `SPEC/idea.md`. `SPEC/IMPLEMENTATION-PLAN.md` Phases 0–5 are
> done. From here, a change is a change-request (`SPEC/PLAN.md` §10) — update the spec first, then
> the implementation — logged in §37. See §36 for the final-review pass.
>
> **V2 amendment (2026-09-19, CR-17 / CR-18 / CR-19 in §37).** V2 adds split payments and home-screen widgets
> (`SPEC/V2-PLAN.md`). The V2 technical design is **Part III, §38–§45** (after the change log); requirements
> are `IMP-070`–`IMP-098` (§13) and features `F13`–`F16` (§38.2). Nothing in §1–§37 is renumbered; the few V1
> sections V2 edits carry a "V2" note or are changed by the CR entries. Auto split detection is **not** in
> this amendment (v2.1).
>
> **Traceability target** (`SPEC/PLAN.md` §9): `UI-0xx` (visual, in `SPEC-UI-UX.md`) and `IMP-0xx`
> (behavior, §13 here) → component / service → test.

> **How to read this document if you're new to software development.** This spec assumes no prior
> coding background. The first time a piece of software-engineering vocabulary shows up, it gets a
> short explanation right next to it, in one of two forms:
> - **Plain-English:** a one-sentence definition for a term that just needs unpacking.
> - **ELI5** ("explain like I'm 5") — a short blockquote with a concrete, everyday analogy, used
>   only for the handful of ideas ("what is a database migration", "what is a headless task") that
>   are genuinely easier to grasp through a comparison than a definition.
>
> Once a term has been explained, it is used freely afterward without re-explaining it — if you hit
> an unfamiliar term with no gloss nearby, it was very likely already explained earlier in the
> document (use your editor's search). Nothing about the technical content, the decision numbers
> (`D1`–`D35`), the requirement IDs (`IMP-0xx`), the section numbers (`§1`–`§37`), or any code / SQL
> block has been changed, shortened, or renumbered — only explanatory text has been added around
> them, because other documents in this repo (especially `SPEC/traceability.md`) refer back to this
> file by those exact numbers.

---

## Contents

**Product / behavior (§1–§15 — groundwork, frozen enough to build on):**
§1 Decisions log · §2 Product definition · §3 Feature specification · §4 User journeys ·
§5 Product & behavior rules · §6 Data model (sketch) · §7 SMS detection & parsing ·
§8 Account memory & categorization · §9 Analytics computation · §10 Notifications behavior ·
§11 Permissions & platform · §12 Persistence & data management · §13 Behavioral acceptance
criteria (IMP-0xx) · §14 Future scope · §15 Open questions

**Technical (§16+ — written across `SPEC/IMPLEMENTATION-PLAN.md` Phases 1–5, all done):**
§16 Technology stack · §17 System architecture · §18 Project structure *(Phase 1)* ·
§19 Data models (final) · §20 Persistence & migrations · §21 Data-access layer · §22 Application
state *(Phase 2)* · §23 SMS parsing · §24 Account normalization · §25 Categorization ·
§26 Analytics computation · §27 Formatting / time / undo / running balance *(Phase 3)* ·
§28 Navigation · §29 Component architecture · §30 Screen specs *(Phase 4)* · §31 Notifications ·
§32 Error handling · §33 Security & privacy · §34 Testing strategy · §35 Build & release *(Phase 5)* ·
§36 Specification status *(freeze)* · §37 Change log (post-freeze)

**V2 (Part III — CR-17…CR-19, 2026-09-19):** §38 V2 overview, decisions & features · §39 Data model (splits) ·
§40 Domain logic · §41 Analytics changes · §42 Split-request messaging · §43 App integration (repos, state,
navigation, notifications) · §44 Widgets · §45 Security, permissions, testing, build & release (V2)

---

## 1. Decisions log

> This table is the single densest page in the document — 35 numbered engineering decisions
> (`D1`–`D35`), each with a one-line reason. It leans on a handful of software-engineering terms
> repeatedly, so they're worth defining once, up front, before the table itself:
>
> - **SDK (Software Development Kit):** **Plain-English:** a bundle of tools, code libraries, and
>   documentation a company publishes so outside developers can build on its platform. "Expo SDK
>   57" is version 57 of the toolkit this app is built with.
> - **Native module / native code:** **Plain-English:** code written in the phone's own
>   programming language (here, **Kotlin**, Android's modern language) rather than in
>   JavaScript/TypeScript, and compiled directly into the app. It's used only when something needs
>   access that JavaScript alone can't reach — like being woken up by the Android operating system
>   to handle an incoming text message.
> - **Broadcast receiver:** **Plain-English:** a piece of Android code that registers itself to be
>   notified whenever a specific system event happens (an SMS arriving, the phone finishing boot,
>   etc.), even if the app that owns it isn't currently open.
>   > **ELI5:** Think of it like a mail slot in a front door. The house (the app) can be completely
>   > empty with the lights off, but the mail slot itself still catches every letter (SMS) the
>   > mail carrier (Android) pushes through, and can nudge someone awake to go read it.
> - **Headless task / headless JS:** **Plain-English:** a piece of JavaScript that runs in the
>   background with no visible screen — no app UI is drawn, no user interaction happens, it just
>   does a job and finishes.
>   > **ELI5:** It's a chore done for you while you're asleep. Someone (Android) wakes up a worker
>   > (a small JavaScript program) just long enough to do one job — read a text message, save a
>   > row to the database, ring the doorbell (post a notification) — and then that worker goes
>   > straight back to sleep. You never see them; you just see the result the next morning.
> - **TaskManager:** the Expo library CoinFlow uses to *define* and *register* these background
>   jobs so Android knows which JavaScript function to run when it wakes the app up headlessly.
> - **ORM (Object-Relational Mapper) — here, "Drizzle":** **Plain-English:** a code library that
>   lets you describe and query a database using ordinary TypeScript (typed objects and functions)
>   instead of writing raw SQL text by hand, while still letting you drop down to raw SQL when you
>   need to. "Typed schema" means the shape of every database table is written once in TypeScript
>   and the editor/compiler will then catch mistakes (like a typo'd column name) before the app
>   ever runs.
> - **Database migration:** **Plain-English:** a small, versioned script that changes a database's
>   structure (adding a table, adding a column, etc.) in a repeatable, trackable way, so every
>   install of the app ends up with an identical, up-to-date database shape no matter which older
>   version it started from.
>   > **ELI5:** Imagine your database is a filing cabinet. A migration is the numbered instruction
>   > sheet that says "add a new drawer labelled X" or "relabel this folder." Every cabinet, no
>   > matter how old, works through the same numbered sheets in order until it matches the latest
>   > plan — nobody has to remember what to do by hand.
> - **WAL (Write-Ahead Logging) mode:** a SQLite database setting that lets one part of the app
>   read the database at the same moment another part is writing to it, instead of making one wait
>   for the other. Explained further where it's configured, in §20.1.
> - **FTS5 (Full-Text Search, version 5):** a SQLite feature that lets you search "does any of
>   these text fields contain this word" efficiently, the way a search engine does, instead of
>   slowly scanning every row. Explained further in §19.6 / D27.
> - **Enum (enumeration):** **Plain-English:** a field whose value must be one of a small, fixed
>   list of options — e.g. a payment method must be exactly `UPI`, `Card`, `Cash`, `Bank transfer`,
>   or `Wallet`, never a free-typed string.
> - **UUID:** a long, effectively-unique random identifier (like `a1b2c3d4-…`) generated for each
>   new record so it never collides with another record's id, even one created on a different
>   device with no coordination between them.
> - **Discriminated union (in TypeScript):** **Plain-English:** a type that can be "one of several
>   different shapes," where a tag field (like `kind: 'transaction'` vs `kind: 'ignored'`) tells the
>   code which shape it's actually looking at, so it can safely read the fields that only exist on
>   that shape.
> - **Zustand:** a small JavaScript library CoinFlow uses for **state management** — **Plain-
>   English:** state management just means "where does temporary, in-memory information that the
>   screen needs to redraw itself live, and how does a change to it get noticed by every part of
>   the app that cares." Zustand holds short-lived UI state (like what's currently typed into the
>   Add-transaction keypad); it is never used for data that must survive an app restart — that
>   always lives in the actual database instead (see §22).
> - **React hooks:** **Plain-English:** functions (their names conventionally start with `use…`,
>   like `useState` or this app's own `useLiveQuery`) that let a screen's code plug into React's
>   rendering and state system — e.g. "re-run this bit of logic whenever the data it reads
>   changes."
> - **Deep link:** **Plain-English:** a special URL (here, always starting `coinflow://`) that,
>   when opened, jumps straight to one specific screen or piece of content inside the app, instead
>   of just opening the app to its default starting screen. Tapping a notification is the main way
>   these get used in CoinFlow (§28.3).
> - **APK (Android Package):** the single installable file format for an Android app — the thing
>   you'd send someone to let them install CoinFlow without going through an app store.
> - **EAS (Expo Application Services) / build profile:** Expo's own cloud build service, which
>   compiles the app into an installable APK. A "build profile" (`development` / `preview` /
>   `production`, §35.3) is a named configuration — e.g. "the version for daily coding" vs "the
>   version to actually hand to a real user" — so one command can produce very different kinds of
>   build.
> - **R8 / ProGuard, Hermes:** two Android/JavaScript build-time tools explained in full where they
>   are configured (§33.5 / §35) — in short, they shrink and obscure the shipped code so the app is
>   smaller and harder to casually reverse-engineer.
> - **CI (Continuous Integration):** **Plain-English:** an automated robot that runs the project's
>   checks (type-checking, linting, tests) every time code is pushed, so mistakes are caught
>   automatically instead of relying on a human to remember to run them.
>
> With those in hand, the table below should read as thirty-five decisions, each pairing a *choice*
> with *why it was made this way instead of some rejected alternative*.

| # | Decision | Rationale |
|---|---|---|
| D1 | **Navigation:** 4 bottom tabs — Home, Transactions, Analytics, Settings — plus a visually distinct center **Add** button that opens a sheet and is not a destination. | Keeps the review surfaces + Settings always reachable; manual add is one tap from anywhere. |
| D2 | **Home hero:** a **running balance = Σ all income − Σ all expenses** (primary, labelled "Total balance", no month). Below it, **Income** and **Spending** as two **non-interactive tiles**, each showing **this month's** total and its **percent change vs last month**. The balance is a *computed net over all recorded transactions*, **not** an account balance read from SMS — CoinFlow still never parses "Avl Bal" text. The top-bar month scopes the tiles, not the balance. | Ref `1.png`. The running net is the "how am I doing overall" number; the month tiles + MoM deltas give the trend at a glance. Both derive cleanly from stored transactions. |
| D3 | **Platform:** V1 is **Android-only**. | SMS auto-detection is the core value and is realistically Android-only; iOS is Future. |
| D4 | **Review queue:** detected transactions land in an in-app **pending inbox**; notifications are shortcuts into it, never the only path. | A missed notification must never lose a transaction. |
| D5 | **Payment method:** fixed enum (see the "Enum" gloss above) — `UPI` (India's Unified Payments Interface — an instant, bank-to-bank mobile payment system; most of the SMS this app reads are UPI payment confirmations), `Card`, `Cash`, `Bank transfer`, `Wallet`. No user-configured accounts in V1. | Lowest friction; user-defined accounts are Future. |
| D6 | **Transaction types in the V1 UI:** **Expense** and **Income** only. Transfer, Refund, Reimbursement, Split are **Future**. | User decision. The data model still carries `type` — see P-8. |
| D7 | **Onboarding:** three steps — value prop → permission priming (SMS + notifications) → default-category review. No name / currency / balance setup. | Enough to make detection work and let the user trim categories; nothing more. |
| D8 | **Duplicates:** handled **manually** — the user spots and deletes duplicates from the Transactions list. No auto-detection in V1. | Keeps V1 simple; heuristic de-dup is Future. |
| D9 | **Currency:** INR (`₹`) only, hard-coded; Indian digit grouping. | India UPI context; multi-currency is Future. |
| D10 | **Storage / auth:** on-device only — no account, no login, no cloud sync in V1. | `SPEC/PLAN.md` §8. |
| D11 | **Analytics period:** calendar **month** is primary; a **week** view is also available. Custom ranges are Future. | `SPEC/idea.md` §9 centers on "a month". |
| D12 | **No colour.** The UI is black / white / grey only — no accent, no semantic hue, no colour-coded categories. Direction is the `+`/`−` sign; category identity is name + icon. | User decision. See `SPEC-UI-UX.md` §2 / V-11. |
| D13 | **Counterparty = Account** (reintroduced; "merchant" renamed). Optional field: the payee / payer — a name or a UPI address (`swiggy@paytm`). It is **not** the row label (the Note is) and is **not** shown on transaction cards; it appears on Details and in the Add/Edit/Confirmation sheets, is searchable, and **drives auto-categorisation memory** (F8, keyed on the normalized account → `AccountRule`). When a detected transaction has no note yet, the card label falls back to the account, then to "No note". | User decision (revises the earlier "no merchant" call). The account is what makes learning possible; keeping it off the card keeps rows clean. |
| D14 | **Analytics period: Month *and* Week both ship in V1.** Confirms D11. Week reuses the month aggregation; the technical spec (Phase 3) fixes ISO-week boundaries and the comparison wording. | User decision. Resolves §15 Q5. |
| D15 | **No "exclude from totals" toggle in V1** — deferred to a later version. V1 accepts the P-8 inaccuracy (self-transfers count as spending); the model keeps `type` for real Transfer / Refund types later. | User decision. Resolves §15 Q1 / Q6 (toggle part). |
| D16 | **Settings › Account rules screen ships in V1** with read + edit + delete. Lowest build priority. | User decision. It is the only window into F8's behaviour; silent-only is frustrating when it learns wrong. Resolves §15 Q3. |
| D17 | **Export = JSON full backup + CSV transactions.** JSON (JavaScript Object Notation — a widely-used plain-text format for structured data, readable by both humans and nearly every programming language; the same format used for the notification payloads in §31.3) = transactions + custom categories + account rules; CSV (Comma-Separated Values — an even simpler plain-text table format, one line per row and commas between columns, that any spreadsheet program can open directly) = transactions only. **No import / restore in V1** (Future). | User decision. Resolves §15 Q4. |
| D18 | **SMS pipeline: JS-owned, thin native bridge.** A small local Expo module (Kotlin) registers the SMS broadcast receiver and forwards messages to a headless JS / `TaskManager` task; **all** parsing, DB writes, notification posting and notification-action handling are in JS/TS. A hybrid (native posts the notification itself) is the documented contingency, adopted only if field testing shows dropped events. | User decision. One testable codebase for parsing. |
| D19 | **Persistence: `expo-sqlite` + Drizzle ORM** (typed schema, generated migrations, live queries; raw SQL for analytics). On-device only (D10). | User decision. Rejected: hand-written SQL, WatermelonDB. |
| D20 | **Distribution: direct install** — EAS-built APK, side-loaded or via EAS internal distribution. **Not** the Play Store, so `READ_SMS` / `RECEIVE_SMS` is not a policy problem. Play Store + an SMS-less fallback build = Future. | User decision. Matches `SPEC/idea.md`'s "creator's own everyday use case". |
| D21 | **Security: baseline + crash reporting only.** Baseline (always on): app-private storage, `android:allowBackup=false`, no network. **Added:** crash reporting — stack traces only, no breadcrumbs from financial screens, no transaction / SMS content, no PII, with a Settings opt-out. **Not in V1** (Future): biometric / PIN app lock, SQLCipher DB encryption. | User decision. P-9 amended for the carve-out. **Amended again by CR-44 (2026-11-02):** "no network" now means "no network except crash reporting and the optional update check (§47, D57)". |
| D22 | **Source layout: feature-first.** `src/features/*` own their screens + hooks + local components, over shared `src/ui` (design-system primitives), `src/domain` (pure TS business logic — parser, analytics, formatters), `src/db` (Drizzle), `src/services` (notifications, SMS bridge, headless tasks), `src/stores` (Zustand). `ui` / `domain` / `db` never import from `features`. | Phase 1. Keeps the SMS pipeline cohesive; keeps business logic RN-free and unit-testable. See §18. |
| D23 | **SMS-while-killed pipeline: native manifest receiver → headless JS.** A Kotlin `BroadcastReceiver` registered in `AndroidManifest.xml` (via the config plugin) fires on `SMS_RECEIVED` even when the app is terminated and starts a **headless JS task**; **all** parsing, the DB write and the notification post run in JS/TS. `expo-background-task` is **rejected** for this path — its WorkManager scheduling has a 15-minute floor and does not run when the app is killed. | Phase 1. Confirms D18. Contingency (native posts a provisional notification) documented in §17, not built. |
| D24 | **Notification `Save` while killed: all-JS headless task.** The `expo-notifications` background response handler (a TaskManager task) spins up headless JS, reads the `AccountRule` via Drizzle, and writes the `Transaction` — no rule-matching or SQLite logic duplicated in Kotlin. The native module's surface stays "SMS receiver bridge only". | Phase 1. Preserves D18's "one testable codebase". If the rule was deleted between post and tap, the action deep-links into the Confirmation sheet instead of writing blind. |
| D25 | **Sheets are a root-mounted `@gorhom/bottom-sheet` registry, not `expo-router` modal routes; the tab bar is custom, not `NativeTabs`.** Add / Edit / Confirmation / Filter / Category-picker / Create-Edit-Category are opened imperatively from a `SheetRegistry` mounted once in the root layout. | Phase 1. §6.4's docked keypad + collapse-on-scroll + dirty-discard + OS-keyboard swap need one controlled sheet host; the raised centre **Add** "FAB notch" (a **FAB**, "Floating Action Button," is a common mobile-design pattern for a prominent circular button that floats above the rest of the layout for the single most important action on a screen — here, one is raised up out of a notch cut into the tab bar) (§8) isn't expressible with `unstable-native-tabs`, and iOS is Future. |
| D26 | **Undo = soft-delete + purge-on-launch.** `transaction.deletedAt` (nullable); delete sets it, Undo clears it, every read filters `deletedAt IS NULL`, and rows are hard-purged on next launch once past a ~60 s grace. ~~`suggestion` dismiss is a hard `DELETE`~~ — **superseded by CR-30 (2026-09-28):** dismiss now tombstones the row (`status: 'dismissed'`, `dismissedAt` set) instead of deleting it, purged ~4 days later; `suggestion.status` is `pending` \| `confirmed` \| `dismissed`. | Phase 2. Survives an app-kill mid-window; keeps delete/restore as ordinary writes reachable from any context. See §19.1 / §19.4 / §20.6. |
| D27 | **Search = FTS5 external-content table + sync triggers.** `transaction_fts` over `note` / `description` / `account`, kept in sync by AFTER INSERT/UPDATE/DELETE triggers, shipped as a hand-written migration. SDK 57 `expo-sqlite` has `enableFTS` on by default. Fallback if a device lacks FTS5: a maintained `searchText` column + `LIKE`. | Phase 2. See §19.6. |
| D28 | **Money is INTEGER paise end-to-end** (parse → store → `SUM()` → format); zero floating-point in the money pipeline. Timestamps are INTEGER epoch-ms UTC with local-day/week/month math in a domain helper (P-11). IDs are `expo-crypto` UUID `text`; enums are `text` with Drizzle enum guards. | Phase 2. Resolves the §6-sketch ambiguity. See §19.0. |
| D29 | **Parser = hybrid, no confidence score.** Data tables for the sender seed + keyword sets + VPA shapes (VPA = Virtual Payment Address, the `name@bank` or `name@app` handle UPI payments use instead of a bank account number — e.g. `swiggy@paytm`); code for assembly. Output is a `ParseResult` discriminated union (`transaction` with `parsedFlags` + `warnings`, or `ignored` with a `reason`). `occurredAt` is the SMS timestamp — **no in-body date parsing** in V1. The sender seed is a curated, code-versioned constant (not a table, not user-editable); expansion is Future. | Phase 3. See §23. The corpus fixture file is the primary unit-test asset. |
| D30 | **Account matching is exact `normalizedKey` equality only in V1.** The normalization algorithm (§24.1) lower-cases, strips punctuation / `*` / trailing ref-order digits / company suffixes, and preserves VPA structure. Residual near-misses create separate rules — accepted. No fuzzy / substring / ML. | Phase 3. See §24. |
| D31 | **Analytics Week-mode comparison target = the previous ISO week**, tiles labelled "Last week" (Month mode unchanged: previous calendar month, "Last month"). Resolves D14. Recorded as **CR-1** against `SPEC-UI-UX.md` §6.10 / `UI-055` (wording only — no layout change). Money formatting: hand-rolled Indian grouping (not `Intl`), paise only when non-zero, thin-space sign. | Phase 3. See §26.7 / §27.1 and `SPEC-UI-UX.md` §9. |
| D32 | **`SheetRegistry` API + custom tab bar + one Reduce-Motion hook.** Root-mounted `SheetRegistryProvider` inside `BottomSheetModalProvider`; imperative `open(name, params)` / `close()` / `requestClose()` (dirty-guarded via the draft stores, V-6); one `<SheetHost>` `BottomSheetModal` switches its child on `current`. `CoinFlowTabBar` is a custom `tabBar` (raised centre **Add** opens `sheets.open('add')`), not `NativeTabs`. `useReducedMotion()` + `resolveMotion()` feed the reanimated motion factories — not per-component checks. | Phase 4. Confirms D25. See §28.2 / §28.4 / §29.5. |
| D33 | **`theme.ts` rewrite + `<AppBackground>` + Lucide wrapper.** `Colors.dark` = the §3.1 ramp (`Colors.light` mirrors it, V1 dark-only); `use-color-scheme` pins `'dark'`. `CategoryPalette` (9 hues) is scoped to the Analytics "Where it went" only (V-11). `<AppBackground>` draws the §3.1 radial ground with `react-native-svg` `<RadialGradient>` (`expo-linear-gradient` fallback). `Fonts.sans='Geist'` / `Fonts.display='Manrope'` (weights 400/500/600/700 + Manrope 300 for the clock). `src/ui/icon.tsx` wraps `lucide-react-native` at `strokeWidth 1.6`; default-category glyphs per §29.2. `ThemedText`/`ThemedView` move to `src/ui/` with the §3.2 roles / §3.1 surfaces. | Phase 4. See §29.1–§29.3. §16 addendum: `lucide-react-native`, `expo-linear-gradient`. |
| D34 | **Crash reporting = Sentry** (a third-party crash-reporting service — when an app crashes, it can send Sentry a report of exactly what went wrong so a developer can fix it) **, opt-in (default OFF).** `@sentry/react-native ~8.24.0` + the Expo config plugin; `Sentry.init()` (the line of code that actually turns Sentry on) runs **only** when `app_setting.crashReportingEnabled === true` (defaults `false`), so nothing transmits and the About-screen "data stays on this device" line stays literally true — no onboarding disclosure. `tracesSampleRate 0`, `sendDefaultPii false`; `beforeSend` + `beforeBreadcrumb` scrub via `scrubText()` and **fail closed** (drop the event if a currency / VPA / long-digit pattern survives) — a "breadcrumb" is Sentry's term for one small logged step leading up to a crash (e.g. "user opened this screen"), used to reconstruct what happened; navigation breadcrumbs on financial routes are dropped. Allowed payload = exception name + scrubbed message/stack + OS/app version + op name + counts/enums, nothing else. Source maps (a file that lets a minified/compiled error stack trace be translated back into the original, readable source code) + R8 mapping uploaded on the `production` profile only; DSN (Data Source Name — effectively Sentry's address plus a write-only access key that tells the app where to send a report; safe to embed in the app since it can't be used to *read* anything back) in `app.json → extra`. | Phase 5. P-9 amendment (D21). See §33.4 / §32.1. |
| D35 | **Testing = Jest + RNTL + Maestro; release = direct-install, R8 + Hermes + console-strip.** `jest-expo` unit tests on `src/domain` (the SMS parser corpus fixture file is the centrepiece + acceptance bar for F1); RNTL per-screen tests for the V-3 skeleton/empty/error states; **Maestro** YAML flows for J2 (core loop) / J4 (manual add) / J9 (delete-undo) against an EAS `development` build — **not Detox**. CI = `tsc --noEmit` + `expo lint` + `jest` only (no native build / emulator / Maestro). Release: EAS `production` (autoIncrement, remote `appVersionSource`), R8/ProGuard + resource shrink via `expo-build-properties`, `console.*` stripped in prod, distributed as a signed APK via EAS internal distribution (no Play track, D20). `test-id` convention `screen:element`; traceability grid contract in §34.4. | Phase 5. See §34 / §35. |

Technical decisions (stack, architecture layers, project structure) and the phased plan for
completing this document live in `SPEC/IMPLEMENTATION-PLAN.md`.

---

## 2. Product Definition (condensed)

- **Problem:** manually recording every transaction is tedious, so people stop; existing apps feel
  slow and complicated.
- **Users:** college students, young adults, people who recently started working — frequent
  digital payments (UPI / bank / card), want to understand spending, want fast and simple.
- **Value proposition:** *"I don't track my expenses. CoinFlow does it for me."* CoinFlow reads
  transaction SMS as they arrive, turns them into pre-filled suggestions the user confirms in one
  or two taps, and **remembers each account's note + category** so repeat payments become one tap.
- **Core principle:** the user should record as little as possible; never ask for what the system
  can infer; make confirming a detected transaction extremely fast.

Full product scope: `SPEC/idea.md` (authoritative, treated as settled).

---

## 3. Feature specification

Priority: **P0** core loop · **P1** useful V1 · **P2** V1 if time allows.

### F1 — Automatic transaction detection · P0
- **Trigger:** an SMS arrives from a sender matching CoinFlow's transaction patterns.
- **Behavior:** any SMS from a matching sender that fits the transaction format → parse it →
  create one **Suggestion** in the pending queue → post a notification (F2). **No confidence
  scoring** — if it fits the format it goes through and the user decides (Discard, or Add). Nothing
  is written to the ledger.
- **Extracted fields:** direction (debit / credit), amount, date/time, **account / counterparty**
  (VPA, "to <name>", "at <name>"), payment method (when inferable). The raw SMS text is parsed in
  memory and **not stored** (P-9); only a `source: sms` marker plus the sender label and received
  time are kept.
- **Dependencies:** SMS read permission; notification permission (for F2 only).
- **Edge cases:** partial parse (amount only); non-transaction SMS from a bank sender (OTP,
  promo); account not present in the message; foreign-currency SMS → not parsed, logged for
  Future; SMS while app is killed; device time ≠ SMS timestamp; two SMS for one payment (bank +
  UPI app) → two Suggestions (D8); balance-only / request-money SMS → ignored.

### F2 — Transaction notification · P0
- **This is the core loop.** One notification per new Suggestion — **title** = amount + direction
  (`₹450 debited`), **body** = the parsed **account** + method (`Swiggy · UPI`; "Unknown account"
  when it didn't parse). The **action set depends on whether the parsed account matches a saved
  `AccountRule` (F8):**
  - **Known account — three actions:**
    1. **`Save`** — writes the transaction immediately: amount + date + account from the
       SMS; **note + category + payment method** copied from the rule. No sheet opens. (Label is
       plain **`Save`** when the rule has a category but no stored note.)
    2. **`Add`** — opens the **Confirmation sheet**, pre-filled from the rule (all fields still
       editable), for a fresh note / a full review.
    3. **`Discard`** — dismisses the Suggestion; writes nothing.
  - **New account (no rule) — two actions:** **`Add`** · **`Discard`**. There is deliberately no
    one-tap save until the account has been given a note at least once.
  - **Body tap** (anywhere but the buttons) → the Confirmation sheet (same as `Add`).
  - 2+ pending collapse into a group (`N transactions to review` → Review Queue); the group has no
    per-item actions.
- **Edge cases:** notification permission denied → no notification, no error (queue + Home badge
  are the fallback); a known account whose rule note was later cleared → falls back to plain
  **`Save`** (category only), or to the two-action form when there is no category either; tap on a
  stale notification whose Suggestion was already confirmed → open that transaction's Details;
  already dismissed / deleted → open Home.

### F3 — Transaction confirmation · P0
- **Behavior:** the user reviews the parsed fields as shown — **no confidence markers**, every
  field plainly editable — fixes anything wrong (amount via the **custom in-app numeric keypad**
  docked in the sheet; category via the category-picker sheet), adds a **note** / **description**,
  and taps **Add** → the transaction is written; the Suggestion leaves the queue; if the
  transaction has an **account**, its `AccountRule` is upserted with the note, category and
  payment method just used (F8). `Detect → Review → Add → Done`.
- **Edge cases:** a sparse parse (amount only) just means more fields to fill; no note → the card
  label falls back to the account, then "No note"; account absent → no rule is written, category
  stays Uncategorized unless set; cancel → Suggestion remains pending; amount `₹0` or
  `> ₹10,00,000` → requires an extra confirm.

### F4 — Manual transactions · P0
- **Behavior:** the user records a transaction with no SMS. Amount is entered on the **custom
  in-app numeric keypad** docked in the sheet. Required: amount, direction (Expense / Income).
  Optional (with defaults): payment method (UPI), category (Uncategorized for Expense; n/a for
  Income), date/time (now), **account** (free text with a past-account autocomplete — picking a
  known account pre-fills its remembered note + category, F8), **note** (short label),
  **description** (longer, optional).
- **Edge cases:** amount 0 / empty → blocked with inline validation; future-dated → allowed,
  flagged; a very long note truncates in lists; saved with no note → lists show the account, else
  "No note".

### F5 — Transaction list · P0
- **Behavior:** a reverse-chronological record grouped by day. Search matches note + description +
  account. Filter by category, type, payment method, date range. Open a row → Details, where every
  field can be reviewed and edited (Edit sheet, §6.6 / §30.8). Swipe →
  delete (confirm + Undo, ~5 s window).
- **Edge cases:** zero transactions (empty state); thousands ("virtualized" — the list only
  actually builds the screen rows currently visible, recycling them as you scroll, so a list of
  10,000 transactions is just as fast as one of 10 — see `@shopify/flash-list` in §16.3); same-second
  transactions (stable order by insertion); a day with only income.

### F6 — Categories · P1
- **Defaults:** Food, Transport, Shopping, Entertainment, Education, Bills, Groceries, Health,
  Other. **Other** is the protected catch-all (cannot be deleted). **Uncategorized** is a system
  state, not a user category, and is not editable.
- **Behavior:** create / rename / re-icon / delete custom categories (no colour — D12). Deleting a
  category moves its transactions to **Uncategorized**.
- **Icon set:** *Resolved (D33, `SPEC-UI-UX.md` §3.4) — **Lucide** (`lucide-react-native`), wrapped
  by `src/ui/icon.tsx` at `strokeWidth 1.6`, covers the 9 defaults + Uncategorized + income + the 5
  payment methods + app chrome (§29.2). No longer open.*
- **Edge cases:** duplicate name → blocked; deleting a category used by many transactions →
  confirm names the count; name length capped (~24 chars).

### F6.5 — App shell & Home · P0
- **Behavior:** the piece every other screen assumes exists and, until now, no feature owned:
  the `(tabs)` navigation shell — custom `CoinFlowTabBar` (D25/D32, §28.1/§29.4) with its raised
  centre **Add** — and the real **Home** screen (§30.4), replacing the template's flat
  `src/app/index.tsx` stub and F4's temporary bolted-on "Add transaction" button. Home shows: the
  **balance hero** (all-time running balance, D2, §26.2); the **Income / Spending** stat tiles
  (this month's totals + MoM delta, §26.3); the **action strip** (`N to review` → Review Queue,
  F11; `N uncategorized` → Transactions filtered, F7); **Recent** (≤ 8 transaction cards, F5's
  card component, "See all" → Transactions); the permission banner (V-9) when SMS or
  notifications are off.
- **Dependencies:** F3/F4 (the Add sheet the centre button opens), F5 (the transaction card
  component Recent reuses), F11 (the pending count), the §21.5/§26 analytics aggregates (already
  spec'd in Phase 2/3, consumed here regardless of whether F9's own Analytics screen has shipped
  yet — the data-access layer isn't gated behind that screen).
- **Edge cases:** per §30.4 — new-user zero state (`₹0` hero, `₹0` tiles + "no prior month", no
  action strip, Recent → its own empty state); a lakh-scale balance (a "lakh" = 1,00,000 in the
  Indian numbering system used throughout this app — see D9's Indian digit grouping) must not
  wrap or shrink illegibly; a negative balance shows a leading `−`; a tile with no previous-month figure shows
  "—"; counts show `99+` past 99; long notes truncate; an all-income month is valid.

### F7 — Uncategorized handling · P1
- **Behavior:** with no matching `AccountRule` (F8), a detected transaction's category =
  **Uncategorized** — never guessed. Uncategorized transactions **count toward spending totals**
  but are always surfaced (Home count,
  Analytics row / slice, list styling, a filter option) so the user can clear them.
- **Edge cases:** a large uncategorized backlog — Home shows the count; Analytics shows an
  "Uncategorized ₹X" entry with a shortcut to the filtered list.
- **Split with F9 (2026-09-03):** everything above except the Analytics piece ships with F7 itself
  — the count (Home, F6.5), never-guessed detection, counted-in-totals (structural), list styling
  (V-4, pre-existing), and the Transactions filter option (new, this pass — `uncategorized` on
  `TransactionListQuery` / `FilterSheet` / the Filter sheet's own chip). The **"Uncategorized ₹X"
  row inside Analytics' "Where it went" breakdown + its "Fix N" shortcut** cannot exist before the
  Analytics screen does — that piece is F9's, already specced there (§26.4/§26.8, `IMP-033`); see
  F9's own note below for the reverse pointer.

### F8 — Account memory · P1
- **Behavior:** when a transaction is saved with an **account**, **upsert** (database jargon for
  "update the existing row if one already matches, otherwise insert a brand-new one" — one
  operation that covers both cases) an `AccountRule` keyed by a
  **normalized account string** (lower-case; strip punctuation, `*`, trailing reference / order
  numbers; collapse whitespace → `normalizedKey`), storing the **note**, the **category** (when
  not Uncategorized) and the **payment method** just used. The rule powers:
  - the **notification's one-tap `Save`** (F2) — a known account can be added without
    opening the sheet;
  - **pre-fill** on the next detection or manual add whose account matches (note + category +
    method, all still editable);
  - the **Add sheet's account autocomplete** (each row shows the remembered note / category).

  An edit updates the rule; **last write wins**; clearing the note clears `lastNote`. Rules are
  listed / editable in **Settings › Account rules**.
- **Edge cases:** account strings that vary between messages ("swiggy@paytm", "SWIGGY LTD",
  "swiggy*order123") — V1 matches on the normalized key only; near-misses create separate rules
  (acceptable for V1); no fuzzy / partial matching, no ML (Machine Learning — deliberately not
  used here; the matching rule is a plain, predictable equality check, not a trained model that
  could guess wrong in ways that are hard to explain to the user).

### F8.5 — Settings · P1
- **Behavior:** the **Settings tab** (§30.15) — a grouped list (**Categories** · **Payment
  methods** · **SMS & notifications** · **Account rules** · **Data** · **About**), each row
  pushing its subpage, app version in the footer — plus the four subpages not already owned by
  another feature (§30.16): **Payment methods** (static read-only list of the 5 methods);
  **SMS & notifications** (live permission status for SMS and Notifications, each with
  Enable / **Open system settings**, mirroring onboarding's permission card); **Data**
  (**Export** → JSON + CSV via the OS share sheet, D17 / IMP-043; **Clear all data** → a two-step
  `CONFIRM`-typed dialog → `clearAllData`, IMP-044 / IMP-065, then relaunch into onboarding);
  **About** (version, "All your data stays on this device.", licenses / help links). *(Settings ›
  Account rules is F8's own subpage, already specified there; the Settings › Categories row just
  deep-links to F6's existing Categories screen — neither is rebuilt here.)*
- **Edge cases:** SMS & notifications reflects **live** OS permission state, never a cached flag
  (§22.4); Clear all data is irreversible and returns to onboarding (P-3); an export failure
  (E17) shows a retry toast with nothing partially shared.
- **Housekeeping owed alongside this feature (not a new build, a consolidation):** Review Queue
  (F11) still has its own inline SMS-only permission check, predating the shared
  `usePermissionStatus` hook Home (F6.5) introduced — a small, known duplication (see
  `SPEC/traceability.md`'s F6.5 entry). Building this subpage's own live SMS + notification status
  display is the natural point to also swap Review Queue onto the shared hook and retire its
  inline version, rather than adding a third copy. Bounded trigger: do this as part of F8.5's own
  pass, not deferred again past it.

### F9 — Spending summary · P1
- **Behavior (per period; default current calendar month; week view available):** for the period —
  **Spent** (Σ expense), **Income** (Σ income), **Balance** = Income − Spent, **savings rate** =
  Balance ÷ Income, **spending by category** (grouped, sorted desc, Uncategorized included; % of
  spend; rendered in the category-colour palette), **largest individual expenses** (top ~5), a
  **daily spend series** (Σ expense per calendar day, drawn with a mean line), and the **mean** and
  **median** daily spend (tiles labelled "Mean" / "Median") — each computed for this period **and
  the previous month** for comparison.
- **Edge cases:** empty period (empty state); one category dominating the breakdown (list is not
  truncated; the "Day by day" chart scales to everyday spend and labels the outlier separately);
  no prior month → hide the "Last month" comparison values; current incomplete month → averages
  use days-elapsed; a **negative Balance** is shown with a leading `−` (the bar fills full).
- **Owed from F7 (2026-09-03, do not lose this):** the **"Where it went" breakdown's Uncategorized
  row** — hatched (not coloured, V-11), plus its **"Fix N" shortcut** into Transactions filtered to
  Uncategorized — is F7's behavior, but can only be built once this screen exists. §26.4/§26.8 and
  `IMP-033` already spec the row itself (`categoryId IS NULL` bucket, `SELECT COUNT(*) ... WHERE
  type='expense' AND categoryId IS NULL`); the **"Fix N" tap target** should reuse the *same*
  `uncategorized` query flag F7 already added to `TransactionListQuery` / route params
  (`?uncategorized=1`, `src/features/transactions/filter-params.ts`) — not a second mechanism.

### F10 — Insights · P2 · **DEFERRED (not on the V1 Analytics screen)**
- Auto-generated "Worth noting" sentences were planned for V1 but pulled from the screen. If
  revived: 2–4 rule-based observations from F9's aggregates (biggest category, biggest mover vs
  the previous period, savings rate, run-rate). Along with a "Top accounts" section and a run-rate
  projection, this is **Future** (§14).
- **Edge cases:** too little data → fewer cards or a "keep logging" message; never show
  contradictory or trivially-true statements.

### F11 — Review queue (pending inbox) · P0
- **Behavior:** a durable list of pending Suggestions, independent of notifications. A count badge
  appears on Home and the Home tab. Tapping a row opens **Confirmation**; a row whose account is
  **known** also shows an inline one-tap **`Save`** (same effect as the notification's,
  F2 / F8). **Dismiss** removes a row (never added); **Dismiss all** (confirm). Pull-to-refresh
  re-scans recent SMS (P2).
- **Edge cases:** dozens pending (Dismiss all); a Suggestion whose SMS was clearly not a
  transaction (Dismiss); app reopened after days (queue intact); reboot / killed app → queue and
  its notifications restored from storage.

### F12 — Onboarding & permissions · P1
- **Behavior:** (1) one value-prop screen; (2) permission priming for SMS read + notifications,
  each with a plain-language reason; (3) default-category review (toggle off unwanted ones;
  reorder optional). Then land on Home. No name / currency / balance step.
- **Edge cases:** permission denied → app works in manual mode with a persistent, dismissible
  banner (P-7); permission permanently denied → the Enable action deep-links to system settings;
  backgrounding mid-flow → resume on the same step.

---

## 4. User journeys

Notation: **⇢** step · **✔** success end · **✗** alternate / failure branch.

- **J1 — First-run setup.** ⇢ Launch → Welcome → Permissions: allow SMS, allow Notifications →
  Category review: uncheck *Education* and *Health* → Done → **✔ Home (empty state)**.
  ✗ Deny SMS → proceed → Home shows a persistent banner: "SMS detection is off — add
  transactions manually or enable SMS in Settings." Manual add still works.

- **J2 — Act on a detected transaction from the notification (the core loop).** User pays ₹450 ⇢
  bank SMS arrives ⇢ CoinFlow posts a lock-screen notification: **₹450 debited** / **Swiggy · UPI**.
  - **Known account** — rule `swiggy@paytm → note "Lunch", Food` → three actions
    **[Save] [Add] [Discard]**. Tap **Save** → transaction written (₹450,
    Swiggy, note "Lunch", Food), app never opened → **✔**. ✗ Different note this time → tap **Add**
    → Confirmation pre-filled ⇢ change note to "Team lunch" ⇢ **Add** → **✔**, the rule's note
    updates.
  - **New account** — no rule → two actions **[Add] [Discard]**. Tap **Add** → Confirmation ⇢ pick
    **Food**, note "Dinner" ⇢ **Add** → **✔** "Added ₹450 · Food"; rule
    `swiggy@paytm → note "Dinner", Food` is created.
  - ✗ Duplicate of a card SMS → **Discard**.

- **J3 — Clear the Review queue after missing notifications.** ⇢ Open app → Home shows
  **"5 to review"** ⇢ tap → Review Queue ⇢ open first → Confirmation → **Add** → back to queue
  ("4") ⇢ repeat ⇢ one item is a bank promo → **Dismiss** ⇢ **✔** queue empty, badge gone.

- **J4 — Manual cash transaction.** ⇢ Tap center **Add** → amount **20**, direction **Expense**,
  method **Cash**, category **Food**, time = now ⇢ **Add** → **✔** appears at the top of today in
  Transactions and in Home recent activity.
  ✗ Amount left blank → inline error "Enter an amount", submit blocked.

- **J5 — Fix an uncategorized transaction and teach CoinFlow.** Home shows **"3 uncategorized"**
  ⇢ tap → filtered list ⇢ open a row (account `namma-metro@upi`) → Details → **Edit** → category
  **Uncategorized → Transport** → **Save** → **✔** rule `namma-metro@upi` saved (Transport), Home
  count drops to "2"; the next Namma Metro SMS pre-fills Transport and its notification offers
  one-tap **Save**.
  ✗ Other path: a **Food** transaction is actually **Groceries** ⇢ Edit → **Groceries** → Save →
  rule updated (last write wins).

- **J6 — Correct a mis-parsed transaction.** Notification says `₹1,500` but the charge was `₹150`
  ⇢ tap **Add** to open Confirmation ⇢ edit amount to **150** ⇢ account "Local Kirana", category
  **Groceries**, note "Veg" ⇢ **Add** → **✔** rule `local kirana` saved (Groceries, note "Veg").

- **J7 — Review the month.** ⇢ Open **Analytics** ⇢ period = August ⇢ **"This month"** card:
  Balance **₹22,520**, arc "20% of income left" ⇢ **Mean** ₹1,240 (last month ₹1,410),
  **Median** ₹980 (last month ₹1,050) ⇢ **"Where it went"** (coloured): Bills 37%
  (top), … ⇢ **"Day by day"** with the dashed mean line ⇢ tap **Bills** → Transactions filtered to
  Bills + August → **✔**; tap a **Biggest expenses** row → Details.
  ✗ First month ever → no prior month → the "Last month" comparison values on the daily tiles are
  hidden.

- **J8 — Find a past transaction.** ⇢ Open **Transactions** ⇢ search "uber" (matches the account)
  ⇢ add **date range = last 30 days** ⇢ find the ₹240 ride ⇢ open Details → **✔**.

- **J9 — Delete a transaction, with undo.** ⇢ Swipe a duplicate row → **Delete** ⇢ confirm →
  row removed, snackbar "Deleted · **Undo**" ~5 s ⇢ tap **Undo** → **✔** restored.

- **J10 — Manage categories.** ⇢ Settings › Categories ⇢ **Add** "Subscriptions" (pick an icon)
  ⇢ rename "Bills" → "Bills & Rent" ⇢ delete custom "Misc" → confirm ("12 transactions become
  Uncategorized") → **✔**.

- **J11 — Handle a duplicate manually (D8).** Bank SMS *and* UPI-app SMS both produced
  Suggestions for the same ₹300 ⇢ confirm one, dismiss the other in the Review queue.
  ✗ Both already added ⇢ delete one from Transactions (J9).

- **J12 — Dismiss a misdetected non-transaction.** An OTP / promo SMS from a bank sender created
  a Suggestion ⇢ Review Queue → **Dismiss** → **✔** removed permanently. (Sender-level muting =
  Future.)

- **J13 — Re-enable SMS detection later.** User initially denied SMS ⇢ Settings › SMS &
  notifications ⇢ "SMS: Off" → **Enable** → OS dialog → Allow → **✔** Home banner disappears,
  detection starts for new messages.

---

## 5. Product & behavior rules

- **P-1 Confirmation before ledger write.** A detected transaction is **never** written to the
  ledger without an explicit user action (**Add** in the Confirmation sheet, or the P2 **Add
  now** quick action). **Dismiss** never adds.
- **P-2 Parsed values are suggestions.** Every field of every transaction — detected or manual —
  is editable at any time, before and after it is added.
- **P-3 Destructive actions.** Delete transaction / delete category / clear all data require a
  confirm step. Transaction delete is reversible via an Undo snackbar for ~5 s. Clear all data is
  a hard two-step confirm with no undo.
- **P-4 Errors are actionable.** State what happened and the next step ("Couldn't add. Try
  again."), never a raw error code.
- **P-5 Uncategorized is counted but visible.** Uncategorized transactions are included in
  spending totals and are always surfaced for the user to clear (see F7).
- **P-6 Learn from corrections.** Saving or editing a transaction with an **account** upserts its
  `AccountRule` — remembered note, category (when not Uncategorized) and payment method (F8); the next matching
  detection uses it; last write wins; rules are inspectable and editable in
  Settings › Account rules.
- **P-7 Degrade gracefully without permissions.** No SMS permission → detection off, manual entry
  fully functional, a persistent dismissible banner explains what is disabled and links to enable
  it. No notification permission → the Review queue + Home badge are the fallback channel.
- **P-8 V1 limitation — money movement vs spending.** V1 exposes only **Expense** and **Income**;
  it cannot mark a debit as a transfer or a refund, so a self-transfer counts as spending and a
  refund counts as income. This is a known, accepted V1 inaccuracy. **Requirement:** the
  Transaction model MUST include a `type` field (V1 values `expense` / `income`; reserved
  `transfer` / `refund` / `reimbursement`) so those types can be added later with no migration or
  recomputation of history. (`SPEC/idea.md` principle #9.)
- **P-9 Privacy.** SMS content and transaction data never leave the device in V1. No analytics
  SDK observing financial data. The **raw SMS text is never stored** — the parser reads the
  message in memory, extracts the fields, and discards the body; only the parsed fields, a
  `source` marker, and the sender / received time survive. **One sanctioned exception (D21):**
  crash reporting — stack traces only, no breadcrumbs from financial screens, no transaction /
  SMS content, no PII (Personally Identifiable Information — anything that could identify a
  specific real person, like a name, phone number, or email address); controlled by a Settings
  opt-out. No other off-device transmission.
- **P-10 Single currency.** All amounts are INR; no currency selection or conversion;
  foreign-currency SMS are not parsed.
- **P-11 Time.** Local calendar-day boundaries are used for list day-grouping and for all period
  math (month / week). SMS timestamp is preferred; fall back to received time.

---

## 6. Data model (sketch — to be finalized in the technical spec)

> A quick primer on how this section's shorthand reads, since every data-model section from here
> on reuses it: **"field"** / **"column"** just means one named piece of information a record
> holds (a `Transaction` record has a `note` field, a `description` field, and so on — like columns
> in a spreadsheet, one record per row). **"nullable"** means that field is allowed to be empty
> (technically, hold the special "nothing here" value `null`) — e.g. a manual transaction has no
> SMS to reference, so its `smsRef` field is nullable. **"enum"** was defined in §1's glossary: a
> fixed short list of allowed values. `amountMinor` stores the amount in **paise** — India's
> smallest currency unit, 100 of which make one rupee (₹) — as a whole number, rather than storing
> rupees with a decimal point; the technical reason this matters is spelled out in D28 / §19.0.

- **Transaction**
  - `id`, `amountMinor` (integer, paise), `direction` (`debit` | `credit`),
    `type` (`expense` | `income`; reserved: `transfer` | `refund` | `reimbursement`),
    `categoryId` (nullable → Uncategorized), `paymentMethod` (enum, nullable),
    `account` (string, nullable — payee / payer; drives F8), `note` (string, nullable — the row
    label), `description` (string, nullable — longer detail),
    `occurredAt`, `createdAt`, `updatedAt`,
    `source` (`manual` | `sms`), `smsRef` (nullable → `{ sender, receivedAt }` — **no raw text**;
    the SMS body is never persisted, P-9).
- **Category** — `id`, `name`, `icon`, `isDefault`, `isProtected` (Other), `order`. No `colour`
  (D12).
- **AccountRule** — `normalizedKey`, `displayAccount`, `lastNote` (string, nullable), `categoryId`
  (nullable), `lastPaymentMethod` (enum, nullable), `hitCount`, `updatedAt`.
- **Suggestion** — `id`, parsed fields, `smsRef` (`{ sender, receivedAt }` — no raw text),
  `createdAt`, `status` (`pending` | `dismissed` | `confirmed`),
  `confirmedTransactionId` (nullable). Parsed fields are amount, direction, occurredAt, account,
  paymentMethod. **No confidence field** — a Suggestion that fits the format is shown as-is.

`type` is present from day one even though only `expense` / `income` are user-selectable (P-8).

---

## 7. SMS detection & parsing

- Android broadcast receiver (see the §1 gloss) on incoming SMS. Match `sender` against a
  maintained set of bank / UPI sender patterns (DLT header IDs — in India, every bulk/transactional
  SMS sender must register a short alphanumeric ID, like `AD-HDFCBK`, with the government's DLT
  — Distributed Ledger Technology — platform, so these IDs reliably identify "this text came from
  a real bank," not a random person; plus common numeric short-codes). Non-matching senders are
  ignored entirely.
- Extraction targets: direction (debit / spent / paid vs credited / received keywords), amount
  (currency-prefixed number), date/time (message timestamp), **account / counterparty** (VPA /
  UPI handle — see the §1 VPA gloss —, "to <name>", "at <name>"), and payment-method hints (`UPI`,
  `card`, `IMPS`/`NEFT`/`RTGS` — three interbank electronic-transfer systems used in India, grouped
  here under the single `Bank transfer` payment method — → `Bank transfer`, wallet names →
  `Wallet`). The message is parsed in
  memory only; its body is **not persisted** — just the sender and received time (P-9).
- **No confidence scoring.** Any message that fits the transaction format produces a Suggestion;
  the user vets it through the notification (Discard / Add) or the Review Queue. Fields that did
  not parse are simply left blank for the user to fill.
- Explicitly ignored: OTP messages, promotional messages, balance-only alerts, collect / request
  money requests, foreign-currency amounts.
- One qualifying SMS → one Suggestion. No cross-message de-duplication in V1 (D8).
- The receiver still runs when the app is killed: it creates the Suggestion, persists it, and
  posts the notification.

---

## 8. Account memory & categorization

- **Normalization** of an account string: lower-case; strip punctuation, `*`, and trailing
  reference / order numbers; collapse whitespace → `normalizedKey`.
- **On new detection (or a picked autocomplete account):** if an `AccountRule` matches
  `normalizedKey`, pre-fill its **note + category + payment method** and (in the notification)
  offer one-tap **`Save`**; else category = Uncategorized, note blank, no quick-save (never
  guess — `SPEC/idea.md` §7).
- **On save / edit** of a transaction with an **account**: upsert its `AccountRule` —
  `hitCount++`, store `note` → `lastNote`, `paymentMethod` → `lastPaymentMethod`, and `categoryId`
  when it is not Uncategorized; bump `updatedAt`. **Last write wins**; a cleared note clears
  `lastNote`.
- No fuzzy / partial matching, no ML in V1.

---

## 9. Analytics computation

> This section leans on a few math/notation shorthands used throughout the rest of the document:
> **Σ** ("sigma") is standard math notation for "add all of these up" — `Σ amountMinor` means "sum
> the amount of every matching transaction." An **ISO week** is the international standard
> definition of a calendar week: it always runs Monday through Sunday, regardless of locale (as
> opposed to some calendars/regions that start the week on Sunday). **MoM** = "month-over-month" —
> comparing this month's number to last month's. **Mean** is the everyday "average" (add up all the
> values, divide by how many there are); **median** is the *middle* value once every day's spend is
> sorted from smallest to largest — it's used alongside the mean specifically because one huge
> one-off expense (like paying rent) can drag the mean up in a way that doesn't reflect a "typical"
> day, while the median mostly ignores that outlier.

- **Period:** local calendar **month** (default) or ISO **week**; the stepper moves by one
  period. Custom ranges are Future.
- **Spent** = Σ `amountMinor` of `type = expense` transactions with `occurredAt` in the period.
  **Income** = Σ of `type = income`.
- **Balance (period)** = Income − Spent for the period (may be negative). Shown in the Analytics
  "This month" card. *(The **Home hero** shows a different figure — the all-time running balance,
  D2 — not this period value.)*
- **This month's Income / Spending + MoM change** (Home tiles, D2): the period Income and Spent,
  each with `(this − prev) ÷ prev` vs the previous calendar month, shown as a signed percentage
  with a trend glyph; "—" when there is no previous-month figure.
- **Savings rate** = Balance ÷ Income (omit when Income = 0). The Analytics **arc-gauge fill** =
  Balance ÷ Income (share of income **remaining**), captioned "N% of income left"; clamps to 0
  when Spent ≥ Income (a negative balance shows an empty arc).
- **By category** = group `expense` transactions by `categoryId` (Uncategorized included), sorted
  by amount desc; each entry carries its share of Spent. Rendered with the fixed category-colour
  palette (`SPEC-UI-UX.md` §3) — the only coloured surface in the app.
- **Largest expenses** = top ~5 `expense` transactions by `amountMinor` in the period.
- **Daily series** = Σ `expense` `amountMinor` per local calendar day in the period → the
  "Day by day" line, drawn with a **dashed mean line** (= average daily spend). The y-scale is set
  from the everyday days; a single-day outlier (e.g. rent) is drawn clipped and labelled rather
  than compressing the rest.
- **Average daily spend** = Spent ÷ days (elapsed for the current month; in-period otherwise),
  computed for **the current period and the previous month** (shown as "Last month ₹…").
- **Typical daily spend** = median of the daily series, likewise for the current period **and the
  previous month**.
- **Not in the V1 Analytics screen (Future):** a standalone period-over-period delta line, a
  "Top accounts" breakdown, a run-rate projection, and auto-generated insight cards (F10). The
  period comparison in V1 is carried entirely by the "Last month" values on the two daily tiles.

---

## 10. Notifications behavior

- Post one notification per new `pending` Suggestion; when 2+ are pending, collapse into a group
  ("N transactions to review").
- Actions (F2): **known account** → `Save` (write from the rule + parsed amount/date,
  mark `confirmed`), `Add` (open Confirmation), `Discard` (mark `dismissed`); **new account** →
  `Add`, `Discard`. Body tap → Confirmation sheet.
- Stale tap: Suggestion already `confirmed` → open that transaction's Details;
  `dismissed` / underlying transaction deleted → open Home.
- Notification permission off → do not post; no error. Review queue + Home badge cover it (P-7).
- Notifications and pending Suggestions survive reboot / process death (restored from storage).

---

## 11. Permissions & platform

- **Android only** (D3). Permissions used: `READ_SMS` / `RECEIVE_SMS`, `POST_NOTIFICATIONS`.
- Per-permission states: *not requested* / *granted* / *denied* / *denied-permanently* → the
  Enable action routes to the system app-settings screen.
- No permission is mandatory. Manual mode (F4, F5, F6, F9, F10) is fully functional without any
  permission.

---

## 12. Persistence & data management

- **Local, on-device store only** in V1 (concrete choice deferred to the technical spec). No
  cloud, no account, no login (D10).
- **Export** (Settings › Data): a file offered through the OS share sheet containing all
  transactions. *(Open questions: CSV vs JSON vs both; whether custom categories + account rules
  are included; whether import / restore is in V1 for device migration.)*
- **Clear all data:** wipes transactions, suggestions, account rules, and custom categories;
  resets default categories; returns the user to onboarding. Irreversible.

---

## 13. Behavioral acceptance criteria (IMP-0xx)

`Status` starts **Pending**; updated during implementation. Visual acceptance is `UI-0xx` in
`SPEC-UI-UX.md` §7.

### Detection · Notification · Queue
| ID | Criterion | Status |
|---|---|---|
| IMP-001 | A qualifying SMS creates exactly one pending Suggestion and writes nothing to the ledger. | Pending |
| IMP-002 | A non-qualifying SMS (OTP, promo, balance-only, request-money, non-matching sender) creates no Suggestion. | Pending |
| IMP-003 | A single-transaction notification shows amount + direction + account. For a **known account** it offers **`Save`** (writes immediately from the rule: note + category + method), **`Add`** (opens Confirmation pre-filled) and **`Discard`**; for a **new account** it offers only **`Add`** and **`Discard`**. A body tap opens Confirmation. No confidence indicator anywhere. | Pending |
| IMP-004 | With 2+ pending Suggestions, notifications are delivered as one group that opens the Review queue (no per-item Add / Discard on the group). | Pending |
| IMP-005 | Adding a Suggestion (via Confirmation or the notification's `Save`) writes the transaction, removes it from the queue, and — when the transaction has an account — upserts its `AccountRule` with the note, category and payment method used. | Pending |
| IMP-006 | Cancelling the Confirmation sheet leaves the Suggestion pending. | Pending |
| IMP-007 | Dismissing a Suggestion (queue or notification) removes it permanently and adds nothing. | Pending |
| IMP-008 | Amount `₹0` or `> ₹10,00,000` requires an extra confirm before it can be added. | Pending |
| IMP-009 | Suggestions and their notifications survive an app kill / device reboot. | Pending |

### Transactions · Categories
| ID | Criterion | Status |
|---|---|---|
| IMP-010 | A manual transaction requires a non-zero amount and a direction; all other fields have working defaults. | Pending |
| IMP-011 | Choosing Income omits the category (no category is stored / required). | Pending |
| IMP-012 | The transaction record always includes a `type` field, even though only Expense/Income are selectable. | Pending |
| IMP-013 | Editing a transaction that has an account upserts its `AccountRule` (note + category + payment method); last write wins; a cleared note clears `lastNote`. | Pending |
| IMP-014 | A repeated detection from a known account pre-fills the learned note + category, and its notification offers the one-tap `Save`. | Pending |
| IMP-015 | Search matches on note, description, and account; filters apply category, type, payment method, and date range together. | Pending |
| IMP-016 | Deleting a transaction is reversible via Undo for at least 5 seconds. | Pending |
| IMP-017 | The default category set is exactly the nine from `SPEC/idea.md`; "Other" cannot be deleted. | Pending |
| IMP-018 | Deleting a custom category reassigns its transactions to Uncategorized. | Pending |
| IMP-019 | Duplicate category names are rejected. | Pending |
| IMP-020 | Uncategorized transactions are included in spending totals. | Pending |

### Analytics
| ID | Criterion | Status |
|---|---|---|
| IMP-030 | Analytics defaults to the current calendar month and can step to other months and to a week view. | Pending |
| IMP-031 | Spent counts only `expense`-type transactions; Income only `income`-type; both scoped to the period. | Pending |
| IMP-032 | The "Mean" and "Median" daily-spend tiles each show the current value and the previous-month value; the "Last month" value is omitted when there is no prior month. | Pending |
| IMP-033 | The "Where it went" breakdown includes Uncategorized as its own (hatched) entry and is the only place category colours are used. | Pending |
| IMP-034 | Tapping a category in "Where it went" opens Transactions filtered to that category + period; tapping a "Biggest expenses" row opens Details. | Pending |
| IMP-035 | For the current (incomplete) month, average daily spend uses days elapsed; typical daily spend is the median of the daily series. | Pending |
| IMP-036 | The "Day by day" chart draws a dashed mean line at the average daily spend, labelled. | Pending |
| IMP-037 | The "This month" card shows Balance = Income − Spent (negative with a leading `−`) inside a continuous circular arc whose fill = Balance ÷ Income (share of income remaining; empty arc when Spent ≥ Income). | Pending |
| IMP-038 | The V1 Analytics screen has no "Top accounts", no run-rate, and no auto-insight cards (F10 deferred — §14). | Pending |

### Permissions · Platform · Data
| ID | Criterion | Status |
|---|---|---|
| IMP-040 | With SMS permission denied, manual entry and all non-detection features work, and a persistent banner explains detection is off with a link to enable it. | Pending |
| IMP-041 | With notification permission denied, detection still fills the Review queue and the Home badge. | Pending |
| IMP-042 | A permanently-denied permission's Enable action opens the system settings screen. | Pending |
| IMP-043 | Export produces a shareable file containing all transactions. | Pending |
| IMP-044 | Clear all data removes transactions, suggestions, account rules, and custom categories, and returns to onboarding. | Pending |
| IMP-045 | No transaction or SMS data is transmitted off the device. | Pending |

### Splits · Messaging · Widgets (V2 — CR-17/18/19)
| ID | Criterion | Status |
|---|---|---|
| IMP-070 | A split obeys `amount = your share + Σ shares`; every share > 0, your share ≥ 0; a violating write is rejected. | Pending |
| IMP-071 | Equal split divides in whole paise; leftover paise go to **you**. | Pending |
| IMP-072 | Percent input converts to paise by largest-remainder so the shares sum to the total exactly. | Pending |
| IMP-073 | Effective spending = debit amount − Σ non-waived share amounts, in **every** aggregate (Home, Analytics tiles, arc, category breakdown, daily series, largest expenses). With no splits, results are identical to V1. | Pending |
| IMP-074 | Effective income = credit amount − Σ settlements recorded against that credit; settlement credits never count as income; a debit that settles a request does **not** change spending. | Pending |
| IMP-075 | A settlement is capped by the share's/request's remaining amount and by the transaction's unallocated amount; leftover stays an ordinary transaction (no extra flow). | Pending |
| IMP-076 | Share status (pending / partial / settled / waived) and split state (open / settled) are **derived**, never stored. | Pending |
| IMP-077 | A person is identified by normalised mobile number; duplicates merge; contacts access is optional and manual entry always works. | Pending |
| IMP-078 | The request SMS encodes to GSM-7 text ≤ 160 chars carrying a `{cf1\|ref\|paise\|note}` token, and is readable without CoinFlow. | Pending |
| IMP-079 | Only a strict-match message from a numeric sender is a request; alphanumeric (bank) senders and malformed tokens are ignored; a request never creates a bank-transaction suggestion and is never parsed from the Sent box. | Pending |
| IMP-080 | Receipt is idempotent per (sender number, ref); a repeat with a new amount updates an unsettled request; amount `0` withdraws it; per-sender rate limit applies. | Pending |
| IMP-081 | Sending reports per-recipient results; SEND_SMS denied ⇒ the message is opened pre-filled in the SMS app; a failure never loses the saved split. | Pending |
| IMP-082 | A received request is stored **Unattended** at arrival; Accept / Reject work headlessly from the notification; Reject is silent (nothing is sent back); swiping the notification away keeps it Unattended. | Pending |
| IMP-083 | Merge writes all its settlements in one DB transaction (all or nothing) and is undoable. | Pending |
| IMP-084 | Deleting a transaction hides its split and settlements (soft-delete/Undo); hard purge cascades and derived state recomputes. | Pending |
| IMP-085 | The suggested settlement is a suggestion only (exact-remaining-amount, then name); nothing is ever settled or accepted without a tap. | Pending |
| IMP-086 | The V2 migration is additive; an existing V1 database opens, migrates and reads unchanged. | Pending |
| IMP-087 | Clear all data and Export include the V2 tables. | Pending |
| IMP-088 | Only `ref`, amount, a ≤ 24-char note and the sender number are stored from a request; the raw SMS body is never stored (P-9). | Pending |
| IMP-089 | Editing a split transaction's amount keeps others' shares and recomputes yours; blocked if yours would be < 0. | Pending |
| IMP-090 | The widget snapshot (schema v1) is republished, debounced, after every change that alters it, and after each background sweep. | Pending |
| IMP-091 | Widgets render from the snapshot only — they never open SQLite or start the JS engine. | Pending |
| IMP-092 | Widget taps resolve to the `coinflow://add`, `…/review[?open=id]` and `…/` links, including cold start. | Pending |
| IMP-093 | "Hide amounts" masks every ₹ figure in the snapshot-rendered widgets and never masks labels. | Pending |
| IMP-094 | A snapshot for a past month renders `—` figures, never stale numbers under the new month. | Pending |
| IMP-095 | Three `AppWidgetProvider`s are registered via the config plugin with picker previews and descriptions. | Pending |
| IMP-096 | Widget Balance = Income − Spent (effective) for the current calendar month and equals the Analytics month card. | Pending |
| IMP-097 | Widgets and splits add no permission beyond IMP-098's. | Pending |
| IMP-098 | `SEND_SMS` and `READ_CONTACTS` are optional, requested just-in-time with a rationale; the app is fully usable without either. | Pending |

---

## 14. Future scope (documented, not built in V1)

- **Transaction types:** Transfer, Refund, Reimbursement — with exclusion from spending totals and
  refund-offsets-expense logic (model already carries `type` — P-8).
- **V1.5 — Split expenses & settlements → now V2 (§38–§45, CR-17/18):** mark an expense as shared; compute
  your share; track who owes you; associate incoming payments as settlements; manual split. Only the
  **heuristic split detection** (`SPEC/idea.md` V1.5 §4) remains future — scheduled as **v2.1**.
- **User-defined accounts:** replace the payment-method enum with real accounts / cards;
  account-to-account transfers; per-account views.
- **Auto-categorization beyond exact match (F8):** bulk "apply to all from this account", fuzzy /
  partial account matching, a built-in starter keyword map.
- **Duplicate detection:** heuristic pairing of bank + UPI-app SMS with a merge suggestion.
- **Historical SMS import:** opt-in backfill of past transactions.
- **Budgets & goals; recurring-transaction detection; richer insights.**
- **Analytics — pulled from V1, revive later:** a "Top accounts" breakdown (by summed spend +
  payment count, from the `account` field), a month-end **run-rate projection**, and the
  auto-generated **"Worth noting" insight cards** (F10).
- **iOS app:** no SMS detection — manual entry + notifications only; needs its own onboarding and
  a graceful-degradation design.
- **Cloud sync / backup / account & login; multi-currency; sender-level muting of misdetections;
  data import / restore.**

---

## 15. Open questions

1. **Transfers with no type available (P-8).** *Resolved (D15): no "exclude from totals" toggle in
   V1 — deferred to a later version. V1 accepts the inflated spending total; the model keeps
   `type` for real Transfer / Refund types later.*
2. *(Resolved: no confidence scoring. The notification vets every detection through
   **Discard / Add**; for a **known account** it also offers one-tap **`Save`** that
   writes from the `AccountRule` without opening the sheet. A **new account** gets **Add / Discard**
   only — the first transaction for an account must pass through Confirmation so it gets a note.
   The Review Queue mirrors this.)*
3. **Account rules screen (F8, Settings › Account rules).** *Resolved (D16): ships in V1 with
   read + edit + delete; lowest build priority.*
4. **Export.** *Resolved (D17): JSON full backup (transactions + custom categories + account
   rules) + CSV (transactions only). No import / restore in V1.*
5. **Week view (D11).** *Resolved (D14): Month **and** Week both ship in V1.*
6. **"Exclude from totals" toggle.** *Resolved (D15) — see Q1. (Also resolved earlier: Analytics
   run-rate / Top accounts / insight cards are deferred — §14; current-month average daily spend
   uses days elapsed.)*
7. **Duplicate handling (D8):** manual-only stands for V1 (D8); revisit only if Phase 3 parser
   work surfaces a reason. Low priority.
8. **Technical spec (`SPEC/PLAN.md` §8).** *Resolved — §16–§37 are written and **frozen (v1,
   2026-09-01)**. `SPEC/IMPLEMENTATION-PLAN.md` Phases 0–5 are done; decisions D18–D35 cover the
   stack, architecture, data, business logic, navigation, notifications, error handling, security
   and testing/release. See §36 for the final-review pass.*

---

# Part II — Technical specification

> Written phase by phase per `SPEC/IMPLEMENTATION-PLAN.md`. **Phase 1 (§16–§18) is complete.**
> §19+ are placeholders until their phase runs. Nothing here may contradict §1–§15,
> `SPEC-UI-UX.md`, or `SPEC/idea.md` — a conflict is a change-request (`SPEC/PLAN.md` §10).

## 16. Technology stack

> **Plain-English before the list starts:** a **package** (also called a **dependency** or
> **library**) is a chunk of code someone else already wrote and published, that this project pulls
> in and reuses instead of writing from scratch — e.g. instead of writing its own database engine,
> CoinFlow depends on the `expo-sqlite` package. Every package has a **version number** (like
> `~57.0.2`) so the project can pin exactly which release it was built and tested against — the `~`
> means "this version, or a slightly newer patch release, but not a bigger jump." A
> **devDependency** is a package only needed *while building/testing* the app (like the testing
> tools in §16.6) — it never ships inside the app users actually install. A **peer dependency** is a
> package that a library expects to already be installed alongside it (rather than bundling its own
> copy), because both need to agree on exactly the same underlying version to work together
> correctly. **Tree-shakeable** describes a library built so that if the app only uses a small part
> of it, only that small part ends up in the final app — the unused rest gets automatically cut
> ("shaken off the tree") rather than bloating the download. A **config plugin** is a small script
> that a package provides to automatically edit the generated native Android/iOS project files
> (things like `AndroidManifest.xml`) during the build, so a developer doesn't have to hand-edit
> native project files themselves. **"New architecture"** refers to React Native's current
> generation of its underlying bridge between JavaScript and native code — mentioned here only to
> note that this app targets it exclusively, with no fallback to the older bridge.
> **TypeScript "strict" mode** turns on the compiler's strictest set of type-checks (for example,
> refusing to compile code that might accidentally use a value that could be `null`/`undefined`
> without checking first) — it catches more mistakes at build time, before the app ever runs.

Runtime is fixed by the repo and **not reopened here**: `expo ~57.0.18` · `react-native 0.86.3` ·
`react` / `react-dom 19.2.3` · `expo-router ~57.0.17` · `typescript ~6.0.3` · TS `strict` ·
`experiments.reactCompiler` + `typedRoutes` on. Every added library below was checked against the
**Expo SDK 57** bundled-module set and the v57 docs (per `AGENTS.md`); versions are re-verified
with `npx expo install` at the start of feature work.

### 16.1 Already in the repo (kept, no CoinFlow-specific change in Phase 1)

| Package | Version | Used for |
|---|---|---|
| `expo` | `~57.0.18` | framework |
| `react-native` | `0.86.3` | runtime (new architecture only) |
| `react`, `react-dom` | `19.2.3` | — |
| `expo-router` | `~57.0.17` | routing (app entry `expo-router/entry`) |
| `react-native-reanimated` | `4.5.1` | motion (§3.5) — sheet, snackbar, list rows |
| `react-native-worklets` | `0.10.1` | reanimated 4 peer; `scheduleOnRN` |
| `react-native-gesture-handler` | `~2.32.0` | sheet drag, swipe-to-delete; `@gorhom` peer |
| `react-native-safe-area-context` | `~5.7.0` | insets (§3.3) |
| `react-native-screens` | `~4.26.0` | native stack |
| `expo-font` | `~57.0.2` | bundled Manrope + Geist (§3.2) |
| `expo-splash-screen` | `~57.0.8` | `AnimatedSplashOverlay` (unchanged) |
| `expo-constants`, `expo-linking`, `expo-status-bar`, `expo-system-ui` | `~57.x` | chrome, deep-link URL parsing |
| `react-native-web` | `~0.21.0` | web static export only — **carries no CoinFlow feature** (D3) |

`@expo/ui`, `expo-glass-effect`, `expo-symbols`, `expo-image`, `expo-web-browser`,
`expo-device` are present from the template; keep only what a screen actually uses (audited in
Phase 4). `expo-symbols` (SF Symbols) is iOS-only and superseded by Lucide (§3.4) — a candidate
for removal.

### 16.2 Added — data & state

| Package | Version | Rationale | Rejected |
|---|---|---|---|
| `expo-sqlite` | `~57.0.2` | on-device store (D19); exposes a **sync** API usable from the headless task and an async/reactive API for the UI | AsyncStorage (not relational), `react-native-mmkv` (adds a second store for no gain — a SQLite KV table covers prefs) |
| `drizzle-orm` | `0.45.2` | typed schema, generated migrations, `useLiveQuery` reactive reads over `expo-sqlite`; raw SQL still available for analytics (D19) | hand-written SQL (boilerplate, manual migrations); WatermelonDB (heavy sync engine, unused); Prisma (no RN target) |
| `drizzle-kit` | `0.31.10` | **devDependency** — migration generation from the schema | — |
| `zustand` | `5.0.15` | ephemeral UI state only — sheet drafts, keypad buffer, filter draft, onboarding step, the sheet registry | Redux / Redux Toolkit (ceremony), Jotai (atom sprawl for this size), React context (re-render cost on the keypad) |

**Persisted preferences** (`onboardingDone`, `bannerDismissed`, category-order override,
`crashReportingEnabled`) live in a SQLite `app_setting` key/value table (a **key/value table** is
the simplest possible table shape — just two columns, a unique "key" name like
`'onboardingDone'` and its "value" — used here instead of one dedicated column per setting because
settings get added over time and this shape needs no migration to add a new one), not a separate
storage engine — the headless task can read them synchronously through `expo-sqlite`. Finalised in
§22.

### 16.3 Added — UI infrastructure

| Package | Version | Rationale | Rejected |
|---|---|---|---|
| `@gorhom/bottom-sheet` | `5.2.14` | every sheet (§6.4–§6.12); only this can do the docked keypad + collapse-on-scroll + swipe-to-dismiss-with-discard-confirm + the keypad↔OS-keyboard swap (§3.5) | native modal / `expo-router` modal routes (can't coordinate the keypad/keyboard transition); `react-native-modalize` (less maintained on new arch) |
| `@shopify/flash-list` | `2.0.2` | the Transactions ledger — 2,000+ rows (§6.7); v2 is new-arch native | `FlatList` (jank at scale), `@legendapp/list` (newer, less proven) |
| `react-native-svg` | `15.15.4` | the bespoke greyscale arc gauge, donut, day-by-day line + dashed mean line, outlier clipping (§6.10) — Expo-pinned version | — |
| `d3-shape` | `3.2.0` | arc / line / area path generators for the charts | — |
| `d3-scale` | `4.0.2` | linear / band / time scales for the charts | full `d3` (drags in DOM modules); Victory / `react-native-skia` (too heavy for four static charts) |
| `@types/d3-shape`, `@types/d3-scale` | `3.2.0`, `4.0.9` | **devDependencies** | — |

Lucide (`lucide-react-native`, §3.4) is added in **Phase 4** with the `theme.ts` rewrite (it is a
design-system concern, not foundations); noted here so §16 stays the single dependency list.

### 16.4 Added — platform & detection

| Package | Version | Rationale |
|---|---|---|
| `coinflow-sms` (local Expo module) | in-repo, `modules/coinflow-sms/` | the Kotlin `BroadcastReceiver` + config plugin (D18 / D23); Android-only, no npm publish. Surface detailed in §17.6 |
| `expo-notifications` | `~57.0.15` | posting the transaction notification, notification **categories** (the Save / Add / Discard action buttons), and the **background response handler** (`TaskManager`) that writes from the rule while the app is killed (D24) |
| `expo-task-manager` | `~57.0.14` | `defineTask` for `SMS_INGEST_TASK` and `NOTIFICATION_RESPONSE_TASK`; the headless-JS host |
| `expo-dev-client` | `~57.0.16` | **devDependency** — `READ_SMS` / `RECEIVE_SMS` + a custom native module ⇒ **Expo Go cannot run this app**; `npm run android` needs a `development` build or `expo run:android` |
| `expo-build-properties` | `~57.0.15` | config-plugin knobs — `android:allowBackup=false` (D21), min/target SDK, R8/ProGuard for release (finalised in §33 / §35) |

**Not used:** `expo-background-task` / `expo-background-fetch` — these are built on Android's
**WorkManager**, the OS's own system for scheduling background jobs to run "sometime later,
opportunistically" (it deliberately batches and delays work to save battery) — WorkManager
scheduling has a **15-minute minimum interval** and **does not execute when the app is killed**
(v57 docs), so it cannot back the SMS core loop, which needs to react within seconds, not minutes,
and must work even when the app isn't running at all. The manifest-registered native receiver
(§17.1) is the wake trigger instead. (WorkManager does get used elsewhere, as a deliberately slow
last-resort safety net — see §17.9.)

### 16.5 Added — utilities & observability

| Package | Version | Rationale | Rejected |
|---|---|---|---|
| `date-fns` | `4.4.0` | period math, ISO-week boundaries (D14), relative-vs-absolute dates (V-2), local calendar-day helpers — tree-shakeable | Luxon (heavier), `Temporal` polyfill (premature), moment (legacy) |
| `expo-crypto` | `~57.0.2` | `randomUUID()` for entity ids; the SMS dedupe-key hash (§17.4) | `uuid` + `react-native-get-random-values` (extra shim) |
| `@sentry/react-native` | `~7.11.0` + its Expo config plugin (`@sentry/react-native/expo`) — **was `~8.24.0` at freeze; corrected at install time to the version `npx expo install` pins for SDK 57 (CR-2, §37)** | crash reporting, scrubbed per D21 — stack traces only. **Confirmed in Phase 5 (D34 / §33.4): opt-in, default OFF — `Sentry.init()` runs only when `crashReportingEnabled` is true.** | GlitchTip (self-host burden), Bugsnag, minimal local crash log — all considered in Phase 5; no crash reporting at all (D21 chose to add it) |

### 16.6 Added — testing & tooling (devDependencies)

| Package | Version | Rationale |
|---|---|---|
| `jest-expo` | `57.0.5` | Jest preset for SDK 57 — the parser corpus, normalization table, analytics math, formatter, period math, undo (`SPEC/PLAN.md` §8) |
| `@testing-library/react-native` | `14.0.1` | the V-3 state tests per screen (Phase 5 / §34) |
| Maestro | external CLI (not npm) | one E2E flow — J2 core loop (§34); lighter than Detox |
| `eslint-config-expo` (via `expo lint`) + `prettier` | — | keep the repo's organize-imports-on-save (`.vscode/settings.json`) |

### 16.7 Dependency risks to re-verify at install time

- `@gorhom/bottom-sheet@5` against `react-native-reanimated@4.5.1` + `react-native-worklets` on
  the new architecture — v5 targets Reanimated 3; confirm no worklet-API breakage, else pin the
  last known-good v5 patch.
- `@shopify/flash-list@2.0.2` against React 19.2 — v2 is new-arch native; smoke-test recycling on
  a 2,000-row fixture.
- `drizzle-orm` live queries over `expo-sqlite` change notifications on SDK 57 (the
  `useLiveQuery` hook depends on `expo-sqlite`'s `addDatabaseChangeListener`).
- FTS5 availability in the `expo-sqlite` build (search, §6.7) — fallback is a normalized column +
  `LIKE`; **decided in Phase 2 (§20)**.

---

## 17. System architecture

> **Reading this diagram.** A "layer" here just means "a group of files that all do a similar kind
> of job, and are only allowed to talk to the layers directly next to them" — it's a way of keeping
> a large codebase organized so that, say, the code that calculates analytics never has to know
> anything about how the SMS receiver works. The arrows show which layer calls into which other
> layer. The two paths at the bottom (**sync API** for the headless tasks vs. **async + live
> query** for the UI) are two different ways of talking to the same underlying SQLite database:
> "sync" means "run this and wait, right here, before doing anything else" (the simplest model,
> fine for a short-lived background task), while "async" means "start this, and come back to it
> later without freezing everything else in the meantime" — essential for a screen that has to stay
> responsive to taps while a slower query is still running. A **"live query"** is a database read
> that automatically re-runs and updates whatever it's feeding on-screen whenever the underlying
> data changes — so a screen doesn't have to manually ask "has anything changed yet?" (more in
> §22.1).

### 17.0 Layer overview

```
                         ┌─────────────────────────────────────────────┐
   Android OS  ──SMS──▶   │  coinflow-sms  (Kotlin, manifest receiver)  │   runs even when
                         │  onReceive: sender + body + ts → headless    │   the app is KILLED
                         └───────────────────────┬─────────────────────┘
                                                 │ starts
                                                 ▼
   ┌──────────────────────────────────────────────────────────────────────────────┐
   │  Headless-JS task layer  (expo-task-manager, defined at module scope)         │
   │    SMS_INGEST_TASK            parse → gate → dedupe → Suggestion → notify     │
   │    NOTIFICATION_RESPONSE_TASK Save / Add / Discard while app killed (D24)     │
   └───────────────┬───────────────────────────────────────────┬──────────────────┘
                   │ uses                                      │ uses
                   ▼                                           ▼
   ┌───────────────────────────────┐          ┌──────────────────────────────────┐
   │  Domain layer  (pure TS,      │          │  Services                        │
   │  no react-native imports)     │          │   notifications.ts  (channels,   │
   │   parser/                     │◀────────▶│    categories, post, route)      │
   │   normalize · categorize      │          │   sms.ts  (native-module wrapper)│
   │   analytics/ · format/        │          │   sentry.ts                      │
   │   period · running-balance    │          └──────────────────────────────────┘
   │   dedupe                      │
   └───────────────┬───────────────┘
                   │ used by both the tasks and the UI
                   ▼
   ┌──────────────────────────────────────────────────────────────────────────────┐
   │  Data layer   Drizzle schema · one shared expo-sqlite handle ·               │
   │               repository modules per entity · bundled migrations             │
   └───────────────┬───────────────────────────────────────────┬──────────────────┘
        sync API   │ (headless tasks)         async + live query│ (UI)
                   ▼                                           ▼
   ┌──────────────────────────────┐          ┌──────────────────────────────────┐
   │        SQLite (on device)    │          │  UI layer  expo-router routes    │
   └──────────────────────────────┘          │   → repository live queries      │
                                             │   → Zustand (sheet/keypad/filter │
                                             │      drafts) → SheetRegistry     │
                                             └──────────────────────────────────┘
```

**Rules.** (1) The domain layer imports nothing from `react-native`, `expo-*`, or `features/` —
it is the unit-test surface. (2) Every write path reachable from a headless task
(`insertTransaction`, `upsertAccountRule`, `insertSuggestion`, `setSuggestionStatus`) is a plain
function in the data layer, called identically from the UI — no logic forks between "acted on
while killed" and "acted on in-app". (3) The native module does **no** parsing, DB access, or
notification work in the default design (§17.5 is the contingency).

### 17.1 The native wake trigger

`coinflow-sms` registers a `<receiver>` in `AndroidManifest.xml` (injected by its config plugin)
for `android.provider.Telephony.SMS_RECEIVED`, `android:exported="true"`,
`android:permission="android.permission.BROADCAST_SMS"`. Android delivers this broadcast to a
manifest-declared receiver **even when the app process is not running**, which is why the core
loop does not depend on `expo-background-task` (§16.4).

`SmsReceiver.onReceive` has a short window (~10 s) and does only: pull the **PDUs** (Protocol Data
Units — the raw, low-level chunks the phone's SMS radio actually delivers; a single long text
message is often split across several of these behind the scenes), **coalesce** (stitch back
together, in the right order) a multipart message into one body, read `sender` / `body` /
`timestampMs`, then start a bounded **headless JS task** (`HeadlessJsTaskService` / the
`expo-task-manager` task host) with that payload as data. It never touches SQLite or
`expo-notifications`. The body string is handed to JS in memory and is **never written to disk by
the native side** (P-9).

### 17.2 The headless-JS task layer

Both tasks are registered with `TaskManager.defineTask(...)` at **module scope** ("module scope"
means this code runs immediately as soon as the file is loaded/imported — not inside a function
that only runs when something calls it, and not inside a component — so the registration happens
unconditionally, every single time this JavaScript file is loaded, whether that's because a person
opened the app or because Android silently woke it up just to handle one SMS) in
`src/services/tasks/index.ts`, which is imported at the very top of the app entry (before
`expo-router` mounts) so the definitions exist whether the JS context was started by the UI or by
a background trigger (v57 requirement).

- **`SMS_INGEST_TASK`** — input `{ sender, body, receivedAt }`. Steps: §17.3.
- **`NOTIFICATION_RESPONSE_TASK`** — registered as the `expo-notifications` background response
  handler. Fires for the `Save` / `Add` / `Discard` action buttons and body taps that arrive
  while the app is killed. Steps: §17.4 walkthrough (b).

Time budget: aim < 5 s wall time per run (cold-start JS parse + `expo-sqlite` open is the bulk).
No network, no image work, no analytics recompute in a task. If a task throws, it is caught at
the top level, logged **without** the SMS body / amount / account / any PII, and returns cleanly
— **the receiver and the task must never crash the app** (§32 will formalise the matrix).

### 17.3 `SMS_INGEST_TASK` steps

1. **Sender gate.** Match `sender` against the curated bank / UPI sender seed
   (`src/constants/sms-senders.ts`, finalised in §20/§23). No match → return, nothing created.
2. **Parse.** The domain parser returns a `ParseResult` (fields + which parsed). No confidence
   score (§7).
3. **Transaction gate.** Apply the explicit ignore rules — OTP, promotional, balance-only,
   collect / request-money, foreign-currency (§7). Fail → return.
4. **Idempotency / retry guard.** ("Idempotent" — **Plain-English:** doing something twice has the
   exact same effect as doing it once; here, that means re-running this same step on the exact same
   SMS a second time must not create a second, duplicate Suggestion.) Compute
   `dedupeKey = sha256(sender + '|' + amountMinor + '|' + floor(occurredAt / 60000) + '|' +
   direction)` — `sha256` is a standard **hash function**: it takes an input (here, those four
   pieces of the message glued together) and deterministically produces a short, fixed-length
   "fingerprint" string, such that feeding it the exact same input again always produces the exact
   same fingerprint. That fingerprint is used as a lookup key rather than storing the full text. If
   a `Suggestion` **or** `Transaction` already carries that key, return. This guards against the OS
   re-delivering the broadcast or the task being retried after a mid-run kill — it is **not**
   cross-message de-duplication: a bank SMS and a UPI-app SMS for the same payment have different
   senders / bodies and intentionally produce two Suggestions (D8).
5. **Write the Suggestion.** Insert `Suggestion(status = pending, smsRef = { sender, receivedAt },
   dedupeKey, parsed fields)`. Discard `body`. One **DB transaction** — a group of one or more
   database writes that the database guarantees will either *all* succeed together or, if
   anything goes wrong partway through, *all* be undone together, so the database is never left
   half-updated.
6. **Rule match.** Look up `AccountRule` by `normalizedKey` of the parsed account (may be absent).
7. **Notify.** Post via `expo-notifications`: the **known-account** category (`Save` · `Add` ·
   `Discard`) when a rule with a category exists, else the **new-account** category (`Add` ·
   `Discard`). If ≥ 2 Suggestions are now `pending`, post / update the **group summary**
   (`N transactions to review` → Review Queue) instead of individual notifications (§10).
8. **Self-heal.** Before returning, if any older `pending` Suggestion has no live notification
   (a previous run inserted the row but was killed before step 7), re-post for it. The durable
   Review Queue (F11) is the ultimate fallback if notifications are off or this never runs.

### 17.4 Data-flow walkthroughs

**(a) An SMS arrives while the app is killed.**
OS broadcasts `SMS_RECEIVED` → `SmsReceiver.onReceive` (process spun up for the receiver) →
starts the headless task with `{ sender, body, receivedAt }` → JS context boots (no UI) →
`SMS_INGEST_TASK` runs §17.3 → Suggestion is durably in SQLite and a notification (or group
summary) is posted → JS context torn down. If the user never taps the notification, the
Suggestion is waiting in the Review Queue at next app open (P-7).
*Partial-run recovery:* the Suggestion write (step 5) is one transaction; if the task dies before
step 7, step 8 on the next SMS — or the Review Queue on next open — surfaces it. If it dies
before step 5, that physical SMS is lost for detection (same category as "app not installed yet";
acceptable — nothing was ever in the queue to lose).

**(b) The user taps `Save` on the notification while the app is killed.**
`expo-notifications` routes the action to `NOTIFICATION_RESPONSE_TASK` → headless JS boots, the
app stays closed → load the `Suggestion` by id from the notification payload → **re-match**
`AccountRule` by `normalizedKey` (the rule may have changed since the notification was posted) →
in **one DB transaction**: insert `Transaction` (amount + `occurredAt` from the Suggestion; `note`
+ `categoryId` + `paymentMethod` from the rule; `source = sms`, `smsRef = { sender, receivedAt }`,
`dedupeKey` copied), set `Suggestion.status = confirmed` + `confirmedTransactionId`, bump
`AccountRule.hitCount` + `updatedAt` → cancel this notification; if others remain `pending`,
refresh the group summary count.
*Edges:* rule deleted between post and tap → do **not** write blind; deep-link into the
Confirmation sheet (opens the app) pre-filled from the Suggestion. Suggestion already `confirmed`
(double-tap / stale) → **no-op** (Plain-English: do nothing — deliberately take no action, because
acting again would be wrong or redundant), open that transaction's Details. Suggestion
`dismissed` / deleted → open Home. (§10 / §31 formalise stale-tap routing.)

**(c) The user opens the app with 5 pending.**
Root layout mounts → **migrations run to completion before the first query** (§20) → Home's live
queries resolve: running balance (Σ income − Σ expense over all `Transaction`), the month
Income / Spending tiles + MoM deltas, `count(Suggestion where status = pending)` → action strip
"5 to review", `count(uncategorized expense Transaction)` → "N uncategorized" →
`getLastNotificationResponseAsync()` is checked: if the cold start came from a notification tap,
route (single → Confirmation sheet for that Suggestion id; group → Review Queue) → the Review
Queue screen runs a live query over `pending` Suggestions and renders each row new-vs-known via
the same `AccountRule` lookup the task uses. Acting on a row calls the same domain + repository
functions as the headless path.

**(d) Manual add.**
Centre **Add** → `SheetRegistry.open('add')` mounts the Add sheet (`@gorhom`); a Zustand
`addSheetDraft` store holds the buffer, the numeric keypad writes `draft.amountMinor` → the
account field queries `AccountRule` by prefix for the autocomplete; picking a row pre-fills
`note` / `categoryId` / `paymentMethod` into the draft → **Add**: validate (`amountMinor > 0`,
`direction` set), `repository.insertTransaction(...)`, and if `account` is non-empty
`repository.upsertAccountRule(...)` → Drizzle live queries re-emit → Home / Transactions update →
sheet closes → "Added …" toast with **View**.

### 17.5 Background execution model (summary)

| Concern | Decision |
|---|---|
| What runs headless | sender gate · parse · transaction gate · dedupe · **one** Suggestion insert · **one** AccountRule read · **one** notification post (or group update). Nothing else. |
| Time budget | target < 5 s; no network / images / analytics. |
| Killed mid-run | writes are single transactions; `dedupeKey` makes a full retry safe; step 8 + the Review Queue recover a partial run. |
| Cold vs warm | cold = fresh JS bundle parse + DB open; warm (app backgrounded) = runs in the existing context. Same task code either way. |
| Idempotency key | `sha256(sender | amountMinor | floor(occurredAt/60000) | direction)` — retry/redelivery guard, **not** D8 cross-message de-dup. |
| Migration pending when a task fires | resolved in Phase 2 (§20): run it, or defer the write and let the next app open reconcile. |

### 17.6 Native module + config plugin plan

**Location & shape.** `modules/coinflow-sms/` — a standard Expo **local module**:
`expo-module.config.json`, `android/` (Kotlin), `src/` (the TS interface), `index.ts`, and
`plugin/` (the config plugin). Added to `app.json` → `plugins`. **Android-only (D3):** the iOS
target is a stub whose methods throw `UnavailabilityError`; the TS API guards every call with
`Platform.OS === 'android'`. Excluded from the web bundle automatically (native Android code + a
platform-guarded JS API); a `.web.ts` stub throws.

**Kotlin surface (kept minimal — D24).**
- `CoinflowSmsModule` — `isSupported(): boolean`; `getPermissionsAsync()` /
  `requestPermissionsAsync()` for `READ_SMS` + `RECEIVE_SMS` (the exact request mechanism —
  native vs a JS `PermissionsAndroid` call — is settled in Phase 4/5; Phase 1 only reserves the
  method names). No custom events are needed for the killed path.
- `SmsReceiver : BroadcastReceiver` — manifest-registered (via the plugin) for
  `SMS_RECEIVED`; `onReceive` coalesces multipart PDUs and starts
  `CoinflowSmsHeadlessTaskService` (extends `HeadlessJsTaskService`) with an
  `HeadlessJsTaskConfig` (timeout ~30 s, `allowedInForeground = true`) carrying
  `{ sender, body, timestampMs }`.
- `getRecentInboxMessagesAsync(sinceEpochMs: number): Promise<{ sender: string; body: string;
  timestampMs: number }[]>` **(CR-10)** — queries `content://sms/inbox`
  (`Telephony.Sms.Inbox.CONTENT_URI`, projection `address`/`date`/`body`, `date >= sinceEpochMs`,
  ordered ascending). Backs the reconciliation sweep in §17.8; same in-memory-only handling as the
  receiver (P-9) — nothing the native side reads here is ever written to disk itself.

**Config plugin injects (Android only):** `RECEIVE_SMS` + `READ_SMS` `<uses-permission>`; the
`<receiver>` and `<service>` entries; `android:allowBackup="false"` on `<application>` (D21 — or
via `expo-build-properties`; finalised in §33). Nothing on iOS.

`<receiver>` priority raised `999` → `2147483647` (`Integer.MAX_VALUE`) **(CR-10)** — see §17.8 for
why.

**Dev-client requirement.** Because of the SMS permissions and the custom native module, **Expo
Go will not run CoinFlow**. Local dev uses `expo run:android` or an EAS `development` build;
`npm run android` against Expo Go is not a supported path. Recorded again in §16.4 and §35.

### 17.7 Resolved in later phases (was: deferred)

Notification channel / category IDs + action-button config → **§31**. Migration-pending behaviour
in a task → **§20.4**. FTS5 vs `LIKE` → **§20 / D27** (FTS5 primary, `LIKE` fallback). Permission-
request mechanism → **§30.2 / §30.16**; Reduce-Motion plumbing → **§28.4**. Final crash SDK +
default + `beforeSend` scrub → **§33.4 / D34** (Sentry, opt-in / default OFF). Still **documented,
not built:** the contingency hybrid (native posts a provisional notification, JS replaces it) —
adopt only if a ~2-week field test on OEM battery-killer devices shows > ~5 % dropped events or
> ~10 s median latency (D18 / D23).

### 17.8 Missed-broadcast reconciliation (CR-10)

**Trigger found on-device (2026-09-06, Moto Edge 60 Pro, Android 16):** Android lets more than one
app register a broadcast receiver for the same event, and lets each registration declare a
**priority** number — higher-priority receivers are offered the broadcast first, in order, before
lower-priority ones. Any receiver in that chain can also call **`abortBroadcast()`**, which tells
Android "stop passing this one along — don't deliver it to anyone lower in the priority order."
Truecaller registers its own `SMS_RECEIVED` receiver at `android:priority = 2147483647`
(`Integer.MAX_VALUE`, i.e. the highest priority number the field can hold) — the same ceiling
Google Messages (the actual default SMS app) uses — and its bank/"Insights" feature calls exactly
that `abortBroadcast()` on a message it classifies as a bank SMS, before dispatch ever reaches
CoinFlow's receiver (priority `999`, confirmed lower via `dumpsys activity broadcasts history` —
an Android developer command that dumps a log of recent broadcast deliveries — on
the test device). When that happens, `SmsReceiver.onReceive` is **never called** — no crash, no
log, no notification, nothing in the §32 failure matrix catches it, because nothing native or JS
ever ran. Confirmed on-device: an identical PNB transaction SMS was correctly ingested when
Truecaller was absent, and silently dropped when present, with Android's own broadcast-dispatch
log as the only trace. This is a generic risk, not a Truecaller-specific one — any app holding
`RECEIVE_SMS` can register at the same ceiling and do the same thing.

**Fix 1 — priority parity (partial, §17.6).** `<receiver>` priority raised to `2147483647` to match
the ceiling other apps already use. This does **not** guarantee CoinFlow wins a same-priority race
— Android does not specify dispatch order among receivers tied at the same priority — so it
narrows the window but does not close it. Real recovery is fix 2.

**Fix 2 — reconciliation sweep (the actual fix).** Aborting the `SMS_RECEIVED` broadcast does not
stop the message from being written to Android's shared SMS store — confirmed on-device (both
test messages were present in `content://sms/inbox` regardless of whether CoinFlow's receiver ran).
So CoinFlow adds a second, independent detection path that never depends on that broadcast firing
at all:

- `reconcileMissedSms()` (new — `src/services/tasks/sms-reconcile.ts`) calls the native
  `getRecentInboxMessagesAsync(sinceEpochMs)` (§17.6) with a fixed **48-hour lookback** — no
  persisted "last synced" cursor. (A **"watermark"** or **"cursor"**, in this sync-tracking sense,
  would mean remembering exactly the timestamp of the last message already processed, and only
  asking for anything newer next time — it's the "smarter," more surgical alternative that this
  design deliberately avoids.) A fixed window was chosen over a watermark specifically to avoid
  cursor-drift (the remembered timestamp silently falling out of sync with reality after a missed
  update) / clock-skew (the device's clock and the true time disagreeing) edge cases; the existing
  `dedupeKey` check (§17.3 step 4) already makes re-scanning already-processed messages free of
  duplicate Suggestions, so the lookback can be generous without cost beyond the query itself.
- Every message returned is run through the **exact same `smsIngestTask`** (§17.3, unmodified) used
  by the real broadcast path — not a parallel/duplicated pipeline. This is the same "one pipeline,
  two entry points" shape as F4/F5's manual-vs-headless write paths (§17.0 rule 2): the sender
  gate, parser, transaction gate, dedupe, Suggestion write, rule match, notify, and self-heal steps
  are identical regardless of which path found the message, so there is nothing to keep in sync
  between them.
- **Trigger:** cold app launch and every `AppState → active` transition (React Native's `AppState`
  API reports whether the app is currently `active` on-screen, `background`, or `inactive`; "an
  `AppState → active` transition" means the moment the app comes back to the foreground — e.g. the
  user switches back to it from another app), wired from
  `src/app/_layout.tsx`. This is a **new** hook — no such lifecycle hook currently exists in the
  codebase for this purpose. It intentionally does **not** also wire up `reconcileNotifications()`
  (§31.8) to the same event — that is a separate, already-flagged gap (see that function's own file
  header in `src/services/notifications/reconcile.ts`) and is out of scope for this fix; the two
  are independent and must not be conflated.
- ~~**No new background scheduler.**~~ **Superseded by §17.9 / CR-11** — a periodic
  `expo-background-task` trigger was added as a second entry point, same day. §17.9 covers why this
  doesn't reopen D23.
- **Privacy (P-9) unchanged.** The native method reads into memory only, same as the receiver; the
  JS side discards `body` the same way step 5 already does. Nothing new is persisted.
- Never throws past its own boundary — same blanket try/catch-and-log-type-only convention as
  §17.2/§32; a failed sweep is silently skipped, same class of trade as `reconcileNotifications`'s
  own permission-denied early return (§31.7).

No `SPEC-UI-UX.md` change — nothing here is user-visible beyond "a Suggestion that would otherwise
have been missed now correctly appears."

### 17.9 Two reconciliation triggers, two notification behaviors (CR-11)

**User's call, same day as CR-10:** a message caught by the app-open/foreground trigger shouldn't
push a notification at all — the user is already looking at the app, so it should just land quietly
in the Review Queue. A message caught by a *periodic* background trigger should notify normally,
since the user isn't necessarily looking at anything. This needs a second, real trigger to
distinguish from, so a periodic background sweep was added alongside the existing one.

**`smsIngestTask` gains a `notify` option** (§17.3, default `true` — the real broadcast path and
the periodic sweep are both unaffected): `smsIngestTask(payload, { notify: false })` still runs
steps 1–6 exactly as before (sender gate → parse → transaction gate → dedupe → write the
Suggestion → rule match) but skips **both** step 7 (post) and step 8 (self-heal). Step 8 has to be
skipped too, not just step 7 — `reconcileNotifications()`'s entire job is "post for every pending
Suggestion with no live notification," so leaving it enabled would immediately re-post the exact
notification `notify: false` just suppressed. The Review Queue's own live query already surfaces
every pending Suggestion regardless of notification state, so nothing is hidden from the user by
skipping both — only the push is skipped, on the theory that "you're in the app" and "there's a
push notification for something you're in the app to see" are redundant.

**`reconcileMissedSms(options: { notify: boolean })`** — `notify` is now required at the call site
(no default) precisely so a future third call site can't silently pick the wrong one; passes
straight through to every `smsIngestTask` call for that sweep.

**Two call sites:**
1. `SmsReconciler` (`src/app/_layout.tsx`, unchanged trigger from §17.8) → `{ notify: false }`.
2. **New** — a periodic `expo-background-task` task, `SMS_RECONCILE_TASK` (`'coinflow.SMS_RECONCILE'`),
   defined via `TaskManager.defineTask` and registered with `BackgroundTask.registerTaskAsync` at
   module scope in `src/services/tasks/index.ts` (same file/pattern as `NOTIFICATION_RESPONSE_TASK`,
   Android-only per D3) → `{ notify: true }`. Registered with an explicit **12-hour minimum interval** (CR-15, raised from 3h by CR-16; `SMS_RECONCILE_INTERVAL_MINUTES`,
   15-minute floor, opportunistic/OS-batched — not exact) and **no network constraint** (patched out of
   `expo-background-task`, `patches/expo-background-task+57.0.16.patch`). Since CR-16 it is mostly a *watchdog* (it re-arms
   the SMS-store watcher, §17.11) with the 48h inbox sweep as a
   last-resort net, which is why 12h is enough. Still not a latency-sensitive path. (This paragraph used to say the package default was ~12h; on Android the native
   scheduler's actual default is 24h and it also required a connected network — hence CR-15.)

**Does this reopen D23?** No — D23 rejected `expo-background-task` for the *primary* while-killed
detection path specifically because its 15-minute floor and OS-batched scheduling can't deliver a
timely notification for a fresh SMS, and it doesn't run at all while the app is killed on some
OEMs. Both objections are about latency and reliability *as the only path*. Here it's an
opportunistic third-string backstop behind two faster paths (the real-time broadcast, then the
app-open sweep) — being slow and inexact is fine for a safety net whose entire job is "eventually,
if nothing else caught it." D18's "JS-owned, thin native bridge" still holds: the task body is
`reconcileMissedSms({ notify: true })`, no new native code.

**Config plugin:** `expo-background-task`'s own plugin (auto-added to `app.json` by `npx expo
install`) handles whatever native registration `WorkManager` needs; nothing hand-rolled the way
`coinflow-sms`'s plugin is (§17.6) — this stays "one native surface: the SMS bridge" for anything
CoinFlow-specific, per D24.

No `SPEC-UI-UX.md` change — the Review Queue screen itself is unchanged; this only changes whether
a push notification accompanies a new pending Suggestion.

### 17.10 Pipeline health tracking (CR-12)

Two read-only signals, stored via the existing generic `appSettings` KV store (§19.5,
`getSetting`/`setSetting`) — no schema change, no effect on detection/notification behaviour;
CR-10/CR-11 stand exactly as built. Purpose: let the Settings › Data "Send diagnostics" export
(§33.1) answer "did the real-time path ever run on this device, and is the reconciliation backstop
catching anything?" without physical access to the phone — the exact question `dumpsys` answered
on-device for CR-10, now answerable from an exported file.

- **`smsLastRealtimeInvokedAt`** (epoch ms) — stamped by a thin wrapper around the
  `AppRegistry.registerHeadlessTask(SMS_INGEST_TASK, …)` registration in
  `src/services/tasks/index.ts`: `setSetting('smsLastRealtimeInvokedAt', Date.now())` runs
  immediately before delegating to the unmodified `smsIngestTask(payload)`. This proves Android
  actually invoked the headless task at all, independent of whether the message went on to match a
  known sender — the fact that stayed silently missing for the Truecaller case, since nothing
  native or JS executed. Best-effort: the `setSetting` call is wrapped so a write failure can never
  block or fail the real ingest.
- **`smsLastReconcileSweepAt`** (epoch ms) + **`smsLastReconcileMatchCount`** (integer) — stamped
  in `reconcileMissedSms()` (`src/services/tasks/sms-reconcile.ts`) immediately after
  `getRecentSmsMessages()` returns successfully, before the per-message loop — so a thrown fetch
  leaves both settings untouched (the sweep genuinely didn't run), while a successful fetch records
  it regardless of which trigger fired it (§17.9's foreground sweep and periodic task both call
  this same function, so both feed the same two settings — consistent with "one pipeline, multiple
  triggers").

### 17.11 SMS-store watcher (CR-16)

**Problem.** `SmsReceiver` (§17.1) depends on Android delivering the `SMS_RECEIVED` broadcast to us.
Another app (e.g. Truecaller) can call `abortBroadcast()` on it first — and priority can't be raised
past what the manifest already claims (`2147483647`, §17.6). §17.8/§17.9 only catch such a message
*eventually* (next app open, or the periodic task). Aborting the broadcast does **not** stop the message
being written to Android's shared SMS store (confirmed on-device, CR-10), so the store itself is the
reliable thing to watch.

**Mechanism.** A `JobScheduler` job whose trigger is a content change to `content://sms`
(`JobInfo.addTriggerContentUri`, `FLAG_NOTIFY_FOR_DESCENDANTS`), so Android's own system service holds
the observer and wakes us — nothing of ours has to be running. New native pieces, all in
`modules/coinflow-sms` (the D18/D24 rule holds: Kotlin only does the wake trigger, no parsing/DB/notification):

- `SmsStoreJobService` (`JobService`) — **two alternating job ids `7301` / `7302`** (CR-20: the running job arms the *other* id,
  because re-scheduling the id that is running makes Android cancel that very run); `setTriggerContentUpdateDelay(5s)` /
  `setTriggerContentMaxDelay(30s)` so a burst of messages becomes one run. `onStartJob` **re-arms first**
  (a trigger job fires once), then **runs the `CoinflowSmsStoreChanged` headless JS task itself** (CR-20): the job
  boots/reuses the React Native context and starts the task through `HeadlessJsTaskContext`, keeps the job alive
  (`onStartJob` returns `true`) and calls `jobFinished` when the task's finish event arrives (the task's own 60 s
  timeout also fires it). It must **not** call `startService`: on Android 12+ an app that has been idle in the background is
  refused (`BackgroundServiceStartNotAllowedException`) — seen on-device (Android 16), the original design's flaw.
- `CoinflowSmsHeadlessTaskService.getTaskConfig` — unchanged; now serves only the `SmsReceiver` broadcast path
  (`CoinflowSmsIngest`), which *is* allowed to start it (an `SMS_RECEIVED` broadcast is a start-exempt trigger).
- `SmsStoreTrigger.schedule(context, force)` — idempotent: an already-pending job is left alone unless
  `force` (used by the job re-arming itself), because replacing it would discard a change it had recorded.
- Module function `armSmsStoreTrigger()` → JS wrapper `armSmsStoreTrigger()` (`modules/coinflow-sms/src`,
  `src/services/sms.ts`). The config plugin adds `<service …SmsStoreJobService
  android:permission="android.permission.BIND_JOB_SERVICE">`. No new permission (READ_SMS is already held).

**JS half.** `registerHeadlessTask('CoinflowSmsStoreChanged')` in `src/services/tasks/index.ts`: stamps
`smsLastStoreTriggerAt`, runs `reconcileMissedSms({ notify: true, source: 'storeTrigger', lookbackMs: 6h })`
(the same sweep and `smsIngestTask` / `dedupeKey` guard as §17.8 — one pipeline, one more trigger). It notifies, like a real incoming SMS, because it can fire while the user
isn't looking.

**Arming — because the trigger is one-shot and non-persistent.** `JobInfo` rejects a persisted job that
has a trigger URI, so Android drops it on reboot; it also fires once per arm. `armSmsStoreTrigger()` is
therefore called at: every JS start (module scope of `tasks/index.ts`, including headless starts — the first
SMS after a reboot re-arms it), every app launch/foreground (`SmsReconciler`), and the periodic task (§17.9,
the watchdog). It is a cheap no-op when already pending.

**Limits (accepted).** Runs late in Doze / App Standby (minutes to hours on an idle phone, rather than
seconds); a force-stopped app gets nothing until next opened — same as the broadcast receiver; aggressive
OEM task-killers can cancel jobs (Xiaomi/Oppo/Vivo/Samsung "sleeping apps"); between a reboot and the next
arm point it is off, covered by the app-open sweep and the 12h task. RCS-only bank messages never enter the SMS
store and are not covered (a notification-listener path was considered and deferred).

**"Which path caught it" counters.** `smsIngestTask` takes `source: 'broadcast' | 'storeTrigger' | 'sweepOpen' |
'sweepPeriodic'`; when a message produces a genuinely **new** suggestion (`created`), the matching
`app_setting` counter (`smsCaughtBroadcast` / `…StoreTrigger` / `…SweepOpen` / `…SweepPeriodic`,
`src/services/tasks/catch-stats.ts`) is incremented — dedupe no-ops count for nothing. Together with
`smsLastStoreTriggerAt` they are added to the Send Diagnostics bundle under `pipelineHealth`
(`lastStoreTriggerAt`, `caughtBy`), so an exported file shows whether the store watcher is earning its keep on
a given phone. Counts only; no message content (P-9).

**Background sweeps also run migrations first.** `reconcileMissedSms` now
`await ensureMigrated()` (§20.4) — headless triggers can beat the UI to the database.

No `SPEC-UI-UX.md` change.

---

## 18. Project structure

### 18.1 `src/` layout (feature-first — D22)

```
src/
  app/                       expo-router routes ONLY — thin; screens delegate to features/
  features/
    home/                    Home screen + hooks + local components
    transactions/            list · details · filter · the Add / Edit / Confirmation sheet bodies
    analytics/               screen · arc-gauge / donut / day-by-day chart components · period store
    detection/               Review Queue · suggestion card · notification category defs · deep-link routing
    categories/              Categories screen · Create/Edit Category sheet body · icon picker
    settings/                Settings + the six subpages
    onboarding/              the three onboarding steps
    app-shell/               custom tab bar · SheetRegistry · PermissionBanner · root providers
  ui/                        design-system primitives (§3.6): ThemedText, ThemedView, Button, Card,
                             Sheet, KeypadSheet, NumericKeypad, AmountInput, SegmentedControl,
                             SelectorRow, TextField, Chip, StatTile, TransactionCard, DayGroupHeader,
                             ConfirmDialog, UndoSnackbar, EmptyState, Skeleton, ErrorState,
                             Icon (Lucide wrapper), … — full contracts in Phase 4 (§29)
  domain/                    PURE TS, no react-native / expo imports:
                             parser/ · normalize.ts · categorize.ts · analytics/ · format/ (money, date)
                             · period.ts · running-balance.ts · dedupe.ts
  db/                        schema.ts (Drizzle) · client.ts (one shared handle) · migrations/ (generated)
                             · seed.ts (9 categories + Uncategorized + sender seed)
  services/                  notifications.ts · sms.ts (wrapper over modules/coinflow-sms) · sentry.ts
                             · tasks/index.ts (SMS_INGEST_TASK, NOTIFICATION_RESPONSE_TASK — defineTask at module scope)
  stores/                    zustand: addSheetDraft · keypad · filterDraft · onboardingStep · sheetRegistry
  constants/                 theme.ts (rewritten in Phase 4 — §3.7) · category-icons.ts · sms-senders.ts
  hooks/                     use-theme · use-color-scheme(+.web) · use-reduce-motion · live-query wrappers
  lib/                       tiny cross-cutting helpers with no other home (id.ts → expo-crypto, result.ts)
modules/
  coinflow-sms/              the local Expo module (§17.6)
```

**Import rules.** `ui/`, `domain/`, `db/` never import from `features/`. Feature-to-feature
imports go through a feature's `index.ts` **barrel** — a small file whose only job is to
re-`export` the pieces of that feature meant to be used elsewhere, so other code imports from one
tidy entry point (`import { X } from '@/features/home'`) instead of reaching directly into that
feature's internal files. `domain/` imports nothing from `react-native` /
`expo-*` (enforced with an **ESLint** `no-restricted-imports` rule — ESLint is a tool that scans
source code for patterns the team has decided to disallow or flag, and can be configured with
custom rules like "never import this from that," added in Phase 4). **Path aliases** are unchanged:
`@/*` → `src/*`, `@/assets/*` → `assets/*` — a path alias is a shorthand the TypeScript compiler
and bundler both understand, so code can write `@/features/home` instead of a fragile relative
path like `../../../features/home`; add `modules/*` to `tsconfig.json`
`include` when the module ships TS types.

### 18.2 Route tree (`src/app/`, `expo-router`, typed routes on)

> **Routing vocabulary used from here on.** `expo-router` is the library that turns files inside
> `src/app/` into actual navigable screens — the folder structure itself defines the app's
> navigation map (this is called "file-based routing"). A screen that is **"pushed"** is placed on
> top of the current screen in a stack, with a Back button/gesture to return — like stacking a new
> sheet of paper on a pile; a **tab** switches between a small fixed set of top-level screens with
> no stacking. **"Typed routes"** (`experiments.typedRoutes` in `app.json`) means the TypeScript
> compiler knows, and will check, every valid route path and its parameters at compile time, so a
> typo'd or missing route parameter is caught before the app runs rather than failing silently on a
> real device.
>
> One more React concept shows up right away in the tree below: a **Provider** is a component that
> wraps around a whole subtree of the app and makes some shared value or capability available to
> every component inside it, no matter how deeply nested, without it having to be manually passed
> down as a prop through every layer in between (e.g. `ThemeProvider` makes the current color theme
> available to any component anywhere on screen). A `_layout.tsx` file (an `expo-router`
> convention) defines the shared wrapper — providers, navigation containers, etc. — around every
> screen inside its folder; the **root layout** (`src/app/_layout.tsx`) is the outermost one,
> wrapping the entire app.

```
src/app/
  _layout.tsx                root: SafeAreaProvider · GestureHandlerRootView · Sentry wrapper ·
                             <MigrationGate> (blocks first paint until migrations resolve — §20) ·
                             SheetRegistryProvider · AnimatedSplashOverlay · <Stack>.
                             Redirects to (onboarding) while !onboardingDone (a <Redirect>, not a
                             route file — (tabs)/index.tsx owns "/").
  (onboarding)/
    _layout.tsx              full-screen stack, outside the tab shell
    welcome.tsx
    permissions.tsx
    categories.tsx
  (tabs)/
    _layout.tsx              custom tab bar (§18.4) + the raised centre Add
    index.tsx                Home                         · P0
    transactions.tsx         Transactions (FlashList)     · P0
    analytics.tsx            Analytics                     · P1
    settings.tsx             Settings                      · P1
  review-queue.tsx           pushed                        · P0
  transaction/[id].tsx       Transaction Details (pushed)  · P0
  categories/index.tsx       Manage categories (pushed)    · P1
  settings/
    payment-methods.tsx      · P1
    sms-notifications.tsx    · P1
    account-rules.tsx        · P2  (D16 — ships, lowest priority)
    data.tsx                 · P1
    about.tsx                · P1
  +not-found.tsx
```

**Sheets are not routes (D25).** Add · Edit · Confirmation · Filter · Category-picker ·
Create/Edit-Category are `@gorhom/bottom-sheet` instances driven by a `SheetRegistry` mounted
once in the root layout and opened imperatively — `openSheet('confirm', { suggestionId })` — from
a screen, a row action, or a deep-link handler. The registry API is specified in Phase 4 (§28).

**Deep links (`coinflow://`).** notification single-suggestion tap → open the Confirmation sheet
for that id (over the Review Queue, or over Home); group tap → Review Queue; stale/confirmed →
`transaction/[id]`; dismissed/deleted → Home. Cold-start links are read via
`getLastNotificationResponseAsync()` in the root layout after the `MigrationGate` clears. Exact
URL shapes finalised in §28.

### 18.3 Platform-file (`.web`) policy

Web ships as **static output with no CoinFlow features** in V1 (Android-only — D3). The `src/app`
web build renders a single "CoinFlow is an Android app" placeholder screen. `features/detection`,
`services/sms`, `services/tasks`, `modules/coinflow-sms`, and `db` (native SQLite) are kept out
of the web bundle via `Platform.OS` guards plus `.web.ts` stubs that throw. The template's
existing splits stay and set the pattern: `app-tabs` (being replaced by the custom bar) ·
`use-color-scheme.ts` / `.web.ts` · `animated-icon` native/web. New cross-platform code follows
the `.web.tsx` / `.native.ts` split rather than scattering `Platform.OS` branches.

### 18.4 Template code being replaced

| Template file | Fate |
|---|---|
| `src/app/index.tsx` (Welcome to Expo) | replaced by the Home screen |
| `src/app/explore.tsx` | deleted |
| `src/app/_layout.tsx` | rewritten (providers above; `ThemeProvider` stays, dark-only per §2) |
| `src/components/app-tabs.tsx` / `app-tabs.web.tsx` (`NativeTabs`) | replaced by `features/app-shell/tab-bar.tsx` — a custom bar via `Tabs` `tabBar={…}`, because `unstable-native-tabs` can't render the raised centre **Add** "FAB notch" (§8) or the greyscale pill (§3), and iOS (the native-tab beneficiary) is Future |
| `src/components/themed-text.tsx` / `themed-view.tsx` | moved to `src/ui/`, extended with the §3.2 type roles / §3.1 surfaces (Phase 4) |
| `src/components/hint-row.tsx`, `external-link.tsx`, `web-badge.tsx`, `ui/collapsible.tsx` | template-only; delete when the screen that would use them is built or confirmed unneeded |
| `src/constants/theme.ts` | rewritten in Phase 4 (§3.7) — token ramp, radial ground, Manrope/Geist, Lucide wrapper |
| `scripts/reset-project.js` / `npm run reset-project` | **destructive** — leave in place but do not run once feature work starts; the `package.json` script gets a guard comment in Phase 5 |

### 18.5 Deferred to later phases

Full component file list + prop contracts (§29, Phase 4) · per-screen data/state binding and the
`UI-0xx → IMP-0xx` map per screen (§30, Phase 4) · the `SheetRegistry` API and deep-link URL
shapes (§28, Phase 4) · the `theme.ts` rewrite (§3.7 / §29, Phase 4).

### 18.6 §16 addendum (found in Phase 2)

`expo-file-system` + `expo-sharing` (`~57.x`, Expo-pinned) are added for **Export** (D17 / §20.8)
— the JSON / CSV file is written to app cache and handed to the OS share sheet. Missed in the
Phase 1 list; no other change.

---

## 19. Data models (final)

Supersedes the §6 sketch. Frozen for V1 unless a change-request (`SPEC/PLAN.md` §10) reopens it.

> **How to read a table definition like the ones below, if you've never seen one.** A relational
> database (SQLite here) stores information in **tables** — think of a table as one spreadsheet,
> where every **row** is one record (one transaction, one category, …) and every **column**
> ("field") is one named piece of information about that record, with a fixed **type** telling you
> what kind of value it can hold (`text`, `integer`, and so on — SQLite doesn't have a true
> boolean or decimal type, which is why the conventions below say booleans and money are stored as
> plain integers). **PK** = **Primary Key** — the one column (or combination of columns) that
> uniquely identifies each row in that table, the way a social security number or an order number
> would. **FK** = **Foreign Key** — a column in one table that holds the PK value of a row in
> *another* table, which is how two tables get linked together (e.g. a transaction's `categoryId`
> column holds the `id` of a row in the `category` table — that's how a transaction "points at" its
> category rather than repeating the category's whole name and icon in every single row). **"ON
> DELETE SET NULL"** is an instruction to the database about what to do to the *linking* column
> automatically if the row it points to gets deleted — here, deleting a category doesn't leave
> orphaned transactions pointing at a category that no longer exists; their `categoryId` is simply
> set back to empty/`null` instead (which is exactly what "becomes Uncategorized" means). An
> **index** is an extra, behind-the-scenes structure the database keeps so that a particular kind of
> lookup or sort (e.g. "give me the most recent transactions first") is fast even with tens of
> thousands of rows — without one, the database would have to scan every single row every time. A
> **UNIQUE** constraint tells the database to reject any write that would create two rows with the
> same value in that column. A **`PRAGMA`** is a special SQLite command that changes a
> database-wide setting (rather than reading or writing data) — `PRAGMA foreign_keys = ON` below is
> literally "please actually enforce foreign keys," since SQLite (unusually) leaves that off by
> default. A **slug** is a short, fixed, machine-friendly identifier for something that also has a
> human-friendly display name — e.g. `food` is the slug for the category a person sees labelled
> "Food."

### 19.0 Conventions

| Concern | Rule |
|---|---|
| **Money** | every amount is an **`integer` count of paise** (`amountMinor`, 100 paise = ₹1), always **> 0**; direction is carried by `direction` / `type`, never by the sign of the stored number. **No `REAL` / float anywhere** — parse → store → `SUM()` → format all stay integer (D28). |
| **Timestamps** | `integer` **Unix epoch milliseconds, UTC** — a single whole number counting milliseconds elapsed since a fixed reference point in 1970 ("the Unix epoch"), always in UTC (Coordinated Universal Time, the one global time reference with no timezone offset applied) rather than any local time zone, so it's completely unambiguous no matter where the phone is set to (`occurredAt`, `createdAt`, `updatedAt`, `deletedAt`, `smsReceivedAt`). Local calendar-day / month / ISO-week boundaries (P-11) are computed in the domain `period.ts` helper from the device zone — never stored as local strings (D28). |
| **IDs** | `text` UUIDv4 from `expo-crypto.randomUUID()` (D28). Exception: `account_rule` is keyed by its natural `normalizedKey`; `category` also carries a stable `key` slug for the seeded rows. |
| **Enums** | stored as `text` with a Drizzle `{ enum: [...] }` guard (SQLite has no enum type). Values are the lowercase tokens listed per field. |
| **Booleans** | `integer` `0` / `1` (Drizzle `integer({ mode: 'boolean' })`). |
| **FK policy** | `PRAGMA foreign_keys = ON`. `categoryId` FKs are `ON DELETE SET NULL` (a deleted category ⇒ Uncategorized, F6). |
| **Raw SMS** | never a column, in any table (P-9). Only `smsSender` + `smsReceivedAt` survive. |

### 19.1 `transaction`

| Field | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | text uuid | no | — | PK |
| `amountMinor` | integer | no | — | paise, > 0 |
| `direction` | text `debit`\|`credit` | no | — | the money-movement direction (parser / manual segment) |
| `type` | text `expense`\|`income` | no | — | reserved (not user-selectable in V1): `transfer`, `refund`, `reimbursement` (P-8). V1 maps `debit→expense`, `credit→income` at write time but stores `type` independently so reserved types land later with **no migration** (IMP-012) |
| `categoryId` | text uuid | yes | null | FK → `category.id` `ON DELETE SET NULL`; `null` ⇒ Uncategorized (F7). Forced `null` when `type = income` (IMP-011) |
| `paymentMethod` | text `upi`\|`card`\|`cash`\|`bank_transfer`\|`wallet` | yes | null | D5 |
| `account` | text | yes | null | display form of the payee / payer (D13); the row label falls back to this when `note` is empty |
| `normalizedAccountKey` | text | yes | null | `normalize(account)` (§8 / §24) cached at write time; FK-less link to `account_rule.normalizedKey`; re-derived on every write / edit |
| `note` | text | yes | null | the card label (§6.2); fallback chain note → account → "No note" |
| `description` | text | yes | null | longer detail |
| `occurredAt` | integer ms | no | — | SMS timestamp preferred, else `smsReceivedAt`; manual = now; a future value is allowed (§6.5 edge) |
| `createdAt` | integer ms | no | `now` | |
| `updatedAt` | integer ms | no | `now` | bumped on every edit |
| `deletedAt` | integer ms | yes | null | **soft-delete for Undo (D26).** Set on delete, cleared on Undo. Every read filters `deletedAt IS NULL`; rows are hard-purged on launch once `deletedAt < now − PURGE_GRACE_MS` (§20.6) |
| `source` | text `manual`\|`sms` | no | — | |
| `smsSender` | text | yes | null | set only when `source = sms` — the DLT header / short-code label |
| `smsReceivedAt` | integer ms | yes | null | set only when `source = sms` |
| `dedupeKey` | text | yes | null | copied from the originating `suggestion` (§17.3 step 4); lets the ingest guard see already-confirmed transactions |
| `editedByUser` | integer bool | no | `0` | set `1` on the first user edit — the P2 "edited" marker (§6.8) |

**Indices**

| Name | Columns | Backs |
|---|---|---|
| `idx_txn_occurred` | `(deletedAt, occurredAt DESC)` | Transactions list (§6.7), Home Recent, day grouping |
| `idx_txn_type_occurred` | `(deletedAt, type, occurredAt)` | period Spent / Income, daily series, running balance (§9 / §26) |
| `idx_txn_category` | `(deletedAt, categoryId, occurredAt)` | "Where it went", category drill-down (§6.10) |
| `idx_txn_dedupe` | `(dedupeKey)` | ingest idempotency (§17.3) |
| `idx_txn_normkey` | `(normalizedAccountKey)` | account-rule-adjacent lookups; "Top accounts" (Future) |

### 19.2 `category`

| Field | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | text uuid | no | — | PK |
| `key` | text | yes | null | stable slug for the seeded rows — `uncategorized`, `food`, `transport`, `shopping`, `entertainment`, `education`, `bills`, `groceries`, `health`, `other`; `null` for custom. **UNIQUE** |
| `name` | text | no | — | ≤ 24 chars (app-validated, §6.12); **unique case-insensitively** among live rows (IMP-019) |
| `icon` | text | no | — | Lucide glyph name (§3.4) from the fixed picker grid (§6.12) |
| `kind` | text `system`\|`default`\|`custom` | no | — | `system` = the Uncategorized row only (it exists for Analytics labelling + the picker; a transaction is Uncategorized by `categoryId IS NULL`, not by pointing here). `default` = the 9. `custom` = user-created |
| `isProtected` | integer bool | no | `0` | `1` for `other` and `uncategorized` — cannot be deleted (F6 / §6.11); the other 8 defaults **can** be deleted |
| `order` | integer | no | — | display order; user reorder (onboarding step 3, §6.1) writes here |
| `createdAt` / `updatedAt` | integer ms | no | `now` | |

No `colour` (D12). No soft-delete — **delete is immediate**: `UPDATE transaction SET categoryId = NULL, updatedAt = now WHERE categoryId = ?` then `DELETE`, in one transaction; the count of reassigned rows feeds the confirm dialog (§6.11 edge / IMP-018).

### 19.3 `account_rule` (F8)

| Field | Type | Null | Default | Notes |
|---|---|---|---|---|
| `normalizedKey` | text | no | — | **PK** — the §8 / §24 normalized account string |
| `displayAccount` | text | no | — | most recent display form |
| `lastNote` | text | yes | null | set to the note just used; **explicit `NULL` when the user cleared the note** (P-6) |
| `categoryId` | text uuid | yes | null | FK → `category.id` `ON DELETE SET NULL`; written **only when the saved transaction's category ≠ Uncategorized** (§8) |
| `lastPaymentMethod` | text (same enum as `transaction`) | yes | null | |
| `hitCount` | integer | no | `0` | `+1` on every upsert |
| `createdAt` / `updatedAt` | integer ms | no | `now` | `updatedAt` bumped on upsert — **last write wins** |

**Upsert** (from every transaction insert / edit with a non-empty `account`, UI **and** the headless Save):

```sql
INSERT INTO account_rule (normalizedKey, displayAccount, lastNote, categoryId, lastPaymentMethod, hitCount, createdAt, updatedAt)
VALUES (?, ?, ?, ?, ?, 1, :now, :now)
ON CONFLICT(normalizedKey) DO UPDATE SET
  displayAccount     = excluded.displayAccount,
  hitCount           = hitCount + 1,
  lastNote           = excluded.lastNote,                       -- NULL when the note was cleared
  lastPaymentMethod  = excluded.lastPaymentMethod,
  categoryId         = CASE WHEN :newCategoryIsUncategorized     -- categoryId param IS NULL
                            THEN account_rule.categoryId          -- keep the previously learned one
                            ELSE excluded.categoryId END,
  updatedAt          = :now;
```

**Index** `idx_rule_prefix` on `(displayAccount COLLATE NOCASE)` for the Add-sheet autocomplete
prefix search (§6.5).

### 19.4 `suggestion` (F1 / F11)

| Field | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | text uuid | no | — | PK |
| `amountMinor` | integer | yes | null | may be a partial parse |
| `direction` | text `debit`\|`credit` | yes | null | |
| `occurredAt` | integer ms | yes | null | from the SMS; `null` ⇒ the UI shows `smsReceivedAt` |
| `account` | text | yes | null | raw parsed payee / VPA |
| `normalizedKey` | text | yes | null | `normalize(account)`; used to pick the notification action set (known vs new account) |
| `paymentMethod` | text (same enum) | yes | null | inferred hint |
| `smsSender` | text | no | — | |
| `smsReceivedAt` | integer ms | no | — | |
| `dedupeKey` | text | no | — | §17.3 step 4; **UNIQUE** |
| `status` | text `pending`\|`confirmed`\|`dismissed` | no | `pending` | **`dismissed` tombstones the row (CR-30, supersedes D26's hard `DELETE`)** — keeps `dedupeKey` blocking the SMS-reconcile sweep; purged on launch when `dismissedAt < now − 4 days` (§20.6). `confirmed` is kept briefly so a stale notification tap can route to the created transaction (§10); purged on launch when `createdAt < now − 24 h` (§20.6) |
| `confirmedTransactionId` | text uuid | yes | null | FK → `transaction.id` `ON DELETE SET NULL` |
| `dismissedAt` | integer ms | yes | null | **CR-30** — set when `status` becomes `'dismissed'`; drives the tombstone's purge TTL |
| `createdAt` | integer ms | no | `now` | |

No confidence field (§6). "Which fields parsed" is implicit — a non-null column parsed. No raw
body (P-9).

**Indices** `idx_sugg_status` on `(status, createdAt DESC)`; `uniq_sugg_dedupe` **UNIQUE** on
`(dedupeKey)`.

### 19.5 `app_setting` (KV)

| Field | Type | Null | Notes |
|---|---|---|---|
| `key` | text | no | PK |
| `value` | text | no | JSON-encoded scalar / small object |
| `updatedAt` | integer ms | no | |

V1 keys: `onboardingDone` (bool) · `smsBannerDismissedAt` (ms\|null) · `notifBannerDismissedAt`
(ms\|null) · `crashReportingEnabled` (bool — default decided in §33) · `schemaSeededVersion`
(int — seed idempotency, §20.5) · `lastPurgeAt` (ms) · `analyticsPeriodMode` (`month`\|`week`,
last used — optional convenience). **Category order is not here** — it lives in `category.order`.

### 19.6 `transaction_fts` (FTS5)

> A few more SQL terms this section relies on: a **virtual table** is a table that doesn't store
> data in the normal row-by-row way — instead it's backed by a special engine (here, SQLite's
> FTS5 full-text-search engine, glossed in §1) that makes advanced search fast, while still being
> queried with ordinary-looking `SELECT` statements. A **trigger** is a small piece of SQL logic
> the database runs *automatically* whenever a certain event happens to a table (an `INSERT`,
> `UPDATE`, or `DELETE`) — used below to keep the search table in sync with the real
> `transaction` table without the application code having to remember to update both. A **`JOIN`**
> combines rows from two tables that are related by a matching column, so a single query can pull
> "the real transaction row that this search-match rowid points to." **Tokenising** text means
> splitting it into individual words/pieces to search on, and a **prefix term** (`foo*`) means
> "match anything starting with `foo`," so a partial word still finds results while typing.

External-content FTS5 table for search (§6.7 / IMP-015):

```sql
CREATE VIRTUAL TABLE transaction_fts USING fts5(
  note, description, account,
  content='transaction', content_rowid='rowid'
);
-- + AFTER INSERT / AFTER DELETE / AFTER UPDATE triggers on `transaction`
--   that keep transaction_fts in sync (standard external-content trigger trio),
--   using new.rowid / old.rowid.
```

Search query: `SELECT t.* FROM transaction_fts f JOIN "transaction" t ON t.rowid = f.rowid
WHERE f.transaction_fts MATCH ? AND t.deletedAt IS NULL ORDER BY t.occurredAt DESC` — the user
string is tokenised and each token wrapped as a prefix term (`foo*`). Drizzle does not model FTS
tables, so this table + its triggers ship as a **hand-written migration** (§20.3).

**Fallback (D27):** if a device's SQLite lacks FTS5 (probed once at startup with a
`CREATE VIRTUAL TABLE … fts5` in `try/catch`), the repo switches to a maintained
`searchText` TEXT column (`lower(coalesce(note,'')||' '||coalesce(description,'')||' '||
coalesce(account,''))`, refreshed on write) queried with `LIKE '%term%'`. SDK 57 ships
`enableFTS` **on by default**, so FTS5 is the expected path.

---

## 20. Persistence & migrations

### 20.1 The database handle

A **database handle** (or **connection**) is the live, open link a program holds to a database
file — you open it once, then reuse that same open link for every query, rather than reopening the
file from scratch each time. One handle in `src/db/client.ts`:

```ts
export const sqlite = SQLite.openDatabaseSync('coinflow.db', { enableChangeListener: true });
sqlite.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
export const db = drizzle(sqlite, { schema });
```

`openDatabaseSync` (not the async variant) so the **headless tasks** (§17) and the UI share one
code path. `enableChangeListener: true` is what makes Drizzle's `useLiveQuery` re-emit (§22).
This is where **WAL** mode (glossed in §1) actually gets turned on, precisely because the app
needs read/write concurrency between an open screen and a background write — i.e. a screen quietly
reading from the database must not be blocked just because a headless task is writing to it (or
vice versa) at the same moment.

### 20.2 Schema & config

`src/db/schema.ts` holds the Drizzle table definitions (§19.1–§19.5). `drizzle.config.ts` at the
repo root: `dialect: 'sqlite'`, `driver: 'expo'`, `schema: './src/db/schema.ts'`,
`out: './src/db/migrations'`.

### 20.3 Migration generation & bundling

- `npx drizzle-kit generate` writes versioned SQL + a journal into `src/db/migrations/`, which is
  **committed** (not generated at build time).
- The **FTS5 virtual table + triggers** (§19.6) and any other statement Drizzle can't express are
  added as extra numbered `.sql` files in the same folder, ordered after the table they depend on.
- `src/db/migrations/migrations.js` (Drizzle's generated barrel) is `import`ed into the bundle —
  no filesystem copy, no asset. `migrate()` / `useMigrations()` from
  `drizzle-orm/expo-sqlite/migrator` applies anything unapplied, tracked in Drizzle's
  `__drizzle_migrations` table.

### 20.4 Run-on-launch (`<MigrationGate>`)

The root layout (§18.2) mounts `<MigrationGate>`, which calls `useMigrations(db, migrations)` and
**holds first paint** (splash stays / a skeleton shows) until `success`. Then it runs
§20.5 (seed) and §20.6 (purge) once, synchronously, before children mount.

- **On migration `error`:** a non-dismissible screen — "CoinFlow can't open your data" + **Retry**
  + a **Export a copy** escape hatch if the DB is readable (P-4) — built (`exportRawDatabaseCopy()`
  in `src/features/settings/export.ts`, CR-9): a raw filesystem copy of `coinflow.db`, independent
  of whether SQLite itself can open it, handed to the OS share sheet; **no raw SQL shown, no
  auto-wipe.** Reported to Sentry with **no row data** (§33).
- **Headless task hits a pending migration** (Phase 1 open item — **resolved**): every task calls
  a shared `ensureMigrated()` that runs `migrate(db, migrations)` **before any read / write**.
  Migrations are small; running them from the task is safe and prevents a silently-dropped
  background write. If `migrate()` throws inside a task, the task aborts cleanly with **no partial
  write** (the Suggestion is simply not created); detection is dark until the app is next opened
  and the migration succeeds. Logged. This only happens on a broken build.

### 20.5 Seed (idempotent)

**Seeding** a database means pre-populating it with a starting set of rows the app needs to
function from the very first launch (here, the default categories) — rather than starting from a
completely empty database and making the user create every category by hand. "Idempotent" was
defined in §17.3: running the seed step again on a database that's already seeded must be
harmless, not create duplicates. Runs in the gate after `migrate()`, guarded by
`app_setting.schemaSeededVersion`:

1. The **system** row: `category(key='uncategorized', name='Uncategorized', icon='help-circle',
   kind='system', isProtected=1, order=0)`.
2. The **9 defaults** — `kind='default'`, `isProtected=1` only for `other`:

   | order | key | name | Lucide icon |
   |---|---|---|---|
   | 1 | `food` | Food | `utensils` |
   | 2 | `transport` | Transport | `bus` |
   | 3 | `groceries` | Groceries | `shopping-basket` |
   | 4 | `bills` | Bills | `receipt` |
   | 5 | `shopping` | Shopping | `shopping-bag` |
   | 6 | `entertainment` | Entertainment | `clapperboard` |
   | 7 | `health` | Health | `heart-pulse` |
   | 8 | `education` | Education | `graduation-cap` |
   | 9 | `other` | Other | `shapes` |

   *(icons are the Phase 2 proposal — Phase 4 confirms them against the final Lucide wrapper and
   the §3.4 chrome set.)*
3. All inserts use `ON CONFLICT(key) DO NOTHING` so **user renames / re-icons survive** a re-seed.
   When the seed content changes in a future release, bump `schemaSeededVersion`; the merge rule
   is **add missing `key`s only, never overwrite a modified row**.
4. The **SMS sender seed set** is **not** a table — it is a versioned constant
   (`src/constants/sms-senders.ts`), finalised in §23 (Phase 3). Not user-editable in V1.

### 20.6 Purge-on-launch

In the gate, after seed; also re-runnable from `AppState → active` if the app has been open past
midnight:

```sql
DELETE FROM "transaction" WHERE deletedAt IS NOT NULL AND deletedAt < (:now - :PURGE_GRACE_MS);   -- PURGE_GRACE_MS ≈ 60_000, well past the 5 s Undo + snackbar
DELETE FROM suggestion   WHERE status = 'confirmed' AND createdAt < (:now - 86_400_000);           -- 24 h
```

then write `lastPurgeAt`. FTS rows follow via the §19.6 delete trigger.

### 20.7 Clear all data (§12 / IMP-044)

One transaction: `DELETE` from `suggestion`, `transaction` (FTS follows), `account_rule`, and
`category WHERE kind = 'custom'`; reset the 10 seeded rows to their §20.5 values; delete every
`app_setting` row (so `onboardingDone` is absent ⇒ the app returns to onboarding). `VACUUM`
(a SQLite command that rebuilds the database file to reclaim the disk space freed by all those
deletions — without it, the file can stay large even after everything inside it is gone) after.
The two-step `CONFIRM`-typed dialog is UI (§6.14 / IMP-065).

### 20.8 Export (D17 / §12 / IMP-043)

Read-only, no import in V1. `src/features/settings/export.ts`:

- **JSON** — `{ version, exportedAt, transactions[], customCategories[], accountRules[] }` (live
  rows only; paise as integers; timestamps as epoch-ms). 
- **CSV** — transactions only, one header row + one row per transaction, amounts rendered as
  rupees with two decimals for spreadsheet use, `occurredAt` as ISO-8601 local.

Written to `FileSystem.cacheDirectory` then passed to `Sharing.shareAsync(...)` (§18.6). Nothing
leaves the device except through that user-initiated share sheet (P-9 / IMP-045).

---

## 21. Data-access layer

> This whole layer follows the **repository pattern** — a common way of organizing database code
> where all the reading and writing for one kind of record (one "entity," like `Transaction` or
> `Category`) is collected into its own module of plain functions (`transactionRepo`,
> `categoryRepo`, …), so the rest of the app never writes raw queries itself — it just calls
> `insertTransaction(...)` and trusts the repository to know how.

`src/db/repositories/*.ts` — plain typed functions over the shared `db`. Reads that a screen
watches are exposed as `use*` hooks built on `useLiveQuery` (`drizzle-orm/expo-sqlite`), which
re-runs the query on `expo-sqlite` change events (§20.1). Writes come in `async` (UI) and, where a
**headless task** needs them, `*Sync` variants over the same SQL. **Every write path below that is
marked ✅ is reachable from a background task and shares its implementation with the UI call — no
logic fork** (Phase 1 §17.0 rule 2).

### 21.1 `transactionRepo`

| Method | Kind | Backs | Headless |
|---|---|---|---|
| `insertTransaction(input)` / `…Sync` | write | Add (§6.5), Confirmation (§6.4), notification **Save** (§17.4b). Derives `normalizedAccountKey`, sets `type` from `direction`, copies `dedupeKey`, forces `categoryId=null` when `type='income'` | ✅ |
| `updateTransaction(id, patch)` | write | Edit (§6.6), inline category fix on Details (§6.8 / J5). Re-derives `normalizedAccountKey`, sets `editedByUser=1`, bumps `updatedAt` | — |
| `softDeleteTransaction(id)` | write | swipe-delete (§6.7 / §6.8) — sets `deletedAt=now` | — |
| `restoreTransaction(id)` | write | Undo (§6.7 / IMP-016) — clears `deletedAt` | — |
| `purgeDeleted(before)` | write | launch job (§20.6) | ✅ (gate) |
| `getTransaction(id)` / `…Sync` | read | Details, stale-notification routing | ✅ |
| `useTransaction(id)` | live | Details (§6.8) | — |
| `useTransactionList(query)` | live | Transactions (§6.7). `query = { search?, categoryIds?, type?, methods?, from?, to?, limit, cursor }`; FTS join when `search` set; returns rows + `daySubtotals` | — |
| `useRecentTransactions(limit=8)` | live | Home Recent (§6.2) | — |
| `hasDedupeKey(key)` → bool | read-Sync | §17.3 step-4 guard (checks `transaction` **and** `suggestion`) | ✅ |

### 21.2 `categoryRepo`

| Method | Kind | Backs |
|---|---|---|
| `useCategories()` | live | pickers, Categories (§6.11), onboarding step 3 |
| `getCategoryMap()` / `…Sync` | read | icon / name resolution in lists |
| `createCategory({name, icon})` | write | Create sheet (§6.12); rejects a case-insensitive duplicate with a typed error (IMP-019) |
| `updateCategory(id, {name?, icon?, order?})` | write | Edit sheet, reorder |
| `deleteCategory(id)` → `{ reassigned }` | write | Categories swipe (§6.11); throws on `isProtected`; reassigns transactions to `null` and returns the count for the confirm (IMP-018) |
| `reorderCategories(idsInOrder)` | write | drag reorder / onboarding |

### 21.3 `accountRuleRepo`

| Method | Kind | Backs | Headless |
|---|---|---|---|
| `upsertFromTransaction(txn)` / `…Sync` | write | after any insert/edit with a non-empty `account` — UI **and** notification Save. Implements §19.3 | ✅ |
| `getAccountRule(normalizedKey)` → rule\|null | read-Sync | notification action-set choice (§17.3 step 6) + re-match on Save (§17.4b) | ✅ |
| `useAccountRules()` | live | Settings › Account rules (§6.14 / D16) | — |
| `searchByPrefix(prefix, limit)` | read | Add/Edit/Confirmation account autocomplete (§6.5) | — |
| `updateAccountRule(key, {lastNote?, categoryId?})` | write | Account rules screen edit | — |
| `deleteAccountRule(key)` | write | Account rules screen | — |

### 21.4 `suggestionRepo`

| Method | Kind | Backs | Headless |
|---|---|---|---|
| `insertIfNew(input)` → `{ created, id }` | write-Sync | `SMS_INGEST_TASK` (§17.3 step 5); relies on `uniq_sugg_dedupe` + `ON CONFLICT DO NOTHING` | ✅ |
| `getSuggestion(id)` / `…Sync` | read | notification routing, Review Queue row | ✅ |
| `confirmSuggestion(id, transactionId)` / `…Sync` | write | set `status='confirmed'` + link — in the **same DB transaction** as the transaction insert, from both the Confirmation sheet and the headless Save | ✅ |
| `dismissSuggestion(id)` / `…Sync` | write | **tombstone** (`status='dismissed'`, CR-30 — supersedes D26's hard `DELETE`) — notification Discard + Review Queue swipe | ✅ |
| `dismissAllPending()` → count | write | Review Queue "Dismiss all" (§6.3) | — |
| `usePendingSuggestions()` | live | Review Queue list (§6.3) | — |
| `usePendingCount()` | live | Home action strip + Home-tab badge (§6.2) | — |
| `purgeConfirmed(before)` | write | launch job (§20.6) | ✅ (gate) |

### 21.5 `analyticsRepo` (raw SQL — exact statements in §26)

All `live`. `SUM`s stay integer (paise). Period bounds from `period.ts` (P-11).

| Method | Backs |
|---|---|
| `usePeriodSummary(period)` | Analytics "This month" card + Home Income/Spending tiles — Σ expense, Σ income, Balance |
| `useRunningBalance()` | Home hero (D2) — `SUM(CASE type WHEN 'income' THEN amountMinor WHEN 'expense' THEN -amountMinor END)` over all live rows |
| `useMoMDeltas(period)` | Home tiles — current vs previous calendar month `(cur−prev)/prev` |
| `useCategoryBreakdown(period)` | "Where it went" — group by `categoryId` (Uncategorized = `NULL` bucket), share of spend, desc |
| `useDailySeries(period)` | "Day by day" — Σ expense per local day, zero-filled in JS; mean + median in JS |
| `useLargestExpenses(period, n=5)` | "Biggest expenses" |
| `useUncategorizedCount(period?)` | Home "N uncategorized", Analytics "Fix N" |

### 21.6 `settingsRepo` / `maintenanceRepo`

| Method | Kind | Notes |
|---|---|---|
| `getSetting<T>(key, fallback)` / `useSetting(key)` / `setSetting(key, value)` | read-Sync / live / write | KV over `app_setting` (§19.5); sync read available to startup / tasks |
| `runLaunchMaintenance()` | write-Sync | migrate → seed → purge; returns a summary for logging (§20.4–§20.6) |
| `clearAllData()` | write | §20.7 |
| `exportJson()` / `exportCsv()` → file uri | read | §20.8 |

### 21.7 Live-query re-emit

`use*` hooks wrap `useLiveQuery(db.select()…)`. A write from **any** context (UI or a headless
task) hits the one `coinflow.db`; `expo-sqlite`'s change listener fires and every mounted
subscriber re-runs its query — no manual invalidation, no cache layer. While the app is fully
killed there is nothing mounted to update; the durable rows are simply read fresh by the gate on
next launch.

---

## 22. Application state

Three tiers, no overlap.

### 22.1 SQLite-derived (the single source of truth)

("Single source of truth" — **Plain-English:** there is exactly one place any given fact actually
lives; every screen reads *that* place directly instead of keeping its own copy that could quietly
drift out of sync.)

Everything durable — transactions, categories, rules, suggestions, settings — is read **only**
through §21 live-query hooks. It is never copied into React state or a store beyond what a
component renders this frame. **No optimistic-update cache** — an "optimistic update" is a common
app pattern where the screen immediately shows a change as if it already succeeded (to feel
instant), then quietly corrects itself if the real write actually failed; CoinFlow skips that
complexity entirely because its writes are purely local and fast enough that the real live query
re-emits (updates every screen watching that data) within a frame or two anyway, so there's nothing
to "fake" in the meantime.

### 22.2 Zustand ephemeral stores (`src/stores/`, never persisted)

| Store | Holds | Cleared |
|---|---|---|
| `useAddSheetDraft` | the Add / Edit / Confirmation working copy — `{ mode, sourceId?, amountMinor, direction, type, categoryId, paymentMethod, account, note, description, occurredAt, dirty, submitting, error }`. Seeded on open from a Suggestion, an existing Transaction, or defaults. `dirty` drives the discard-confirm (V-6) | on sheet close / app kill |
| `useKeypad` | numeric-keypad buffer, decimal state, and `mode` (`amount` full-height vs collapsed summary bar, §6.4); writes through to `useAddSheetDraft.amountMinor` | with the sheet |
| `useFilterDraft` | the Filter sheet's working selection **before Apply** (§6.9). The **applied** filter is held in Transactions route params (survives tab switches + deep links), not here | on Apply / cancel |
| `useOnboarding` | step index (1–3) + pending per-step selections (category toggles) before commit | on "Done" (then committed to DB, `onboardingDone` set) |
| `useSheetRegistry` | `{ current: SheetName\|null, params, open(name, params), close(), requestClose() }` — the imperative sheet host (D25; API detailed in §28) | app kill |
| `useUndo` | `{ transactionId, timerId } \| null` — drives the Undo snackbar + its ~5 s auto-hide. The **data** is already safe via soft-delete, so this store never holds row content; Undo just calls `restoreTransaction` | on Undo / timeout / app kill |

### 22.3 Persisted preferences

`app_setting` KV rows (§19.5) via `settingsRepo` — **not** a store, **not** AsyncStorage/MMKV.
`onboardingDone` gates the onboarding redirect in the root layout; `*BannerDismissedAt` gate the
V-9 permission banner; `crashReportingEnabled` is read once at startup to arm/disarm Sentry
(§33). The headless task can read these synchronously if ever needed.

### 22.4 Permission state is not stored

SMS + notification permission status is read live from the OS
(`coinflowSms.getPermissionsAsync()`, `Notifications.getPermissionsAsync()`) on the screens that
show it (Home banner, onboarding step 2, Settings › SMS & notifications) and re-checked on
`AppState → active`. Only the banner **dismissal** is persisted (§22.3).

### 22.5 Cross-context update path

```
headless task writes coinflow.db
        │
        ▼  (app in foreground)
expo-sqlite change event  ──▶  every mounted useLiveQuery re-runs
        │                              │
        ▼                              ▼
Home "N to review" / "N uncategorized"   Review Queue list, Transactions list, Analytics
updates with no manual invalidation
```

Cold start: the `<MigrationGate>` finishes → first render already reads fresh rows.

### 22.6 Deferred to later phases

The exact `SheetRegistry` / draft-store API surface and the Reduce-Motion hook (§28–§29, Phase 4).

---

## 23. SMS parsing

`src/domain/parser/` — pure TS, no RN / Expo imports (§18.1). Entry
`parseSms(input: RawSms): ParseResult`, `RawSms = { sender: string; body: string; receivedAt: number }`.

### 23.1 Pipeline

```
RawSms
  → 23.2 sender gate      non-match  ⇒ { kind:'ignored', reason:'sender' }
  → 23.3 ignore gate      OTP / promo / balance-only / request-money / forex / not-yet-settled ⇒ ignored
  → 23.4 field extraction amount · direction · account · paymentMethod
  → 23.5 transaction gate need direction OR amount, else ⇒ { kind:'ignored', reason:'not-a-txn' }
  ⇒ { kind:'transaction', fields, parsedFlags, warnings }
```

`occurredAt` is **not parsed from the body** — it is `input.receivedAt`, the SMS timestamp handed
in by the native receiver (§7 / P-11). No in-body date parsing in V1 (a clearly back-dated value
is logged as Future).

### 23.2 Sender gate

`isKnownSender(sender)` against `SENDER_SEED` (`src/constants/sms-senders.ts`). Indian
transactional SMS come from 6-char DLT header IDs (`AD-HDFCBK`, `VM-SBIINB`, `JD-ICICIB`,
`BZ-PAYTMB`, …) plus a few numeric short codes. Match: drop the `XX-` telco prefix and a trailing
`-S`/`-T`, upper-case, test the 4–8-char core against the seed (exact + a prefix set:
`HDFCBK`, `SBIINB`, `ICICI`, `AXISBK`, `KOTAK`, `PNBSMS`, `CBSSBI`, `BOIIND`, `PAYTM`, `PHONPE`,
`GPAY`, `AMZNPY`, `CRED`, …). The seed is **curated, code-versioned, not user-editable in V1**;
expansion and any learn-from-use is Future (§14). Unknown sender ⇒ `ignored:'sender'`; nothing
else runs (IMP-002).

### 23.3 Ignore gate

Ordered checks on the lower-cased, whitespace-collapsed body; first hit wins ⇒
`{ kind:'ignored', reason }`. Runs **before** extraction so a promo mentioning `₹500` never
becomes a Suggestion.

| reason | trigger (indicative) |
|---|---|
| `otp` | `\botp\b`, `one[- ]time password`, `verification code`, `do not share`, `\b\d{4,8}\b is your` |
| `promo` | `offer`, `cashback up to`, `apply now`, `pre-?approved`, `\bloan\b`, `emi option`, `\bsale\b`, `discount`, a bare link with no debit/credit keyword |
| `balance-only` | `avl bal` / `available balance` / `a/c balance` **and** no debit/credit keyword and no directional amount |
| `request-money` | `requesting`, `collect request`, `has requested`, `payment request`, `debited if you approve` |
| `foreign-currency` | an amount prefixed by `\b(usd|eur|gbp|aed|sgd)\b` / `\$` / `€` / `£` and no INR amount present (logged for Future) |
| `not-yet-settled` | `will be credited`, `has been initiated`, `is pending`, `on hold` — future-tense, no ledger entry in V1 |

### 23.4 Field extraction (hybrid — data tables + code)

> This section is written largely in **regex** (regular expressions) — **Plain-English:** a regex
> is a compact, standardized pattern language for describing "text that looks like this," so code
> can test whether a string matches the pattern, or pull out the matching part. A few of the small
> pieces used repeatedly below: `\b` means a **word boundary** (the edge between a word character
> and a non-word character, e.g. a space or punctuation) — used so a pattern like `\bdr\b` matches
> the standalone abbreviation "dr" but not the "dr" inside "address"; `\d` means "any single digit";
> `\s` means "any whitespace"; a trailing `i` flag means "case-insensitive" (matches `RS`, `rs`,
> and `Rs` alike); `?` after something means "optional — zero or one of it."

Each extractor returns `value | null` and never throws.

- **amount → `amountMinor: integer | null`.** INR amount regex: optional `rs`/`rs.`/`inr`/`₹`
  (case-insensitive, optional space) then an Indian- or plain-grouped number with an optional
  `.dd`:
  `/(?:rs\.?|inr|₹)\s?((?:\d{1,2},)?(?:\d{2},)*\d{3}(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i`.
  Multiple amounts → prefer the one adjacent to a direction keyword, else the first. **To paise
  as integer:** strip `,`; split on `.`; right-pad the fraction to 2 digits;
  `major*100 + minorPadded`. **Never `parseFloat` into rupees** (D28). Values `≤ 0` or
  `> 1,00,00,000_00` paise set `warnings:['amountOutOfRange']` but keep the value for review
  (the UI's extra-confirm handles §6.4's edge).
- **direction → `'debit' | 'credit' | null`.** Word-boundary keyword sets:
  debit = `debited`, `debit`, `spent`, `paid`, `withdrawn`, `purchase of`, `sent to`,
  `transferred to`, `payment of`, `\bdr\b`; credit = `credited`, `credit`, `received`,
  `deposited`, `added to`, `refund of`, `\bcr\b`. Both present → the one nearest the chosen
  amount; still tied → `null` + `warnings:['ambiguousDirection']`.
- **account → `{ raw, normalizedKey } | null`.** First non-empty of:
  (1) VPA `/\b[\w.\-]{2,}@[a-z]{2,}\b/i`; (2) `to|at|towards|for|in favour of <name>` trimmed at
  the next keyword (`on`, `ref`, `upi`, `a/c`, `.`); (3) the alpha segment of a
  `UPI/DR/123456/NAME/…` ref that isn't a bank/scheme token; (4) `from <name>` for credits.
  `normalizedKey = normalize(raw)` (§24). No match ⇒ `null` (F7 — never guessed).
- **paymentMethod → enum | null.** VPA / `upi` → `upi`; `card`, `card ending`, `xx\d{4}` →
  `card`; `imps` / `neft` / `rtgs` → `bank_transfer`; `wallet`, `paytm wallet`,
  `amazon pay balance`, `phonepe wallet` → `wallet`; else `null`.

### 23.5 Transaction gate & output

Qualifies when **`direction !== null` OR `amountMinor !== null`** (a partial parse is allowed —
§7 / IMP-003); else `ignored:'not-a-txn'`.

```ts
type ParseResult =
  | { kind: 'transaction';
      fields: { amountMinor: number|null; direction: 'debit'|'credit'|null;
                account: string|null; normalizedKey: string|null;
                paymentMethod: PaymentMethod|null; occurredAt: number };
      parsedFlags: { amount: boolean; direction: boolean; account: boolean; method: boolean };
      warnings: ('amountOutOfRange'|'ambiguousDirection')[] }
  | { kind: 'ignored'; reason: 'sender'|'otp'|'promo'|'balance-only'|'request-money'
                              |'foreign-currency'|'not-yet-settled'|'not-a-txn' };
```

`SMS_INGEST_TASK` (§17.3) maps a `transaction` result to a `Suggestion` (§19.4) and computes
`dedupeKey = sha256(sender | amountMinor | floor(occurredAt/60000) | direction)`. **No confidence
score** (§7).

### 23.6 Test corpus (primary unit-test asset — `SPEC/PLAN.md` §8)

`src/domain/parser/__fixtures__/sms-corpus.ts` — `{ id, sender, body, receivedAt, expected }[]`,
bodies **anonymised** (names / VPAs / refs replaced, amounts realistic). V1 coverage:

- Banks — HDFC, SBI, ICICI, Axis, Kotak, PNB, BoB — debit + credit × UPI + card + IMPS/NEFT.
- UPI apps — GPay, PhonePe, Paytm, CRED, Amazon Pay.
- Each `ignored` reason ×2.
- Partial parses — amount-only; direction-only; no account.
- Hard shapes — two amounts in one body; `Rs.` vs `INR` vs `₹`; paise present; lakh grouping;
  multi-line; a real debit with a trailing marketing sentence.

Run over the whole corpus in `jest` CI; a mismatch fails the build. Every real-world miss becomes
a fixture **before** the parser is changed (regression guard).

---

## 24. Account normalization

`src/domain/normalize.ts` — `normalize(raw: string): string` → the `normalizedKey` that is the
`account_rule` PK and is cached on `transaction.normalizedAccountKey` / `suggestion.normalizedKey`.

### 24.1 Algorithm (ordered)

1. **Unicode NFKC** (a standard text-normalization rule that converts visually-equivalent but
   differently-encoded characters — e.g. a fancy full-width "Ａ" vs a plain "A" — into one
   consistent representation, so two strings that *look* identical to a person also *compare*
   as identical to code); trim; collapse internal whitespace to single spaces.
2. Lower-case.
3. **VPA** (`local@psp`): keep `local@psp`; strip a leading/trailing digit run from `local`
   **only if** `local` also contains letters (`swiggy@paytm` unchanged; `9876543210@ybl` keeps
   its digits — a numeric handle *is* the identity). `psp` untouched.
4. Else: replace `* # . , / \ _ - ( ) : ;` with spaces.
5. Strip trailing reference / order / invoice tokens — repeat until stable:
   `\b(ref|txn|rrn|order|inv|no|id)?\s?[:#]?\s?[a-z]*\d{3,}[a-z0-9]*$`.
6. Strip company suffixes: `\b(pvt|private|ltd|limited|llp|inc|co|company|india)\b`.
7. Collapse whitespace; trim. Empty result ⇒ fall back to the step-2 string.

### 24.2 Worked table (with the §8 near-miss cases)

| raw | normalizedKey |
|---|---|
| `swiggy@paytm` | `swiggy@paytm` |
| `SWIGGY@paytm` | `swiggy@paytm` |
| `Swiggy Limited` | `swiggy` |
| `SWIGGY*ORDER123` | `swiggy` |
| `SWIGGY LTD` | `swiggy` |
| `Namma Metro` | `namma metro` |
| `namma-metro@upi` | `namma-metro@upi` *(VPA — `local` punctuation kept)* |
| `Amazon Pay India Pvt Ltd` | `amazon pay` |
| `UBER   INDIA /RIDE/ 88213` | `uber india ride` |
| `9876543210@ybl` | `9876543210@ybl` |
| `BLINKIT#IN9921` | `blinkit` |

### 24.3 Matching (V1)

**Exact `normalizedKey` equality only** — `getAccountRule(key)` is a PK lookup. Residual
near-misses (`namma-metro@upi` vs `namma metro`) create **separate** rules — accepted for V1
(§8). No fuzzy match, **edit-distance** (a way of scoring "how similar are these two strings" by
counting the minimum number of single-character edits needed to turn one into the other — a
common technique for catching near-misses that this app deliberately doesn't use), substring, or
ML. The §24.2 rows + ~12 more are a unit-test table.

---

## 25. Categorization

`src/domain/categorize.ts` + `accountRuleRepo` (§21.3). No colour, no keyword map, no ML in V1.

### 25.1 On detection / autocomplete pick

`resolveCategoryForAccount(normalizedKey | null)` →
`{ categoryId: string|null; note: string|null; paymentMethod: PaymentMethod|null }`:

- `null` key ⇒ `{ null, null, null }` — stays **Uncategorized**, note blank (never guessed,
  `idea.md` §7).
- rule found ⇒ its `categoryId` (possibly `null`), `lastNote`, `lastPaymentMethod` — all still
  editable (P-2).
- **Notification action set** (§17.3 step 7 / §6.15): rule with a non-null `categoryId` **or** a
  non-null `lastNote` ⇒ **known-account** (`Save` / `Add` / `Discard`); otherwise **new-account**
  (`Add` / `Discard`).

### 25.2 On save / edit — the learning step (P-6)

After a `transaction` write with a non-empty `account`, `accountRuleRepo.upsertFromTransaction`
runs **in the same DB transaction** as the insert/update (exactly §19.3):

- `hitCount += 1`; `displayAccount = txn.account`; `updatedAt = now` (**last write wins**).
- `lastNote = txn.note ?? null` — a cleared note (`'' → null`) clears `lastNote`.
- `lastPaymentMethod = txn.paymentMethod ?? null`.
- `categoryId` ← `txn.categoryId` **only when not Uncategorized**; when the transaction is
  Uncategorized, **keep** the previously learned `categoryId` (don't un-learn).

Income has no category (IMP-011) — an income save still updates `lastNote` / `lastPaymentMethod` /
`displayAccount` / `hitCount`, leaving `categoryId` alone.

### 25.3 Uncategorized (F7)

`categoryId IS NULL` **is** the Uncategorized state — no id is stored on the row. Uncategorized
expenses **count in every spend total** (§26) and are surfaced everywhere (Home count, Analytics
row, list style V-4, a filter value).

---

## 26. Analytics computation

> **Extended 2026-10-27 (CR-40, §37).** The Analytics queries now take an optional `AnalyticsFilter` (accounts, hidden categories), and the page layout changed (UI-UX CR-27): no arc card, no Median tile. §26.1's "fill = Balance ÷ Income" arc rule and the §26.6 Median tile no longer apply; the Home aggregates in §26.2–§26.3 are unchanged.

`src/domain/analytics/` (pure) + `analyticsRepo` raw SQL (§21.5). Integer paise until the
formatter (§27). `period = { mode:'month'|'week', startMs, endMsExclusive }` from §27.3.

> A few standard SQL keywords used throughout this section: **`COALESCE(x, fallback)`** returns
> `x` unless it's empty/`null`, in which case it returns `fallback` instead — used below so "no
> matching transactions" reports as `0` rather than a missing/`null` value. **`GROUP BY`** collapses
> many rows sharing the same value in a column into one summary row per distinct value (e.g. one
> row per category, each with its own total). **`CASE WHEN … THEN … END`** is SQL's inline
> if/else. **`LIMIT n`** caps how many rows a query returns. **`p95`** ("95th percentile") means
> "the value below which 95% of the data points fall" — used here as a robust way to pick a chart's
> top scale that isn't distorted by one single extreme outlier day. **`clamp(x, lo, hi)`** forces a
> number to stay within a range, pulling it up to `lo` or down to `hi` if it would otherwise fall
> outside.

### 26.1 Core aggregates (SQL, per period)

```sql
SELECT
  COALESCE(SUM(CASE WHEN type='expense' THEN amountMinor END), 0) AS spentMinor,
  COALESCE(SUM(CASE WHEN type='income'  THEN amountMinor END), 0) AS incomeMinor
FROM "transaction"
WHERE deletedAt IS NULL AND occurredAt >= :startMs AND occurredAt < :endMsExclusive;
```

- **Balance (period)** = `incomeMinor − spentMinor` (JS; may be negative).
- **Savings rate** = `incomeMinor === 0 ? null : balance / incomeMinor` (line omitted when
  `null` — §9).
- **Arc-gauge fill** = `clamp(balance / incomeMinor, 0, 1)`; `incomeMinor === 0 ⇒ 0`; caption
  `"{round(fill*100)}% of income left"`. Negative balance ⇒ fill `0`, empty ring, Balance shown
  with a leading `−` (IMP-037).

### 26.2 Home hero — all-time running balance (D2)

```sql
SELECT COALESCE(SUM(CASE type WHEN 'income' THEN amountMinor WHEN 'expense' THEN -amountMinor END), 0)
FROM "transaction" WHERE deletedAt IS NULL;
```

No period filter; never an SMS "Avl Bal" — a computed net over the ledger (D2). May be negative.

### 26.3 Home tiles — MoM deltas (D2 / §9)

`spentMinor` / `incomeMinor` (§26.1) for the current calendar month `M` and previous `M−1`.
Tile delta = `prev === 0 ? null : (cur − prev) / prev`, shown as a signed `%` + trend glyph;
`null ⇒ "—"`. The top-bar month scopes the **tiles**, not the hero (D2).

### 26.4 By category — "Where it went"

```sql
SELECT categoryId, COALESCE(SUM(amountMinor),0) AS amountMinor, COUNT(*) AS n
FROM "transaction"
WHERE deletedAt IS NULL AND type='expense'
  AND occurredAt >= :startMs AND occurredAt < :endMsExclusive
GROUP BY categoryId ORDER BY amountMinor DESC;
```

`categoryId IS NULL` = the **Uncategorized** bucket (hatched, own row, "Fix N" — IMP-033). Row
share = `amountMinor / spentMinor` (guard `0`). Colour from the fixed category palette (§3.1) —
**the only coloured surface** (V-11); Uncategorized never coloured.

### 26.5 Largest expenses

Top `5` `type='expense'` in period by `amountMinor DESC`, ties by `occurredAt DESC`, `LIMIT 5` →
Details (IMP-034).

### 26.6 Daily series — "Day by day"

Pull `(occurredAt, amountMinor)` for `type='expense'` in the period, bucket in **JS** by
`dayIndex(occurredAt)` (§27.3 — correct local-day boundaries), then **zero-fill** every day from
period start to `min(periodEnd, today)`.

- **Mean daily spend** = `spentMinor / daysElapsed` — `daysElapsed` = local days from period
  start through **today** for the current incomplete period, else the period's full day count
  (IMP-035).
- **Median daily spend** = median of the **zero-filled** series (JS; mean of the two middles on
  an even count) — resists a rent-day spike.
- Both are also computed for the **previous period** (previous calendar month in Month mode;
  previous **ISO week** in Week mode — **CR-1** / D14) for the tile comparison; hidden when there
  is no previous-period data (IMP-032).
- **Dashed mean line** at the mean daily value, labelled `"avg ₹…"` (IMP-036).
- **Outlier scaling:** y-max = `max(p95 of non-zero daily values, 1)`; a day above the axis is
  clipped and inline-labelled `"₹X"` rather than compressing the rest (§9 / §6.10 edge).

### 26.7 Week mode (D14)

Same math; period = an **ISO week** (`date-fns startOfISOWeek` in the device zone → `+7d`). The
stepper moves one ISO week; "next" disabled on the current week. Comparison target = the
**previous ISO week**; the tile label reads **"Last week"** (CR-1). "Day by day" = 7 buckets.

### 26.8 Uncategorized count

`SELECT COUNT(*) FROM "transaction" WHERE deletedAt IS NULL AND type='expense' AND categoryId IS NULL`
— period-scoped for the Analytics "Fix N"; unscoped for the Home action-strip row (F7).

---

## 27. Formatting · time · undo · running balance

`src/domain/format/` + `src/domain/period.ts`. All pure, all unit-tested.

### 27.1 Money formatter (V-1)

`formatMoney(amountMinor, opts?: { sign?: 'always'|'none'; withCurrency?: boolean }): string`

- `₹` prefix (unless `withCurrency:false`); **Indian grouping** — `₹1,23,456` (last group 3
  digits, 2 thereafter). Hand-rolled on the integer rupee string — **not** JavaScript's built-in
  **`Intl`** internationalization API (which can normally do this kind of locale-aware number
  formatting for you), because **Hermes** (RN's JavaScript engine, glossed in §1) only ships a
  partial implementation of `Intl` that isn't reliable enough here — so this app writes its own
  small grouping function instead of depending on it.
- Rupees = `Math.trunc(amountMinor / 100)`; **paise shown only when non-zero**, always 2 digits
  (`₹12.50`, `₹12`).
- **Sign** (`opts.sign` default `'always'` for transaction amounts, `'none'` for neutral figures):
  leading `+` / `−` with a **thin space U+2009** before `₹` — `+ ₹1,15,000`, `− ₹842`. A negative
  input always shows `−`. Never colour (V-11).
- `formatCount(n)` → `n > 99 ? '99+' : String(n)`.
- `formatPercentDelta(x)` → `x == null ? '—' : (x>0?'+':'') + Math.round(x*100) + '%'`.

### 27.2 Dates & time (V-2)

`formatWhen(ts, now?)` — relative within ~7 days (`just now` < 60 s, `Nm ago`, `Nh ago`,
`Yesterday`, `N days ago`), absolute beyond (`3 Aug`, `3 Aug 2025` outside the current year).
`formatDayHeader(dayStartMs)` → `Today` / `Yesterday` / `Wed, 3 Sep`. `date-fns`, device
locale/zone. Day-grouping keys come from §27.3, never a raw `toDateString`.

### 27.3 Local boundaries & periods (P-11)

- `startOfLocalDay(ts)` / `endOfLocalDayExclusive(ts)` — `date-fns`, device zone.
- `dayIndex(ts)` — integer local-day count from the epoch (the grouping key).
- `monthPeriod(anchorTs)` → `{ mode:'month', startMs, endMsExclusive, label }`
  (`startOfMonth` → `startOfMonth(addMonths(1))`; label `August` or `Aug 2025`).
- `isoWeekPeriod(anchorTs)` → `{ mode:'week', …, label:'25 Aug – 31 Aug' }`
  (`startOfISOWeek` → `+7d`).
- `previousPeriod(period)` — one calendar month, or one ISO week, back (CR-1).
- `stepPeriod(period, dir: -1|+1)` — `+1` disallowed when the target `startMs > now` ("next"
  disabled — §6.10).
- Transaction `occurredAt` = the SMS timestamp when present, else `smsReceivedAt`, else
  `Date.now()` for manual (P-11).

### 27.4 Undo (P-3 / §6.7 / IMP-016)

`UNDO_WINDOW_MS = 5000` (snackbar), `PURGE_GRACE_MS = 60000` (§20.6).

1. Swipe-delete → confirm dialog → `softDeleteTransaction(id)` sets `deletedAt = now`; the row
   leaves every live query at once (all filter `deletedAt IS NULL`) and collapses (motion §3.5).
2. `useUndo` shows the snackbar for `UNDO_WINDOW_MS` with a single **Undo**.
3. **Undo** → `restoreTransaction(id)` clears `deletedAt`; the row re-enters with the insert
   animation.
4. No action → the snackbar hides; the row is **already** persistently soft-deleted. It is hard
   `DELETE`d by the launch purge once `deletedAt < now − PURGE_GRACE_MS`. **No timer writes to
   the DB.** Killing the app inside the window leaves an invisible, non-undoable soft-deleted row
   (equivalent to the delete having completed).
5. Deleting a transaction that came from a Suggestion does **not** resurrect the Suggestion (it
   is `confirmed`, purged at 24 h).

### 27.5 Running balance

`analyticsRepo.useRunningBalance()` = the §26.2 query. Rendered `formatMoney(v, { sign:'none' })`
so only a genuine negative shows `−` (the hero label is "Total balance", not a signed delta —
IMP-010).

### 27.6 Deferred

`date-fns` locale wiring + the Hermes grouping shim details (Phase 4, when components consume
them) · the final `SENDER_SEED` contents (curated during Phase 3 implementation; device-driven
expansion is Future) · keyword tuning from the first real-SMS field test.

---

## 28. Navigation

### 28.0 §16 addendum (Phase 4)

Added: `lucide-react-native` (icons, §29.2) · `expo-linear-gradient` `~57.x` (only as a fallback
for `<AppBackground>`; primary is `react-native-svg`, already pinned). No other change.

### 28.1 Route tree (final — supersedes §18.2 where they differ)

```
src/app/
  _layout.tsx        <MigrationGate> → providers → <Redirect> to (onboarding) while !onboardingDone,
                     else renders <Stack screenOptions={{ headerShown:false }}>. Reads the cold-start
                     deep link here (§28.4). Providers, outer→inner:
                     GestureHandlerRootView · SafeAreaProvider · SentryWrap · <AppBackground> ·
                     ThemeProvider(dark) · BottomSheetModalProvider · SheetRegistryProvider ·
                     AnimatedSplashOverlay
  (onboarding)/
    _layout.tsx      <Stack> — full-screen, own back stack; Back allowed after step 1 (§6.1)
    welcome.tsx  ·  permissions.tsx  ·  categories.tsx
  (tabs)/
    _layout.tsx      <Tabs tabBar={p => <CoinFlowTabBar {...p}/>}
                       screenOptions={{ headerShown:false, animation:'none' }}>   (tab switch = cross-fade, §3.5)
                     unstable_settings.initialRouteName = 'index'
    index.tsx        Home                     transactions.tsx   Transactions
    analytics.tsx    Analytics                settings.tsx       Settings
  review-queue.tsx           pushed, native transition (slow, §3.5)
  transaction/[id].tsx       pushed — Details
  categories/index.tsx       pushed — Manage categories
  settings/
    payment-methods.tsx · sms-notifications.tsx · account-rules.tsx · data.tsx · about.tsx   (pushed)
  +not-found.tsx
```

Top bars are custom components (§3.6), so every route sets `headerShown:false`. Pushed pages use
the native-stack transition (`slow` — iOS slide-from-right / Android shared-axis X, §3.5). The
tab switch does **not** slide — outgoing content cross-fades to incoming over `base`; scroll +
state preserved (§4 / §3.5).

### 28.2 The sheet layer — `SheetRegistry` (D25)

`SheetRegistryProvider` is mounted once in the root layout, inside `BottomSheetModalProvider`,
**above** the navigator so a sheet floats over any route. Store (`useSheetRegistry`, §22.2):

```ts
type SheetName = 'add' | 'edit' | 'confirm' | 'filter'
              | 'categoryPicker' | 'createCategory' | 'editCategory';
interface SheetRegistry {
  current: SheetName | null;
  params: SheetParamMap[SheetName] | null;          // e.g. confirm → { suggestionId: string }
  open<N extends SheetName>(name: N, params: SheetParamMap[N]): void;
  close(): void;                                    // hard close
  requestClose(): void;                             // dirty-guarded close (V-6)
}
```

- A single `<SheetHost>` renders one `<BottomSheetModal>` and switches its child on `current`
  (`AddSheet` / `EditSheet` / `ConfirmSheet` / `FilterSheet` / `CategoryPickerSheet` /
  `CreateCategorySheet` / `EditCategorySheet`). `onDismiss → close()`.
- `requestClose()` reads the active sheet's **`dirty` flag** — a boolean meaning "does this form
  hold changes the user hasn't saved yet" (`useAddSheetDraft` for add/edit/confirm,
  `useFilterDraft` for filter, local state for the category sheets). Dirty → show the discard
  `ConfirmDialog` (V-6 / §3.6); not dirty → `close()`. The `@gorhom` swipe-down / **scrim**-tap
  (a "scrim" is the semi-transparent dark overlay behind a sheet or dialog that dims the rest of
  the screen — tapping it is a common way to dismiss) are wired to `requestClose`, not `close`.
- **Snap points:** a bottom sheet can rest at one of several pre-defined heights (e.g. "peek",
  "half", "full") that it smoothly settles into as it's dragged — a **"snap point"** is one of
  those defined resting heights, given as a percentage of the screen. The keypad sheets
  (`add`/`edit`/`confirm`) use one large snap (~92% — the
  amount block + docked keypad + pinned primary button, §6.4); `filter` / `categoryPicker` /
  `createCategory` / `editCategory` size to content (`enableDynamicSizing`).
- **Keypad ↔ OS keyboard (§6.4 / §3.5):** the keypad-sheet body owns a `keypadMode` in
  `useKeypad` (`'amount'` vs `'text'`). Focusing Account / Note / Description sets `'text'` →
  the in-app `NumericKeypad` slides out (`base accelerate`) as the OS keyboard rises and the
  amount collapses to the sticky summary bar; blurring back to the amount reverses it. The
  primary **Add/Save** button is pinned below the keypad in `'amount'` mode and rides just above
  the OS keyboard (input-accessory style) in `'text'` mode.
- Not expo-router modal routes — that behaviour set needs one controlled `@gorhom` host (D25).

### 28.3 Notification deep links (`coinflow://`)

| Notification payload / tap | Link | Target |
|---|---|---|
| single Suggestion, `pending`, body tap | `coinflow://review?open=<suggestionId>` | Review Queue mounts, then `sheets.open('confirm', { suggestionId })` |
| group (2+ pending), tap | `coinflow://review` | Review Queue |
| tap on a Suggestion now `confirmed` (stale) | `coinflow://transaction/<txnId>` | Details |
| Suggestion `dismissed` / txn deleted | `coinflow://` | Home |
| action button **Add** (app foregrounds) | — | same as `review?open=<id>` |
| action buttons **Save** / **Discard** | — | handled headless by `NOTIFICATION_RESPONSE_TASK` (§17.4b / §31); **no navigation** |

Cold start: after `<MigrationGate>` resolves, `_layout.tsx` reads
`Notifications.getLastNotificationResponseAsync()` then `Linking.getInitialURL()` and routes
once. Warm: `Notifications.addNotificationResponseReceivedListener` + a `Linking` `url` listener.
`initialRouteName='index'` guarantees Home sits under any deep-pushed screen for Back.

### 28.4 Reduce-Motion

**"Reduce Motion"** is a standard OS-level accessibility setting a person turns on in their phone
settings when animations cause them discomfort or distraction; an app that respects it should
replace or skip its usual animated transitions for that person. `src/constants/motion.ts` — the
three duration tokens (`fast 120 / base 200 / slow 320`) and
three easings (§3.5) + `resolveMotion(spec, reduced)` returning the spec or an opacity-only /
instant variant. `useReducedMotion()` (`src/hooks/use-reduce-motion.ts`) wraps reanimated's hook
with an `AccessibilityInfo.isReduceMotionEnabled` fallback and a listener. **One hook**, consumed
by the motion factories (§29.5) — not ad-hoc per-component checks.

---

## 29. Component architecture + `theme.ts` rewrite

### 29.1 `theme.ts` rewrite (§3.7 — this section is the build target)

```ts
// src/constants/theme.ts  (V1 = one dark theme; Colors.light mirrors Colors.dark, §2)
export const Colors = {
  dark: {
    bg:'#0d0e14', bgTop:'#1b2238', surface:'#16171d', surface2:'#1c1e26', surface3:'#262832',
    hairline:'#2b2d38', text:'#f5f5f6', text2:'#9a9aa1', text3:'#85858c',
    primary:'#ffffff', primaryInk:'#0b0b0c',
  },
};
Colors.light = Colors.dark;                       // dark-only V1; use-color-scheme.ts pins 'dark'
export type ThemeColor = keyof typeof Colors.dark;

export const CategoryPalette = {                  // §3.1 — ONLY the Analytics "Where it went" (V-11)
  bills:'#7fb2e8', food:'#efa98c', groceries:'#93ce85', transport:'#b69be0', shopping:'#e6c36b',
  entertainment:'#e79bc5', health:'#e58f8b', education:'#6fcec0', other:'#9aa0a6',
} as const;                                       // Uncategorized → a hatched grey, never a hue

export const Radius = { pill:999, card:24, sheet:28, control:14, txnCard:18, iconTile:13, iconTileSm:11 };
export const Elevation = {                        // §3.3 — card surfaces only; controls stay flat
  card: { shadow:'0 8px 24px rgba(0,0,0,.5), 0 1px 4px rgba(0,0,0,.4)', topEdge:'rgba(255,255,255,.05)' },
  pop:  { shadow:'0 12px 34px rgba(0,0,0,.6), 0 3px 10px rgba(0,0,0,.45)' },                     // nav pill, popovers
};
export const Fonts = Platform.select({           // bundled via expo-font; system stack fallback
  default: { sans:'Geist', display:'Manrope', mono:'monospace' },
  ios:     { sans:'Geist', display:'Manrope', mono:'ui-monospace' },
});
// Spacing unchanged (half2 one4 two8 three16 four24 five32 six64); BottomTabInset, MaxContentWidth kept.
```

- **Fonts:** `expo-font` `useFonts` loads Manrope + Geist TTFs at weights **400 / 500 / 600 /
  700** (+ Manrope **300** for the lock-screen clock only, §3.2). `Fonts.mono` reserved, unused.
- **`<AppBackground>`** (`src/ui/app-background.tsx`) — the §3.1 radial ground
  (`radial-gradient(135% 54% at 50% -8%, bgTop 0%, #0e0f18 42%, #090a0d 100%)`) drawn full-bleed
  with `react-native-svg` `<RadialGradient>` behind the navigator; `expo-linear-gradient`
  three-stop vertical approximation is the documented fallback. Ambient only — never on a
  foreground element (V-11).
- `use-color-scheme.ts` / `.web.ts` → return `'dark'` constant (V1). `ThemeProvider` value =
  dark.

### 29.2 Icon wrapper

`src/ui/icon.tsx` — `<Icon name={IconName} size={number} color={ThemeColor} />`, wraps
`lucide-react-native`, forces `strokeWidth={1.6}` (§3.4), resolves `color` from the theme.
`IconName` = the §3.4 chrome glyph union ∪ the payment-method icons ∪
`src/constants/category-icons.ts` (keyed by category `key`; confirms the §20.5 proposal against
the real package — `food→utensils`, `transport→bus`, `groceries→shopping-basket`, `bills→receipt`,
`shopping→shopping-bag`, `entertainment→clapperboard`, `health→heart-pulse`,
`education→graduation-cap`, `other→shapes`, `uncategorized→help-circle`, `income→arrow-down-to-line`).
The icon **picker** grid (§6.12) offers a fixed ~30-glyph subset of the same union.

### 29.3 `ThemedText` / `ThemedView` (moved to `src/ui/`; template `src/components/themed-*` deleted)

`ThemedText` — `type` = a §3.2 role; family + size + weight + tracking + `tabular-nums` fixed per
role (**"tabular numerals"** is a font feature where every digit `0`–`9` is drawn at exactly the
same width, so a number that updates in place — like a running balance — doesn't visibly jiggle
left and right as its digits change; `tracking` is the amount of extra space added between
letters, a.k.a. letter-spacing):

| `type` | px / weight / tracking | family | tabular |
|---|---|---|---|
| `amountHero` | 44–52 / 700 / −0.02em | Manrope | ✓ |
| `balanceHero` | 46 / 700 / −0.022em | Manrope | ✓ |
| `analyticsNet` | 27 / 700 / −0.015em | Manrope | ✓ |
| `title` | 17–20 / 600 / −0.01em | Manrope | — |
| `body` | 15 / 400 / 0 | Geist | — |
| `label` | 13 / 500 / 0 | Geist | — |
| `caption` | 12.5 / 500 / 0 | Geist | ✓ (numeric) |
| `micro` | 11.5 / 600 / 0 | Geist | ✓ (numeric) |

Optional `themeColor?: ThemeColor` (default `text` for ≥`title`, `text2` for `body`/`label`,
`text3` for `caption`/`micro`). `ThemedView` — `surface?: 'bg'|'surface'|'surface2'|'surface3'`,
`elevation?: 'card'|'pop'` (applies the §3.3 shadow + hairline top edge). Build every screen from
these, not bare `<Text>` / `<View>` (§3.7).

### 29.4 Component catalog → files + contracts

> **React vocabulary for this table.** A **component** is a reusable, self-contained piece of UI
> — a button, a card, an entire screen — built as a function that describes what should appear on
> screen. **Props** ("properties") are the inputs passed into a component from whoever uses it,
> the same way a function takes arguments — e.g. a `Button` component's `variant` prop tells it
> whether to render as the filled primary style or the plain ghost style. The "Key props" column
> below lists each component's most important inputs, with their TypeScript type shown after the
> colon — a `'primary'|'ghost'|'disabled'` type, for instance, means that prop must be exactly one
> of those three literal strings, nothing else (this reuses the "enum"/"union" idea from §1's
> glossary, just expressed directly in the code's type rather than a database column). A trailing
> `?` on a prop name (`title?`) means that prop is optional.

`src/ui/` = design-system primitives (theme-only deps). `src/features/*/components/` = components
that read repos/stores. All ~45 of §3.6:

| Component | File | Key props | Used by | Notes |
|---|---|---|---|---|
| `TopBar` | `ui/top-bar.tsx` | `variant:'brand'\|'title'\|'back'`, `title?`, `month?`, `count?`, `onBack?`, `right?` | every screen | sticky, gradient-masked (§3.6) |
| `CoinFlowTabBar` | `features/app-shell/tab-bar.tsx` | `BottomTabBarProps` | `(tabs)/_layout` | 4 tabs + raised centre **Add** (opens `sheets.open('add')`); active `text`, rest `text3`; `pop` elevation; blurred pill |
| `AddButton` (FAB notch) | `features/app-shell/add-button.tsx` | `onPress` | tab bar | filled `primary`, never a selected state (§6.16) |
| `PermissionBanner` | `ui/permission-banner.tsx` | `kind:'sms'\|'notif'`, `onEnable`, `onDismiss` | Home, Review Queue | neutral inset, not tinted (V-9); shown per §30 rules |
| `Badge` | `ui/badge.tsx` | `count` | tab bar, action strip | `surface3`/`text2`, `formatCount` (§27.1) |
| `Button` | `ui/button.tsx` | `variant:'primary'\|'ghost'\|'disabled'`, `loading?`, `onPress`, `children` | sheets, states | pill, 700 label; `loading` → spinner, locks (§6.4) |
| `Card` | `ui/card.tsx` | `elevation?`, `padding?` | hero, analytics, txn rows | `surface` + `Elevation.card` |
| `BalanceHero` | `features/home/balance-hero.tsx` | `runningMinor` | Home | "Total balance" + `balanceHero` figure, de-emphasised `₹` (§6.2) |
| `StatTile` | `ui/stat-tile.tsx` | `label`, `valueMinor`, `delta?:{pct\|null}`, `deltaLabel?` | Home Income/Spending, Analytics Mean/Median | display-only; delta line + trend glyph; `deltaLabel` = "Last month"/"Last week" (CR-1) |
| `ActionStripRow` | `features/home/action-strip.tsx` | `kind:'review'\|'uncat'`, `count`, `onPress` | Home | fill-dot vs ring marker (not colour); chevron; render only when `count>0` |
| `TransactionCard` | `ui/transaction-card.tsx` | `txn`, `showTime?`, `onPress`, `onSwipeDelete?` | Home Recent, Transactions | icon tile (inverts for income), label = note→account→"No note", meta = category name (+ rel. time on Home only), signed amount; Uncategorized = "?" tile + dashed-underline word (V-4) |
| `DayGroupHeader` | `ui/day-group-header.tsx` | `dayStartMs`, `spentMinor?`, `incomeMinor?` | Transactions | plain label between card groups, not a card (§6.7) |
| `SuggestionCard` | `features/detection/suggestion-card.tsx` | `suggestion`, `known:boolean`, `onOpen`, `onSave?`, `onDismiss` | Review Queue | method icon tile + signed amount + neutral descriptor ("UPI payment") + rel. time + overflow; inline **Save** only when `known` |
| `Sheet` / `SheetHost` | `ui/sheet.tsx`, `features/app-shell/sheet-host.tsx` | — | all sheets | grabber, scrim, `requestClose` on swipe/scrim (§28.2) |
| `KeypadSheetScaffold` | `ui/keypad-sheet-scaffold.tsx` | `title`, `amountSlot`, `fieldsSlot`, `primaryLabel`, `onPrimary`, `primaryDisabled?` | Add/Edit/Confirm | docks `NumericKeypad`, pins primary below it, collapse-on-scroll amount, keypad↔keyboard swap (§6.4 / §28.2) |
| `AmountInput` | `ui/amount-input.tsx` | `amountMinor`, `mode:'full'\|'summary'`, `helper?` | keypad sheets | 52px centred figure + caret, `₹` in `text3`, helper for 0 / over-max (V-10) |
| `NumericKeypad` | `ui/numeric-keypad.tsx` | `onKey(k:'0'..'9'\|'.'\|'back')` | keypad sheets | 3×4, 62px keys, hairline grid, amount-only |
| `SegmentedControl` | `ui/segmented-control.tsx` | `options`, `value`, `onChange` | direction, Analytics Month/Week, Filter type | selected pill slides (`fast`), `surface3` lift |
| `SelectorRow` | `ui/selector-row.tsx` | `icon`, `label`, `value?`, `onPress` | category / method / date rows in sheets | icon+label+value+chevron → opens a picker |
| `TextField` | `ui/text-field.tsx` | `value`, `onChangeText`, `state:'empty'\|'filled'\|'focus'`, `multiline?`, `maxLength?` | account/note/description, category name | inset `surface2`; focus = `primary` border |
| `AccountAutocomplete` | `features/transactions/account-autocomplete.tsx` | `query`, `onPick(rule)` | Add/Edit/Confirm | bordered list under the account field; row = account + remembered note/category ("categorises as Food") or "new" |
| `Chip` | `ui/chip.tsx` | `variant:'category'\|'uncategorized'\|'filter'`, `label`, `onRemove?` | Details meta, Filter | Uncategorized = dashed `text3` outline; filter chip has ✕ |
| `CategoryPickerSheet` | `features/categories/category-picker-sheet.tsx` | `value:categoryId\|null`, `onSelect` | Confirm/Add/Edit | full sheet; Uncategorized + 9 rows; current = check; "Manage categories →" foot |
| `FilterBlocks` | `features/transactions/filter-blocks.tsx` | `draft`, `onChange` | Filter sheet | category chips / type segment / method chips / date-range presets + custom; Reset + "Show N results" |
| `ArcGauge` | `features/analytics/arc-gauge.tsx` | `fill:0..1`, `balanceMinor`, `caption` | Analytics "This month" | greyscale continuous arc; `d3-shape` arc; empty when `fill=0` (IMP-037) |
| `CategoryBreakdown` | `features/analytics/category-breakdown.tsx` | `rows:{key,amountMinor,share}[]` | Analytics "Where it went" | ranked rows (dot+bar) + donut; **only** coloured surface (`CategoryPalette`); Uncategorized hatched + "Fix N" |
| `DayByDayChart` | `features/analytics/day-by-day-chart.tsx` | `series:number[]`, `mean`, `outlierIdx?` | Analytics | greyscale area/line + dashed mean line "avg ₹…"; outlier clipped + labelled (§26.6); `d3-shape`/`d3-scale` |
| `BiggestExpenses` | `features/analytics/biggest-expenses.tsx` | `rows:txn[]` | Analytics | top ~5 → Details |
| `PeriodControl` | `features/analytics/period-control.tsx` | `period`, `onStep(dir)`, `onModeChange` | Analytics | Month/Week segment + `‹ label ›` stepper; next disabled on current (§27.3) |
| `ConfirmDialog` | `ui/confirm-dialog.tsx` | `glyph`, `title`, `body`, `confirmLabel`, `destructive?`, `twoStep?`, `onConfirm`, `onCancel` | delete, discard, clear-all | stacked actions, filled confirm on top, plain-text Cancel; no red (V-7); `twoStep` adds the type-`CONFIRM` field |
| `UndoSnackbar` | `ui/undo-snackbar.tsx` | `message`, `onUndo` | Transactions/Details delete | translucent bar above nav, ~5s (§27.4) |
| `Toast` | `ui/toast.tsx` | `message`, `action?` | post-add "View" | bottom, above nav, ~5s |
| `EmptyState` | `ui/empty-state.tsx` | `glyph`, `line`, `cta?` | every list/summary | exactly one primary action (UI-003) |
| `Skeleton` | `ui/skeleton.tsx` | `layout` preset | every screen loading | neutral `surface3` blocks matching final layout, no spinner (V-3) |
| `ErrorState` | `ui/error-state.tsx` | `message`, `onRetry` | every screen error | alert glyph + short line + hairline **Try again** (UI-004) |
| `ProvenanceLine` | `features/transactions/provenance-line.tsx` | `sender`, `date` | Details (detected only) | "Detected automatically · <bank> · <date>" — no SMS body (P-9) |
| `DetailFieldRow` | `ui/detail-field-row.tsx` | `label`, `value` | Details | key (`text3`) over value |
| `OnboardingStepFrame` | `features/onboarding/step-frame.tsx` | `step:1..3`, `art`, `heading`, `primaryLabel`, `onNext`, `onBack?` | onboarding | 3-dot progress, abstract B&W art, one bottom primary |
| `PermissionCard` | `features/onboarding/permission-card.tsx` | `kind`, `state:'idle'\|'granted'\|'denied'`, `optional?`, `onRequest` | onboarding step 2, Settings › SMS & notifications | icon tile + why + Allow/status; Notifications marked **Optional** (UI-063) |
| `SettingsGroup` / `SettingsRow` | `ui/settings-list.tsx` | `label`, `rows:{label,sub?,danger?,onPress}[]` | Settings + subpages | inset `surface2` groups; `sub` line ("Off"); `danger` bold label variant |
| `AccountRuleRow` | `features/settings/account-rule-row.tsx` | `rule`, `onEdit`, `onDelete` | Account rules | lifted card: account · note · category chip · hit count |
| `IconPicker` | `ui/icon-picker.tsx` | `value`, `onChange` | Create/Edit Category | fixed 6-wide grid; selected cell inverts (identity, no colour) |

### 29.5 Motion factories

In `react-native-reanimated`, `entering` / `exiting` / `layout` are three hook-up points where you
can attach an animation to a component: `entering` plays when the component first appears on
screen, `exiting` plays as it's removed, and `layout` plays when its position or size changes
because of something else nearby moving (e.g. a neighboring row collapsing). A **"factory"** here
is just a small function that builds and returns one of these ready-to-use animation configs
(rather than a hand-written one-off), so the same motion can be reused consistently across many
components. `src/ui/motion/` — reanimated `entering`/`exiting`/`layout` factories, each taking `{ reduced }`
and pulling tokens from `src/constants/motion.ts` (§28.4): `sheetTransition` (slide-up `slow
decelerate` / scrim `base`; reduced = fade), `snackbarTransition` (`base decelerate` up),
`listRowTransition` (height+opacity `base` + neighbour layout), `dialogTransition` (scrim `base` +
card .96→1 `base standard`), `segmentThumb` (`fast standard`), `pressScale` (→.97 over `fast`, no
bounce). Stack/tab transitions come from the navigator config (§28.1).

---

## 30. Screen specs (data + state binding)

Per screen: **reads** (repo hooks, §21) · **stores** (§22.2) · **actions/writes** · **states**
(delta from the V-3 baseline — skeleton / empty / error) · **satisfies** (`UI-0xx` §7 UI-UX /
`IMP-0xx` §13) · **nav**.

### 30.1 Onboarding — Welcome (`(onboarding)/welcome.tsx`)
reads none · stores `useOnboarding.step=1` · actions **Get started** → `permissions` · states
static (no V-3) · satisfies UI-062 · nav: entered by the root `<Redirect>` on first launch.

### 30.2 Onboarding — Permissions (`permissions.tsx`)
reads live OS permission status (`coinflowSms.getPermissionsAsync`,
`Notifications.getPermissionsAsync`; re-check on `AppState→active`, §22.4) · stores
`useOnboarding.step=2` · actions **Allow** per card → OS dialog; permanently-denied → deep-link
to system settings (IMP-042); **Continue** always enabled (no permission is mandatory, §11) ·
states static · satisfies UI-063, IMP-040/041/042 · nav → `categories`; Back → `welcome`.

### 30.3 Onboarding — Category review (`categories.tsx`)
reads `categoryRepo.useCategories()` (the seeded set, §20.5) · stores `useOnboarding` toggles +
optional order · actions toggle a default off/on, optional reorder → commit on **Done**:
`categoryRepo.reorderCategories` + soft-hide deselected (mark not-shown — or just leave; V1:
deselect = delete the default row, reversible later via re-add) → `setSetting('onboardingDone',
true)` → replace nav with `(tabs)` · states static · satisfies UI-060/062, IMP-017 · nav → Home;
Back → `permissions`.

### 30.4 Home (`(tabs)/index.tsx`)
reads `useRunningBalance` · `usePeriodSummary(currentMonth)` + `useMoMDeltas` · `usePendingCount`
· `useUncategorizedCount()` · `useRecentTransactions(8)` · live OS permission status ·
`useSetting('*BannerDismissedAt')` · stores `useSheetRegistry` (centre Add) · actions: Add →
`sheets.open('add')`; "N to review" → `/review-queue`; "N uncategorized" →
`/transactions?filter=uncategorized`; "See all" → `/transactions`; a card → `/transaction/[id]`;
banner Enable / dismiss · states: **skeleton** = hero block + 2 tiles + 3 card rows; **empty
(new user)** hero `₹0`, tiles `₹0` + "no prior month", no action strip, Recent → EmptyState
("No transactions yet…" + Add); **error** hero area → "Couldn't load your data" + Retry ·
satisfies UI-010..014, IMP-020 (uncat counted), D2 · nav: tab.

### 30.5 Review Queue (`review-queue.tsx`)
reads `usePendingSuggestions()` (+ per-row `getAccountRule(normalizedKey)` for known/new) · live
permission status · stores `useSheetRegistry` · actions: row body → `sheets.open('confirm',
{suggestionId})`; inline **Save** (known only) → `insertTransaction` + `confirmSuggestion` +
`upsertFromTransaction` in one txn (§17.4b shared path); swipe → `dismissSuggestion` (hard
delete); **Dismiss all** → `ConfirmDialog` → `dismissAllPending` · states: **empty** = calm
"You're all caught up." (not an error, UI-023); **skeleton** = 4 suggestion-card blocks ·
satisfies UI-023/024, IMP-003/004/005/007 · nav: pushed from Home / deep link; Back → Home.

### 30.6 Transaction Confirmation sheet (`ConfirmSheet`)
reads `getSuggestion(id)` (seed once) · `useCategories` · `searchByPrefix` for the account
autocomplete · on account match `resolveCategoryForAccount` to pre-fill · stores
`useAddSheetDraft(mode:'confirm')` + `useKeypad` · actions: edit any field; **Add** →
`insertTransaction` (+ `confirmSuggestion` + `upsertFromTransaction`, one txn) → toast "Added …
· View"; **Cancel** / swipe → `requestClose` (dirty ⇒ discard confirm), Suggestion stays pending
(IMP-006) · states: *submitting* (Add spinner, sheet locked, not dismissible); *save error*
inline above Add · edge: amount 0 / >₹10,00,000 → helper + extra confirm (IMP-008); Income →
hide category row (UI-022) · satisfies UI-020/021/045, IMP-003/005/008 · nav: over Review Queue /
deep link.

### 30.7 Add sheet (`AddSheet`)
reads `useCategories` · `searchByPrefix` · `resolveCategoryForAccount` on pick · stores
`useAddSheetDraft(mode:'add')` + `useKeypad` · defaults: direction Expense, method UPI, category
Uncategorized (hidden if Income), date now · actions: **Add** (disabled until `amountMinor>0`) →
`insertTransaction` (+ `upsertFromTransaction` when account set) → toast; **Cancel** →
`requestClose` · states: *invalid* (amount 0/empty → inline, Add disabled), *submitting*, *save
error* · edge: paise shown when typed; future date → "scheduled?" helper · satisfies UI-030/032/045,
IMP-010/011/012/013 · nav: centre Add from any tab; empty-state CTAs.

### 30.8 Edit sheet (`EditSheet`)
reads `getTransaction(id)` (seed) + same helpers · stores `useAddSheetDraft(mode:'edit',
sourceId)` · actions: **Save** → `updateTransaction` (+ `upsertFromTransaction`; `editedByUser=1`)
; **Cancel** → `requestClose` (dirty ⇒ discard confirm) · states as Add + *invalid* when a
required field is cleared · satisfies UI-031, IMP-013 · nav: from Details.

### 30.9 Transactions (`(tabs)/transactions.tsx`)
reads `useTransactionList(query)` (FlashList; FTS join when `search` set) · `useDaySubtotals` ·
applied filter from **route params** (survives tab switch / deep link, §22.2) · stores
`useFilterDraft` (only while the Filter sheet is open) · actions: search input;
**Filter** → `sheets.open('filter')`; remove a filter chip; row → `/transaction/[id]`; swipe →
`ConfirmDialog` → `softDeleteTransaction` + `UndoSnackbar` (`restoreTransaction`) · states:
**empty (no data)** EmptyState + Add; **empty (no matches)** "No transactions match" + Clear
filters (visually distinct, UI-042); **loading** skeleton day-group + rows; **loading more**
footer spinner · edge: 2,000+ virtualized; deleting a day's last row drops its header ·
satisfies UI-040..043, IMP-015/016/018 · nav: tab; entered pre-filtered from Home / Analytics.

### 30.10 Transaction Details (`transaction/[id].tsx`)
reads `useTransaction(id)` · `getCategoryMap` for the chip · stores none · actions: **Edit** →
`sheets.open('edit',{id})`; overflow **Delete** → `ConfirmDialog` → `softDeleteTransaction` →
pop, `UndoSnackbar` on the previous screen; inline **Set category** (Uncategorized) →
`sheets.open('categoryPicker')` → `updateTransaction` (+ rule upsert) · states: *manual* (no
provenance line); *deleting*; *deleted* (pops) · edge: missing note → "Add a note"; future date
plain · satisfies UI-044/046, IMP-013/016 · nav: pushed from any row / post-add toast / stale
notification.

### 30.11 Filter sheet (`FilterSheet`)
reads `useCategories` for the chips; a **debounced** (Plain-English: instead of re-running this
count after every single keystroke/tap, wait a short beat for the input to pause before actually
running it — avoids wastefully recomputing on every intermediate change while someone is still
adjusting filters) count via `useTransactionList(draftQuery).length`
for "Show N results" · stores `useFilterDraft` · actions: adjust blocks; **Reset** (disabled when
no filters); **Apply** → write the applied filter to Transactions route params, `close()` · edge:
custom range start>end → inline error on Apply · satisfies UI-041, IMP-015 · nav: over Transactions.

### 30.12 Analytics (`(tabs)/analytics.tsx`)
reads `usePeriodSummary(period)` · `useCategoryBreakdown` · `useDailySeries` (+ mean/median, this
period **and** previous — §26.6) · `useLargestExpenses` · `useUncategorizedCount(period)` ·
stores `useAnalyticsPeriod` (mode + anchor; optional persist `analyticsPeriodMode`) · actions:
Month/Week + stepper (`stepPeriod`, next disabled on current); a category row →
`/transactions?category=<id>&period=…`; a biggest-expense row → Details; "Fix N" →
`/transactions?filter=uncategorized&period=…` · states: **empty (period)** "Nothing recorded for
August" + Add / step; **insufficient (no prior period)** hide the "Last month/week …" tile values
(CR-1); **loading** skeleton cards + chart placeholders · edge: one category ≈90%; income but
zero spend; negative Balance (leading −, full arc); incomplete month → days-elapsed averages ·
satisfies UI-050..056, IMP-030..038 · nav: tab.

### 30.13 Categories (`categories/index.tsx`)
reads `useCategories()` (+ P2 usage counts) · actions: **＋ Add** → `sheets.open('createCategory')`;
row → `sheets.open('editCategory',{id})`; swipe → `ConfirmDialog` ("N transactions become
Uncategorized", count from `deleteCategory`) → reassign + delete; **Other** / **Uncategorized**
have no swipe (silent, no lock icon) · states: Custom section empty → "No custom categories yet" ·
satisfies UI-060, IMP-017/018 · nav: pushed from Settings / any category selector's "Manage".

### 30.14 Create / Edit Category sheet (`CreateCategorySheet` / `EditCategorySheet`)
reads `useCategories` (for the uniqueness check) · stores local form state · actions: name
(≤24, unique case-insensitive — else inline error, IMP-019) + `IconPicker`; **Save** →
`createCategory` / `updateCategory`; on edit (custom only) **Delete** (ghost) → same confirm as
§30.13 · satisfies UI-061 · nav: over Categories.

### 30.15 Settings (`(tabs)/settings.tsx`)
reads `useSetting` for the SMS/Notifications subtitle (On/Off) · static list → **Categories**,
**Payment methods**, **SMS & notifications** (warning glyph when off), **Account rules**,
**Data**, **About**; version in the footer · nav: each row pushes its subpage · satisfies UI-064.

### 30.16 Settings subpages
- **Payment methods** (`payment-methods.tsx`) — static read-only list of the 5 methods + icons;
  footer "Custom accounts are coming later."
- **SMS & notifications** (`sms-notifications.tsx`) — reads live OS status; two `PermissionCard`s
  (SMS; Notifications = **Optional**) with Enable / **Open system settings**; a "Which messages
  CoinFlow reads" explainer. Satisfies UI-063/064, IMP-040/042; re-check on `AppState→active`.
- **Account rules** (`account-rules.tsx`, D16 / P2) — reads `useAccountRules()`; `AccountRuleRow`
  list; row → edit note/category (`updateAccountRule`); swipe → `deleteAccountRule`; empty state
  until the first rule. Backs F8.
- **Data** (`data.tsx`) — **Export** row → `exportJson` + `exportCsv` → `Sharing.shareAsync`
  (IMP-043); **Diagnostics** row (CR-12) → **Send diagnostics** → `sendDiagnostics()` →
  `Sharing.shareAsync`, same error-toast pattern as Export (E21); **Clear all data** (danger) →
  two-step `ConfirmDialog` (type `CONFIRM`) → `clearAllData` → relaunch into onboarding
  (IMP-044/065).
- **About** (`about.tsx`) — version; "All your data stays on this device."; licenses + help
  links.

### 30.17 Transaction notification (system surface)
Not a screen — its content, channel, category actions, and known-vs-new action set are specified
in **§31** (Phase 5). Deep-link targets are §28.3. Satisfies UI-024, IMP-003.

### 30.18 Delivered in Phase 5

The notification surface build → **§31**; the error-state / logging matrix → **§32**; the
per-screen `test-id` map feeding `IMP-0xx → test` → **§34.4**.

---

## 31. Notifications

> Reconciles §10 (behaviour) and §17 (the headless pipeline). No new dependency —
> `expo-notifications ~57.0.15` + `expo-task-manager ~57.0.14` were pinned in §16.4. All posting
> and all response handling is JS/TS (D18 / D23 / D24); the Kotlin side never touches
> `expo-notifications`.

### 31.1 Channel

> Since Android 8, every notification an app posts must belong to a **notification channel** —
> a named category of notifications (e.g. "Transaction review") that the *user*, not the app,
> ultimately controls the behavior of (sound, vibration, importance, whether it's allowed to
> interrupt Do Not Disturb) from their own system settings. Apps create/configure a channel once;
> after that, the user's own choice for that channel wins. A few of the settings below: an
> **"importance"** of `HIGH` lets a notification pop up briefly over whatever's on screen ("heads-
> up") and show on the lock screen, appropriate here because tapping `Save` right from the lock
> screen is the whole point of the core loop. **`bypassDnd`** controls whether the notification can
> break through "Do Not Disturb" mode; **`lockscreenVisibility: PRIVATE`** means the notification's
> actual title/body are hidden on the lock screen until the phone is unlocked (governed by the
> user's own lock-screen privacy setting), as opposed to `PUBLIC` which would always show them.

One Android channel, created at first app launch and re-asserted on every launch (idempotent):

| Field | Value |
|---|---|
| `id` | `txn-review` |
| `name` | "Transaction review" |
| `importance` | `HIGH` (heads-up + lock screen; the core loop must be actionable without opening the app) |
| `sound` | default |
| `vibrationPattern` | short single pulse |
| `lockscreenVisibility` | `PRIVATE` — title/body hidden behind the user's secure-lock-screen setting; CoinFlow does not force `PUBLIC` because the title carries an amount |
| `bypassDnd` | false |
| `showBadge` | true |

No second channel in V1 (no reminders, no digests). The channel is created via
`Notifications.setNotificationChannelAsync('txn-review', …)` from a `src/services/notifications/channel.ts` helper called by both the app-launch bootstrap and `SMS_INGEST_TASK` step 7 (a headless post must not assume the UI ever ran).

### 31.2 Categories & the known-vs-new action switch

Two `expo-notifications` categories, registered at module scope in
`src/services/notifications/categories.ts` (imported from the app entry alongside the task
definitions, §17.2, so they exist in a headless context):

| Category id | Buttons (in order) | When used |
|---|---|---|
| `txn-known` | **Save** · **Add** · **Discard** | the parsed account matched an `AccountRule` **that has a category** (§25.1) |
| `txn-new` | **Add** · **Discard** | no rule, or a rule with no category yet |

Button config:

| Button | `identifier` | `opensAppToForeground` | `options` |
|---|---|---|---|
| Save | `SAVE` | `false` | — writes headless (§31.5) |
| Add | `ADD` | `true` | — foregrounds into the Confirmation sheet |
| Discard | `DISCARD` | `false`, `isDestructive: true` | writes headless |

`Save` appears **only** in `txn-known`. Per §6.15 / IMP-003: when the rule has a category but no
stored note, the button is still just **Save** (it writes with `note = null`). The group summary
(§31.4) carries **no** action buttons.

### 31.3 Content & data payload

Built by `buildTxnNotification(suggestion, rule)` in `src/services/notifications/content.ts`:

- **title** — `formatMoney(amountMinor, {signed:false})` + ` ` + `debited` \| `credited`
  (direction word, not a sign — the lock screen has no CoinFlow typographic context). Example:
  `₹450 debited`.
- **body** — `account` + ` · ` + payment-method label; `Unknown account` when `account` is null
  (§6.15). Example: `Swiggy · UPI`.
- **`categoryIdentifier`** — `txn-known` or `txn-new` per §31.2.
- **`data`** (the routing payload — "JSON-safe" means restricted to the plain value types JSON can
  represent: strings, numbers, booleans, null, and plain objects/arrays of those — no financial
  fields beyond ids):
  ```ts
  { kind: 'suggestion', suggestionId: string, dedupeKey: string,
    ruleKey: string | null, postedAt: number }
  ```
  `amountMinor` / `account` / `note` are **not** put in `data` — the headless response re-reads
  the `Suggestion` row by `suggestionId` (it is the source of truth and may have changed).
- **`identifier`** (the notification's own id) — `sug:<suggestionId>`, so a later run can find and
  update/cancel it deterministically.
- **`threadId` / group key** — a shared tag (`txn-review-group`) on every post that tells Android
  "these notifications belong together," so the OS can visually stack them into one collapsible
  group instead of listing each separately; the summary (§31.4) owns the same key.

### 31.4 Posting — single vs group (`SMS_INGEST_TASK` step 7)

After the `Suggestion` is durably written (§17.3 step 5) and the rule looked up (step 6):

1. Read `pendingCount = count(suggestion WHERE status='pending')`.
2. **`pendingCount === 1`** → post one notification (`sug:<id>`, §31.3). Cancel any stale group
   summary.
3. **`pendingCount >= 2`** → post/replace the **group summary**: `identifier = 'txn-group'`,
   title `"N transactions to review"`, body empty, **no category / no buttons**, same `threadId`.
   Individual per-suggestion notifications posted earlier are **left in place** (Android stacks
   them under the summary); newly, for the 2nd+ suggestion CoinFlow still posts its individual
   `sug:<id>` notification first, then the summary — so expanding the stack shows each one, and
   IMP-004's "no per-item Add/Discard on the group" is satisfied because the **summary itself**
   carries no buttons.
4. `data` on the summary: `{ kind: 'group' }`.

This runs identically whether the JS context was started by the UI or by the SMS receiver.

### 31.5 Response handling

`Notifications.setNotificationCategoryAsync` + a single background response task cover both the
killed and warm cases:

- **`NOTIFICATION_RESPONSE_TASK`** (registered via
  `TaskManager.defineTask` + `Notifications.registerTaskAsync`, §17.2) — fires for
  `SAVE` and `DISCARD` (both `opensAppToForeground:false`) whether the app is killed or backgrounded.
  - **`SAVE`** → the §17.4(b) transaction, verbatim: re-load `Suggestion` by id → re-match
    `AccountRule` by `normalizedKey` → one DB transaction { insert `Transaction`
    (amount + `occurredAt` from the Suggestion; `note`/`categoryId`/`paymentMethod` from the rule;
    `source='sms'`, `smsRef`, `dedupeKey` copied), `suggestion.status='confirmed'` +
    `confirmedTransactionId`, `AccountRule.hitCount++` + `updatedAt` } → cancel `sug:<id>` →
    refresh or cancel the group summary (`pendingCount` recount).
    - Rule deleted between post and tap → **do not write blind**: fall through to opening the
      Confirmation sheet (set a pending deep link, then `Notifications` will foreground on the
      next user interaction; in practice `SAVE` with no rule is impossible to reach because the
      button only exists in `txn-known`, but the guard stays for the race).
  - **`DISCARD`** → `suggestionRepo.dismiss(suggestionId)` (tombstone, CR-30 — supersedes D26's
    hard `DELETE`) → cancel `sug:<id>` → recount + refresh/cancel the summary. No ledger write (IMP-007).
- **Foreground taps** — `ADD` button and **body taps** carry `opensAppToForeground:true`; handled
  by the JS listener in `_layout.tsx` (§28.3), not the task:
  - cold start → `Notifications.getLastNotificationResponseAsync()` after `<MigrationGate>`.
  - warm → `Notifications.addNotificationResponseReceivedListener`.
  - Both resolve to a `coinflow://` route via the §28.3 table, then `router` navigates once.

`NOTIFICATION_RESPONSE_TASK` obeys the §17.2 budget (< 5 s, no network, wrapped so a throw is
logged scrubbed and swallowed — §32).

### 31.6 Stale-tap routing (formalises §10)

Resolved at handling time by re-reading the `Suggestion` (`getSuggestion(suggestionId)`):

| Current state | `SAVE` / `DISCARD` (headless) | `ADD` / body tap (foreground) |
|---|---|---|
| `pending` | act normally (§31.5) | `coinflow://review?open=<suggestionId>` → Confirmation sheet |
| `confirmed` (already added) | no-op; cancel the notification | `coinflow://transaction/<confirmedTransactionId>` → Details |
| row gone / `dismissed` | no-op; cancel the notification | `coinflow://` → Home |
| underlying `Transaction` soft-deleted | treat as `dismissed` | `coinflow://` → Home |

### 31.7 Permission off — silent (P-7 / IMP-041)

`POST_NOTIFICATIONS` denied → `SMS_INGEST_TASK` still runs every step **except** the post: the
`Suggestion` is written, no notification is attempted (no throw, no log noise). The Review Queue
(F11) and the Home "N to review" action strip + tab badge are the entire surface. Nothing in the
pipeline branches on a *stored* permission flag — step 7 calls
`Notifications.getPermissionsAsync()` live and returns early if not `granted` (§22.4).

### 31.8 Reboot / process-death restore

Android does not persist posted notifications across a reboot, and CoinFlow deliberately does
**not** add a `BOOT_COMPLETED` receiver (keeps the native surface "SMS bridge only", D24). Recovery
is JS-side and lazy:

- **`reconcileNotifications()`** (`src/services/notifications/reconcile.ts`) runs on every app
  launch and on `AppState → active`: diff `pending` Suggestions against
  `Notifications.getPresentedNotificationsAsync()`; re-post (`sug:<id>`, or the summary if ≥ 2)
  for any `pending` Suggestion with no live notification.
- `SMS_INGEST_TASK` step 8 (self-heal, §17.3) does the same on the next incoming SMS.
- Between a reboot and the next app-open-or-SMS the durable Review Queue + badge cover it (P-7).
  This is the accepted trade for not shipping a boot receiver.

### 31.9 Files

`src/services/notifications/` — `channel.ts` · `categories.ts` · `content.ts` · `post.ts`
(single/group decision, §31.4) · `respond.ts` (the `SAVE`/`DISCARD` bodies shared with §17.4b) ·
`reconcile.ts` · `deep-link.ts` (payload → `coinflow://` route, §28.3). The task *definitions*
live in `src/services/tasks/` (§17.2) and call into `respond.ts`.

---

## 32. Error handling

> **A couple of programming-language basics used throughout this section.** A **`try/catch`**
> block is how most programming languages let code attempt something that might fail (the `try`
> part) and define what to do if it does fail (the `catch` part), instead of letting the whole
> program crash. When something goes wrong inside a `try`, the language is said to **"throw"** an
> **error/exception** — a special value describing what broke — which the nearest surrounding
> `catch` can then "catch" and handle. **`__DEV__`** is a special flag React Native automatically
> sets to `true` only while running in development (on a developer's machine, connected to Metro)
> and `false` in a real release build, so code can be written to behave more verbosely/leniently
> during development without that behavior ever shipping to a real user.

### 32.0 Principles

1. **The SMS receiver and both headless tasks must never crash the app.** Every task body is
   wrapped in a top-level `try/catch` that logs scrubbed (§32.1) and returns cleanly (§17.2).
   A parse throw, a gate throw, a DB error, a notification error — all degrade to "no Suggestion
   this time / no notification this time", never a crash dialog.
2. **No financial data in any log or crash payload** — no SMS body, amount, account, note,
   category, balance, or VPA. This is enforced by a redaction helper, not developer discipline
   (§32.1). Amends nothing in D21; makes it operational.
3. **User-facing errors are actionable (P-4).** Every error state gives the user one concrete next
   step — Retry, Enable, Open settings, or "your data is safe, reopen the app".
4. **Verbose logging is dev-only.** `__DEV__` gates the detailed console output; release builds
   strip `console.*` (§33.5) and emit only the scrubbed crash report *if the user opted in*
   (§33.4).

### 32.1 Logging & redaction policy

- `src/lib/log.ts` — `log.debug/info/warn/error`. In `__DEV__`: full `console`. In release:
  `debug`/`info` are no-ops; `warn`/`error` forward to Sentry **only when `crashReportingEnabled`**
  (§33.4), otherwise drop.
- `redactError(e): { name, message, stack }` — takes only those three fields, then runs
  `scrubText()` over `message` + `stack`: strips anything matching a currency pattern
  (`₹\s?[\d,]+`), a bare 4–12 digit run, a VPA (`\S+@\S+`), and collapses any string literal longer
  than 40 chars to `"[…]"`. Parser code therefore must not embed the SMS body in `Error` messages
  (lint note + code review; the corpus tests assert `parseSms` never throws on fixture input).
- **Allowed in a log/crash line:** exception `name`, a static `message` from CoinFlow's own
  `throw new Error('…')` sites, the scrubbed `stack`, `Platform.OS` + OS version, app version /
  build, the *name* of the failing operation (`'SMS_INGEST_TASK'`, `'migration'`,
  `'export.csv'`), counts (`pendingCount`), and enum values (`direction`, `paymentMethod`).
- **Never:** SMS body, `amountMinor`, `account`, `note`, `description`, category name, sender id,
  `dedupeKey`, file contents, DB rows.
- **In-memory ring buffer (CR-12)** — every `warn`/`error` call also appends its already-scrubbed
  `{ ts, level, op, name, message }` to a bounded last-50-entries buffer in `log.ts`
  (`getRecentLogs()`), **unconditionally** — not gated on `crashReportingEnabled`. This is what
  lets the Settings › Data "Send diagnostics" export (§33.1) carry recent app activity even when
  crash reporting has never been turned on (the default for everyone), which is exactly the state
  a bug report typically arrives in. In-memory only — cleared on process death — a deliberate v1
  scope cut, not a gap: this is a manual, pull-based companion to crash reporting, not a
  replacement for it.

### 32.2 Failure matrix

| # | Failure | User-facing behaviour | Logging |
|---|---|---|---|
| E1 | **Native `SmsReceiver.onReceive` throws** (bad PDU, OEM quirk) | nothing visible; that one SMS is not detected — same class as "app not installed" (§17.4a) | Kotlin `Log.w` tag `CoinflowSms`, message only; no body |
| E2 | **Headless task fails to start** (OS refused the `HeadlessJsTaskService`) | nothing visible; Review Queue stays the fallback; `reconcile` + step 8 recover on the next event | native warn |
| E3 | **`parseSms` throws** (should be impossible — corpus asserts total function) | task catches, returns; no Suggestion | `error` scrubbed, op `SMS_INGEST_TASK/parse` |
| E4 | **Sender/ignore gate rejects** (expected, not an error) | no Suggestion | `debug` only |
| E5 | **DB write of the Suggestion fails** (disk full, locked) | no Suggestion, no notification; next SMS or app-open retries (dedupeKey makes it safe) | `error` scrubbed, op `SMS_INGEST_TASK/insert` |
| E6 | **Migration pending when a task fires** | task calls `ensureMigrated()` first (§20.4); if it runs, proceed; if it throws, defer — skip the write, let the next app-open reconcile | `warn` op `task/ensureMigrated` |
| E7 | **Migration fails at launch** | full-screen non-dismissible **"Couldn't open your data"** + **Try again** (re-run) + "Your transactions are safe on this device." — **no wipe, no auto-reset** (§20.4) | `error` op `migration`, from-version → to-version only |
| E8 | **DB file corrupt / won't open** | same screen as E7 with a secondary, guarded **"Reset app data"** (two-step `ConfirmDialog`, type `CONFIRM`) — the *only* path that wipes, and only on explicit user action | `error` op `db/open` |
| E9 | **Notification post fails / permission revoked mid-run** | silent; Suggestion still written; Review Queue + badge (§31.7) | `warn` op `notify/post` once, not per retry |
| E10 | **`NOTIFICATION_RESPONSE_TASK` (`SAVE`) fails mid-write** | one DB transaction, so it rolls back atomically; the notification stays; the user can tap again or open the app | `error` op `notify/save` |
| E11 | **`ADD` / body tap, but the Suggestion is gone** | §31.6 routing — Details or Home, never a dead sheet | `debug` |
| E12 | **SMS permission denied / permanently denied** | persistent `PermissionBanner` on Home + Review Queue (V-9 / IMP-040); Settings › SMS card shows the state; permanently-denied → **Open system settings** (IMP-042) | none (expected) |
| E13 | **Notification permission denied** | no banner is mandatory, but Settings shows "Off" + warning glyph (UI-064); detection still fills the queue (IMP-041) | none |
| E14 | **A foreground repo write fails** (Add/Edit/Confirm submit, category save, rule edit) | sheet stays open, inline error line above the primary button ("Couldn't save — try again"), button re-enabled; no optimistic row was shown (§22.1) so nothing to roll back | `error` op `repo/<method>` scrubbed |
| E15 | **A screen's live query throws** | that screen's `ErrorState` (alert glyph + line + **Try again** → refetch), rest of the app unaffected (§32.3) | `error` op `query/<hook>` |
| E16 | **FTS5 query fails** (device build lacks FTS5) | transparent fallback to the `searchText` + `LIKE` path (D27); no user-visible change | `warn` once op `search/fts-fallback`, then suppress |
| E17 | **Export: file write or share fails** | Data screen toast **"Couldn't create the export file."** + Retry; nothing partially shared (write to a temp path in cache, share, then delete — §33.1) | `error` op `export/<json\|csv>`, no row contents |
| E18 | **`clearAllData` fails partway** | it runs as one DB transaction + a settings reset; on failure it rolls back and shows "Couldn't clear data — nothing was changed." | `error` op `maintenance/clear` |
| E19 | **Deep link to a `transaction/[id]` that doesn't exist** | `+not-found` → a friendly "That transaction isn't here anymore." + **Go home** | `debug` |
| E20 | **Uncaught render error anywhere** | root error boundary (§32.3): full-screen **"Something went wrong."** + **Reload app** (re-mounts the tree); data untouched | `error` op `boundary`, component stack scrubbed |
| E21 | **Diagnostics export: file write or share fails (CR-12)** | Data screen toast **"Couldn't export — nothing was shared. Try again."** (same copy/pattern as E17) | `error` op `export/diagnostics`, no bundle contents |

### 32.3 Error boundaries

> An **error boundary** is a special React component that can catch a rendering error thrown
> anywhere in the components nested inside it, and show a fallback screen instead of letting the
> crash take down the entire app — it's the on-screen-rendering equivalent of a `try/catch` for
> the whole component tree below it. React currently requires an error boundary specifically to be
> written as a **class component** — an older style of writing a React component (as a class with
> lifecycle methods) predating today's more common function-component style used almost everywhere
> else in this app — because only a class component can implement the particular lifecycle hook
> React relies on to detect a rendering error.

- **Root boundary** (built — `src/features/app-shell/root-error-boundary.tsx`, CR-8) — a class
  component just inside the providers in `_layout.tsx`, above the navigator. Catches
  render/lifecycle throws, shows the E20 screen (`RecoveryScreen`), offers **Reload app** via
  `reloadAppAsync()` (base `expo` package — **not** `expo-updates`' `reloadAsync()`, which rejects
  on this app; same fix already made for `migration-gate.tsx`'s "Try again", §37 post-freeze log).
  Forwards to Sentry per §33.4 via `captureBoundaryError()`, a dedicated path that returns the
  real event id so the screen can show a reference — never a placeholder, and never when
  reporting is off.
- **Screen-level** — each tab screen and each pushed page wraps its content in
  `<ScreenErrorBoundary fallback={<ErrorState …/>}>` so one screen's failure doesn't blank the
  shell. `ErrorState` (§29.4) provides **Try again**.
- **Sheets** — a throw inside a sheet closes it via `close()` and shows a `Toast` ("Couldn't open
  that — try again"); it must not take down the screen underneath.

### 32.4 Copy (the actionable strings — P-4)

| Situation | Line | Action |
|---|---|---|
| Home data query failed | "Couldn't load your data." | Try again |
| List query failed | "Couldn't load transactions." | Try again |
| Analytics query failed | "Couldn't load analytics." | Try again |
| Save/Add failed (sheet) | "Couldn't save — try again." | (button re-enabled) |
| Migration failed | "Couldn't open your data. Your transactions are safe on this device." | Try again |
| DB corrupt | "Couldn't open your data." | Try again · Reset app data (two-step) |
| Export failed | "Couldn't create the export file." | Retry |
| Missing deep-link target | "That transaction isn't here anymore." | Go home |
| Render crash | "Something went wrong." | Reload app |

No red, no error iconography beyond the neutral alert glyph (V-7 / UI-004).

---

## 33. Security & privacy

### 33.0 Scope (recap of D21)

> Three terms in the "Not in V1" list, for context on what's deliberately being skipped and why it
> would matter: **SQLCipher** is a well-known add-on that encrypts an entire SQLite database file
> at rest (i.e. while sitting on disk, not just in transit), so that even someone with direct
> access to the phone's file system couldn't read the raw database without a key — CoinFlow
> doesn't add this in V1, relying instead on Android's own app-private storage sandboxing.
> **Certificate pinning** is a technique for hardening network connections against
> man-in-the-middle interception, by having the app itself remember exactly which server
> certificate(s) it should trust rather than any certificate a normal device would accept — it
> doesn't apply here because the app has essentially nothing to pin: opt-in crash reporting is its
> only optional network connection ("**egress**" — data leaving the device — glossed alongside
> "ingress," data coming in, though only egress is relevant here).

**In V1:** app-private storage, `android:allowBackup="false"`, no network except opt-in crash
reporting, SMS body never persisted, scrubbed logs. **Not in V1 (Future):** biometric / PIN app
lock, SQLCipher at-rest DB encryption, certificate pinning (nothing to pin — one optional egress).

### 33.1 Storage

- The SQLite file lives in the app-private data dir (`expo-sqlite` default —
  `<app files>/SQLite/coinflow.db`); WAL sidecars alongside. No use of external / shared storage,
  no `WRITE_EXTERNAL_STORAGE`.
- **`android:allowBackup="false"`** + `android:fullBackupContent="false"` injected by the
  `coinflow-sms` config plugin (or `expo-build-properties` — §33.6), so the DB is excluded from
  Android auto-backup / adb backup / cloud backup.
- **Export files** are written to `FileSystem.cacheDirectory` (also app-private), handed to
  `Sharing.shareAsync`, and **deleted in a `finally`** after the share sheet returns. They are
  never written to a world-readable location by CoinFlow; where the user then sends them is the
  user's choice (§12 / IMP-043).
- **Diagnostics export (CR-12)** — `sendDiagnostics()` (`src/features/settings/diagnostics.ts`)
  follows the identical cache-write-then-share pattern as the three data exports above, triggered
  only by an explicit tap on Settings › Data's **Send diagnostics** row (§30.16) — never automatic,
  never a background upload. Contents: `exportedAt`, app version, device platform/OS
  version/manufacturer/model (`expo-device`), live SMS/notification permission state, the §17.10
  pipeline-health settings, `crashReportingEnabled`, and the last 50 scrubbed log entries
  (§32.1's ring buffer). **Never included:** SMS body, `amountMinor`, account/category/note text,
  or any DB row — same exclusion list as §32.1. This is the mechanism the earlier
  no-physical-access diagnosis problem (CR-10's root cause) is meant to solve for future
  device-specific bugs; it does not require any change to §33.2's no-network assertion, since
  `Sharing.shareAsync` is user-driven and outside `no-network.test.ts`'s scope, same as the other
  three exports.
- No `MediaStore` (Android's shared, cross-app index of media files like photos — writing there
  would make a file visible to other apps, the opposite of app-private storage), no clipboard
  writes of financial data.

### 33.2 No-network assertion

- The Android manifest requests **no `INTERNET`-adjacent capability beyond what the OS grants by
  default**; there is no backend, no analytics SDK, no ad SDK, no font CDN (fonts are bundled,
  §29.1), no remote config.
- The **only** code path that can open a **socket** (the low-level network connection a program
  opens to actually send/receive data over the internet — everything from a `fetch()` call to a
  crash-reporting SDK ultimately opens one of these) is `@sentry/react-native`, and only after
  `Sentry.init()` — which CoinFlow calls **only** when `crashReportingEnabled === true` (§33.4).
  Default state: `init` is never called, the transport is never constructed.
- **Verified by:** (a) a manifest review checklist item in §35.7; (b) built —
  `src/__tests__/no-network.test.ts` (CR-9), a unit test that **greps** (searches text for a
  pattern — "grep" is a classic Unix tool name that's become shorthand for "search for this
  string/pattern across a bunch of files") the `src/domain`, `src/db`,
  `src/features`, `src/services` trees for `fetch(`, `XMLHttpRequest`, `WebSocket`, `axios` and
  fails on a hit outside `src/services/crash/`, one assertion per file so a violation names the
  exact file; (c) IMP-045 (manual: run the core loop with a network monitor, assert zero egress
  with crash reporting off).

### 33.3 SMS handling (P-9)

- The SMS body is read in the native receiver, coalesced, passed to JS **in memory**, parsed, and
  discarded at `SMS_INGEST_TASK` step 5. It is **never** written to SQLite, a file, a log, or a
  crash payload (§32.1 redaction).
- What *is* retained per detected transaction: `source='sms'`, `smsRef = { sender, receivedAt }`
  (sender label + timestamp only), and the parsed structured fields the user then confirms.
- `READ_SMS` + `RECEIVE_SMS` are requested because auto-detection is the product (F1). This is
  acceptable **because distribution is direct-install, not the Play Store** (D20) — Play's SMS
  policy does not apply. The Settings › SMS screen explains, in plain language, which messages are
  read and that nothing is uploaded (§30.16, "Which messages CoinFlow reads").

### 33.4 Crash reporting — the P-9 amendment (D34)

| Aspect | Decision |
|---|---|
| SDK | **`@sentry/react-native ~8.24.0`** + the Expo config plugin (`@sentry/react-native/expo`); native crash capture on; `tracesSampleRate: 0` (Sentry can also record ongoing "performance traces" — timing data about how long operations take, separate from crash reports; this setting turns that off entirely, at `0` = 0% of operations traced); `enableAutoSessionTracking: false`; `sendDefaultPii: false` |
| Default | **OFF — opt-in.** `app_setting.crashReportingEnabled` defaults `false` (§22.3). `Sentry.init()` is called from `src/services/crash/index.ts` **only** if the setting is `true` at launch; toggling it on in Settings › Data calls `init` immediately, toggling off calls `Sentry.close()` and takes effect fully on next launch. |
| Disclosure | Because nothing transmits by default, there is **no mandatory onboarding disclosure** (onboarding carries an optional, explicit opt-in — CR-7, CR-13) and the About-screen line **"All your data stays on this device."** stays literally true. Settings › Data carries the toggle with one sentence: *"Send anonymous crash reports (stack traces only — never your transactions or messages)."* |
| `beforeSend(event)` | drop `event.contexts.device.name`, `event.user`, `event.request`, `event.server_name`; run every `exception.value` + every frame `filename`/`function` через `scrubText()` (§32.1); drop the event entirely if any `value` still matches a currency / VPA / long-digit pattern after scrubbing (fail closed) |
| `beforeBreadcrumb(b)` | **return `null` for every breadcrumb whose category is `navigation` and whose route is in the financial set** (`transaction/*`, `analytics`, `review-queue`, any sheet); drop all `console` and `xhr`/`fetch` breadcrumbs; keep only `app.lifecycle` and `error` categories |
| Allowed payload | exception name + scrubbed message + scrubbed stack; `Platform.OS` + version; app version + build number; the failing op name (§32.1); `pendingCount` / enum values. **Nothing else.** |
| Release plumbing | source maps uploaded by the Sentry EAS build hook **on the `production` profile only**; `SENTRY_AUTH_TOKEN` is an EAS secret, never committed; the DSN sits in `app.json → extra.sentryDsn` (a DSN is a write-only ingest key — safe to ship) |
| ProGuard mapping | R8 mapping file uploaded alongside for native stack **symbolication** — R8 (§1's gloss) renames and shrinks code for release, so a crash's raw stack trace from a real user's phone would otherwise be an unreadable list of shrunken names; the mapping file lets Sentry translate ("symbolicate") that back into the real function/file names during debugging |

### 33.5 Release hardening

- **R8 / ProGuard on** for `release` (`android.enableProguardInReleaseBuilds = true`,
  `enableShrinkResourcesInReleaseBuilds = true`) via `expo-build-properties`. Keep rules for
  Expo modules, Reanimated, `@shopify/flash-list`, `react-native-svg`, the `coinflow-sms` module,
  and Sentry (its plugin adds them).
- **Hermes** engine (RN 0.86 default) — the app's JavaScript is pre-compiled to **bytecode** (a
  compact, lower-level instruction format that Hermes runs directly) rather than shipped as
  readable JS source text, which is both faster to start up and much less convenient for anyone to
  casually read by unpacking the APK.
- **Strip `console.*` in production** — `babel-plugin-transform-remove-console` (keep `error` +
  `warn` so `log.ts` can still route them) in the release **Babel** environment (Babel is the tool
  that transforms/compiles the app's JavaScript/TypeScript source before it's bundled — plugins
  like this one can, e.g., delete every `console.log(...)` call specifically from release builds).
- No debug flags: `expo-dev-client` and Sentry `debug:false` in release; `EXPO_PUBLIC_*` carries
  nothing sensitive.
- The app sets `WindowManager.LayoutParams.FLAG_SECURE`? **No** in V1 (blocks screenshots
  globally; deferred with the app-lock work). Documented as a Future toggle.

### 33.6 Final permission list

| Permission | Source | Why | Optional? |
|---|---|---|---|
| `android.permission.RECEIVE_SMS` | `coinflow-sms` plugin | wake on incoming SMS (F1) | yes — app fully usable manually without it (§11) |
| `android.permission.READ_SMS` | `coinflow-sms` plugin | read the message body to parse (F1) | yes |
| `android.permission.SEND_SMS` | `coinflow-sms` plugin (**V2**) | send split requests (F14) | yes — falls back to the SMS app (§42.3) |
| `android.permission.READ_CONTACTS` | `expo-contacts` plugin (**V2**) | pick people for a split (F13) | yes — manual number entry always works |
| `android.permission.POST_NOTIFICATIONS` | `expo-notifications` plugin | the core-loop notification (F2) | yes — queue + badge cover it (P-7) |
| `android.permission.RECEIVE_BOOT_COMPLETED` | — | **not requested** (no boot receiver, §31.8) | n/a |
| `INTERNET` | Android default (implicitly granted) | used **only** by Sentry, **only** when opted in (§33.4) | n/a |

`allowBackup=false` is an `<application>` attribute, not a permission, set as in §33.1.

---

## 34. Testing strategy

> **Testing vocabulary used throughout this section.** A **unit test** checks one small, isolated
> piece of logic (a single function, typically) in complete isolation from the rest of the app —
> fast to run, easy to pin down exactly what broke. **RNTL** = React Native Testing Library — a
> tool for testing a whole screen/component roughly the way a user would experience it (rendering
> it and simulating taps/typing), without a real device. **E2E** = "End-to-End" testing — running
> the *actual, fully-built* app on a real or emulated device and driving it through a whole
> real-feeling user journey, the slowest but most realistic tier. **Maestro** is the specific tool
> chosen for that E2E tier here, using **YAML** (a simple, human-readable text format for writing
> structured data/configuration — indentation-based, no braces) files to describe each flow step by
> step; **Detox** is a rival E2E tool for React Native that this project considered and rejected
> (D35). To **mock** something in a test means replacing a real dependency (a real database, a
> real network call) with a fake, controlled stand-in, so the test only exercises the one thing
> it's meant to check, predictably. **Test coverage** is the percentage of the actual code that
> ran at least once while the test suite executed — a rough proxy for "how much of this code has
> any test looking at it at all." **DST** = Daylight Saving Time — the seasonal clock shift some
> regions observe; "DST-free" below means the date math is built to be correct regardless of it
> (a classic source of date bugs). A **"gate"** in a CI pipeline is a check that must pass before
> the pipeline is allowed to continue/succeed. **Kebab-case** is a naming style using lowercase
> words joined by hyphens, like `home:balance-hero`.

### 34.0 Tooling (recap §16.6) & CI

`jest-expo 57.0.5` (preset, RN 0.86 transform) · `@testing-library/react-native 14.0.1` +
`@testing-library/jest-native` matchers · **Maestro** (external binary, YAML flows) for the one
E2E lane. No Detox (D35). `npx tsc --noEmit` + `expo lint` are the other two gates.

**CI (GitHub Actions, `ci.yml`):** on push / PR — `npm ci` → `tsc --noEmit` → `expo lint` →
`jest --ci --coverage`. **No native build, no emulator, no Maestro in CI** (the dev-client +
SMS module make an emulator run heavy; E2E is run locally against an EAS `development` build
before a release — §35.7). A nightly or pre-release manual EAS build is the native smoke.

**Which tier does *this* piece of code need?** (`SPEC/PLAN.md` §9.1 point 2 — decided at write
time, not deferred):

1. **A pure/deterministic function or branch of logic, anywhere in `src/`** — not only
   `src/domain` — gets a **unit** test. This includes `src/db/repositories/*.ts` functions with
   real behavior (upsert semantics, guards, derived fields), not just pass-through queries, and
   feature-layer write paths (`write-confirmed-transaction.ts`, `deep-link.ts`-style resolvers).
   Mock the boundary the same way `respond.test.ts` / `write-confirmed-transaction.test.ts` do:
   `@/db/client`'s `db`, or the specific repo function one level down, never a real SQLite file.
   "Only exercised indirectly through the UI that calls it" is not a substitute — a repo function
   with a real guard (duplicate-name rejection, protected-category delete guard, last-write-wins)
   gets its own test asserting that guard directly.
2. **A screen, sheet, or reusable component with real states or user interaction** gets an
   **RNTL** test per §34.2's per-screen checklist — skeleton/empty/error deltas plus the primary
   interaction, repos and stores mocked.
3. **A user journey spanning multiple screens/sheets where real navigation timing or gesture
   handling is the thing being verified** — the class of bug that only reproduces on-device
   (sheet-present/dismiss races, hardware back-button interception, rapid-tap sequencing) —
   gets a **Maestro** flow (§34.3), written once its full dependency chain is built.

### 34.1 Unit tests (business logic — `SPEC/PLAN.md` §8, the centrepiece)

`src/domain/**` is pure TS with no RN imports (D22) and is the primary target (100% below) — but
per the decision rule above, any other deterministic logic module gets the same unit-test
treatment; it isn't exclusive to this directory:

| Suite | File | What it asserts |
|---|---|---|
| **SMS parser corpus** | `domain/sms/__tests__/corpus.test.ts` + `fixtures/*.json` | the anonymised real-shape SMS → expected `ParseResult` table (§23.6). Covers: major banks (HDFC, ICICI, SBI, Axis, Kotal), UPI apps (GPay, PhonePe, Paytm, CRED), debit + credit, UPI / card / IMPS·NEFT·RTGS / wallet, Indian digit grouping + paise, and every ignore rule (OTP, promo, balance-only, request-money, foreign-currency, not-yet-settled). Asserts `parseSms` is **total** — never throws on any fixture. This file is the single most important test asset. |
| Normalization | `domain/accounts/__tests__/normalize.test.ts` | the §24.2 worked input→key table verbatim, including the §8 near-miss pairs (must / must-not collapse) |
| Categorization | `domain/categorize/__tests__/*.test.ts` | exact-key match only (§24.3); the save/edit upsert semantics (§25.2) — keep learned category when the new save is Uncategorized; cleared note clears `lastNote`; last-write-wins |
| Analytics math | `domain/analytics/__tests__/*.test.ts` | per §26: core aggregates, running balance sign, MoM deltas (Income=0 guard), by-category with the Uncategorized bucket + share, largest-5, daily zero-fill, mean over **days-elapsed** for the current period, **median** of the zero-filled series, arc-fill clamp `[0,1]`, outlier scaling, ISO-week boundaries + previous-ISO-week comparison (D31) |
| Money formatter | `domain/format/__tests__/money.test.ts` | `₹` prefix, Indian grouping (`1,00,000`), always-present sign, thin-space, paise only when non-zero, negative running balance |
| Dates / periods | `domain/format/__tests__/time.test.ts` | relative-vs-absolute switch (V-2), local-day boundary, `monthPeriod` / `isoWeekPeriod` / `previousPeriod` / `stepPeriod`, DST-free (epoch-ms UTC + local math, D28) |
| Undo | `domain/undo/__tests__/undo.test.ts` | soft-delete sets `deletedAt`, restore clears it, reads filter it out, purge removes only rows past the grace window (§27.4) |
| Dedupe key | `domain/sms/__tests__/dedupe.test.ts` | `sha256(sender\|amountMinor\|floor(occurredAt/60000)\|direction)` is stable, and a bank+UPI pair for one payment produces **two** keys (D8, §17.3 step 4) |

Target: 100 % of `src/domain` statements; the parser corpus is the acceptance bar for F1.

### 34.2 Component tests (RNTL — the V-3 states)

One test file per screen / major component, asserting the **skeleton / empty / error** deltas
from §30 plus the primary interaction, with repos and stores mocked:

- Home — skeleton shape, new-user empty (`₹0`, no action strip, Recent EmptyState), query-error
  → "Couldn't load your data" + Retry, action strip renders only when `count>0`.
- Review Queue — 4-card skeleton, "You're all caught up." empty (**not** an error state), known
  row shows inline **Save**, new row does not.
- Transactions — no-data empty vs no-match empty are **visually distinct** (UI-042), loading-more
  footer, swipe→ConfirmDialog→UndoSnackbar.
- Analytics — period empty ("Nothing recorded for August"), insufficient-prior-period hides the
  "Last month/week" tile values (CR-1), skeleton cards.
- Confirm / Add / Edit sheets — invalid (amount 0 → primary disabled), submitting (spinner, sheet
  locked), save-error inline line; Income hides the category row (UI-022).
- Categories / Create-Edit — duplicate name rejected inline (IMP-019); Other has no swipe.
- Settings subpages — SMS card state reflects live permission; Data → two-step clear dialog.
- `ConfirmDialog` / `UndoSnackbar` / `PermissionBanner` / `EmptyState` / `ErrorState` — prop
  contracts and the "no colour / no red" rule (V-7).

### 34.3 E2E (Maestro — J-flows)

YAML flows in `e2e/`, run against an EAS **`development`** build on a physical Android device or
emulator (SMS simulated via `adb emu sms send` / a fixture broadcast):

| Flow | File | Steps |
|---|---|---|
| **J2 — core loop** | `e2e/j2-core-loop.yaml` | seed a known `AccountRule` → fire a fixture transaction SMS → assert the notification → tap **Save** → assert the app did **not** open → open the app → assert the transaction is in the list with the learned note + category and the running balance moved |
| **J4 — manual add** | `e2e/j4-manual-add.yaml` | tab bar centre **Add** → keypad enters an amount → pick category + method → **Add** → assert the toast, the new row, and the updated Home tiles |
| **J9 — delete + undo** | `e2e/j9-delete-undo.yaml` | open a transaction → Delete → confirm → assert row gone + `UndoSnackbar` → **Undo** → assert the row is back and the balance restored |

### 34.4 Traceability matrix (`UI-0xx → IMP-0xx → component → test`)

`SPEC/traceability.md` (generated/maintained during feature work) holds the full grid; the spec
fixes the **column contract** and the `test-id` convention:

- **`test-id` convention:** `screen:element` kebab (`home:balance-hero`, `review:row-save`,
  `add:keypad-key-7`, `analytics:arc-gauge`, `confirm:primary`). Every interactive element named
  in §30 gets one; RNTL queries by it, Maestro asserts on it.
- **Row shape:** `IMP-0xx | criterion | UI-0xx (or —) | component/service | test kind (unit / RNTL / Maestro / manual) | test id or file | status (Pending → Pass)`.
- **Status contract (`SPEC/PLAN.md` §9.1 is the authority; this is the summary):** `Pass` means the
  criterion is implemented **and** carries the test tier(s) §34.1/§34.2 call for at this feature's
  scope — not "works when I tried it once." `Partial` is reserved for a named, bounded deferral
  with an explicit trigger (a specific future feature or dependency that closes it) — it is
  **not** a valid status for "the test wasn't written" or "not verified yet." A row stuck at
  `Partial` with no trigger condition is a bug in the traceability entry itself: either finish it
  or name what unblocks it.
- **Seed rows** (from §13; all `status: Pending` until the build verifies):

| IMP | Test kind | Where |
|---|---|---|
| IMP-001 / 002 | unit | parser corpus + `SMS_INGEST_TASK` gate test |
| IMP-003 | RNTL + Maestro | Review Queue row (known/new) · J2 |
| IMP-004 | unit + manual | `post.ts` single/group decision · manual notification render |
| IMP-005 / 013 / 014 | unit + Maestro | upsert semantics · J2 |
| IMP-006 / 007 | RNTL | Confirm cancel leaves pending · Discard hard-deletes |
| IMP-008 | RNTL | amount 0 / >₹10,00,000 extra-confirm |
| IMP-009 | manual | kill/reboot, `reconcileNotifications` |
| IMP-010..012 | RNTL | Add validation · Income omits category · `type` always stored |
| IMP-015 | unit + RNTL | search over note/description/account · filter AND-combination |
| IMP-016 | unit + Maestro | undo window · J9 |
| IMP-017..019 | RNTL | default set = 9 · reassign-on-delete · duplicate name |
| IMP-020 / 031..037 | unit | analytics math suite (§34.1) |
| IMP-030 | RNTL | period stepper, Month/Week |
| IMP-038 | RNTL | Analytics has no Top-accounts / run-rate / insight cards |
| IMP-040..042 | RNTL + manual | permission banner / states · system-settings deep link |
| IMP-043 / 044 | RNTL + manual | export produces a file · clear-all returns to onboarding |
| IMP-045 | manual | network monitor, crash reporting off — zero egress |

### 34.5 Not automated in V1 (documented manual QA)

Native `SmsReceiver` on real OEM devices (Xiaomi / Samsung / OnePlus battery killers) · actual
lock-screen notification rendering + action buttons · OS permission dialogs · the headless cold
start latency (the D18 field-test metric) · visual parity against `design-prototype/01-midnight/`
(the `UI-0xx` list — `SPEC-UI-UX.md` §7). These live in a pre-release checklist (§35.7).

---

## 35. Build & release

> **A handful of build/release terms this section relies on.** **`expo prebuild`** is the command
> that generates the actual native Android (and iOS) project folders from the app's Expo
> configuration + plugins — it's how config-plugin edits (like the ones `coinflow-sms` and
> `expo-notifications` make to `AndroidManifest.xml`) actually get applied to real native project
> files. A **"managed" project** (sometimes called **CNG**, "Continuous Native Generation," per
> `CLAUDE.md`) means those generated native folders (`android/`, `ios/`) are treated as disposable
> build output — never hand-edited, never committed to git — regenerated fresh from configuration
> and plugins every time, which is why this repo's `android/` is git-ignored. A **keystore** is
> the cryptographic signing key/certificate every Android app must be signed with before it can be
> installed — Android uses the signing key to verify that an update to an already-installed app
> genuinely comes from the same developer as the original install. **"Sideloading"** means
> installing an app's APK file directly onto a device (from a downloaded file, a cable, etc.)
> rather than through an app store like the Play Store. An **App Bundle** (`.aab`) is Google Play's
> preferred alternative packaging format to a plain `.apk` — irrelevant here since this app isn't
> shipping through the Play Store at all (D20). **OTA** ("over-the-air") update, in the Expo world,
> means pushing a new JS bundle to already-installed users remotely without them re-downloading a
> whole new build — CoinFlow explicitly does not use this (§35.4). **`versionCode`** is the plain
> internal integer Android uses to determine "is this update newer than what's installed," distinct
> from the human-readable version string like `1.0.0` a person actually sees. **`adb`** (Android
> Debug Bridge) is the standard command-line tool for talking directly to a connected Android
> device or emulator — used in the pre-release checklist below to verify a backup claim.
> **Metro** is React Native's JavaScript bundler and local dev server (the thing that serves fresh
> JS to the app while you're actively coding) — mentioned below because only the `development`
> build profile connects to it live; other profiles ship a JS bundle that's already been built and
> frozen in.

### 35.1 `app.json` changes required

| Key | Change |
|---|---|
| `expo.android.package` | set to `com.ckworkforce.coinflow` (currently unset — required for a store-less signed build) |
| `expo.android.permissions` | leave unset — the `coinflow-sms` plugin injects `RECEIVE_SMS` / `READ_SMS`; `expo-notifications` injects `POST_NOTIFICATIONS`. Do **not** also list them here (double-declaration). |
| `expo.plugins` | add, in order: `expo-font` (with the Manrope + Geist TTF asset list), `expo-notifications` (with the `txn-review` icon + colour), `./modules/coinflow-sms/app.plugin.js`, `["expo-build-properties", { android: { enableProguardInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true, extraProguardRules: "…" } }]`, `["@sentry/react-native/expo", { organization, project, url }]` |
| `expo.scheme` | already `"coinflow"` — used by the `coinflow://` deep links (§28.3); no change |
| `expo.android.allowBackup` | set `false` (or via `expo-build-properties` `android.allowBackup` — pick one, §33.1) |
| `expo.extra.sentryDsn` | add the DSN (write-only ingest key) |
| `expo.extra.eas.projectId` / `owner` | unchanged |
| `expo.version` | ignored for versioning — `appVersionSource: "remote"` in `eas.json` (§35.3) |
| `expo.android.userInterfaceStyle` | set `"dark"` (V1 is dark-only, D33) — currently `"automatic"` at root |

`android:exported`, the `<receiver>` + `<service>` entries, and the `BROADCAST_SMS` permission
attribute come from the `coinflow-sms` config plugin (§17.6), not `app.json`.

### 35.2 Config-plugin / prebuild order

`expo prebuild` (or the EAS build) applies plugins top-to-bottom; `coinflow-sms` must run after
`expo-notifications` (both edit `AndroidManifest.xml`; order keeps the diffs clean) and Sentry's
plugin last (it wraps `MainApplication` + adds the upload hook). CoinFlow does **not** commit the
`android/` folder — it stays a managed (CNG) project; the native module lives in `modules/`, not
in `android/`.

### 35.3 EAS profiles (`eas.json` — already present)

| Profile | Use | Notes |
|---|---|---|
| `development` | daily dev + **E2E** | `developmentClient: true`, `internal` distribution; this is the only build that runs Metro. Install once, iterate over the dev server. |
| `preview` | share / field test | `internal` distribution, a **release** JS bundle in a dev-less APK; this is the D18 field-test build and the pre-release smoke target |
| `production` | the shipped APK | `autoIncrement: true`, `appVersionSource: "remote"`; R8 + Sentry source-map upload on; signed with the EAS-managed keystore |

No `production` App Bundle / Play track — **direct install** (D20): the signed APK from
`eas build -p android --profile production` is distributed via EAS internal distribution links or
sideloaded.

### 35.4 Distribution workflow

1. `eas build -p android --profile production` → EAS signs with the managed keystore, uploads
   Sentry source maps + R8 mapping, produces a download URL.
2. Share the URL (EAS internal distribution) or the `.apk` directly.
3. Installer enables "install unknown apps" for the source once; subsequent versions install over
   the top (same package + signing key).
4. No auto-update channel in V1 (`expo-updates` is only used for the error-boundary `reloadAsync`,
   not OTA). A new version = a new build + a new link.

### 35.5 Versioning

`appVersionSource: "remote"` — EAS owns `versionCode` (`autoIncrement` on `production`) and the
human `version`. `app.json → version` is display-only and not the source of truth. Tag each
release in git (`v1.0.0`) to match the EAS build.

### 35.6 `reset-project` caveat

`npm run reset-project` is **destructive** (moves `src/` + `scripts/` into `example/` and
scaffolds a blank app). It must not be run on this repo again — the template it would restore has
been fully replaced (§18.4). Documented here and in `CLAUDE.md`.

### 35.7 Pre-release checklist

- [ ] `tsc --noEmit` + `expo lint` + `jest` green (CI)
- [ ] parser corpus covers every bank/UPI-app in the tester's own SMS history
- [ ] `preview` build installs on ≥ 2 real OEM devices; core loop works with the screen off
- [ ] fire 20 real transaction SMS → correct Suggestions, notifications, one-tap Save
- [ ] kill the app, fire an SMS, reboot → Suggestion present, `reconcileNotifications` re-posts
- [ ] SMS + notification permissions denied → manual mode fully usable, banners correct
- [ ] Maestro J2 / J4 / J9 pass on the `development` build
- [ ] network monitor: crash reporting **off** → zero egress during a full session (IMP-045)
- [ ] crash reporting **on** → force a test crash → the Sentry event carries **no** amount /
      account / note / SMS text (inspect the payload)
- [ ] `allowBackup=false` verified (`adb backup` produces nothing useful)
- [ ] visual pass against `design-prototype/01-midnight/` for the frozen `UI-0xx` list
- [ ] Settings › About shows the correct version; "data stays on this device" is accurate
- [ ] git tagged; EAS `production` build archived with its Sentry release + mapping

---

## 36. Specification status

**`SPEC-implementation.md` is FROZEN (v1) — 2026-09-01.** Part I (§1–§15, product / behaviour) and
Part II (§16–§35, technical) are complete and consistent with `SPEC-UI-UX.md` (v1 frozen) and
`SPEC/idea.md`. `SPEC/IMPLEMENTATION-PLAN.md` Phases 0–5 are done.

`SPEC/PLAN.md` §11 final-review pass:

- **Product** — audience / problem / value prop (§2), features justified + prioritised (§3),
  non-goals documented (§14). ✓
- **UX** — journeys (§4), navigation (§28), primary actions (§30), empty/loading/error states
  (§30 + §32.2), edge cases (per-feature + §32), accessibility (Reduce-Motion §28.4, tabular
  numerals §29.3, live-region toasts). ✓ (visual side owned by `SPEC-UI-UX.md`)
- **UI** — design system frozen in `SPEC-UI-UX.md` §3; `theme.ts` build target in §29.1;
  component catalog §29.4. ✓
- **Technical** — architecture (§17), data models (§19), persistence (§20), business logic tested
  (§34.1), core journeys tested (§34.3), error handling (§32), security (§33). ✓
- **Specification** — every requirement has an id (`F#` §3, `IMP-0xx` §13, `UI-0xx` in
  `SPEC-UI-UX.md` §7); traceability contract in §34.4; decisions logged D1–D35 (§1). ✓

**Change protocol from here (`SPEC/PLAN.md` §10):** both specs are frozen. A change is a
change-request — update the spec first, then the implementation, then verify. Post-freeze changes
are logged in §37.

Next track: feature implementation (`SPEC/PLAN.md` §9) — one feature at a time, each following
`read spec → implement → test → run → compare to prototype → verify `IMP-0xx` → mark done`.

---

## 37. Change log (post-freeze)

Entries follow `SPEC/PLAN.md` §10 — date, trigger, what changed in this doc, and any linked
change in `SPEC-UI-UX.md` §9.

- **CR-2** (2026-09-01, `SPEC/PLAN.md` §12 step 1 — scaffolding pass) — **`@sentry/react-native`
  version corrected `~8.24.0` → `~7.11.0`.** §16.5 pinned `~8.24.0` at freeze; `npx expo install
  @sentry/react-native` on SDK 57 resolves `~7.11.0` (the Expo-vetted version, with the matching
  `@sentry/react-native/expo` config plugin). `expo-doctor` flags `~8.24.0` as incompatible.
  Compatibility wins over the frozen number (`AGENTS.md`: re-check every library against the v57
  docs at install time). No behavioural change — D21 / D34 / §33.4 stand: opt-in, default OFF,
  `Sentry.init()` only when `crashReportingEnabled === true`, `beforeSend` scrub unchanged. The
  §16.7 risk list already anticipated install-time version corrections. No linked `SPEC-UI-UX.md`
  change.

- **CR-3** (2026-09-01, `SPEC/PLAN.md` §12 step 4 — native SMS pipeline) — three build-time
  corrections, **no behavioural change**:
  1. **`SMS_INGEST_TASK` is registered with `AppRegistry.registerHeadlessTask`, not
     `TaskManager.defineTask`.** §16.4 / §17.2 described *both* background tasks as
     `TaskManager.defineTask`, but §17.6 already mandates the native side be a
     `HeadlessJsTaskService` — and `expo-task-manager` ships **no** SMS `TaskConsumer`, so
     `defineTask` cannot receive that event. The RN headless-task API is the mechanism that
     pairs with `HeadlessJsTaskService` (native task name `CoinflowSmsIngest`). The
     **`NOTIFICATION_RESPONSE_TASK` is unchanged** — still `TaskManager.defineTask` +
     `Notifications.registerTaskAsync` (§17.2 / §31). Both are still registered at module scope
     in `src/services/tasks/index.ts`, imported first from the new `index.js` app entry
     (`package.json` `"main"` changed `expo-router/entry` → `index.js`, which does
     `import './src/services/tasks'; import 'expo-router/entry';`).
  2. **`android.allowBackup: false` moved** from the `expo-build-properties` plugin config to the
     first-class `expo.android.allowBackup` field. SDK 57's `expo-build-properties` no longer
     reads `allowBackup`; the field is the supported path. D21 stands — verified
     `android:allowBackup="false"` in the prebuilt `AndroidManifest.xml`.
  3. **`package.json` `android` / `ios` scripts** rewritten by `expo prebuild` to `expo
     run:android` / `expo run:ios` (from `expo start --android/-ios`). Consistent with §17.6 —
     Expo Go no longer runs CoinFlow from this step on; local dev is a dev-client build.

  Step 4 ships the module + plugin + task registration and a **skeleton** `SMS_INGEST_TASK`
  (sender-present check → `ensureMigrated()` → one bare `pending` Suggestion via
  `suggestionRepo.insertIfNew`, guarded by a `sha256(sender|minuteBucket)` key). The sender
  seed (§17.3.1), domain parser (§23), transaction/ignore gate (§17.3.3), rule match
  (§17.3.6), notification post (§17.3.7 / §31) and self-heal (§17.3.8) remain step 5. No linked
  `SPEC-UI-UX.md` change.

- **CR-4** (2026-09-03, structural audit — `SPEC/PLAN.md` §9.1's own definition-of-done pass
  turned up two screen-ownership gaps in §3's feature list) — **added F6.5 and F8.5; fixed two
  staleness/documentation bugs.** No behavioral or visual change — `SPEC-UI-UX.md` already fully
  specs every screen touched here (§6.2 Home, §6.13/§6.14 Settings); this CR only assigns them an
  owning `F#` on the implementation side, since neither had one:
  1. **F6.5 — App shell & Home (new, P0).** The `(tabs)` navigation shell + the real Home screen
     (§30.4) had a complete data/state-binding spec and `UI-010..014`/`IMP-020`/`D2` acceptance
     criteria, but no feature in §3 claimed "build this screen" — every implementation pass
     through F1–F11 correctly deferred it as "a much larger, separate feature" (see
     `SPEC/traceability.md`'s F4/F11 notes) and it was never picked up. Slotted between F6 and F7
     per the user's direction — it unblocks F7's Home-count surfacing and is a prerequisite for
     any tab-hosted screen (F9's Analytics, F8.5's Settings).
  2. **F8.5 — Settings (new, P1).** Same failure mode: the Settings hub + 4 of its 5 subpages
     (Payment methods, SMS & notifications, Data, About — §30.15/§30.16) were fully specced with
     `IMP-040..045` / `UI-064`/`UI-065` acceptance criteria but had no owning feature; only
     Settings › Account rules was explicitly claimed, by F8. Given its own numbered slot rather
     than folded into F8, keeping account-memory business logic separate from a mostly-static
     config screen (user's call).
  3. **F6's icon-library bullet was stale.** It still read "decision deferred... Library TBD...
     Blocking before the design system freezes" — a leftover from before the icon library was
     chosen. The choice was actually made and recorded elsewhere (D33, `SPEC-UI-UX.md` §3.4:
     Lucide) months before this freeze; F6's own text just never got updated to match. Corrected
     to point at the resolution instead of re-describing it as open.
  4. **F5's behavior bullet undersold its own scope.** It said "Open a row → Details" without
     mentioning that Details' primary action is Edit (§6.6/§30.8, and `SPEC/idea.md` #5's "open a
     transaction and edit its details") — Edit Transaction is built and shipped, just not named in
     F5's own one-line description. Added a clause; no scope change.

  `SPEC/PLAN.md` §12 step 5's feature build order and §0's status table are updated in the same
  pass to carry F6.5 / F8.5 and current progress.

- **CR-5** (2026-09-03, F6.5 step 3 — building Home) — **F8.5 gained a bounded housekeeping item.**
  Building Home's permission banner introduced a shared `usePermissionStatus` hook
  (`src/hooks/use-permission-status.ts`); Review Queue (F11) already had its own older, SMS-only
  inline version of the same check, predating that hook, now a small duplication. Rather than leave
  it as an unbounded "worth doing sometime" note (which `SPEC/PLAN.md` §9.1 point 3 treats as scope
  silently dropped), F8.5's own text now names it directly: F8.5 builds Settings › SMS &
  notifications, which needs the same live-permission read Review Queue already does inline, so
  swapping Review Queue onto the shared hook is folded into that pass, not deferred past it. No
  behavior change to either screen today; `SPEC/traceability.md`'s F6.5 entry records the finding.
  No linked `SPEC-UI-UX.md` change.

- **CR-6** (2026-09-03, F7 — Uncategorized handling) — **F7's own bullet split explicitly, with a
  matching pointer added to F9.** Building F7 surfaced that its "Analytics row / slice" clause
  can't be built before F9's Analytics screen exists — not new information (F9 already specs the
  row in §26.4/§26.8), but F7's text didn't say so itself, so the boundary lived only in a
  session's memory. Both features now name the split directly and point at each other, per
  `SPEC/PLAN.md` §9.1 point 3's "a deferral needs a trigger, not just an implicit later." No
  behavior or visual change to either feature's already-frozen requirements — this CR only makes
  an existing dependency explicit in the text. No linked `SPEC-UI-UX.md` change.

- **CR-7** (2026-09-04, closing the D34 implementation gap) — **Sentry crash reporting actually
  wired up** (`src/lib/log.ts`, `src/services/crash/index.ts`, `migration-gate.tsx` startup
  arm/disarm, the Settings › Data toggle) — the native/config-plugin scaffolding from CR-2 existed
  but `Sentry.init()` was never called anywhere, so nothing transmitted regardless of the setting.
  §33.4's `beforeSend`/`beforeBreadcrumb` table implemented as specced, fail-closed. **Behavioural
  deviation, at the user's explicit request:** §33.4's Disclosure row said crash reporting needs
  **no onboarding step** because nothing transmits by default; a third onboarding `PermissionCard`
  (`permissions.tsx`, step 2) was added anyway, offering the same opt-in earlier rather than only
  from Settings › Data. This doesn't weaken the default-OFF guarantee — the card just writes the
  same setting a Settings toggle would, no OS dialog, not auto-fired by "Continue". Full detail,
  including what was deliberately left out (the §32.3 error-boundary system; the §33.2(b)
  no-network grep test), in `SPEC/traceability.md`'s "Sentry crash reporting wired up" entry. No
  linked `SPEC-UI-UX.md` change — §6.1's spec doesn't enumerate the permission cards by name or
  count.

- **CR-8** (2026-09-04, closing the §32.3 gap CR-7 flagged) — **the root error boundary built**
  (`src/features/app-shell/root-error-boundary.tsx` + `recovery-screen.tsx`). Designed first as
  three options in `design-prototype/01-midnight/recovery-screens.html` (not yet a
  `SPEC-UI-UX.md` screen); user picked **Option B** (reassurance headline + a collapsible
  technical-details disclosure carrying the real Sentry event id, never a placeholder — dropped
  only the prototype's redundant reassurance footer line). §32.3's own "Root boundary" bullet
  rewritten in place to match what actually shipped and to drop its stale `expo-updates
  reloadAsync` prose (superseded by the same `reloadAppAsync()` fix already made for
  `migration-gate.tsx`, noted as stale back in that post-freeze fix). `src/services/crash/index.ts`
  gained `captureBoundaryError()`, sharing its scrub/send pipeline with the existing generic
  `capture()` via a new internal `sendToSentry()`. New dependency: `expo-clipboard` (Copy
  details) — needs a native rebuild before it works on a real device. Full detail in
  `SPEC/traceability.md`'s "Root error boundary built" entry, including a **test-suite flakiness**
  note unrelated to this change ("flaky" describes a test that sometimes passes and sometimes
  fails against the exact same, unchanged code — usually from a timing assumption or shared state
  between tests rather than a real bug, and is called out specifically so it isn't mistaken for
  one). No linked `SPEC-UI-UX.md` change — the screen isn't in it yet;
  worth a follow-up CR there if/when it's folded in.

- **CR-9** (2026-09-04, closing the remaining §32/§33 deferrals CR-7/CR-8 flagged, minus the
  screen/sheet-level error boundaries, left alone per explicit instruction) — three items built:
  (1) **§32.3's "Export a copy" escape hatch** — `exportRawDatabaseCopy()` in
  `src/features/settings/export.ts`, a raw filesystem copy of `coinflow.db` (not a row-level
  export, since a DB that won't open can't be read through Drizzle at all), wired into
  `migration-gate.tsx`'s error screen as a second text action; doesn't bundle the `-wal`/`-shm`
  sidecars (documented simplification). (2) **§33.2(b)'s no-network grep test** —
  `src/__tests__/no-network.test.ts`, scanning `src/domain`/`db`/`features`/`services` (excluding
  `src/services/crash/`) for a real `fetch(`/`XMLHttpRequest`/`WebSocket`/`axios` call, one
  assertion per file. (3) **`@types/node` added as a devDependency** plus an explicit
  `"types": ["node", "jest"]` in `tsconfig.json` — the no-network test's `fs`/`path` imports
  didn't typecheck without it; verified with a full-project typecheck afterward, clean. Full
  detail, including a re-check of the test-suite flakiness (reproduced with the new test
  excluded — confirmed unrelated), in `SPEC/traceability.md`'s "Closing the remaining §32/§33
  deferrals" entry. No linked `SPEC-UI-UX.md` change — none of the three touch UI.

- **CR-10** (2026-09-06, on-device troubleshooting — no SMS notification on a Moto Edge 60 Pro,
  Android 16) — **found and closed a real detection gap: Truecaller can silently swallow the
  `SMS_RECEIVED` broadcast before CoinFlow's receiver ever runs.** Root-caused on-device via
  `dumpsys activity broadcasts history` (an identical bank SMS was delivered to CoinFlow's
  receiver and correctly produced a Suggestion + notification with Truecaller absent; with it
  present, the receiver was never invoked at all — no crash, no log, nothing in the §32 matrix,
  because nothing ran). Full design in the new **§17.8**; summary: (1) `<receiver>` priority raised
  `999` → `2147483647` to match the ceiling Truecaller/Google Messages already use (§17.6) — a
  partial mitigation only, Android doesn't define same-priority ordering; (2) the real fix is a new
  **reconciliation sweep** — `getRecentInboxMessagesAsync()` (new native method, §17.6) plus
  `reconcileMissedSms()` (new, `src/services/tasks/sms-reconcile.ts`), triggered on app launch and
  `AppState → active` from `src/app/_layout.tsx`, feeding any missed message from a fixed 48h
  lookback through the **same, unmodified** `smsIngestTask` pipeline (§17.3) rather than a parallel
  one. No new background scheduler — stays inside the existing lazy/on-open recovery model
  (§17.0 rule 3, §31.8). Explicitly does **not** also fix `reconcile.ts`'s own separately-flagged
  gap (missing `AppState`/launch wiring for `reconcileNotifications()`) — left alone, out of scope,
  called out in §17.8 so the two aren't conflated later. No linked `SPEC-UI-UX.md` change — nothing
  user-visible beyond a Suggestion that would otherwise have been silently missed now appearing.

- **CR-11** (2026-09-06, same-day refinement of CR-10, user's explicit call) — **split
  reconciliation into two triggers with two notification behaviors, and added the second trigger.**
  Full design in the new **§17.9**; summary: `smsIngestTask` gains a `notify` option (default
  `true`, so the real broadcast path is unaffected) that skips *both* the notification post (step 7)
  and self-heal (step 8) when `false` — skipping only step 7 would be immediately undone by step 8,
  whose job is exactly "post for every pending Suggestion missing one." The existing app-open/
  foreground sweep (§17.8's `SmsReconciler`) now calls it with `{ notify: false }` — the user is
  already looking at the app, so a caught message lands quietly in the Review Queue instead of
  pushing a notification. A **new** periodic `expo-background-task` trigger
  (`SMS_RECONCILE_TASK`, `src/services/tasks/index.ts`, package-default ~12h interval) calls it
  with `{ notify: true }`, since that one fires when the user isn't necessarily looking at
  anything. Explicitly does **not** reopen D23 (which rejected `expo-background-task` for the
  *primary* while-killed detection path over latency/reliability) — this is a third-string,
  opportunistic backstop behind two faster paths, where "eventually" is an acceptable answer; §17.9
  spells out why the two aren't in tension. New dependency: `expo-background-task` (`npx expo
  install`, its own config plugin auto-added to `app.json`) — no hand-rolled native code, D18/D24
  stand. No linked `SPEC-UI-UX.md` change — the Review Queue screen is unchanged.

- **CR-12** (2026-09-07, generalizing CR-10's on-device troubleshooting into a reusable path — the
  Truecaller bug was only root-caused because the affected phone could be physically brought in
  for `adb dumpsys` inspection; this closes that dependency for future device-specific reports) —
  **added a manual "Send diagnostics" export.** Full design in the new **§17.10** (pipeline-health
  settings) and the amended §32.1/§32.2 (E21)/§30.16/§33.1; summary: (1) two new read-only
  `appSettings` signals — `smsLastRealtimeInvokedAt` (stamped when Android actually invokes the
  real-time headless task, §17.10) and `smsLastReconcileSweepAt`/`smsLastReconcileMatchCount`
  (stamped on every successful reconciliation sweep, §17.8/§17.9) — answer, from an exported file,
  the exact question `dumpsys` answered on-device for CR-10; (2) `log.ts` gains a bounded 50-entry
  in-memory ring buffer of scrubbed `warn`/`error` events, unconditional on
  `crashReportingEnabled` (§32.1), so a report has *something* even though crash reporting defaults
  off for everyone; (3) `sendDiagnostics()` (new, `src/features/settings/diagnostics.ts`) bundles
  device info, live permission state, the §17.10 settings, and the ring buffer into a JSON file,
  shared via the identical cache-write-then-`Sharing.shareAsync` pattern the three existing data
  exports already use (§33.1) — a new **Send diagnostics** row on Settings › Data (§30.16). New
  dependency: `expo-device` (`npx expo install`) — `Platform.OS`/`Platform.Version` alone can't
  distinguish OEMs, which is the entire point. **Explicitly does not require a §33.2 no-network
  policy change** — `Sharing.shareAsync` is user-driven and already outside `no-network.test.ts`'s
  scope. **Explicitly out of scope:** any automatic/background telemetry to a backend for a beta
  tester cohort — that idea was discussed and deliberately deferred, not built; this CR is the
  manual, pull-only tier only. No linked `SPEC-UI-UX.md` change beyond the one new Data-screen row.

- **CR-13** (2026-09-18, on-device testing; paired with `SPEC-UI-UX.md` §9 CR-2) — **onboarding
  crash-report opt-in prompt + three small polish fixes.** (1) `permissions.tsx`: **Continue**, after
  the SMS/notification OS prompts, shows a `ConfirmDialog` "Send crash reports?" (Enable crash
  reports / Not now) unless `crashReportingEnabled` is already true; confirming writes the setting
  and arms Sentry (same path as the card), "Not now" advances with nothing enabled. Amends CR-7's
  "not auto-fired by Continue": still never enabled without an explicit tap, D34's default-OFF
  unchanged. `ConfirmDialog` gains an optional `cancelLabel` prop. (2) New
  `src/ui/date-time-picker.tsx` (hand-rolled Monday-first calendar grid + hour/minute stepper, no
  native dependency) replaces the typed date/time fields in `transaction-sheet.tsx`. (3) Parser:
  `extractAccount` name captures stop at `;` and strip trailing punctuation (regression fixture
  `hard-semicolon-after-name`). (4) `SuggestionCard` dismiss icon `more-vertical` → `x`. (5) `SheetHost`: `handleDismiss` read a stale
  `current` from gorhom's captured `onDismiss` and re-presented the sheet — after every swipe-down, and
  after Cancel (the sheet came back empty, or with the keypad pushed off-screen). It now reads the live
  registry and routes user dismissals through `requestClose` (the category picker returns to its
  parent); closing for good also resets the shared Add/Edit/Confirm draft. Found and verified on a Samsung SM-S711B. No
  dependency, permission, or schema change.

- **CR-14** (2026-09-18, paired with `SPEC-UI-UX.md` §9 CR-3) — **app icon + splash assets.**
  `assets/images/{icon,android-icon-foreground,android-icon-background,android-icon-monochrome,
  splash-icon,favicon}.png` regenerated from the Manrope Bold ₹ glyph (rendered from
  `@expo-google-fonts/manrope`'s `Manrope_700Bold.ttf`, non-zero winding fill; 1024px icon, 512px
  splash, 48px favicon). `app.json`: `android.adaptiveIcon.backgroundColor` `#E6F4FE` → `#0B0B0C`;
  `expo-splash-screen` `backgroundColor` `#208AEF` → `#0B0B0C`, `imageWidth` 76 → 200.
  `AnimatedSplashOverlay` (`src/components/animated-icon.tsx`) now renders `splash-icon.png` at
  200×200 on `#0B0B0C` instead of `expo-logo.png` on `#208AEF`, matching the native splash exactly
 . `android/` is CNG output — needs
  `npx expo prebuild --clean` for the new icons to land. iOS `expo.icon` left as-is (iOS is a stub
  target, D3). No dependency, permission or schema change.

- **CR-15** (2026-09-19, review of the missed-SMS backstop's real cadence) — **background reconcile now runs at a 3-hour minimum interval with no network requirement.** `registerTaskAsync(SMS_RECONCILE_TASK)` passed no options, so `expo-background-task` used its Android default of once every 24h (its doc-comment says 12h; the Kotlin constant is `60L * 24L`), and its scheduler hard-codes `NetworkType.CONNECTED`, so the sweep could not run offline even though it only reads the local SMS store and writes local SQLite. (1) `src/services/tasks/index.ts`: `minimumInterval: SMS_RECONCILE_INTERVAL_MINUTES` (180). (2) New `patches/expo-background-task+57.0.16.patch` (applied by `patch-package` on install and in CI) drops the network constraint from `BackgroundTaskScheduler.kt`. Still only a minimum — Android Doze/App Standby may stretch it — and it only runs while the app is backgrounded (the library reschedules ~1h later if foregrounded). Needs a native rebuild (`npx expo prebuild --clean`) to take effect. No permission or schema change; `no-network.test.ts` unaffected. *(The 3h interval was raised to 12h by CR-16.)*

- **CR-16** (2026-09-19, closing the Truecaller-class detection gap properly) — **SMS-store watcher added, background sweep interval set to 12h.** Full design in the new **§17.11**; summary: (1) a `JobScheduler` content-trigger job on `content://sms` (`SmsStoreJobService`, `SmsStoreTrigger`, module function `armSmsStoreTrigger`, config-plugin `<service … BIND_JOB_SERVICE>`) starts the existing headless host with `task=store`, which runs the §17.8 sweep with a 6h lookback and `notify:true` — catching a message whose `SMS_RECEIVED` broadcast another app aborted, within seconds when the phone is awake (later in Doze); it re-arms itself each run and is re-armed on every JS start, app launch/foreground and periodic task because Android drops it on reboot. (2) **Amends CR-15:** the periodic `expo-background-task` interval goes **3h → 12h** (`SMS_RECONCILE_INTERVAL_MINUTES = 12 * 60`) — with the store watcher doing the real-time catching, that task is a watchdog + last-resort net, so a shorter interval buys little battery-for-benefit; the no-network-constraint patch from CR-15 stands. (3) "Which path caught it" counters (`smsCaught*`) + `smsLastStoreTriggerAt`, surfaced in Send Diagnostics (`pipelineHealth.caughtBy`, `lastStoreTriggerAt`). (4) `reconcileMissedSms` gains `source` / `lookbackMs` options and awaits `ensureMigrated()` first. New native code (Kotlin) — needs `npx expo prebuild --clean` + a native rebuild. No new permission, no schema change. Not covered: RCS-only messages (never in the SMS store); a notification-listener path was considered and deferred. No linked `SPEC-UI-UX.md` change.

- **CR-17** (2026-09-19, V2 planning — `SPEC/V2-PLAN.md`; linked `SPEC/SPEC-UI-UX.md` §9 CR-4) — **Split
  payments: data model and logic.** New Part III §38–§41 and §43: five additive tables (`person`, `split`,
  `split_share`, `settlement`, `split_request_in`; migration `0002`), pure domain modules for share maths /
  effective amounts / settlement matching, and the analytics changes (§41). Requirements `IMP-070`–`IMP-076`,
  `IMP-083`–`IMP-089`. Two deliberate refinements of V2-PLAN §2.2: (1) **no stored `myShareMinor` or status
  columns** — your share and every status are derived (no drift, D36); (2) a settled credit stays `type=income`
  and analytics nets the settled amount, instead of re-typing it `reimbursement`, so a *partly* used credit
  works with one mechanism (D38; `reimbursement` stays reserved). No V1 table changes.

- **CR-18** (2026-09-19, V2 planning; linked UI-UX CR-4) — **Split-request messaging.** §42: SMS format
  (`{cf1|ref|paise|note}` token in human-readable text), send path (`SmsManager`, default SIM, per-recipient
  results, pre-filled-SMS-app fallback), receive path (a request branch in `smsIngestTask` ahead of the bank
  sender gate, numeric senders only), trust rules, notification channel `split-requests` with Accept / Reject.
  Requirements `IMP-078`–`IMP-082`, `IMP-088`, `IMP-098`. New permissions `SEND_SMS`, `READ_CONTACTS` (§33.6).

- **CR-19** (2026-09-19, V2 planning; linked UI-UX CR-5) — **Home-screen widgets.** §44: three
  `AppWidgetProvider`s in `modules/coinflow-sms` (native Kotlin `RemoteViews`; **provisional pending the phase-0
  spike**, D42), a JSON snapshot in SharedPreferences published by JS, deep links `coinflow://add` /
  `review` / root, hide-amounts, month-rollover staleness. Requirements `IMP-090`–`IMP-097`. **Gated on the
  design approval `UI-099`** — no widget code before it.

---

# Part III — V2 technical design (CR-17 … CR-19, 2026-09-19)

> Part III extends the frozen design; it does not rewrite it. Read it against §17 (architecture), §19 (data),
> §21 (data access), §26 (analytics), §31 (notifications), §33 (security). Section numbers continue from §37.

## 38. V2 overview, decisions & features

### 38.1 Decisions (D36–D46)

| # | Decision | Note |
|---|---|---|
| D36 | Split state is **derived**: your share = amount − Σ non-waived shares; share status from Σ settlements; split open/settled from its shares. Only `split`, `split_share.amountMinor`, `waivedAt`, `settlement` are stored. | Refines V2-PLAN §2.2 |
| D37 | One `settlement` table serves both sides, linking a transaction to **either** a `split_share` (money coming to you) **or** a `split_request_in` (money you owe) — `CHECK` exactly one is set. | |
| D38 | A credit that settles shares keeps `type=income`; analytics nets Σ settlements out of income. `reimbursement` stays reserved. | Partial use works |
| D39 | Request text = readable sentence + a machine token `{cf1\|ref\|paise\|note}`; ASCII/GSM-7 only ("Rs", not "₹") so it stays in one 160-char segment. | §42.1 |
| D40 | A request is accepted only from a **numeric** sender (a phone number). Alphanumeric senders (banks) are never requests. | Anti-spoof, §42.4 |
| D41 | Requests are sent from the **default SIM**. | Open item — flippable |
| D42 | Widgets: **native Kotlin `RemoteViews`** in `modules/coinflow-sms`, fed by a JSON snapshot in SharedPreferences. **Confirmed by the phase-0 spike** (§45.5). | §44.1 |
| D43 | Widget period = the current calendar month (same as Analytics "This month"). | |
| D44 | Widget "Hide amounts" default **off**. | Open item — flippable |
| D45 | Contacts via `expo-contacts`, optional; verify the SDK-57 version at install (§16.7 rule). | |
| D46 | Nothing about a request is ever automatic: no auto-accept, auto-pay, auto-reply, or auto-settle. | Trust rule |

### 38.2 Features

| ID | Feature | Pri | Ships |
|---|---|---|---|
| **F13** | Split a transaction between people (manual, local) — Split sheet, people, effective expense, badges | P0-V2 | v2.0 |
| **F14** | Settlements & merge — receivables/payables, Merge sheet, suggested match | P0-V2 | v2.0 |
| **F15** | Split-request messaging — send, receive, notification, Unattended queue | P0-V2 | v2.0 |
| **F16** | Home-screen widgets — Money summary, Queued transactions, Quick add | P1-V2 | v2.0 (design-gated) |
| F17 | Automatic split detection | P2 | **v2.1 — not in this amendment** |

### 38.3 Screens ↔ requirements
UI-070…UI-081 (`SPEC-UI-UX.md` §6.17–§6.21, §6.24) ↔ IMP-070…IMP-089, 098 · UI-090…UI-099 (§6.22–§6.24) ↔
IMP-090…IMP-097. The matrix rows are in `SPEC/traceability.md` ("V2").

## 39. Data model (V2 — migration `0002_v2_splits`)

Conventions of §19.0 apply (paise integers > 0, epoch-ms UTC timestamps, UUIDv4 ids, `PRAGMA foreign_keys=ON`).
**Additive only** (IMP-086): no existing table or column changes.

### 39.1 `person`
| Field | Type | Null | Notes |
|---|---|---|---|
| `id` | text uuid | no | PK |
| `displayName` | text | no | as typed / from contact; never empty (falls back to the number) |
| `phoneKey` | text | yes | **UNIQUE** when not null — last 10 digits of the mobile number (India-only, D3); the identity |
| `phoneDisplay` | text | yes | `+91XXXXXXXXXX` — the form used to send |
| `contactRef` | text | yes | opaque device-contact id, only if picked from contacts |
| `source` | text `contact`\|`manual`\|`sms` | no | `sms` = created when a request arrived from an unknown number |
| `createdAt`, `updatedAt` | integer ms | no | |

### 39.2 `split`
`id` (PK) · `ref` text **UNIQUE** (6 chars, base32 `a-z2-7`, generated; quoted in the SMS token) · `transactionId`
text FK → `transaction.id` **ON DELETE CASCADE**, **UNIQUE** (one split per transaction) · `createdAt` · `updatedAt`.
No amount, no status — both derive (D36).

### 39.3 `split_share`
`id` (PK) · `splitId` FK → `split.id` **CASCADE** · `personId` FK → `person.id` **RESTRICT** · `amountMinor` integer
> 0 · `requestState` text `not_sent`\|`sent`\|`failed`\|`opened_in_sms_app` (default `not_sent`) ·
`requestSentAt` integer ms null · `requestedAmountMinor` integer null (what the last request said — powers
"Changed since requested") · `waivedAt` integer ms null · `createdAt` · `updatedAt`.
Index `(splitId)`, `(personId)`. `UNIQUE (splitId, personId)`.

### 39.4 `split_request_in` (the received side)
`id` (PK) · `fromPhoneKey` text not null · `fromPersonId` FK → `person.id` **SET NULL** · `fromLabel` text (the
name/number shown at receipt) · `remoteRef` text (the sender's `ref`) · `amountMinor` integer > 0 · `forNote`
text null (≤ 24 chars) · `receivedAt` integer ms · `status` text `unattended`\|`accepted`\|`rejected`\|`withdrawn`
· `updatedAt`. **UNIQUE `(fromPhoneKey, remoteRef)`** (idempotent receipt, IMP-080). `rejected` rows are kept as
hidden tombstones (so a repeat doesn't re-notify) and purged 30 days after `updatedAt` (§20.6 pattern).

### 39.5 `settlement`
`id` (PK) · `shareId` FK → `split_share.id` **CASCADE** null · `requestId` FK → `split_request_in.id` **CASCADE**
null · `transactionId` FK → `transaction.id` **CASCADE** not null · `amountMinor` integer > 0 · `createdAt`.
`CHECK ((shareId IS NULL) <> (requestId IS NULL))` (D37). Index `(transactionId)`, `(shareId)`, `(requestId)`.
Meaning: "`amountMinor` of `transactionId` settled this share/request" — the sentence shown in Details.

### 39.6 Migration & guards
Generated with `drizzle-kit generate` (§20.3) as `0002_…`; `src/db/schema.ts` gains the five tables and inferred
types. A V1-database snapshot test (IMP-086) opens a fixture DB made by migrations `0000`–`0001` (the V1 set), runs `0002`, and asserts
all V1 reads are byte-identical. **Clear all data (§20.7)** and **Export (§20.8)** are extended to the new tables
(IMP-087); `search text` (§19.6) is unaffected. `app_setting` keys added: `splitYourName`,
`widgetHideAmounts`, `widgetSnapshotAt`.

## 40. Domain logic (pure, `src/domain/`, unit-tested first)

### 40.1 `split.ts`
- `equalShares(totalMinor, peopleCount)` → `{ you, each[] }` — divides in whole paise; the remainder goes to
  **you** (IMP-071). Example: ₹100 among you + 2 → you ₹34, others ₹33 each.
- `percentToMinor(totalMinor, percents[])` → paise by **largest remainder**; sums to `totalMinor` exactly (IMP-072).
- `validateSplit(totalMinor, shares[])` → `{ ok, yourMinor, remainingMinor }` enforcing IMP-070.
- `effectiveAmount(txn, splitShares, settlements)` → debit: `amount − Σ(non-waived shares)`; credit: `amount −
  Σ(settlements)` (IMP-073/074). Waived shares count as **yours** (you absorbed them).
- `shareState(share, settledMinor)` → `waived | settled | partial | pending`; `splitState(shares)` → `open | settled`.
- `recomputeYourShare(newAmountMinor, shares[])` → for IMP-089.

### 40.2 `settlement.ts`
`allocate(txnAmountMinor, alreadyAllocated, picks[{targetId, remainingMinor, requestedMinor}])` → per-target
amounts each ≤ remaining and Σ ≤ unallocated (IMP-075); rejects anything that would exceed. No leftover output —
what is not allocated is simply not allocated.

### 40.3 Person identity — `person.ts`
`normalizePhone(raw)` → `{ phoneKey, phoneDisplay } | null` (strips spaces/dashes/`+91`/`0`; 10-digit mobile
only). Two inputs with the same key are one person (IMP-077).

### 40.4 Suggested settlement — `suggest-settlement.ts`
Input: a transaction + open candidates (shares for a credit, requests for a debit). Output: an ordered list plus an
optional `best`. `best` exists only when exactly one candidate's remaining amount **equals** the transaction's
amount and (when the transaction has an `account`) that candidate's person name is a normalised-substring match
(§24 normaliser reused); otherwise `best` is null and the list is ordered by |remaining − amount|. Pure; never
writes (IMP-085).

## 41. Analytics changes (extends §26)

All of §26's aggregates switch from `amountMinor` to an **effective** amount; `analyticsRepo` gains two reusable
SQL fragments and every statement uses them:

```sql
-- effective debit amount (spending): amount minus non-waived shares
t.amountMinor - COALESCE((SELECT SUM(ss.amountMinor) FROM split sp
                          JOIN split_share ss ON ss.splitId = sp.id AND ss.waivedAt IS NULL
                          WHERE sp.transactionId = t.id), 0)
-- effective credit amount (income): amount minus settlements recorded against it
t.amountMinor - COALESCE((SELECT SUM(st.amountMinor) FROM settlement st
                          WHERE st.transactionId = t.id AND st.shareId IS NOT NULL), 0)
```

- **Spent / Income / Balance** (§26.1, §26.2, the arc §6.10): built on the effective amounts. **Balance =
  Income − Spent is therefore "effective"** — outstanding receivables are not in it (they are shown separately as
  "Owed to you").
- **A debit that settles a request** (`settlement.requestId`) does **not** reduce spending — it is your genuine
  expense (your share of what someone else paid). Only `shareId` settlements net income.
- **By category (§26.4), Largest expenses (§26.5), Daily series (§26.6), Week mode (§26.7), MoM deltas
  (§26.3), running balance (§27.5)** all use the same fragments. Rows whose effective amount is 0 are dropped
  from "Largest expenses".
- **Fast path:** when the `split` table is empty (every V1 user), the fragments collapse to `t.amountMinor`
  (`COALESCE(…,0)` over an empty subquery) — IMP-073 requires identical V1 results, asserted by re-running the
  V1 `analytics.test.ts` fixtures unchanged.
- New reads: `owedToYouMinor()` = Σ over non-waived shares of `max(0, amount − Σ settlements)`;
  `youOweMinor()` = the same over `accepted` requests; both drive Home (§6.2) and Splits (§6.19).

## 42. Split-request messaging

### 42.1 Format (v1)

```
[<Name> requests ]Rs 450.00 for <note> (CoinFlow split). {cf1|ab12cd|45000|Momos}
```
- The sentence is for humans (works without CoinFlow); `<Name>` is the optional setting `splitYourName`; the
  amount is `Rs` + rupees with 2 decimals (never `₹` — not GSM-7, would force UCS-2 and halve the length).
- The **token** is the only part that is parsed: `\{cf1\|([a-z2-7]{6})\|(\d{1,9})\|([^|{}]{0,24})\}` — `ref` =
  the `split.ref`; the number is **paise**; `note` sanitised: non-GSM-7 characters, `| { }`, and newlines
  removed, trimmed to 24 chars (empty allowed).
- **Withdraw:** the same token with amount `0`. **Update:** same `ref`, new amount (IMP-080).
- Domain module `src/domain/split-message.ts`: `encodeRequest({ name?, ref, amountMinor, note })` (asserts ≤ 160
  chars, else truncates the note first) and `decodeRequest(body)` → `{ ref, amountMinor, note } | null`. Round-trip
  and adversarial fuzz tests (IMP-078/079).

### 42.2 Receive (F15)
`smsIngestTask` (§17.3) gains a branch **before** the bank sender gate (§23.2):
1. If the SMS's `address` is **numeric** (≥ 10 digits after stripping `+`/spaces) — D40 — and `decodeRequest`
   matches → `receiveRequest()`; **stop** (never a bank suggestion — IMP-079). Otherwise fall through to the
   unchanged V1 path.
2. `receiveRequest`: `normalizePhone(address)` → `phoneKey`; upsert by `(fromPhoneKey, remoteRef)`:
   new → insert `unattended` + post the notification (§43.4); existing `unattended|accepted` with a different
   amount → update; amount `0` → `withdrawn`; existing `rejected|settled` → ignore. Amount bounds: 1 paise …
   ₹10 lakh (`100_000_000` paise), else ignored. **Rate limit:** ≤ 5 new requests per sender per hour and ≤ 100
   `unattended` in total; excess is dropped silently.
3. Person: link to an existing `person` by `phoneKey`, else create one with `source='sms'` (name = the number).
4. **Never the Sent box:** ingest by broadcast already only sees incoming; the reconcile/store-watcher sweeps
   (§17.8, §17.11) read the **inbox** only — a test asserts that a locally sent request text is not re-ingested
   (IMP-079).
5. Stored fields: `ref`, `amount`, `note`, sender number — never the body (IMP-088, P-9).

### 42.3 Send (F15)
New native function in `modules/coinflow-sms`: `sendSms(phone: string, text: string): Promise<'sent' | 'failed'>`
using `SmsManager` for the **default SIM's subscription** (D41) with `sentIntent` → the promise resolves on the
system result, timing out at 30 s as `failed`. Requires `SEND_SMS` (config plugin adds it, §33.6).
- **Orchestration** (`src/services/splits/send-requests.ts`): the split + shares are **written first**, then each
  share is sent sequentially; each result updates `requestState` / `requestSentAt` / `requestedAmountMinor`
  (IMP-081).
- **Fallback** when `SEND_SMS` is denied (or the user picks the fallback): `Linking.openURL('sms:<phone>?body=…')`
  for each recipient one at a time; `requestState = opened_in_sms_app` (we cannot know it was sent).
- Messages sent via `SmsManager` by a non-default SMS app are **not** stored in the phone's Sent box — the UI says
  so (§6.17). **Dual-SIM:** default SIM only in v2.0 (D41).

### 42.4 Trust & abuse rules (summary; §45.1 has the security view)
Untrusted input; numeric senders only; strict regex; bounds; rate limit; the note is rendered as plain text
(no linking, no markup); the requester's number is always shown; no automatic action of any kind (D46); a request
from a number not in **Saved people** is labelled so in the UI.

## 43. App integration (V2)

### 43.1 Repositories (`src/db/repositories/`, `.test.ts` each)
`persons.ts` (find-or-create by `phoneKey`, list, rename, delete-if-unused) · `splits.ts` (`createSplit`,
`replaceShares`, `waiveShare`, `getSplitForTransaction`, `removeSplit`, `listOwed()` grouped by person) ·
`settlements.ts` (`settle(picks, txnId)` — **one DB transaction**, IMP-083 — and `unsettle(ids)` for Undo) ·
`split-requests.ts` (`upsertFromMessage`, `accept`, `reject`, `listByStatus`, `purge`). All follow §21
conventions (sync API, Drizzle, `deletedAt IS NULL` on transaction joins).

### 43.2 State & sheets
- New `SheetRegistry` kinds (§28.2): `split` `{ transactionId }`, `merge` `{ transactionId | shareId | requestId }`.
  The Split sheet mounts **on top** of Confirm/Edit through the existing single-`SheetHost` (D25) and returns
  to the parent on close (same mechanism as the pickers, CR-14 fix).
- Draft state (`useSplitDraft`, zustand, never persisted, §22.2): selected people, mode (₹|%), per-row values,
  custom-edited flags; reset on close (same rule as `useAddSheetDraft`).
- Live queries (§21.7) drive Details' Split card and the Splits page.

### 43.3 Navigation
New route `src/app/splits/index.tsx` (pushed, typed routes). New deep links (extends §28.3):

| Link | Target |
|---|---|
| `coinflow://splits[?tab=requests]` | Splits page (request-notification body tap) |
| `coinflow://add` | Home, then `sheets.open('add')` — a `src/app/add.tsx` redirect route (widget Quick add) |
| `coinflow://review[?open=<id>]` | unchanged — reused by the widgets |
| `coinflow://analytics` | Analytics tab |

### 43.4 Notifications (extends §31)
- **Channel** `split-requests` (importance **DEFAULT**, private lock-screen visibility), created by
  `ensureNotificationChannel` alongside `txn-review` (idempotent).
- **Category** `split-request` with two background actions: `ACCEPT` and `REJECT` (`opensAppToForeground:false`,
  handled by `NOTIFICATION_RESPONSE_TASK` next to `SAVE`/`DISCARD`). Payload `{ kind:'split-request',
  requestId }`.
- **Content:** title `<name|number> requested ₹450`; body `for <note> · CoinFlow split`. Grouping: 2+ ⇒ summary
  `N split requests`. Stale tap: an already-decided request routes to Splits (never to a dead sheet) — the same
  re-read-the-row rule as §31.6.
- Permission off ⇒ silent, exactly as P-7: requests still land in **Unattended** and the Home/Splits badge.

### 43.5 Files
`src/domain/{split,settlement,person,split-message,suggest-settlement}.ts(+test)` · `src/db/repositories/…` (§43.1)
· `src/services/splits/{send-requests,receive-request}.ts` · `src/features/splits/` (Split sheet, People
picker, Merge sheet, Splits page, Details card) · native: `modules/coinflow-sms/android/…/SmsSender.kt`.

## 44. Widgets (F16 — design-gated by UI-099)

### 44.1 Approach (D42, provisional)
Native Kotlin `AppWidgetProvider` + `RemoteViews` XML in `modules/coinflow-sms` (no JS runtime is needed to
draw). **Phase-0 spike** (must finish before this section is frozen): (a) build one provider with a snapshot
round-trip on the real Samsung One UI launcher; (b) evaluate `react-native-android-widget` against SDK 57 / RN
0.86 / new architecture. Decision rule: prefer native unless the library proves compatible **and** materially
cheaper to maintain; record the result here as an addendum to D42.

### 44.2 Snapshot (schema v1 — the only data path)
JS writes JSON to `SharedPreferences("coinflow_widgets")` key `snapshot`:
```json
{ "v": 1, "updatedAt": 0, "periodStartMs": 0, "periodEndMs": 0, "periodLabel": "September",
  "incomeMinor": 0, "spentMinor": 0, "balanceMinor": 0,
  "pending": { "count": 0, "items": [ { "id": "", "amountMinor": 0, "direction": "debit", "label": "" } ] },
  "hideAmounts": false }
```
`items` holds at most 3 (newest first). Numbers are the **effective** month figures (§41), computed by the same
`analyticsRepo` calls as the Analytics card so IMP-096 holds by construction.

### 44.3 Publishing (IMP-090)
`src/services/widgets/publish.ts` → `publishWidgetSnapshot()`: computes the snapshot and calls the native
`publishWidgetSnapshot(json)` (`Function` in `CoinflowSmsModule`), which stores it and sends an
`ACTION_APPWIDGET_UPDATE` to all three providers. **Debounced 1 s**, triggered by: repository writes that change
transactions/suggestions/splits/settlements, the `widgetHideAmounts` setting, app open/foreground
(`SmsReconciler`), and the end of every headless task (`smsIngestTask`, `CoinflowSmsStoreChanged`, the periodic
sweep) — so a detected SMS updates the queue widget with the app closed. Failure is swallowed and logged (never
blocks a write).

### 44.4 Native pieces
- `CoinflowWidgetProviders.kt`: `SummaryWidgetProvider`, `QueueWidgetProvider`, `QuickAddWidgetProvider` (IMP-095).
- Layouts `res/layout/widget_*.xml`, `res/xml/widget_*_info.xml` (min size, `resizeMode`, `previewLayout`,
  `description`), colours from the frozen dark tokens (`theme.ts` values copied to `res/values/colors.xml`, with
  a comment naming the source — one place to update).
- `updatePeriodMillis = 1800000` (30 min floor; Android throttles anyway) as a safety refresh that just re-reads
  the stored snapshot — providers never compute.
- Registration: declared in the module's manifest merged through `app.plugin.js` (same route as
  `SmsStoreJobService`, §17.11); **no new permission** (IMP-097).
- Tap targets (IMP-092): `PendingIntent.getActivity` with `ACTION_VIEW` on the §43.3 links, `FLAG_IMMUTABLE`;
  queue rows carry `coinflow://review?open=<id>`; cold start relies on expo-router's initial-URL handling.

### 44.5 Staleness & rollover (IMP-094)
Each provider compares `now` with `periodEndMs`. If past it, the figures render `—` and the header shows the
current month's name computed natively; the tile stays tappable. The next app open / headless task republishes.
The spike must confirm this on-device (risk: launchers that don't tick the widget after midnight — the 30-min
periodic update covers it).

### 44.6 Hide amounts (IMP-093)
`hideAmounts` is inside the snapshot; providers substitute `••••` for every ₹ figure and never touch labels.
Quick add shows no data.

## 45. Security, permissions, testing, build & release (V2)

### 45.1 Security & privacy (extends §33)
- **P-9 holds:** request bodies are never stored (IMP-088). Contacts data is read on demand for the picker and only
  the chosen name / number is saved as a `person` row; nothing else is copied. Outbound traffic is only the SMS the
  user triggers (`INTERNET` still Sentry-only, §33.2 unchanged).
- Requests are **untrusted** (D40, D46): numeric sender only, strict token, bounds, rate limit, plain-text render,
  never auto-actioned; an attacker can at worst place an *Unattended* row the user may reject.
- Widgets expose data on the home screen: the snapshot lives in the app-private SharedPreferences (not exported),
  `hideAmounts` masks it, and providers are `exported=false` except the required launcher `APPWIDGET_UPDATE`.
- `allowBackup=false` (§33.1) already keeps the new tables out of cloud backup.

### 45.2 Permissions (extends §33.6)
`SEND_SMS` and `READ_CONTACTS` — optional, just-in-time, each with a one-line rationale (IMP-098). Denied ⇒ SMS-app
fallback / manual number entry. No change to onboarding (§30.2).

### 45.3 Testing (extends §34)
- **Unit (first, per the V1 rule):** `split`, `settlement`, `person`, `split-message` (round-trip, fuzz, GSM-7
  check, length), `suggest-settlement` — including remainder/percent property tests (Σ = total for random inputs).
- **Repositories / migration:** `0002` on a V1 fixture (IMP-086), cascades and Undo (IMP-084), one-transaction merge
  (IMP-083), uniqueness of `(fromPhoneKey, remoteRef)` (IMP-080).
- **Analytics:** the existing V1 `analytics.test.ts` fixtures **unchanged** must still pass (IMP-073); new cases:
  split debit, waived share, credit partly settled, debit that settles a request (no change).
- **Ingest:** request branch — numeric vs alphanumeric sender, malformed tokens, own Sent text not re-ingested,
  rate limit; notification actions Accept/Reject headless.
- **Component (RNTL):** Split sheet stages, Remaining/Over gating, Merge caps, Splits segments, Details card.
- **On-device (documented manual QA, §34.5):** real second phone: send → receive → Accept → pay → settle; SEND_SMS
  denied fallback; dual-SIM phone uses the default SIM; widgets on One UI: add, tap targets, cold start, hide
  amounts, month rollover, headless SMS updating the queue widget.

### 45.4 Build & release (extends §35)
`app.json`/plugin: add `SEND_SMS`, `READ_CONTACTS` (via `expo-contacts` plugin), the widget receivers and
resources; `npx expo prebuild --clean` needed once. Version **`2.0.0`** in `app.json` + `package.json`, tag
`v2.0.0` (§35.4–§35.5). Pre-release checklist (§35.7) gains: V1-data upgrade check on the real device, widget
add/remove on the real launcher, second-phone request round trip. **v2.1** (auto split detection) is a separate
CR set and tag.

### 45.5 Phase-0 spike findings (2026-09-19, `SPEC/V2-IMPLEMENTATION-PLAN.md`)

Test device: motorola edge 60 pro, Android 16 (API 36), dual-SIM (one Vi SIM), dev client from `prebuild --clean`.

**0c — Contacts (`expo-contacts`)**
- Version for SDK 57: **`~57.0.4`** (from `expo/bundledNativeModules.json`); `npx expo install` itself fails on this machine
  (npm 11.19 rejects the `--allow-scripts` flag Expo passes), so it is installed with `npm install expo-contacts@~57.0.4`;
  `expo-doctor` reports nothing new about it (its one existing warning is the 19 out-of-date Expo packages).
- **API:** in SDK 57 the package root exports a new object API (`Contact` class) and the old function API throws at runtime.
  The classic `requestPermissionsAsync` / `getContactsAsync` live at **`expo-contacts/legacy`** — the People picker (§43) uses those.
- **Permissions:** the package's config plugin adds **both** `READ_CONTACTS` and `WRITE_CONTACTS`. CoinFlow must only ever
  hold `READ_CONTACTS` (IMP-097/098), so `WRITE_CONTACTS` is removed with `android.blockedPermissions` in `app.json`
  when the plugin is wired in (phase 5). §33.6 already lists READ only.

**0b — Sending SMS (`SmsManager`)**
- `sendTextMessage` from the app works: result callback reports `sent`; the default-SMS-SIM subscription id was resolved
  (`SubscriptionManager.getDefaultSmsSubscriptionId()` → `1`); `SEND_SMS` is a normal runtime permission.
- **Correction to §42.3 / UI §6.17 footnote:** on this device the sent message **is written to the phone's Sent box**
  (`content://sms/sent`, `type=2`). "Don't appear in Messages" is therefore *not guaranteed* — the footnote is dropped
  (UI-UX CR-7). Consequences: the inbox-only rule in §42.2(4) matters (the store-watcher job, §17.11, will fire on
  our own outgoing text; it reads the inbox only, so nothing is re-ingested), and IMP-079's "never parsed from the Sent
  box" stays a required test.
- **Second device (Samsung SM-S711B, Android 16, Jio SIM):** same result — `sent`, default-SMS subscription id **`2`** (so the id is
  device-specific and must always be resolved at send time, never cached), and the text is again stored in the Sent box.
- **Delivery:** the message sent from the Motorola arrived on the second phone (`9845897555`) as readable text.
- **Receive path (verified):** with RCS chats switched off on the sender, a plain SMS from a numeric sender
  (`+919742590888`) reached the Samsung's inbox and **woke `SmsReceiver`, which started
  `CoinflowSmsHeadlessTaskService`** — so the native side sees a person-to-person SMS exactly as it sees a bank SMS. Lesson
  for the product: if the sender's phone delivers the text as **RCS** (Google Messages' default between two Android
  phones) it never becomes an SMS and CoinFlow cannot see it. The request message is sent through `SmsManager` (always
  SMS), so CoinFlow→anyone is fine; the risk is only the *reverse* direction and only for a non-CoinFlow reply. Document
  in Settings › Splits & people help text; nothing to build.
- **Two failures seen in the log (not caused by V2, recorded for the phase-5 verification plan):**
  1. `Cannot start headless task, CatalystInstance not available` (`HeadlessJsTaskContext`) when the SMS arrived while the
     dev-client app was in the background. The **debug dev client does not reliably host headless JS**; the JS half of the
     request branch (§42.2) must therefore be verified on a **release-style build** (the GitHub release APK or
     `assembleRelease`), not on the dev client.
  2. `BackgroundServiceStartNotAllowedException` — the **SMS-store watcher (§17.11, CR-16) failed to start
     `CoinflowSmsHeadlessTaskService` from its `JobService` on Android 16** when the app was backgrounded (triggered by our own
     outgoing text changing `content://sms`). CR-16 was never verified on-device (its own note says so) — this is the first
     evidence it may not work on Android 16. **Action (separate from V2, tracked):** re-test on a release build; if it
     reproduces, CR-16's hand-off from the job to the headless service needs a different mechanism (e.g. run the sweep directly
     from the job's process or use a foreground/expedited job).

**0a — Widget approach (decided: native Kotlin `RemoteViews` — D42 confirmed)**
- **Proven on both phones:** a `RemoteViews` widget in `modules/coinflow-sms` renders on the launcher, is fed only by a JSON string in
  `SharedPreferences("coinflow_widgets")`, redraws when JS publishes a new snapshot (new text verified on the Motorola launcher via
  the accessibility tree), and opens the app when tapped (`coinflow://add`; the route itself is phase-6 work).
- **Library option (`react-native-android-widget` 0.22.1, peer `expo >= 54`) — not built or tested.** Rejected on architecture,
  not on a failed build: it draws widgets by running JS in a headless task, which contradicts IMP-091 ("never start the JS
  engine") and — as failure 1 above shows — headless JS is exactly the fragile part on this hardware. Native Kotlin has none of
  that dependency.
- Kotlin gotcha for phases 5/6: a sync `Function("x") { … return@Function -1 }` in the module DSL crashed the app at start-up
  (`reifiedOperationMarker`); use `AsyncFunction` + `Promise`, as the existing functions do.
- Spike code has been removed from the tree (its logic is described above); phase 6 writes the real providers.

**Outcome:** contacts ✓ (API + permission notes) · SMS send ✓ · SMS receive (native) ✓ · widgets ✓ (native) · two pre-existing
risks logged. Phase 0 is complete; phase 1 (data & domain, no native code) can start.

- **CR-20** (2026-09-19, phase-0 on-device finding) — **SMS-store watcher (§17.11) runs its JS task inside the job, not via `startService`.** On a Samsung SM-S711B / Android 16 the job fired on a change to `content://sms` but the hand-off failed: `ActivityManager: Background start not allowed: service … CoinflowSmsHeadlessTaskService` → `CoinflowSms: Store trigger dropped: BackgroundServiceStartNotAllowedException`, i.e. CR-16's mechanism never worked once the app was idle in the background. `SmsStoreJobService` now hosts the `CoinflowSmsStoreChanged` task through `HeadlessJsTaskContext` (same steps `HeadlessJsTaskService` performs: get `ReactHost`, wait for/`start()` the context, `startTask`, wait for the finish event) and ends the job with `jobFinished`. A second flaw was fixed in the same change: `schedule(force=true)` on the running job's own id cancelled the run (`JobScheduler: Job didn't exist in JobStore`), so the trigger now alternates two ids (`SmsStoreTrigger.rearmFrom`). No JS, permission or UI change. Verified only on a **release-style build** (the debug dev client does not host headless JS reliably — `Cannot start headless task, CatalystInstance not available`).

  **Verified on-device (2026-09-19, Samsung SM-S711B, Android 16, release-style build, app killed and idle):** a real SMS arriving from another phone woke the app, the store job ran once (`SmsStoreJobService` #7301 → re-armed #7302), the job-hosted task stamped `smsLastStoreTriggerAt` and ran the sweep (`smsLastReconcileSweepAt`), and the log shows no `Background start not allowed`, no `Store trigger dropped`, no `JobStore` warning. This also closes the "**Not yet verified on-device**" note on CR-16 for the store watcher's arming/firing (real-bank-SMS catch counts by path are still to be seen in normal use).

### 45.6 As built — phase 1 (data & domain), 2026-09-19

What shipped, and where it differs from the sketch above (the sketch was not wrong — these are refinements found while building):

- **Migration** `src/db/migrations/0002_v2_splits.sql` (generated by `drizzle-kit`, `CREATE` statements only). Schema in `src/db/schema.ts`: `persons`, `splits`, `splitShares`, `splitRequestsIn`, `settlements`. `CHECK` constraints enforce amount > 0 on shares / requests / settlements and "exactly one of `shareId` / `requestId`" on settlements (D37).
- **Domain (pure, `src/domain/`):**
  - `split.ts` — `equalShares(total, n) → { youMinor, eachMinor }` (a single `eachMinor`, since everyone else gets the same), `percentToMinor`, `validateSplit`, `remainingMinor`, `effectiveAmount`, `shareState`, `splitState`, `shareRemainingMinor`, `recomputeYourShare`.
  - `settlement.ts` — `allocate(txnAmount, alreadyAllocated, picks) → { allocations, allocatedMinor, unallocatedMinor }`.
  - `person.ts` — `normalizePhone`, `maskPhone`, `isPhoneNumberSender` (D40).
  - `split-message.ts` — `encodeRequest`, `encodeWithdraw`, `decodeRequest`, `makeRef(randomByte)`, `gsm7Length` (counts `{ } |` as 2 septets), `sanitizeNote` / `sanitizeName`, `formatRs` (Indian grouping), limits `MAX_REQUEST_MINOR` = ₹10 lakh, 24-char note, 20-char name, 480-char incoming, 160 septets. If a request would exceed 160 septets it drops "for <note>" from the sentence, then the name — the token itself is never shortened.
  - `suggest-settlement.ts` — `suggestSettlement(txn, candidates) → { orderedIds, bestId }`, `nameMatches`.
- **Repositories (`src/db/repositories/`, all exported from `index.ts`):** `persons.ts` (`findOrCreatePerson`, `listPersons`, `renamePerson`, `touchPersons`, `isPersonInUse`, `deletePersonIfUnused`), `splits.ts` (`createSplit`, `replaceShares`, `removeSplit`, `waiveShare` / `unwaiveShare`, `setShareRequestResult`, `validateAmountChange`, `getSplit*`, `listOpenShares`, `listOwedByPerson`, `owedToYouMinor`, `splitsForTransactions`), `settlements.ts` (`settle` — one DB transaction; a credit settles shares, a debit settles *accepted* requests — `unsettle`, `listSettlementsForTransaction`, `settledByShare` / `settledByRequest`), `split-requests.ts` (`receiveRequest`, `acceptRequest`, `rejectRequest`, `undoDecision`, `listRequestsByStatus`, `listOpenRequests`, `youOweMinor`, `purgeRequestTombstones`).
- **Receive rules as built (§42.2):** the rate limit counts *all* of a sender's requests in the last hour including rejected tombstones (so rejecting cannot be used to reset it); a repeat of an identical request is `ignored: duplicate`; a request that has been paid against can be neither updated nor withdrawn; a rejected / withdrawn request is never silently reopened.
- **Maintenance:** `clearAllData` deletes the V2 tables children-first; `purge` also expires request tombstones after 30 days (transaction hard-purge cascades to split / shares / settlements through the foreign keys); JSON export carries `people`, `splits`, `splitShares`, `splitRequests`, `settlements` (live transactions and undecided / accepted requests only).
- **Settings keys** `splitYourName`, `widgetHideAmounts`, `widgetSnapshotAt` added to `SettingKey`.
- **Test harness (new, tests only):** `src/db/test-support/memory-db.ts` runs the **real shipped migration files** on Node's built-in SQLite through a small Drizzle adapter, so repository tests execute real SQL — foreign keys, cascades, `UNIQUE` / `CHECK`, transactions — instead of a mock. `migration-v2.test.ts` upgrades a populated V1 database and proves every V1 table reads back identical (IMP-086).
- **Not in phase 1 (by design):** analytics changes (phase 2), any UI (phases 3–4), the SMS ingest branch, notifications, sending (phase 5).

- **CR-21** (2026-09-19, phase 2 — linked UI-UX CR-8) — **Only a debit can be split; analytics as built.** (1) `createSplit` refuses a credit (`RangeError: only a debit … can be split`) — a share means "what someone owes you", which has no meaning for an income (see UI-UX CR-8); credits still *settle* shares. (2) §41's SQL is implemented as `effectiveAmountSql` in `src/db/repositories/analytics.ts` with **fully qualified table names** — Drizzle omits the table qualifier in single-table selects, and inside the correlated sub-selects an unqualified `id` silently bound to `split.id` (found by the real-SQL tests; a mocked test could not have shown it). (3) The "Biggest expenses" rows return the transaction with `amountMinor` **replaced by the effective amount**, so ranking, the shown figure and the Spent total agree. (4) Category breakdown, Biggest expenses and the daily series drop expenses whose effective amount is 0 (a fully covered expense does not appear as a ₹0 row and does not make the previous period "have data").
- **CR-22** (2026-09-20, phase 4 — linked UI-UX CR-10) — **Settlements & the Splits page as built.** Adds `listPaymentCandidates` (settlements repo), `listSettledShares` / `groupOwedByPerson` (splits), `listSettledRequests` (split-requests) and the live hooks `useSplitsOverview` / `useSettlementsForTransaction` (§43.1 is otherwise unchanged); the `merge` sheet takes `{ transactionId }` **or** `{ shareId | requestId | personId }` (§43.2 said `{ transactionId | shareId | requestId }`; `personId` is *Mark all paid…*). No schema change.
- **CR-23** (2026-09-20, phase 5 — linked UI-UX CR-11) — **Messaging as built.** (1) The notification **category id is `splitRequest`**, not `split-request` (§43.4) — camelCase like the existing `txnKnown` / `txnNew`. (2) The **notification is posted by the service layer** (`src/services/splits/receive-request.ts`), not by `receiveRequest()` as §42.2(2) reads: repositories in this codebase stay synchronous and side-effect-free, and the same rule lets the app-open sweep record a request without announcing it (`notify: false`). (3) `sendSmsAsync` **resolves `'failed'` and never rejects** — a missing permission, an exception and the 30 s timeout are all data for the UI. (4) `RequestView` gains `knownPerson` (the sender is a saved person, not one auto-created from the SMS) for the "not in your people" label. (5) `PendingSplit` gains `send`, and `persistSplitDraft` returns the `splitId` so the caller can send for it. (6) `expo-contacts` is wrapped in `src/services/contacts.ts` (+ `.web.ts`) using the SDK-57 **legacy** API (§45.5), and `WRITE_CONTACTS` — which the package's plugin adds — is removed with `android.blockedPermissions` (IMP-097). (7) `TextField` gained `autoFocus` / `onBlur` (its own focus tracking still runs). No schema change.
- **CR-24** (2026-09-20, phase 6) — **Widgets as built.** (1) The snapshot bridge is `publishWidgetSnapshot(json): boolean` on the module (synchronous `Function`, never throws), reached through `src/services/sms.ts` (`publishWidgetSnapshotJson`, + `.web.ts` stub) — `src/` may only import the native module there. (2) Publishing is `src/services/widgets/publish.ts`: `computeWidgetSnapshot` (uses `periodSummaryQuery` — the Analytics card's own query — so Balance = Income − Spent by construction), `publishWidgetSnapshotNow`, debounced `schedulePublish` (1 s). (3) Triggers: the always-mounted `WidgetSync` (`features/app-shell/widget-sync.tsx`) watches transactions, suggestions, the split/settlement signal and `widgetHideAmounts`, plus every return to the foreground; the headless SMS ingest, the store-watcher task, the periodic sweep and the notification-response task (Save / Discard / Accept / Reject) publish when they finish. There is no per-repository write hook — table watching replaces the "repository writes" trigger in §44.3. (4) Each widget is one `RemoteViews` layout; the resize variant is chosen from the launcher-reported size and shown by toggling visibility (summary < 200 dp wide drops Income; queue ≥ 150 dp tall shows 3 rows, else 2; quick add ≥ 110 dp wide shows the label). (5) Palette: tile `#0B0B0C` / text `#F5F5F2` are the approved widget values, hairline / text2 / text3 come from `theme.ts`; native fonts are the system sans (Manrope / Geist are not bundled natively). (6) `coinflow://review` was only ever described, never a route — `src/app/review.tsx` (redirect to the Review Queue, opening the Confirmation sheet for `?open=<id>` when that suggestion is still pending) and `src/app/add.tsx` (Home + Add sheet) now exist. (7) Settings › **Widgets** (`src/app/widgets.tsx`, + `.web.tsx`). No schema change; no new permission (IMP-097).

- **CR-25** (2026-09-20, linked UI-UX CR-12) — **Default category + bulk save.** New setting `defaultCategoryId` (string | null; added to `SettingKey`). New `handleSaveAll(defaultCategoryId)` in `src/services/notifications/respond.ts` writes every complete pending suggestion in **one** `db.transaction` (insert transaction + mark suggestion confirmed, no account-rule writes), then cancels the answered notifications; returns `{ saved, skipped }`. Category per row: credit → `null` (IMP-011); debit → the account rule's `categoryId` if set, else the default. New route `src/app/default-category.tsx` (+ `.web.tsx`), a Settings row, and a `defaultCategoryId` that no longer matches a category is treated as unset (no `deleteCategory` change); `resolveDefaultCategory` also rejects the system *Uncategorized* row, and the picker hides it. No schema change; no new permission.
- **CR-26** (2026-09-20, on-device verification — linked UI-UX CR-13) — **Two-phone results and corrections.** (1) The Motorola's number is **9742590888** (the spec's earlier "second phone 9845897555" was an old SIM); the Samsung is 9390787053. (2) A valid **SEND_SMS denial test** needs `pm revoke` **and** `pm set-permission-flags --user 0 <pkg> android.permission.SEND_SMS user-fixed`: on the Motorola a plain revoke is silently re-granted when the app asks, with no dialog. (3) With the permission denied the reminder/resend path falls back to an `sms:` intent; on the Motorola the OS shows an **"Open with" chooser listing WhatsApp and Messages** (UI-UX CR-13). (4) The notification **Accept/Reject buttons did nothing on the debug dev client** (see §45.10); the shade also **groups CoinFlow requests under a "N split requests" summary that must be expanded, then each request expanded, to reach its buttons** on One UI. (5) Verified results are recorded in `SPEC/traceability.md` ("On-device verification — phase 5 … 2026-09-20"). No code change.
- **CR-27** (2026-09-26, user-reported bug — linked UI-UX CR-14) — **Daily reminder at 9:30 PM.** `DAILY_REMINDER_HOUR` 9 → **21** in `daily-reminder.ts` (the reminder was meant to be evening; the DAILY trigger is a fixed-id upsert, so the next launch re-arms it at 21:30). Swiping / clearing a transaction notification does not delete its suggestion — it stays pending in the Review Queue; only the notification's **Discard** button and the Review Queue's dismiss delete (IMP-007), unchanged. *Correction (2026-09-26, CR-29):* this was established from the code (no dismiss handler exists) and from the Samsung's queue still holding suggestions whose notifications were gone — a notification swipe itself was **not** exercised on-device. The DAILY trigger is also an inexact Android alarm with a 1-hour window (seen in `dumpsys alarm`), so the reminder arrives between 21:30 and 22:30 — left as is.
- **CR-28** (2026-09-26, linked UI-UX CR-17) — **Income categories (supersedes IMP-011).** Income transactions can now carry a category. (1) **Schema (migration `0003_income_categories`, additive):** `category.appliesTo` (`'expense' | 'income'`, NOT NULL, default `'expense'` — every existing category stays an expense category) and `account_rule.incomeCategoryId` (nullable FK → `category.id`, `ON DELETE SET NULL`; `account_rule.categoryId` keeps meaning "remembered *expense* category"). Existing income transactions keep `categoryId = null` (Uncategorized) — no backfill. (2) **Seed v2:** 7 income categories — Salary, Freelance, Interest, Refund, Gift, Pocket money, Other income (`other_income`, protected) — inserted for existing installs by the `SEED_VERSION` 2 pass; a seed whose name a custom category already uses is skipped (names stay unique across both kinds, IMP-019). New icons added to `ui/icon.tsx`. (3) **Rules:** `appliesTo` is fixed at creation (`createCategory({ appliesTo })`); `categoriesFor(list, kind)` filters for the pickers; `resolveDefaultCategory(id, list, kind)` only accepts a category of that kind. New setting `defaultIncomeCategoryId` (Settings › Default category gains an income row; used by Save all for credits — CR-25 stays for debits). (4) **As built:** `transactions.ts` no longer forces `categoryId = null` for income (a direction flip without an explicit category clears the old one, since an expense category is wrong for income). `categorize.ts` gains `ruleCategoryFor(rule, direction)`, `categoriesFor(list, kind)` and direction-aware `resolveCategoryForAccount` / `isKnownAccountRule`. `upsertFromTransaction` takes a `direction` and writes only that direction's column (`categoryId` for debit, `incomeCategoryId` for credit); `write-confirmed-transaction.ts` does the same inside its transaction. `handleSave` uses the rule's category for the suggestion's direction (a credit whose account only remembers an expense category saves Uncategorized); `handleSaveAll({ expense, income })` uses the rule's category, else the matching default, else Uncategorized. `useUncategorizedCount` and the Uncategorized list filter count `categoryId IS NULL` for expense **and** income. `categoryBreakdownQuery(period, type)` + `useIncomeBreakdown` drive the new Analytics card. Settings › Default category is two rows (`/default-category` and `/default-category?kind=income`, writing `defaultCategoryId` / `defaultIncomeCategoryId`). The account-rule editor and list show and edit both remembered categories. Migration `0003` was hand-edited to add `ON DELETE set null` to the new FK (the generator omitted it for `ALTER TABLE … ADD`). Tests: `migration-v3.test.ts` and `seed-real.test.ts` run against real in-memory SQLite.
- **CR-29** (2026-09-26, found in a code + on-device review — linked UI-UX CR-19) — **Parser, seed and picker fixes.** (1) **Account extraction (§23.4) no longer returns the user's own account.** Real Canara Bank SMS say "has been DEBITED/CREDITED **to your account XXX672** on …"; rule (2) took "your account XXX672" as the counterparty — 163 of 397 bank SMS on the test phone, all sharing one account rule. `extract.ts` now (a) skips any rule-(2)/(4) capture that names the user's own account (`isOwnAccountRef`: `your …`, `account|acct|a/c|ac …`, or a bare masked number like `XXX672`) and moves on to the next candidate; (b) only searches the text before the bank's footer (`beforeFooter`: total/available balance, `Dial 1930…`, `Not you?`, `SMS BLOCK…`), so the footer's "to report cyber fraud" is never a payee; (c) adds a credit-only rule ahead of (2): `by Sender <NAME>` (NEFT/IMPS), ended by `,` / `IFSC`. Result on the phone's 774-SMS inbox: 374 own-account captures → `null`, 4 NEFT credits → the real sender; no other capture changed except one non-transaction notice. Existing transactions / account rules are **not** rewritten. Corpus: 5 new fixtures (`own-account-*`, `footer-to-is-not-a-payee`). (2) **Seeding never resurrects deleted defaults.** `SeededCategory.since` records the `SEED_VERSION` that introduced each row; an upgrade inserts only rows with `since` > the install's seeded version (protected rows always), so a default removed in onboarding ("Pick your categories") or Settings stays deleted. Rows added by an upgrade get `order` = current max + 1, + 2, … (they used to reuse 10–16 and interleave with custom categories); a fresh install keeps the designed order. Tests: `seed-real.test.ts`. (3) **Category-picker pending pick.** The CR-18 delay (pick written `PICK_SETTLE_MS` after the parent reopens) is now held in `pendingPick` and applied early by `flushPendingCategoryPick()`, which the transaction sheet calls at the start of Save and Cancel — a Save within 120 ms keeps the category, Cancel still sees the change; a pick is dropped if the draft was closed or replaced meanwhile.
- **CR-30** (2026-09-28, user-reported bug) — **Dismissing a suggestion no longer resurrects it (supersedes D26's hard `DELETE`).** `SmsReconciler` re-reads the last 48h of the phone's SMS inbox on every app foreground/cold launch (`services/tasks/sms-reconcile.ts`); dismiss used to `DELETE` the suggestion row, which freed its `dedupeKey`, so the very next sweep re-parsed the same still-present SMS and re-created the suggestion as pending — reproduced on the test phone (2 items dismissed via To review "Dismiss all", both within the 48h window, both back after reopening the app). Fix: `dismissSuggestion` / `dismissAllPending` now set `status: 'dismissed'` + `dismissedAt` instead of deleting; the row's `dedupeKey` still satisfies `hasDedupeKey` (`transactions.ts`), so `smsIngestTask` step 4 stops before ever calling `insertIfNew` again. Migration `0004_dismissed_suggestion_tombstone` adds `suggestion.dismissedAt` and the `'dismissed'` status value (additive). `db/maintenance.ts` purges dismissed tombstones after `DISMISSED_SUGGESTION_TTL_MS` (4 days — comfortably past the 48h sweep lookback + margin), the same pattern `split_request_in`'s rejected/withdrawn tombstones already use. `handleSave` (`respond.ts`) now also rejects a `'dismissed'` suggestion (a stale Save tap must not resurrect one). No UI change — this was a pure data-layer bug; "disappears, comes back on reopen" is exactly the resurrection this fixes. Tests: `suggestions-real.test.ts` (real SQLite, reproduces the exact scenario), `migration-v4.test.ts`.
- **CR-31** (2026-10-25, linked UI-UX CR-20) — **Usability batch.** (1) `transactions.ts` `searchNotesByPrefix(prefix, limit = 4)`: non-deleted notes whose `lower(note)` starts with the typed text (`LIKE … ESCAPE '!'`, so `%`, `_`, `!` are literal — a backslash escape did not survive the SQL template), grouped by `lower(note)`, ordered by count then latest `createdAt` (selecting `max(createdAt)` makes SQLite return the latest spelling), excluding an exact match. Called during render like `searchByPrefix` (accounts); the sheet's scroll view is `keyboardShouldPersistTaps="handled"` so a tap on a suggestion lands with the keyboard up. Tests: `note-suggestions.test.ts` (real SQLite). (2) `domain/time-entry.ts` (`typeTimeDigit` / `eraseTimeDigit`): first digit replaces, second appends, a digit past the max restarts, `complete` once no further digit fits (auto-advances hour → minute). `DateTimePicker` gains `activeField` / `onFieldPress`; `MINUTE_STEP` 5 → 1. (3) Seed **v3**: new income icons in `seed-data.ts` / `category-icons.ts` / `ui/icon.tsx` (old glyphs kept in the icon map so a custom category using one still renders); `ICON_REFRESH_V3` updates an install seeded at v1/v2 only where the row still has the old default icon. (4) `findOrCreatePerson` reuses an existing name-only person with the same name (case-insensitive) instead of inserting a duplicate — two different people sharing a name and no number now merge (add a distinguishing name); a name-only person never merges with one who has a number. Split sheet: name-only `DraftPerson` key `m:<lower name>`; `willSend` also needs at least one person with a number (`send-requests.ts` already skipped people without one). `split-card.tsx` `requestLine()`. (5) Transaction sheet `keypadTarget: 'amount' | 'hour' | 'minute' | null` (initial: `'amount'` only for a fresh Add with ₹0, read from the store because the body remounts after every sub-sheet); `NumericKeypad` renders only with a target; pointing it at a field calls `Keyboard.dismiss()`; `TextField` gains a composed `onFocus`; `AmountInput` gains `active` (caret). (6) `ui/toast.tsx`: `bottom = insets.bottom + 8 + 64 (tab pill) + 24 (Add-button overhang) + 16`, opaque `surface3` + hairline, 16 px side margins. `transaction/[id].tsx`: `headline = note || account || null`. (7) The future-date hint compared `occurredAt > openedAtMs` — a fresh Add's `occurredAt` is stamped by the seeding effect a few ms after mount, so it always showed; now `> openedAtMs + FUTURE_DATE_SLACK_MS` (60 s).
- **CR-32** (2026-10-25, found while checking CR-31 on the Samsung — linked UI-UX CR-21) — (1) **Text fields hidden by the keyboard:** the transaction sheet's Account / Note / Description fields (and the note / account suggestion lists) sat behind the phone keyboard — the sheet uses plain `TextInput`s, not gorhom's `BottomSheetTextInput`, and a 92% sheet cannot rise. Now a `keyboardDidShow`-height spacer ends the scroll content and focusing a field scrolls it to the top (`scrollFieldIntoView`, `onLayout` y of each field's wrapper). (2) **Calendar showed 8 days per row** under 7 weekday letters on this phone (fixed 40 px cells in a wider grid); a first fix with ⅐-width cells then fitted only 6 (percentages round up) — the grid is now explicit week rows (`monthWeeks`) of 7 `flex: 1` cells, the same columns as the weekday letters. (3) **"Add a person" was the last row** of the split People stage, below the whole contact list — moved under the search box.
- **CR-33** (2026-10-25, linked UI-UX CR-21) — **Toast motion & duration.** `ui/toast.tsx` animates with React Native `Animated` (native driver): opacity 0→1 and `translateY` 14→0 over `ENTER_MS` = 340 (ease-out cubic), reverse over `EXIT_MS` = 280 (ease-in quad). It stays mounted until the exit finishes and keeps its last message/action so the text does not blank while fading. `stores/toast.ts` `TOAST_DURATION_MS` 3000 → 1000 (time before the exit starts; the animations add ~0.6 s). A new `show()` during the exit simply re-runs the entrance.
- **CR-34** (2026-10-25, linked UI-UX CR-22) — **My accounts, balances & transfers — specified in Part IV (§46); not built.** New tables `my_account` and `account_balance`, new `transaction` columns `accountId` / `transferPeerId`, new parser outputs (own bank + last digits, balance, card due date), pure domain modules for balance / reconcile / transfer matching, a fourth widget, and a due-date reminder. Phased A–E; each phase ships on its own. Migration `0005_my_accounts`.
- **CR-35** (2026-10-26, linked UI-UX CR-23) — **My accounts phases A–C built (§46.11); fourteen decisions the spec left open or that changed while building.** (1) **Parser output:** `ParsedFields.ownAccount` is `{ bankKey, bankName, last4, kind: 'bank' | 'credit_card' }` — `kind` added so ingest can create a card account; `balanceMinor` / `due` are left for phases D / E. (2) **Own-account digits** (`extractOwnAccount`, `parser/extract.ts`): the first masked number after `a/c | acct | account | ac | card` (optionally "no.", "ending (with|in)"), **or a bare mask** ("credited to XXX123" — Canara names no "a/c"; without this a later "Sender A/c XXXX0001" was taken). A mask longer than 4 digits keeps its **last four** (D48); a 3-digit mask stays as printed. `kind = credit_card` only when the *matched* mention reads "Credit Card …", or a card is matched in a message that reports a credit limit — so "debited from A/c XX5678 towards … Credit Card XX4321" is the bank account. (3) **Payment apps** (GPay, PhonePe, CRED, Paytm senders) never name an account after themselves: the bank comes from a bank name in the body, else there is no account (a payee VPA like `@okicici` does not count). (4) **Manual accounts get a `bankKey` from the typed bank name** (`bankKeyFromName`), so a hand-added "HDFC Bank ··672" is the one later SMS land on; a key that came from SMS is never replaced by renaming the bank. (5) **Auto-link runs right after the write commits**, not inside the same SQLite transaction (§46.6 said "inside") — the driver is synchronous, nothing else can interleave, and a link failure must never roll back the save. (6) **Card-bill hint storage:** the SMS body is never stored, so ingest records `app_setting` `cardBillHint:<suggestion dedupeKey> = cardAccountId`; the Review card is derived by joining that to the saved transaction's `dedupeKey` (nothing shows while the suggestion is pending). Unanswered hints expire after 30 days (`purge()`). (7) **"No" on a transfer hint also blocks auto-linking that pair later**, and **Unlink** records a "No" for the pair, so an unlinked pair is not re-offered. (8) **Deleting a transfer deletes both halves** with one `deletedAt`; Undo (`restoreTransaction`) restores a peer deleted at the same instant. §46.6's "deleting one side leaves the other single-sided" now only happens when a half is gone some other way (hard purge); Details then says so and offers Unlink. (9) **Editing a transfer** (sheet, Transfer segment) moves both rows together (`updateTransfer`: amount, date, note, From, To). Switching an edited transfer to Expense / Income unlinks it first. The generic rule stands: changing the amount, direction or account of one side through `updateTransaction` unlinks both. (10) **Merge** also unlinks any transfer whose two halves end up on the merged account. (11) **List:** a linked pair is one row — the credit half is hidden while its debit half is listed (`hideCreditHalf`; under an account filter that includes only the To account, the credit half shows instead). The **Uncategorized** list filter now means `categoryId IS NULL AND type IN ('expense','income')` (a transfer never has a category; the Home count already excluded it). (12) **CSV:** `account` already meant the other party, so the new columns are `myAccount` (the nickname) and `transferPeerId`; the JSON export gains `myAccounts`. (13) **Payment method from the account:** an SMS on a credit-card account with no method word gets `paymentMethod = 'card'`. (14a) **Auto-link is unambiguous only both ways** (found by `accounts-pipeline.test.ts`): one debit and two same-amount credits on two accounts must ask, but from either credit's side there was only one debit and it linked. `matchTransfer` now also requires the single candidate to have only one candidate itself. (14) **Not built in A–C:** balances / snapshots / Total balance / Needs a look (D), due dates, reminders and the Balances widget (E); the account sheet has no *Current balance* field yet (the `account_balance` table exists, unused). As built: `src/domain/accounts/` (`account-key`, `method-kinds`, `transfers`, `card-bill`), `db/repositories/accounts.ts` + `transfers.ts`, migration `0005_my_accounts` (drizzle-kit dropped `ON DELETE set null` from the `ALTER TABLE … ADD … REFERENCES` line; added by hand to match the snapshot).
- **CR-36** (2026-10-26, linked UI-UX CR-24) — **My accounts phases D (balances) and E (card due dates, reminder, widget data) built; eleven decisions.** (1) **`HDFCBN` added to the sender allowlist** (`constants/sms-senders.ts`): §46.3 maps it to HDFC, but the gate only knew `HDFCBK`, so those texts were dropped before parsing. (2) **Balance** (`extractBalance`): the amount after "Avl Bal" / "Available balance" / "Avail. Bal" / "Bal" / "A/c balance", or a card's "Avl limit" / "Available (credit) limit", within 30 characters and not across a sentence end; ≤ ₹100 crore; zero accepted. (3) **The `balance` result** is `{ kind: 'balance', ownAccount, balanceMinor | null, due | null, receivedAt }` — §46.4's variant plus `due`, so a **card statement** (total due + due date, and no money-moving verb — "Credit Card" alone reads as a credit to the direction reader) takes the same path: no suggestion, no notification. A balance-only text that names no account stays `ignored: 'balance-only'`; every other ignore gate still wins. (4) **Pending suggestions count as recorded** for both the current balance and Needs a look (`balances.ts`): the money already moved, and leaving them out showed a false "Needs a look" until the user saved them. Confirmed (= its transaction) and dismissed suggestions do not count. (5) **Snapshots are written only for newly ingested texts** (after the dedupe check); texts ingested before 0005 are not re-read for balances. (6) **Card due date:** a statement for the same or a later due date replaces the stored one, so an old statement re-read by the sweep never rolls it back. (7) **Reminders** (`services/notifications/card-bill-reminder.ts`) are re-planned wholesale — cancel every `card-bill:*`, schedule what applies — on launch / foreground (from `NotificationRouter`, which mounts after the database is ready; `tasks/index.ts` runs before migrations), after a statement changes a due date, after an account edit / archive, and when the setting changes. `DATE` trigger, channel `card-bills`, tap → My accounts (`deep-link.ts` target `myAccounts`). (8) **Widget snapshot keeps `v: 1`** and adds `accounts` (§46.10's "schema v2" content): `WidgetStore.kt` rejects any other `v`, which would blank the three existing widgets. `accounts.updatedAt` is the oldest figure in the total (0 when none). `WidgetSync` also republishes on balance / account changes. **The Balances widget** was built after the user approved the prototype (`design-prototype/01-midnight/balances-widget.html`, 2026-10-26, as shown; no credit-card line): `BalancesWidgetProvider` (`CoinflowWidgetProviders.kt`), `cf_widget_balances.xml` / `_preview.xml`, `cf_widget_balances_info.xml` (4×2 target, resizable to 2×2, which hides the rows), receiver registered in `app.plugin.js`, refreshed with the other three (`WidgetStore.refreshAll`). An `accounts` block that fails to parse only blanks this widget. Tap → `coinflow://my-accounts` (`WidgetLinkRouter` handles the cold start). (9) **Hide amounts is not applied to My accounts / Home:** §6.25 says "as it does on Home", but Home never masked; the setting is widget-only. (10) **Retention** (`purgeOldSnapshots`) runs in `purge()` with the other launch-time cleanup. (11) **Manual balance** (account sheet): saved as a `manual` snapshot only when the typed figure differs from what the sheet opened with.
- **CR-37** (2026-10-26, release `v2.1.0`) — **Headless notification actions: R8 was deleting Expo's headless app loader.** On the release build (2.0.0), every launch logged `ClassNotFoundException: expo.modules.adapters.react.apploader.RNHeadlessAppLoader`. `expo-modules-core` names that class only in a manifest `<meta-data android:value>` (read with reflection by `AppLoaderProvider`), and its `@DoNotStrip` sits on the constructor, while the library's consumer rule keeps only *class*-level `@DoNotStrip` — so R8 (minify on, §20) removed it (absent from `mapping.txt`). Without it `expo-task-manager` cannot start JS for a notification action while the app is not running, which matches the Accept / Reject buttons "doing nothing" (`coinflow.NOTIFICATION_RESPONSE` started and finished in ~3 ms) — and the same task serves the Save / Discard buttons on transaction notifications. **Fix:** `app.json` › `expo-build-properties` › `android.extraProguardRules`: `-keep class expo.modules.adapters.react.apploader.RNHeadlessAppLoader { <init>(); }`. It was the only class referenced solely from manifest meta-data that R8 had dropped (checked against the merged manifest). Also in this release: version **2.1.0**, `versionCode` 4 (now set in `app.json` — it was a hand edit inside the generated `android/` and was lost on prebuild), `package.json` version aligned (was 1.1.0).
- **CR-38** (2026-10-27, linked UI-UX CR-25) — **Day header income + expense.** `DaySubtotal` gains `incomeMinor` (`{ dayStartMs, spentMinor, incomeMinor }`); `useTransactionList` buckets `expense` and `income` rows per local day (transfers skipped). `DayGroupHeader` props change from `subtotalMinor?` to `spentMinor?` / `incomeMinor?` and render `formatMoney(income)` and `formatMoney(-spent)` (default sign) joined by two spaces, omitting a zero figure. Test: `transactions.test.tsx`.
- **CR-39** (2026-10-27, linked UI-UX CR-26) — **Arc removed from `BalanceArcCard`.** No `d3-shape` `arc()` / `react-native-svg` in this component; the fill computation and caption are deleted. The Balance still renders via `formatMoney(income − spent, { sign: 'negativeOnly' })`. File and component names are kept (importers, tests). §26.1's fill rule and IMP-037's "empty ring" no longer apply; a negative Balance only shows its leading −.
- **CR-40** (2026-10-27, linked UI-UX CR-27) — **Analytics redesign: filter parameter, new queries, new store.** (1) **`AnalyticsFilter`** = `{ accountIds: string[]; hiddenExpense: string[]; hiddenIncome: string[] }` (pure types and helpers in `domain/analytics-filter.ts`): empty `accountIds` = all accounts, `NO_ACCOUNT_ID` stands for `accountId IS NULL`; `UNCATEGORIZED_ID` stands for `categoryId IS NULL` in the hidden lists. (2) **Repository** (`db/repositories/analytics.ts`): `periodSummaryQuery`, `categoryBreakdownQuery`, `largestExpensesQuery`, `dailyExpenseRowsQuery` take an optional filter. The **breakdown applies the account filter only** (it must still list hidden categories so the eye can bring them back); every other query applies both. Types stay `expense` / `income` only, so transfers were already out. The hidden-category condition wraps the `IN` test in `COALESCE(…, 0)`: `NOT (type = 'expense' AND categoryId IN (…))` is NULL when `categoryId` is NULL, which silently dropped every uncategorized row (found by the real-SQL tests). New: `accountTotalsQuery` (per account spend / income, **hidden categories applied, account filter not**, so every row has its real figure; an account with no rows is simply absent and shown as zero) and `monthlyRowsQuery` / `useMonthlySeries` (six calendar months of spend and income, bucketed in JS by local month by `buildMonthlySeries`). All hooks add the filter to their `useLiveQuery` deps. (3) **Store** `stores/analytics-filter.ts` (zustand, **no persistence**): `setAccounts`, `toggleHidden(kind, id)`, `setHidden(kind, ids)`, `showAll(kind?)`, `reset`; imported directly, not through the `@/stores` barrel. (4) **Sheets:** `analyticsAccounts` and `analyticsCategories` are added to `SheetName` / `SheetHost`; each keeps a local draft and writes the store on Apply. (5) **Screen** `app/(tabs)/analytics.tsx`: order and states as UI-UX CR-27; `BalanceArcCard` and `MeanMedianTile` (and their tests) are deleted; `DailyChart` takes the mean and the previous period's mean for its title line; `CategoryBreakdown` gains the Spent / Income switch, eye buttons and shown-total centre; new `AnalyticsFilterBar` / `FilterBanner`, `AccountBreakdown`, `IncomeVsSpending`. The median is still computed by `useDailySeries` but no longer shown. Home is untouched (its hooks keep their no-filter calls).
- **CR-41** (2026-10-27, linked UI-UX CR-28) — **Account balance = Σ of the account's transactions from zero; snapshots, reconcile and "Needs a look" retired (supersedes D44, D45, D49).** (1) **Rule (D50):** `balance(account) = Σ signed(amountMinor)` over every non-deleted `transaction` with that `accountId` — credit `+`, debit `−`, raw `amountMinor` (not the effective amount: this is bank movement, not what it cost you), all types (a transfer's two legs each count on their own account). Pending suggestions are not counted. Never `null`. (2) **`domain/accounts/balance.ts`** now exports `signed`, `accountBalance(rows)`, and `totalBalance(accounts)` = Σ of non-card, non-archived balances with `accountCount` (no `knownCount` / `unknownCount` / `oldestAsOf` / `creditAvailableMinor`); `currentBalance`, `newestSnapshot`, `isStale`, `STALE_BALANCE_MS`, `BalanceSnapshot`, `KnownBalance` are removed. `domain/accounts/reconcile.ts` (+ test) is deleted. (3) **`db/repositories/balances.ts`** keeps only the live / sync views: `AccountView = { account, balanceMinor }`, `deriveAccountViews(accounts, ledger)`, `listAccountViews`, `useAccountViews`; `recordSnapshot`, `acknowledgeDiscrepancy`, `purgeOldSnapshots`, `listSnapshots` and `SNAPSHOT_*` are removed, and so is the `maintenance.ts` purge call. (4) **Ingest:** `sms-ingest.ts` no longer writes a snapshot; a `balance` parse result still resolves / creates the account and still stores a card due date. `balanceMinor` stays on the parser's `balance` result (it is still parsed and tested) but nothing reads it. (5) **Table `account_balance` is left in the schema and the database, unused** — no migration that drops data. A later migration may drop it. (6) **UI:** `needs-a-look-cards.tsx` deleted; `my-accounts.tsx`, Home `index.tsx`, `account-sheet.tsx` (and `stores/account-draft.ts`, which loses `balanceText`) updated as UI-UX CR-28; a card row shows `owed` / `in credit` from the sign of its balance. (7) **Widget:** `buildWidgetAccounts` totals the balances; the snapshot keeps `v: 1` and the `accounts` keys, with `updatedAt: 0` and every item's `asOf: 0`, which the existing Kotlin already reads as "nothing to say about age" (no "updated … ago" / "· 3d old") — so no native change and no rebuild beyond a normal JS build. `widget-sync.tsx` no longer watches `account_balance`; it watches `transaction` and `my_account` only. (8) **Tests:** `balance.test.ts` rewritten for the new rule; reconcile / snapshot / needs-a-look tests removed; real-SQL tests for `listAccountViews` (transfers, deleted rows, other accounts' rows, pending suggestions, a card going negative, an empty account at 0).
- **CR-42** (2026-10-27, user-reported on-device — `SPEC/SPEC-UI-UX.md` CR-29) — **The total includes transactions with no account; bulk-move them onto an account (D51).** *Cause (found by reading the user's Transactions list on the Samsung):* `ledgerQuery` in `src/db/repositories/balances.ts` keeps `accountId IS NOT NULL` rows only, so every pre-accounts transaction (e.g. a +₹9,000 "Mess bill") fell out of the total, which read −₹7,776.60 against the ≈ +₹1,847 the old running net gave. *Change.* (1) `balance.ts`: `totalBalance(accounts, unassignedMinor = 0)` adds `unassignedMinor` — the signed Σ of all non-deleted rows with `accountId IS NULL` — to the bank / wallet / cash balances; **archived accounts now count too** (their rows are the user's money; D50 kept archived out only because an archived account is hidden — its balance is still real) and `TotalBalance` gains `unassignedMinor`; cards stay out. (2) `balances.ts`: `unassignedSummary()` (sync) and `useUnassigned()` (live) return `{ balanceMinor, count }` for non-deleted transactions with `accountId IS NULL`; `AccountView` and `useAccountViews` are unchanged. (3) `accounts.ts`: `moveUnassignedTo(accountId): number` sets `accountId` and `updatedAt` on every non-deleted transaction with no account, in one `db.transaction`, and returns how many moved (0 for an unknown or archived target — nothing is written). (4) `src/features/accounts/move-unassigned-sheet.tsx` — new sheet name `moveUnassigned` in `sheet-registry.ts` / `sheet-host.tsx` (dynamic height, never dirty). (5) `my-accounts.tsx`: the Total card uses the complete total (shown whenever there is an account **or** an unassigned row), plus the **No account** row opening the sheet. (6) `index.tsx`: the hero uses the complete total (caption per UI-UX CR-29 (4)); `widget-snapshot.ts` `buildWidgetAccounts(accounts, unassignedMinor = 0)` adds it to `totalMinor`; `publish.ts` passes it. **No schema change, no migration.** Tests: `balance.test.ts`, `balances.test.ts` (real SQL), `accounts` repo test for `moveUnassignedTo`, `move-unassigned-sheet.test.tsx`, `my-accounts.test.tsx`, `index.test.tsx`, `widget-snapshot.test.ts`. Traceability: new section.
- **CR-43** (2026-10-27, user-reported on-device — a +₹2,000 UPI credit already saved as "Train ticket" came back as a Review item) — **A confirmed SMS transaction always carries the SMS's `dedupeKey`.** *Cause (found by reading `transaction-sheet.tsx`):* the Confirm sheet kept the suggestion's `{ sender, receivedAt, dedupeKey }` in a component `useRef`, set only when the draft was first seeded. A remount for the same suggestion (the Category-picker round trip, which deliberately keeps the draft) returns early and the new ref is `null`, so `writeConfirmedTransaction` saved the row as `source: 'manual'` with `dedupeKey: null` while still marking the suggestion confirmed. The confirmed suggestion is purged after 24 h (`CONFIRMED_SUGGESTION_TTL_MS`), after which nothing carried the key, and the app-open sweep (48 h inbox lookback) ingested the same SMS again as a new pending suggestion. *Change.* `submit` in `transaction-sheet.tsx` falls back to `getSuggestion(draft.sourceId)` for the `SmsRef` when the ref is empty; test: "still saves with the SMS dedupeKey after a remount". No schema change. *Not fixed:* rows already saved this way keep `dedupeKey: null` and `source: 'manual'`; the one on the user's phone is cleared by dismissing the duplicate. No UI/UX change.
- **CR-44** (2026-11-02, linked UI-UX CR-30) — **App updates — plan, process and privacy amendment (Part V, §47); not built.** A new, optional network call (one GET to GitHub's "latest release" for this repository), download + checksum + hand-off to Android's package installer through the `coinflow-sms` native module, a per-version skip / snooze, and a release-pipeline guard so a tag can never ship an app that reports an older version. **Amends D21 / P-9:** "no network" now reads "no network except crash reporting and the update check"; the check has its own Settings switch.
- **CR-45** (2026-11-09, user-reported on-device, **fix for v2.3.1**) — **Parser: a card-inactivity reminder was recorded as a transaction (§16).** Canara's "your Debit Card ending 5342 has not been used for the last 5 months. Use your card at an ATM/PoS/E-commerce" contains the word *Debit*, which the direction reader took as a debit, and with no amount to stop it the text was saved as an amount-less transaction. `ignore-rules.ts` now treats "not been used" and "use your card at" as promotional (reason `promo`), before any field is read. New corpus case `card-not-used-reminder`. A transaction already saved from such a text stays until the user deletes it.
- **CR-46** (2026-11-09, user-reported on-device, **fix for v2.3.1**) — **SMS ingest: one SMS recorded twice (§17.3 step 4, §17.8).** Found by reading the phone: the SMS of 4 Nov arrived with a sender timestamp (`date_sent`) of 19:32:56 but was written to the inbox at 19:34:00 (`date`). The live receiver stamps a message with `SmsMessage.timestampMillis` (= `date_sent`), while the reconciliation sweep (`getRecentInboxMessagesAsync`) read `date`; the dedupe key buckets by minute (19:32 vs 19:34), so the two paths made two different keys and the one SMS became two transactions — one saved by a rule, one waiting uncategorized in the Review Queue. The sweep now stamps each message with `date_sent` (falling back to `date` when it is 0), the same value the receiver uses, so both paths produce the same key. The dedupe key itself is unchanged. Existing duplicates are not merged; the user deletes the extra one.
- **CR-47** (2026-11-09, linked UI-UX CR-31, **built for v2.3.1**) — **Analytics: tap a day on Day by day.** New `features/analytics/chart-pick.tsx` (`usePick`, `PickLayer`: responder-based touch → nearest day, drag scrubs, tap on the picked day clears, a vertical swipe is released to the ScrollView, the pick is tied to the series so a new period drops it); `daily-chart.tsx` wraps its graph in it. No schema change, no new dependency. *(A "Balance by day" card was built the same day and removed again at the owner's request before release — its design is not final; the draft stays in `design-prototype/01-midnight/analytics-balance.html`.)*
- **CR-48** (2026-12-24, linked UI-UX CR-32, **plan + design approved 2026-12-24; phases 1–3 built 2026-12-24, not yet checked on a device**) — **Import a statement (Part VI, §48).** A user-chosen PhonePe CSV is parsed on the phone and its payments added to the Review Queue unless the app already has them. **Decisions D58–D67:** imports become Review Queue suggestions (D58); **no UTR and no migration** — duplicates use the same facts as the SMS dedupe key (direction, amount, minute) with the *account* in place of the sender, compared in a **±3-minute window** measured on the owner's own data (D59–D61); one-to-one matching (D60); the import has its own `dedupeKey` so a file imported twice adds nothing (D62); a batch is tagged in `smsSender` so *Undo import* can remove the unsaved items (D64); transactions get `source: 'import'` (TS enum only, no DB change, D65); formats are plug-ins and only PhonePe ships first (D66); one new dependency, `expo-document-picker`, no network (D67). Amends `idea.md`'s "no history import" for a **user-chosen file** only. Open: OQ-1 (deleted transactions), OQ-2, OQ-3 (Canara sample). Target v2.4.0.
- **CR-49** (2026-12-25, **built, to check on a device**) — **Import matching ignores the account (supersedes the account clauses of D61 / D63).** Found on-device: the bank texts name the account by three digits (`··672`) while the PhonePe file says `XX9672`, so they became two accounts and no imported payment matched its SMS copy — every one doubled in the Review Queue. A statement row now matches a pool entry on direction, amount and time (≤ 3 min; 3–30 min is *maybe*) whatever account each is on. The account is still stored on the imported suggestion. `resolveStatementAccounts` also picks the one existing account whose digits end the statement's (`672` ends `9672`) before asking or creating. **Also:** an imported row the user *dismissed* no longer counts as recorded — it comes back as New on the next import (like a deleted transaction); a dismissed bank *text* still counts. (Found on-device: after clearing the doubles, the genuinely new rows were stuck as "recorded".)
- **CR-50** (2026-12-25, linked UI-UX CR-33, **built, to check on a device**) — **Snackbar height follows the tab bar.** `ui/toast.tsx` reads `useSegments()`; when the first segment is `(tabs)` the bottom offset stays `insets.bottom + TAB_BAR_CLEARANCE` (CR-31), otherwise it is `insets.bottom + Spacing.four`. No store or API change; `ToastHost` and every caller are untouched.

### 45.7 As built — phase 2 (effective-amount analytics), 2026-09-19

- **One expression, everywhere.** `effectiveAmountSql` (exported) = `MAX(0, CASE type WHEN 'expense' THEN amount − Σ non-waived shares WHEN 'income' THEN amount − Σ share-settlements ELSE amount END)`. Used by: `runningBalanceQuery` (all-time balance), `periodSummaryQuery` (Spent / Income — also feeds the Analytics arc, `useMoMDeltas`), `categoryBreakdownQuery`, `largestExpensesQuery`, `dailyExpenseRowsQuery` (feeds the daily series, mean / median and their previous-period figures). Week mode and every "previous period" comparison reuse the same queries, so they are consistent by construction.
- **Not money-based, so unchanged:** `useUncategorizedCount` (counts transactions).
- **A debit that settles a request you owe is not reduced** (only share-settlements net income; a request payment is your own expense).
- **Testability:** each query is now an exported factory (`periodSummaryQuery(period)` …) and its hook is a thin `useLiveQuery` wrapper with the same return shape, so the screens are untouched.
- **V1 parity proof:** `analytics.test.ts` re-implements the V1 SQL verbatim and asserts equal output on a 60-row varied dataset (expenses / incomes, categories, days, an older month, a soft-deleted row, a reserved `transfer` type) with no splits, in addition to the V1 domain suite passing unchanged.
- **Scope note:** `useOwedToYou` / `useYouOwe` live hooks (Home "Owed to you", Splits page) are phase 4; the repository functions `owedToYouMinor()` / `youOweMinor()` already exist from phase 1.

### 45.8 As built — phase 3 (Split UI), 2026-09-19

- **Pure engine** `src/domain/split-draft.ts` — `computeSplitDraft({ totalMinor, personKeys, mode, overrides })` → rows (You first), `remainingMinor`, `balanced`, `zeroPeople`, `canSave`; equal by default with leftover to You, custom rows fixed and the rest re-sharing equally, ₹ and % modes (% via `percentToMinor`), plus `parseRupeesToMinor` / `parsePercent` / `minorToRupeeText` / `percentText`. `src/domain/split-badge.ts` — `buildSplitBadges` / `splitBadgeLabel` for list rows.
- **State** `src/stores/split-draft.ts` (`useSplitDraft`): `committed` (what the parent will write) + the sheet's working state; `seedExisting`, `begin`, `togglePerson`, `setOverride`, `commit`, `removeSplit`, `pending()`, `dirty`. Registered in the barrel; reset by `SheetHost` whenever no sheet is open, by the parent's Save and by its discard.
- **Write path** `src/features/splits/persist-split.ts` — `persistSplitDraft(transactionId, pending, { direction })`: create / `replaceShares` (keeps each person's row + settlements) / `removeSplit`; ignores a credit (drops a leftover split). Called by `TransactionSheetBody` *after* the transaction is saved — a failing split write shows "Saved, but the split could not be saved" and never loses the transaction — and by the Split sheet itself in `direct` mode (Details).
- **UI** `src/features/splits/split-sheet.tsx` (People → Amounts; registered as sheet `'split'`, 92 % snap, returns to its parent like the category picker), `split-card.tsx` (Details card + status chips), `TransactionSheetBody` gains the **Split…** / **Split with N · ₹X yours** row (Confirm / Edit, debit, amount > 0) and the **IMP-089** rule (others' shares fixed, yours recomputed; Save blocked with "Others' shares are more than the amount — edit the split."). Details: share line ("Your share ₹300 · ₹500 still owed"), **Split…** row, card with Waive / Restore, Edit / Remove. `TransactionCard` takes an optional `split` badge; the Transactions tab and Home "Recent" pass it from `useSplitBadges()`.
- **Live reads** `src/db/repositories/split-hooks.ts` — `useSplitForTransaction(id)` and `useSplitBadges()` (subscribe to the small split tables and derive in JS).
- **New helper** `formatRupees(minor)` (unsigned) in `domain/format/money.ts`; new icon `users`.
- **Tests:** +107 (966 total): engine 31, store 13, persist 9, badge 9, Split sheet 19, Confirm/Edit sheet split cases 9, Details 7, card 3 (plus existing suites unchanged).
- **Not in phase 3:** Contacts access, sending, Merge / *Mark as paid…*, Splits page, Home "Owed to you" (phases 4–5); Filter › Splits chip.

**On-device verification (2026-09-19, Samsung SM-S711B, dev build, driven over adb):** add ₹1,200 → Details → Split… → add two people by number → equal ₹400 → custom ₹600 (others re-share to ₹300) → Save split → card, share line, list badge → waive a share → Remove split. Four defects were found *by doing this* and fixed (each has a regression test):
1. **Home / Analytics did not refresh after a split change** (phase 2 regression): Drizzle's `useLiveQuery` re-runs only when the query's *main* table changes, but `effectiveAmountSql` also reads the split tables. Every effective-amount hook now depends on `useSplitChangeSignal()` (`analytics.ts`, tested in `analytics-hooks.test.tsx`). Verified live: waiving a ₹600 share moved Balance from −₹300 to −₹900 with no restart.
2. **The number keyboard covered the "Add" button** in the Split sheet: the add-number form now sits under the search field and the keyboard's ✓ adds the person (`TextField` gained `returnKeyType` / `onSubmitEditing`).
3. **"Your share" ignored waived shares** (showed ₹300 while ₹900 was being spent): Details, the card's You row, the list badge and the Edit-sheet row now all use *what it really cost you* (amount − shares others still owe).
4. **The unsplit "Split…" row on Details was indented** past the text above it (aligned).

### 45.9 As built — phase 4 (Settlements & the Splits page), 2026-09-20

- **Data reads** — `splits.ts`: `listSettledShares()`, `groupOwedByPerson()` (pure; `listOwedByPerson` now uses it); `split-requests.ts`: `listSettledRequests()`; `settlements.ts`: `listPaymentCandidates(direction, limit = 60)` — live transactions of that direction with an unallocated remainder, newest first (the allocation sum is a separate grouped query: a correlated subquery lost its table qualifier in Drizzle and matched the wrong `id`).
- **Live reads** — `split-hooks.ts`: `useSplitsOverview()` (owed groups, settled lists, both totals, unattended / accepted requests, `ready`) and `useSettlementsForTransaction(id)` (lines + allocated). Same pattern as phase 3: subscribe to whole tiny tables (plus the *deleted* transactions, so deleting a shared transaction drops its shares) and derive in JS.
- **Merge sheet** `features/splits/merge-sheet.tsx` (sheet `'merge'`, 92 % snap, never dirty). *From a payment:* candidates = open shares (credit) / accepted requests (debit); `suggestSettlement` orders them and pre-ticks `bestId`; each ticked row has a ₹ field (default = what is owed) and the plan is `allocate(txn.amount, alreadyAllocated, picks)` in display order — so caps, the "₹X of ₹Y used" footer and the write can never disagree. *From an item:* single-choice list of `listPaymentCandidates`; picks are that person's / that request's open items oldest first, capped by `settle`.
- **Performing a merge** `features/splits/settle-and-announce.ts` — `settle()` (one DB transaction, IMP-083) then the `Settled Rahul's share — ₹450` / `Paid Priya's request — ₹450` / `Settled 2 shares — ₹900` snackbar whose **Undo** calls `unsettle(ids)`. A failure shows "Could not settle that" and writes nothing. Used by the Merge sheet, the Details banner and the Confirm sheet.
- **Suggested settlement** `features/splits/suggested-settlement-banner.tsx` — `useSettlementSuggestion(openShares, { availableMinor, account, isCredit })` (thin wrapper over `suggestSettlement`, credits only) + the card. Details: shown for a credit while one open share matches what is left of it; **Settle** settles immediately. Confirm sheet: reads open shares once, follows the draft's amount / account, and settles *after* the save (UI-UX CR-10 (3)); nothing is ever written without the user pressing **Settle** (IMP-085).
- **Details** `[id].tsx` — **Merge into a split…** row (credit with open shares, or debit with open requests, and something left to allocate); **Settlements** section `settlements-section.tsx` (per line **Remove** → `unsettle`, remainder "₹150 of this payment isn't assigned to anything").
- **Splits page** `src/app/splits/index.tsx` (+ `.web.tsx` notice; registered in `root-navigator.tsx`): three segments, `?tab=requests|owe`, grouped rows with `StatusChip`, **Show settled (N)**, **Mark all paid…**, per-row **Merge…** on You owe, skeleton until `ready`, empty copy per §6.19. `coinflow://splits` needs no code — the `coinflow` scheme + the route file are enough for expo-router. Home: `features/home/owed-row.tsx`.
- **Dev fixture** `features/splits/dev-seed.ts` — `addSampleRequest()` (receive + accept from a rotating sample sender); button only under `__DEV__`.
- **Tests:** +62 (1,035 total): repo lists 5, hooks 5, settle-and-announce 4, Merge sheet 11, Splits page 13 + dev-seed 2, Details 8, Confirm-sheet banner 5, Home 2 (some existing suites gained mocks). Typecheck, lint clean.
- **Not in phase 4:** Accept / Reject and *Send reminder* (phase 5), Filter › Splits chip, Settings › Splits & people (phase 5).

**On-device verification (2026-09-20, Samsung SM-S711B, dev build, driven with Maestro — `e2e/v2-p4-*.yaml`):** split a ₹1,200 debit (two people, ₹400 each) → Home shows **Owed to you ₹800** and the split badge → added a ₹400 credit → with *two* equal ₹400 shares there is correctly **no** suggestion (ambiguous), **Merge into a split…** opens the Merge sheet (people grouped, "₹0 of ₹400 used", Settle disabled) → ticked one, **Settle** → Details shows **Settlements** with a **Remove**, and the merge row is gone once the payment is fully assigned → a second ₹400 credit from "NEHA" now matches exactly one open share → the **Suggested settlement** banner appears → **Settle** → snackbar → **Undo** → banner is back → **Remove** on a settlement → banner is back → Splits page: **Owed to you** (grouped, Pending chip, Show settled (1), Mark all paid…), **You owe** (dev sample request → "₹450 you owe" + Merge…), **Requests** (Accepted) → **Merge…** → "Record payment" list → picked the ₹1,200 debit → **Settle** → "Paid … request — ₹450", the request moved to *Show settled*. One defect found *by doing this* and fixed: **the Undo snackbar (3 s) expired before a real tap could reach it — the tap fell through to the Edit button underneath**; settle snackbars now stay 5 s (`useToast.show`'s new `durationMs`; regression test in `settle-and-announce.test.ts`). Not exercised on the phone: the Confirm-sheet banner (unit-tested), a typed amount in the Merge sheet, "Mark all paid…" with a matching payment.

### 45.10 As built — phase 5 (Messaging), 2026-09-20

- **Receive** `src/services/splits/receive-request.ts` — `handleIncomingRequest({ sender, body }, { notify })`, called by `smsIngestTask` **before** the sender gate from every inbound path (broadcast, store watcher, both sweeps). Returns `true` when the message was a request, and ingest stops there — so a request is never also a bank suggestion, and a bank sender (always alphanumeric) can never enter the branch. A request the rules refuse (duplicate, rate-limited, withdrawn-unknown) still counts as handled; a *malformed* token or an out-of-bounds amount falls through to the V1 path untouched.
- **Notifications** `notifications/split-content.ts` (title `Rahul requested ₹450`, body `for Momos · CoinFlow split[ · not in your people]`, id `req:<id>`), `split-post.ts` (post / `N split requests` summary / cancel, all silent without permission), `respond-split.ts` (headless **Accept** / **Reject**, each re-reading the row so a stale press is a no-op). New channel `split-requests` (DEFAULT importance) and category `splitRequest`; `NOTIFICATION_RESPONSE_TASK` routes `ACCEPT` / `REJECT` next to `SAVE` / `DISCARD`. Stale taps go through `resolveNotificationTarget`: unattended → Requests, accepted → You owe, decided/withdrawn → Splits, purged → Home.
- **Native** `SmsSender.kt` — `SmsManager.sendTextMessage` on the **default SMS subscription resolved at send time** (never cached — it differs per device, §45.5), a one-shot `sentIntent` receiver, 30 s timeout, outcome `"sent" | "failed"`, nothing logged but the exception class. Module gains `sendSmsAsync` / `getSendSmsPermissionAsync` / `requestSendSmsPermissionAsync`; the config plugin adds `SEND_SMS`; `app.json` adds the `expo-contacts` plugin and blocks `WRITE_CONTACTS`.
- **Send** `src/services/splits/send-requests.ts` — split written first, then one recipient at a time, each result stamped on its share as it lands (`requestState` / `requestSentAt` / `requestedAmountMinor`), so an app kill mid-run leaves an accurate record. `SEND_SMS` is asked for just-in-time; refused ⇒ **nothing is sent silently** and the recipients come back as `fallback` for `openInSmsApp` (`sms:<phone>?body=…`, recorded `opened_in_sms_app`). `needsRequest` / `canRequest` decide who is asked; `summarizeReport` words the toast.
- **UI** Split sheet: real **Contacts** section (just-in-time access, blocked ⇒ system settings), **Send requests** / **Don't send now**, and the result list with **Retry** / **Open in Messages**. Details: send / retry / reminder per person on the Split card. Splits › Requests: **Accept** / **Reject** with Undo, masked number, "not in your people". Home: **N split requests** row. New screen `src/app/splits-people.tsx` (+ `.web.tsx`, registered in `root-navigator.tsx`, linked from Settings).
- **Tests:** +85 (1,120 total): receive branch 14, ingest branch 5, notifications 11, send orchestration 15, Split sheet contacts + sending 12, Splits page requests 5, Details sending 5, Settings screen 7, deep-link 4, Home 1, plus updated existing suites. Typecheck and lint clean.
- **Not in phase 5:** the widgets (phase 6). Filter › Splits chip is still deferred.

**On-device verification: done 2026-09-20** on a Samsung SM-S711B (Jio) and a Motorola edge 60 pro (VIL), debug dev client, Metro running. Verified: send, receive (with the app closed, ~2 s), Unattended, Accept, pay, Merge/Settle, repeated sends of one ref collapsing to one row, and SEND_SMS denied ⇒ the SMS-app fallback (nothing sent, text pre-filled, not sent). A bank SMS became a suggestion, never a request. Swipe-away keeps a request Unattended (Pass) and in-app Reject works (Pass). **Not verified:** the notification's Accept/Reject buttons — on the debug dev client the tap is delivered (`actionIdentifier: ACCEPT`, right `requestId`) and `coinflow.NOTIFICATION_RESPONSE` starts and finishes ~3 ms later with no state change and no JS log, consistent with the phase-0 warning; re-check on a release-style build, and treat a repeat as a bug. **Note:** the phase-0 warning that the debug client does not reliably host headless JS did not bite here (Metro was running); a release-style build is still the safer check for the receive branch.

### 45.11 As built — phase 6 (Widgets), 2026-09-20

- **Native** (`modules/coinflow-sms`): `WidgetStore.kt` (snapshot in `SharedPreferences("coinflow_widgets")`, parse, `refreshAll`), `CoinflowWidgetProviders.kt` (`SummaryWidgetProvider`, `QueueWidgetProvider`, `QuickAddWidgetProvider`; Indian-grouped ₹, `••••` masking, stale month → `—` with the current month name, taps as `ACTION_VIEW` `PendingIntent`s with `FLAG_IMMUTABLE`), `res/layout/cf_widget_*.xml` (+ `_preview` layouts for the picker), `res/xml/cf_widget_*_info.xml` (`updatePeriodMillis` 30 min, summary resizable 4×2 ↔ 2×2, queue 4×2 ↔ 4×3 vertically, quick add 1×1 ↔ 2×1), `res/values/cf_widget_colors.xml` / `cf_widget_strings.xml`, drawables. Three `<receiver>`s are added by `app.plugin.js` (verified in the generated manifest after `prebuild --clean`).
- **JS:** `publish.ts`, `widget-sync.tsx`, `add.tsx`, `review.tsx`, `widgets.tsx` (see CR-24).
- **Tests:** publish 8 (figures, month bounds, pending + hide, native failure, debounce), deep-link redirects 4 → the whole suite passes; typecheck and lint clean.
- **On-device verification: partial** — the rebuilt client is installed and the user checked the three widgets visually on the Samsung (2026-09-20); still to do: add each widget, both sizes, tap targets (incl. a cold start from Quick add and from a queue row), Hide amounts, a real SMS updating the queue widget with the app closed, and a month rollover (or a simulated date).


---

# Part IV — My accounts, balances & transfers (CR-34, 2026-10-25) — phases A–E built (CR-35 / CR-36)

> Status: **A–C built 2026-10-26 (CR-35) and checked on the Samsung (accounts, manual transfer); D–E built 2026-10-26 (CR-36), including the Balances widget (prototype approved), not yet checked on a device.** Product behaviour is `SPEC-UI-UX.md` §6.25 (UI-101…UI-109). Phases A–E below each ship on their own; nothing here
> changes behaviour for a user who never adds an account except the two relabels (UI-101) and the longer parser output.

## 46. My accounts, balances & transfers

> **Changed 2026-10-27 (CR-41, §37): D50 — an account's balance is Σ of its own transactions from zero.** D44, D45 and D49's "available limit" are superseded; `reconcile.ts`, the snapshot write path and Needs a look are retired. The text below is kept as history where it describes them.

### 46.1 Decisions

| # | Decision | Why |
|---|---|---|
| D43 | **A transfer is two linked rows** (`transferPeerId`), each on its own account, both `type='transfer'` — not one row with a "to" account. | Every account's ledger stays a plain sum of its own rows (balances, reconcile); the banks themselves send two SMS; analytics already filter on `type IN ('expense','income')` (`analytics.ts`), so transfers drop out with no query change. |
| D44 | ~~**Balances are anchored on bank-reported figures**~~ *(superseded by D50, CR-41)* **Balances are anchored on bank-reported figures**, not computed from zero: `balance = latest snapshot + Σ signed rows after it`. | We never see the opening balance; the bank's own number is the only authoritative one. Manual accounts anchor on what the user typed. |
| D45 | ~~**Discrepancies are derived, not stored**~~ *(retired with D44 — no bank figure, nothing to reconcile, CR-41)* **Discrepancies are derived, not stored** (only an "It's fine" acknowledgement is). | Adding a late transaction must fix them with no bookkeeping; a stored row would go stale. |
| D46 | **An account is identified by `bankKey:last4`**, created automatically from SMS, mergeable by the user. | The SMS has nothing else; sender IDs differ per bank *and* per message type, so a user merge is the safety net. |
| D47 | **Auto-link transfers only when unambiguous**; otherwise ask (a Review card). | A wrong silent link hides real spending, a missed link only shows two rows. |
| D48 | **Keep only the last 4 digits and the balance** — never the full account number, never the SMS body. | Matches the existing privacy stance (§33); balances never leave the device (not in logs, crash reports or the widget beyond the numbers the user sees). |
| D49 | *(card figure changed by D50: it is what is **owed**, the signed sum of the card's transactions; cards are still excluded from the Total balance)* Credit-card figure = **available limit**; the same signed arithmetic applies (spend lowers it, a payment raises it). | That is what card SMS report; keeping one rule avoids a special case. Cards are excluded from the "Total balance". |
| D50 | **An account's balance = Σ signed `amountMinor` of every non-deleted transaction with that `accountId`, from zero** (CR-41). Raw amounts, both transfer legs, no pending suggestions, never `null`. | The user wants the balance to be exactly what the recorded transactions explain; bank-reported figures could disagree with the ledger and needed a whole reconcile feature. A starting balance is an ordinary "Balance adjustment" transaction. |
| D51 | **The Total balance = Σ signed `amountMinor` of every non-deleted transaction that is not on a credit-card account** — i.e. all bank / wallet / cash (archived too) rows **plus rows with no account** (CR-42). An account's own balance is unchanged (D50). | The user reads Total balance as "everything I have"; leaving no-account rows out silently dropped real income. One bulk action moves the rows onto an account when the user wants them counted there. |

### 46.2 Data model (migration `0005_my_accounts`, generated with `drizzle-kit generate`)

**`my_account`**

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | text pk | no | uuid |
| `kind` | text `bank`\|`credit_card`\|`wallet`\|`cash` | no | decides allowed payment methods (§46.8) |
| `nickname` | text | no | shown everywhere |
| `bankName` | text | yes | display, e.g. "HDFC Bank" |
| `bankKey` | text | yes | canonical key, e.g. `hdfc` (§46.4) |
| `last4` | text | yes | 3–4 digits as printed in the SMS |
| `matchKey` | text unique | yes | `bankKey:last4`; null for manual / cash accounts |
| `autoCreated` | integer bool | no, 0 | drives the **New** pill / Review card until the user opens it |
| `archivedAt` | integer ms | yes | hidden, kept for history |
| `creditLimitMinor` | integer | yes | optional, display only |
| `dueAt` / `dueAmountMinor` | integer | yes | latest card bill from SMS (§46.4) |
| `createdAt` / `updatedAt` | integer ms | no | |

**`account_balance`** (snapshots; the only balance store)

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `accountId` | text fk → `my_account` on delete cascade | |
| `balanceMinor` | integer | paise; for a card, available limit |
| `asOf` | integer ms | SMS `receivedAt`, or "now" for a manual entry |
| `source` | text `sms`\|`manual` | |
| `dedupeKey` | text unique | `accountId:asOf:balanceMinor` — the same SMS re-read by the reconcile sweep adds nothing |
| `acknowledgedAt` | integer ms, null | set by "It's fine" on the discrepancy that *ends* at this snapshot |

Index `(accountId, asOf)`. **Retention:** on launch (with the existing `maintenance.ts` purge) keep the newest 200 snapshots per account and nothing older than 90 days
except the newest one.

**`transaction`** gains `accountId` (text, fk → `my_account` **on delete set null**, indexed) and `transferPeerId` (text, null — the other row of a pair; no fk, kept
consistent by the repository). **`suggestion`** gains `accountId` (text, null) so the account chosen at ingest survives to Confirm. Existing rows: both null ("No
account") — **no backfill** (the SMS body is not stored; D48).

Guards: a transfer row has `categoryId = null`; `type='transfer'` rows cannot be split (extends the "only debits can be split" guard, §39.6); a row with a
`transferPeerId` always has a peer with the reverse id and opposite direction (repository invariant, tested).

### 46.3 Domain modules (pure, `src/domain/accounts/`, unit-tested first)

- `account-key.ts` — `bankKeyFromSender(sender)`: strips the DLT prefix/suffix (`AX-HDFCBK-S` → `HDFCBK`), maps known headers to one key
  (`HDFCBK`/`HDFCBN`→`hdfc`, `SBIINB`/`SBIPSG`/`SBIUPI`→`sbi`, `ICICIB`→`icici`, `AXISBK`→`axis`, `KOTAKB`→`kotak`, `CANBNK`→`canara`, `PNBSMS`→`pnb`, …); an unknown header becomes its own
  lower-cased key (so it still works, merely un-prettified). `matchKey(bankKey, last4)`. The header → name table is data, extended from `sms-corpus.ts`.
- `balance.ts` — *(rewritten by CR-41: `accountBalance(rows)` = Σ signed rows, `totalBalance(accounts)` = Σ non-card, non-archived balances + `accountCount`; no snapshots, no staleness)* History: `currentBalance(snapshots, rows)` = newest snapshot + Σ signed(rows where `occurredAt > asOf`, not deleted); signed = credit `+`, debit `−`. No snapshot ⇒ `null` (unknown, never 0).
  `totalBalance(accounts)` = Σ of non-card, non-archived accounts with a known balance, plus `knownCount` / `unknownCount` and the oldest `asOf`.
- *(deleted by CR-41)* `reconcile.ts` — `findDiscrepancies(snapshots, rows, toleranceMinor = 100)`: for each consecutive pair `(s₁, s₂)` of an account,
  `expected = s₁.balance + Σ signed(rows with s₁.asOf < occurredAt ≤ s₂.asOf)`, `diff = s₂.balance − expected`; report when `|diff| > tolerance` and `s₂.acknowledgedAt` is null.
  Only the newest 10 pairs are evaluated. Pairs more than 30 days apart are skipped (too much can legitimately have happened).
- `transfers.ts` — `matchTransfer(row, candidates, now)`: candidates = other non-deleted, un-linked rows, `type ∈ {expense, income}`, opposite direction, **equal `amountMinor`**,
  different non-null `accountId`, `|occurredAt − row.occurredAt| ≤ 15 min`. Result: `{ kind:'link', peer }` when exactly one candidate **and** at least one of the pair has `source='sms'`;
  `{ kind:'ask', peers }` when ≥ 2 candidates, or one candidate but neither is an SMS; `{ kind:'none' }` otherwise.
- `card-bill.ts` — `looksLikeCardBillPayment(body)`: the bank's debit SMS mentions a credit-card payment ("towards … credit card", "card bill", "CC payment") **and** a last-4 that equals one of the user's card accounts ⇒ `ask` (single-sided transfer, §46.6).

### 46.4 Parser changes (`domain/parser/`)

`ParsedFields` gains `ownAccount: { bankKey, bankName, last4 } | null`, `balanceMinor: number | null`, `due: { amountMinor, dueAt } | null`.

- **Own account.** `last4` from "A/c XX672", "a/c no. XXXX1234", "card ending 4321", "A/c *1234" (the shapes `isOwnAccountRef` already recognises — that function stays; it now *also* feeds this value
  instead of discarding it). `bankKey` from the sender (§46.3), falling back to a bank name in the body.
- **Balance.** Amount following "Avl Bal" / "Available balance" / "Avail. Bal" / "Bal:" (cards: "Avl limit" / "Available credit limit"). Zero or negative is legal (overdraft), so it is accepted;
  rejected only when it is not a plain number, exceeds ₹100 crore, or the message is a *request* / promo. Balance is still **never** used as the transaction amount (existing rule).
- **Balance-only messages.** `IgnoreReason 'balance-only'` stays for messages with no transaction *and no recognisable own account*; a message with a balance **and** an own account becomes a new
  `ParseResult` variant `{ kind: 'balance', ownAccount, balanceMinor, receivedAt }` — no suggestion, no notification, just a snapshot (§46.5).
- **Due date.** "Total due Rs 14,200.00 … due date 05-Nov-26" (several formats) ⇒ `due`; both fields required, else ignored.
- The ignore gates (OTP, promo, request-money, foreign currency) run **first**, unchanged: a promo that mentions "available balance" can never write a balance.
- Each new pattern gets corpus fixtures in `__fixtures__/sms-corpus.ts` from real messages (HDFC, SBI, ICICI, Axis, Kotak, Canara + two card banks); the corpus test asserts account, balance and "no regression in amount / direction".

### 46.5 Ingest (`services/tasks/sms-ingest.ts`, `sms-reconcile.ts`)

For every parsed SMS with `ownAccount`: `resolveAccount()` finds the account by `matchKey`, or **creates it** (`autoCreated = true`, nickname "HDFC ··672", kind `credit_card` when the SMS says card, else `bank`).
The result id is stored on the suggestion (`accountId`) and copied to the transaction on Confirm; the notification text and the Confirm sheet show it. A `balanceMinor`, when present, is written as an
`account_balance` snapshot **at ingest** (so it counts even while the transaction is still pending in the Review Queue); the unique `dedupeKey` makes the 48-hour reconcile sweep idempotent. A snapshot with
`asOf` older than the account's newest snapshot is still stored (it participates in `findDiscrepancies` ordering) but never becomes "current". Card `due` updates `dueAt` / `dueAmountMinor` only when newer.

A user's **manual** edit of a balance writes a `source='manual'` snapshot with `asOf = now`.

### 46.6 Transfers

- **Auto-link hook:** after any insert / confirm of a row with an `accountId`, `matchTransfer` runs (repository `linkTransferIfAny(txnId)`, inside the same write transaction). `link` ⇒ both rows `type='transfer'`, `categoryId=null`,
  `transferPeerId` set both ways, undo entry pushed. `ask` ⇒ a `transfer_hint` is recorded (a `suggestion`-style Review item: `kind='transfer'` with both row ids) — **no schema table**; derived on read by running `matchTransfer` over un-linked rows of the last 48 h that have no recorded "No" (stored as a key in `app_setting`, `transferHintDismissed:<idA>:<idB>`).
- **Manual transfer** (Add sheet, Transfer segment): `createTransfer({ fromId, toId, amountMinor, occurredAt, note })` inserts the pair atomically.
- **Single-sided transfer** (bill payment whose card-side SMS never came; or "Yes" on a `card-bill` hint): one row `type='transfer'`, no peer.
- **Unlink:** each row returns to `expense` (debit) / `income` (credit), `transferPeerId = null`, category null; the user can then categorise normally.
- **Edit / delete:** editing the amount or account of one side of a pair unlinks automatically (the pair no longer matches); deleting one side leaves the other as a single-sided transfer, flagged in details ("its other half was deleted — Unlink?"); Undo restores both.
- **Analytics & splits:** nothing to change in the SQL (`type IN ('expense','income')`) but a regression test asserts a transfer pair moves none of income / spending / mean / median / category totals / widget figures. CSV export (`export.ts`) gains `account` and `transfer_peer_id` columns; a transfer exports as `type=transfer`.

### 46.7 Repositories (`src/db/repositories/`, `.test.ts` each, against the real in-memory SQLite)

`accounts.ts` — `listAccounts({ includeArchived })`, `getAccount`, `createAccount`, `updateAccount`, `archiveAccount`, `mergeAccounts(fromId, intoId)` (re-points `transaction.accountId`, `suggestion.accountId`, snapshots; keeps the target's nickname; deletes the source),
`resolveAccountFromSms(own)`, `listAccountsWithBalance()` (account + `currentBalance` + oldest/newest `asOf` + discrepancy count). `balances.ts` — `recordSnapshot`, `acknowledgeDiscrepancy(snapshotId)`, `purgeOldSnapshots`. `transfers.ts` — `createTransfer`, `linkTransferIfAny`, `unlinkTransfer`, `listTransferHints`, `dismissTransferHint`.
`transactions.ts` — `accountId` on create / update / list filter; the list query and the Filter sheet gain an `accountIds` filter. Settings: `cardBillRemindersEnabled` (default true).

### 46.8 Payment-method ↔ account kind

`ACCOUNT_KINDS_FOR_METHOD`: `upi → [bank]`, `bank_transfer → [bank]`, `card → [credit_card, bank]`, `wallet → [wallet]`, `cash → [cash]`. Used by the sheet's **Paid from** row and by the parser to pick a default
`paymentMethod`↔account pairing (a UPI debit on `hdfc:672` ⇒ method `upi`, account HDFC ··672). Choosing an account whose kind does not fit the method (possible when editing an old row) is allowed but the chip shows a ⚠.

### 46.9 UI implementation map

`src/app/my-accounts.tsx` (+ test) · `src/features/accounts/` — `account-row.tsx`, `account-sheet.tsx` (registered in `SheetHost` like the category editor), `new-account-card.tsx`, `transfer-hint-card.tsx`, `needs-a-look-card.tsx` ·
`transaction-sheet.tsx` — Transfer segment, **Paid from** chips, relabel · Settings rows (My accounts, Card bill reminders, "Merchant rules") · Home `Total balance` card · Transactions list meta line + Filter sheet group ·
`review-queue.tsx` — three new card types at the top · `transaction/[id].tsx` — account row, Unlink. No change to the tab bar or routing beyond `my-accounts`.

### 46.10 Notifications & widget

- **Card bill reminder:** a scheduled local notification per card with a future `dueAt`, 10:00 two days before (same exact-alarm approach as the daily reminder, `services/notifications/daily-reminder.ts`), cancelled when the due date changes or the setting is turned off; tapping opens My accounts.
  Channel `card-bills`, default importance.
- **Widget schema v2** (additive — v1 keys unchanged, old native code ignores new keys): `"accounts": { "totalMinor": 0, "knownCount": 0, "updatedAt": 0, "items": [ { "id": "", "nickname": "", "balanceMinor": 0, "asOf": 0 } ] }` (≤ 3 items, largest balance first).
  Fourth provider `BalancesWidgetProvider` + `cf_widget_balances*.xml` + `cf_widget_balances_info.xml`; same masking and staleness rules as §44.5–§44.6 (an `asOf` older than 3 days prints "· 3d old"). **Needs a prototype shown to the user before any Kotlin/XML (as UI-099 did for the first three).**

### 46.11 Phases (each ends with typecheck, lint, tests green and an on-device check)

| Phase | Delivers | Needs on-device |
|---|---|---|
| **A — Accounts exist** | migration 0005, `accounts.ts`, `account-key.ts`, parser own-account + corpus, auto-create at ingest, My accounts page + Add/Edit sheet, relabels | real SMS from ≥ 2 banks |
| **B — Transactions know their account** | `accountId` on sheet / notification / Confirm / details / list / filter, **Paid from** chips, manual **Transfer** | yes |
| **C — Transfers** | `transfers.ts`, auto-link + Review card + Unlink, card-bill hint, analytics regression test | a real SBI → HDFC move |
| **D — Balances** | snapshots from SMS, `balance.ts`, `reconcile.ts`, Home total, **Needs a look** | two consecutive balance SMS |
| **E — Cards & widget** | due date parse + reminder, Balances widget (after prototype approval) | release build |

### 46.12 Risks & open questions

- **SMS formats vary.** Balance / last-4 patterns will miss some banks. Failure mode is benign: no account, no balance — the app behaves exactly as today. Each miss becomes a corpus fixture.
- **A wrong auto-created account** (a bank sending two header styles) shows as two accounts; **Merge** is the remedy. This overlaps the known "same SMS from two sender IDs" bug — fixing one should be looked at together with the other.
- **Existing history has no accounts.** Left as "No account" (D48). Open question: offer "assign all past transactions from sender X to this account"? (smsSender *is* stored on SMS-sourced rows, so a bulk assign by sender is feasible.)
- **UPI to your own other account** where only one side is texted stays unlinked (a hint appears only when both sides exist). Acceptable for now.
- **Balance staleness.** Banks skip the balance on some messages; the figure may be days old. UI-103 shows its age and never presents it as live.
- **Release train.** Independent of auto split detection; ship as the next minor version after `v2.0.0`.

### 46.13 Test plan (extends §34 / §45.3)

Pure: `account-key`, `balance`, `reconcile` (in-order / out-of-order / gap > 30 d / acknowledged / tolerance edge / late transaction clears it), `transfers` (exactly one / two candidates / manual-only / 15-min edge / same account / amount mismatch), `card-bill`.
Parser corpus: balance, last-4, due date, balance-only-with-account → `balance` variant, promo-with-balance → ignored. Repositories (real SQLite): create / merge / archive, snapshot idempotency, retention, link / unlink / delete-one-side / edit-unlinks invariants, **analytics unchanged by a transfer pair**, widget snapshot v2, `accountId` filter.
UI: My accounts empty / populated / hidden amounts / stale amber, sheet validation, **Paid from** filtering by method (the 5 methods × 4 kinds), Transfer segment (From ≠ To), Review cards, Home total fallback, Transactions meta line.


---

# Part V — App updates (CR-44, 2026-11-02) — PLAN ONLY

> Status: **planned, not built.** Product behaviour: `SPEC-UI-UX.md` §6.26 (UI-110…UI-113, design draft pending approval). Phase 1 and 2 are built together;
> phase 3 is optional. Decided 2026-11-02: **no system notifications**; automatic check **on by default** with a switch; remind-later = **24 h**; browser fallback always present.

## 47. App updates

### 47.1 Decisions

| # | Decision | Why |
|---|---|---|
| D52 | **The release feed is GitHub's "latest release" for `CKarthikeshwar/coinflow`** — `GET https://api.github.com/repos/CKarthikeshwar/coinflow/releases/latest`. No server of our own. | The repo is public and `release.yml` already publishes every tagged build as a Release with a fixed asset name (`coinflow.apk`). `latest` skips drafts and pre-releases. Unauthenticated limit is 60 requests / hour / IP — far above one check a day. |
| D53 | **Update = download in the app + hand the file to Android's installer.** A silent install is not promised. | Android always asks for confirmation for a sideloaded app (§47.11 lists the one narrow exception, kept as an experiment). |
| D54 | **Check when the app comes to the foreground, at most once per 24 h**, and only if *Check automatically* is on. A manual check always runs. | Same trigger family as `SmsReconciler`; no background job, no notification (D58). |
| D55 | **Skip is per version; remind-later is per version for 24 h; a manual check ignores both.** | User request: a skipped version must stay reachable from Settings. |
| D56 | **Integrity: https only · host allow-list · size match · SHA-256 from the release's `coinflow.apk.sha256` asset · Android's own signature check.** An in-app install is offered only when the checksum asset exists; otherwise only "Download in browser". | A truncated / corrupted download must be caught before Android shows an error; a tampered file also fails because Android refuses an update signed with a different key (the keystore fingerprint never changes: SHA-256 `2719b07b…d7a9`). |
| D57 | **Privacy: one GET, no body, no identifiers, default headers only; nothing is sent about the user, the device or the app's data.** Amends **D21 / P-9**: "no network" → "no network except crash reporting and the update check". | Keeps the local-first promise honest. |
| D58 | **No system notifications for updates.** | Owner decision; the prompt appears in the app. |

### 47.2 Data (reuses `app_setting`; no migration)

`update.autoCheck` (`'1'`/`'0'`, default `'1'`) · `update.lastCheckedAt` (ms) · `update.skippedVersion` (`'2.2.0'`) · `update.snoozedVersion` + `update.snoozeUntil` (ms) ·
`update.latest` (JSON: `version`, `publishedAt`, `apkUrl`, `apkSize`, `sha256Url`, `htmlUrl` — no release notes, UI-UX CR-30) — the last good result, so Settings opens instantly and offline ·
`update.installedVersionSeen` (the version the app last ran as — detects "just updated", §47.6).

### 47.3 Domain (pure, `src/domain/app-update.ts`, unit-tested first)

- `parseVersion('v2.2.0' | '2.2.0')` → `[2,2,0]` or `null` (anything not `MAJOR.MINOR.PATCH` is rejected — a tag like `v2.2.0-beta` is never offered).
- `compareVersions(a, b)`. **Never offer an equal or lower version** (no downgrades).
- `decidePrompt({ installed, latest, skippedVersion, snoozedVersion, snoozeUntil, lastPromptAt, now, manual, autoCheck })` → `'show' | 'none'`:
  manual ⇒ `'show'` whenever `latest > installed`; automatic ⇒ `'show'` only when `latest > installed`, `autoCheck`, version ≠ `skippedVersion`, not inside the snooze for *that* version.
- `settingsStatus(...)` → `'up_to_date' | 'available' | 'skipped' | 'error'` for the page (§6.26 UI-112).

### 47.4 Service (`src/services/updates/`)

- `check.ts` — `checkForUpdate({ manual })`: `fetch` with an 8 s `AbortController`, `Accept: application/vnd.github+json` only; validates the shape (`tag_name` matches `^v\d+\.\d+\.\d+$`, `draft`/`prerelease` false, an asset named exactly `coinflow.apk` and `coinflow.apk.sha256`, `browser_download_url` hosts in the allow-list); persists `update.latest` + `lastCheckedAt`; returns `{ kind: 'available'|'up_to_date'|'error', … }`. Errors never throw into the UI; the automatic path swallows them.
- `download.ts` — `expo-file-system` download of `apkUrl` into the app's cache (`updates/coinflow-<version>.apk`), progress callback, cancel; checks length against the release's `size`; computes SHA-256 **natively** (§47.5 — a 43 MB file is not hashed in JS) and compares with the published value; deletes the file on any failure.
- `installed-version.ts` — the running version from `expo-constants` (`expoConfig.version`), cross-checked with the native `versionName` at startup in dev (warns on mismatch).
- `use-update-prompt.ts` — the foreground trigger (24 h throttle), waits for typing sheets to close, opens `update-sheet`.

### 47.5 Native (`modules/coinflow-sms`, Kotlin)

`canInstallPackages()` (`PackageManager.canRequestPackageInstalls`) · `openInstallPermissionSettings()` (`Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES` for our package) ·
`sha256File(path)` (streaming `MessageDigest`) · `installApk(path)` — a `PackageInstaller` session (reports `STATUS_PENDING_USER_ACTION` → starts Android's confirm, and maps failures:
`INSTALL_FAILED_UPDATE_INCOMPATIBLE` / signature ⇒ "signed differently", `INSUFFICIENT_STORAGE`, aborted by user ⇒ back to *Ready to install*). Manifest: `REQUEST_INSTALL_PACKAGES`,
a `FileProvider` limited to the `updates/` cache folder. Nothing else new; the SMS permissions are untouched.

### 47.6 App integration

`src/app/app-updates.tsx` (Settings › App updates) · `src/features/updates/` — `update-sheet.tsx` (states: available · allow-installs · downloading · ready · error; installs permission → returns to *ready*, never auto-installs), `update-status-card.tsx`, `use-update-state.ts` · a Settings row with the dot ·
`sheet-registry.ts` / `SheetHost` entry · **Just updated:** at startup, if the running version ≠ `update.installedVersionSeen`, delete `updates/` cache, show the "Updated to 2.2.0" snackbar once (no action), store the new value (a *first-ever* launch only stores it, no toast).

### 47.7 Process — how each caution is handled

| # | Caution | Handling | Where / when |
|---|---|---|---|
| 1 | **A new network call in a "no network" app** | Spec amendment (D57, this CR) · Settings switch · request has no body / identifiers / custom headers (a unit test asserts the exact `fetch` call) · README privacy line · the page explains it in one sentence | CR-44, phase 1, README task T2 |
| 2 | **Tag says 2.2.0 but the APK reports 2.1.0 → "update available" forever** (this already happened once: the 2.0.0 build shipped reporting 1.0.1) | `release.yml` gains two guards that **fail the release**: (a) tag == `app.json` `version`; (b) after the build, `aapt2 dump badging` on the APK reports `versionName` == tag and a `versionCode` greater than the previous release's. Local builds: a "before you build" checklist in `docs/` (`android/` is generated; bump via prebuild, not by hand) | T3, before the first update-enabled release |
| 3 | **Corrupted download / tampered file** | Size + SHA-256 before Android is involved; Android's signature rule as the second lock; the file is deleted on failure; tests with a truncated file, a flipped byte, and a wrong-key APK | `download.ts` tests, phase 2 on-device |
| 4 | **Testing without publishing a real new version** | Build the feature as `2.0.9` (a throw-away local build) → it sees the real `v2.1.0` release. For repeatable runs a **dev-only** feed override (`EXPO_PUBLIC_UPDATE_FEED`, honoured only when `__DEV__`; release builds ignore it) points at a local JSON fixture | phase 1/2 test plan |
| 5 | **Keystore continuity** — a different key makes every future update fail | Keystore + passwords backed up outside the repo (owner action, recorded in `docs/`); fingerprint `2719b07b…d7a9` written in `docs/` and checked by the release workflow after signing; installer failure mapped to the "signed differently" message | T3 |
| 6 | **"Install unknown apps" is a hurdle for users** | The allow-installs step explains it in three lines and deep-links to the right Settings page; the browser route needs no permission; **a website page documents it with Samsung / Motorola / Pixel steps (task T1)** | phase 2 + T1 |
| 7 | **The app is killed during install** | Nothing is written during install; SQLite is WAL, so a kill is safe; the copy tells the user it will close; migrations already run at next start (`MigrationGate`) | phase 2 on-device |
| 8 | **GitHub down / rate-limited / offline** | 8 s timeout; last good result cached; automatic check silent, manual check says "Couldn't check"; the app never waits on the network to start | phase 1 |
| 9 | **Untrusted release text** | Nothing from the release body is shown or followed: only the version, asset URLs and size are read, each validated (§47.4) | `check.ts` tests |
| 10 | **A phone with a dev / differently-signed build** | Mapped installer error, plain message, browser fallback offered | phase 2 |
| 11 | **Prompt at a bad moment** | Waits for typing sheets, never on first launch after install/update, once a day, never during migration | `use-update-prompt` tests |

### 47.8 Phases

| Phase | Delivers | Needs on-device |
|---|---|---|
| **1 — Check & prompt** | `app-update.ts`, `check.ts`, settings keys, `update-sheet` (available state), Settings row + App updates page, skip / later, "Download in browser" (opens the release asset URL), dev feed override | the `2.0.9` test build |
| **2 — In-app download & install** | `download.ts`, native module functions, allow-installs step, progress, checksum, install hand-off, just-updated toast, error states, release-workflow guards + `coinflow.apk.sha256` asset | Samsung + Motorola, release build, both with the permission off and on |
| **3 — Optional** | silent-update experiment (§47.11); Expo OTA for JS-only fixes (separate CR) | — |

### 47.9 Test plan

Pure: `parseVersion` / `compareVersions` (2.10.0 > 2.9.0, equal, lower, malformed, pre-release rejected) · `decidePrompt` matrix (manual, auto, skipped same / newer version, snooze inside / outside, autoCheck off) · `settingsStatus`.
Service: `check` with mocked `fetch` (ok / 403 rate limit / 500 / timeout / bad JSON / draft / missing asset / foreign host) and an exact-call assertion · `download` (progress, cancel, size mismatch, hash mismatch).
UI: sheet states, Settings page states (4), switch, dot, "just updated" toast once.
On-device (phase 2): permission off → settings → return; permission on; cancel mid-download; airplane mode; wrong-key APK; low storage; update from `2.0.9` → `2.1.0` keeping data (transactions, accounts, settings intact).

### 47.10 Follow-up tasks (not code in this repo) — see `traceability.md`

T1 website page "How to allow installs" · T2 README + `docs/sentry-and-ci.md` updates · T3 `release.yml` guards + checksum asset · T4 keystore backup + fingerprint note.

### 47.11 Notes & experiments

- **Silent install:** Android 12+ allows an installer app to update the apps it installed without a prompt (`USER_ACTION_NOT_REQUIRED`), only when CoinFlow itself installed the current version, the app is not on screen, and the OEM allows it. Phase 3 may try it; the UI never promises it.
- **Play Store:** not an option — restricted SMS permissions; this is why the app updates itself.
- **Expo OTA (`expo-updates`):** would ship JS-only fixes with no installer step; needs an Expo account, runtime-version policy and code signing — a separate decision.
- **Obtainium** (a free third-party app that tracks GitHub releases) already does this for a single user; no code needed on the owner's own phone.

### 47.12 As built — phases 1 + 2 (2026-11-02)

Built together, as agreed. **Not yet checked on a device** (needs a release build; see §47.13).

- **Domain:** `src/domain/app-update.ts` — `parseVersion`, `compareVersions`, `isNewer`, `decidePrompt`, `isAutoCheckDue`, `settingsStatus`, `parseSha256`, `formatMegabytes` (28 tests). Release notes were dropped from the design (UI-UX CR-30), so there is no `trimNotes`.
- **Services (`src/services/updates/`):** `feed.ts` (constants, `UpdateInfo`, `UpdateError`), `check.ts` (`parseRelease`, `checkForUpdate`, exact-call test for D57), `download.ts` (space check → published checksum → `expo-file-system/legacy` download with progress → size → native SHA-256), `installer.ts` (native wrappers with safe fallbacks), `controller.ts` (prompt buttons, steps, cancel, retry, browser fallback), `auto-check.ts` (just-updated, daily check, wait-for-sheet), `installed-version.ts`.
- **State:** `src/stores/update-flow.ts` (phase `idle | prompt | downloading | permission | ready | installing | error`, progress, error kind, check flags). Persisted keys are the seven `update.*` settings (§47.2); `update.latest` holds `version, publishedAt, apkUrl, apkSize, sha256Url` (no `htmlUrl`, no notes).
- **UI:** `src/features/updates/update-sheet.tsx` (registered as sheet `appUpdate`; swipe / scrim are off while downloading or installing), `update-host.tsx` (mounted next to `SmsReconciler`), `use-update-state.ts`, `src/app/app-updates.tsx` (+ `.web.tsx` Android-only notice), Settings row with the dot. New icons `circle-check`, `wifi-off`.
- **Order of steps (corrects the first sketch):** download → verify → *if* "Install unknown apps" is off, "Allow installs" → "Ready to install". The download needs no permission, so asking first would be pointless; the owner's step 3 ("come back and press Install") also implies the file is already there.
- **Native (`modules/coinflow-sms`):** `ApkInstaller.kt` (`sha256` streaming, `install` via a `PackageInstaller` session, `InstallResultReceiver` reached through an *explicit* intent — Android 14 rejects mutable PendingIntents with implicit intents), four module functions (`canInstallPackages`, `openInstallPermissionSettings`, `sha256FileAsync`, `installApkAsync`), config plugin adds `REQUEST_INSTALL_PACKAGES` and the non-exported receiver. **The Kotlin could not be compiled in the build sandbox (Gradle cannot open its loopback socket there); it was desk-checked only — the first Gradle build is its first compile.**
- **Release pipeline (`.github/workflows/release.yml`):** tag == `app.json` version (before building); after building: APK `versionName` == tag, `versionCode` greater than the previous release's, signing certificate SHA-256 == `2719b07b…d7a9`; publishes `coinflow.apk.sha256` next to `coinflow.apk`. (T3 done.)
- **Tests:** domain 28, check 9, download 11, controller 15, auto-check 11, update-sheet 10, app-updates page 7, Settings row 2.
- **Manifest changes need a fresh prebuild:** `npx expo prebuild --platform android` before the next Gradle build, or the new permission and receiver will be missing from `android/`.

### 47.13 How to test it on a phone

An update can only be offered by a release *newer* than the installed build, and an in-app install needs the release to carry `coinflow.apk.sha256`. So: (1) cut the release that contains this feature (CI publishes both files) and install it on the phone; (2) later cut the next release (any version bump); (3) open the phone's app — the prompt appears. Releases made before this feature (up to 2.2.0) have no checksum file, so for them the app offers only "Download in browser" ("Can't check this download"). Run the matrix in §47.9 with the permission off and on, airplane mode, cancel mid-download.


---

# Part VI — Import a statement (CR-48, 2026-12-24) — BUILT 2026-12-24 (phases 1–3; not yet checked on a device)

Linked UI/UX: `SPEC-UI-UX.md` §6.27 / CR-32 (**design approved 2026-12-24**). Target release **v2.4.0** (version bump to 2.4.0 / `versionCode` 8 is done at release time). See §48.11 for what was built.

## 48. Import a statement

### 48.1 Why, and what the data showed

On 2026-12-24 a real PhonePe statement (`PhonePe_Statement_Nov2026_Dec2026.csv`, 124 rows, 11 Nov – 11 Dec 2026) was compared, by time only, with the phone's Canara SMS inbox: only **50 of 124**
rows (40 of 104 debits, 10 of 20 credits) had a Canara SMS within 3 minutes; the nearest-SMS gap stops improving after 3 minutes (40 matches at 3 min, 43 at 10). The missing ones are spread over
every week and every amount size. So a file import is the only complete source, and **±3 minutes** is the evidence-based duplicate window.

### 48.2 Decisions

| # | Decision |
|---|---|
| **D58** | **Import creates Review Queue suggestions, not transactions.** The user still categorises and saves (or *Save all*). *Why:* same review step as every other source; imported payee names are not trusted blindly. *Alternative (direct to Transactions) rejected for v2.4.0 — easy to add later as a switch.* |
| **D59** | **No UTR column; no migration.** Duplicates are decided by the same facts the SMS dedupe key uses (§17.3) — direction, amount, minute — with the **account** standing in for the SMS sender (a statement has no sender), compared with a time window instead of exact-minute equality. |
| **D60** | **One-to-one matching.** Each existing entry can account for at most one statement row. Two ₹50 payments in the same minute, with one already recorded, give one *Already recorded* and one *New*. |
| **D61** | **Window = 3 minutes** (`IMPORT_MATCH_WINDOW_MS = 180_000`), from the 2026-12-24 measurement (§48.1). **Maybe-recorded band = 3 min < gap ≤ 30 min**, same account, direction and amount — shown **unticked**. |
| **D62** | **An import's own key** stops a second import of the same file: `dedupeKey = sha256('import' + '|' + accountKey + '|' + amountMinor + '|' + floor(occurredAt/60000) + '|' + direction)`. Stored in the existing `suggestion.dedupeKey` (unique) and copied to the transaction on save. Same shape as §17.3, so `hasDedupeKey` already finds it. |
| **D63** | **What counts as "already there":** non-deleted transactions, **pending** suggestions, and **dismissed** tombstones (a deliberate "no") on the same account (or with no account — every row from before accounts). Soft-deleted transactions do **not** count — **decided 2026-12-24 (OQ-1): a transaction the user deleted comes back as New on the next import.** |
| **D64** | **A batch is identified by the sender text** — `smsSender = 'import:phonepe:<batchId>'` (`batchId` = base36 of the import time), `smsReceivedAt = occurredAt`. No new column. *Undo import* deletes the **pending** suggestions with that prefix. `suggestion.smsSender` is NOT NULL, hence the value. |
| **D65** | **Transactions get `source: 'import'`.** `source` is a TypeScript-level enum on a plain TEXT column (no CHECK constraint in migration 0000), so adding `'import'` needs no migration. Code that tests `source === 'sms'` (`transaction/[id].tsx`, `transfers.ts`, `persons.ts`) is reviewed case by case — an import behaves like a manual entry for transfer pairing and like an SMS one for the "Imported" label. |
| **D66** | **Formats are plug-ins.** `StatementFormat { id, label, detect(lines), parse(lines) }`. v2.4.0 ships **PhonePe CSV** only. A bank format (Canara) is added when a real sample exists; nothing is guessed. |
| **D67** | **No network, no new native code.** The file is read on the phone. New dependency: `expo-document-picker` (file picker; needs a prebuild). `expo-file-system` is already installed. The "no network" test is unchanged. |

### 48.3 Data

No migration. `transactions.source` gains the TS value `'import'`; `suggestion` rows use `smsSender = 'import:phonepe:<batchId>'`. Nothing else changes in `schema.ts`.

### 48.4 Domain (pure, unit-tested first) — `src/domain/statement/`

**`phonepe-csv.ts` — `parsePhonePeCsv(text): { rows, skipped, meta }`**
- Split lines; find the **header row by its column names** (`Date`, `Time`, `Transaction Details`, `Transaction ID`, `UTR`, `Transaction Type`, `Credit/debit instrument`, `Amount`) — never by line number. Everything before it (title, duration) is preamble; everything after the last row with a type is footer (the disclaimer) and is ignored.
- CSV with quoted fields; RFC-4180 quotes; UTF-8 (payee names may contain emoji — kept as is).
- Row → `{ occurredAt, direction, amountMinor, accountLast4, payee, externalId }`:
  - `Date` ("Dec 11, 2026") + `Time` ("03:39 pm") → local time (device zone).
  - `Transaction Type` `DEBIT`/`CREDIT` → `debit`/`credit`; any other value → counted in `skipped`.
  - `Amount` → paise with exact decimal parsing (`"9.36"` → 936) — never floating point.
  - `Credit/debit instrument` ("Paid by XX9672" / "Credited to XX9672") → last four digits.
  - `Transaction Details`: strip a leading "Paid to " / "Received from " → `payee`; "Payment to …" (the `OL…` bill-payment rows) is kept with its text.
  - `externalId` = Transaction ID (only for the result page's skipped list; **not stored**).
- Detect: a file whose header lacks the required columns → `null` (the screen says it is not a PhonePe statement).

**`match.ts` — `classifyStatementRows(rows, pool, now): { fresh, already, maybe }`** (pure; `pool` = existing entries as `{ id, kind, accountKey, direction, amountMinor, occurredAt }`)
1. Drop rows outside the chosen date range.
2. A row whose D62 key is already in `pool` keys → `already`.
3. Build all (row, entry) pairs with the same direction + amount, any account (CR-49), and `|Δt| ≤ 180 000 ms`; sort by Δt ascending; assign greedily, each row and each entry used once → matched rows go to `already`.
4. Remaining rows: if an unclaimed entry has the same direction + amount (any account, CR-49) with `180 000 < |Δt| ≤ 1 800 000` → `maybe`; else `fresh`.
5. Deterministic and stable: ties broken by row order.

### 48.5 Service — `src/services/statement-import/`

`previewImport(text, { accountId?, range })` → parse → resolve account (§46 `accounts.ts`: match by last four digits of the key; one match → use it; otherwise return `needsAccount: { last4, candidates }`) → load pool (transactions + suggestions in the row span ± 30 min) → classify → return groups and counts. **Writes nothing.**

`commitImport(preview, selectedMaybeIds)` → in one DB transaction: `createSuggestion` for each `fresh` row and each ticked `maybe` row (`status: 'pending'`, `accountId`, amount, direction, time, `account` text, payee into the note/description exactly as an SMS suggestion carries its merchant, `dedupeKey` per D62, `smsSender` per D64); then run the existing category-suggestion pass (§17.3 steps that fill `categoryId` from merchant rules). **Posts no notification** (the notification path in `sms-ingest.ts` is not called). Returns `{ batchId, added, already, skipped, withoutSms }`.

`undoImport(batchId)` (called by the **Undo** action on the snackbar shown after adding, UI-117; no result page) → delete pending suggestions whose `smsSender` starts with `import:phonepe:<batchId>`; returns the count. Saved ones stay.

### 48.6 UI integration

- `src/app/data.tsx` (+ `.web`) gets the **Import a statement** row → `expo-document-picker` (`type: ['text/csv','text/comma-separated-values','application/csv','*/*']` filtered by extension, because Android reports CSV types inconsistently) → `src/app/import-statement.tsx` (+ `.web.tsx` stub, as the other screens).
- `src/features/statement-import/`: `preview-page`, `account-sheet` (registered in `sheet-registry.ts`), `result-page`, `use-import-flow` (store). Review Queue card: the **Imported** chip, shown when `smsSender` starts with `import:`.
- Add the Data row to the Settings test and the page tests; the `.web` sibling follows the existing pattern.

### 48.7 Phases

1. **Domain:** `phonepe-csv.ts` + `match.ts` with tests, using the real file's shapes (anonymised fixtures: 4 same-day same-amount pairs, decimal amounts, an `OL` payment row, an emoji payee, the footer).
2. **Service:** preview / commit / undo against the real DB (as `suggestions-real.test.ts` does), including "import twice adds nothing" and "does not match a deleted transaction".
3. **UI:** after the §6.27 prototype is approved.
4. **Later (not v2.4.0):** a bank format once a sample exists; Android share-in; optionally direct-to-Transactions.

### 48.8 Test plan

Parser: header found with 3 preamble lines; footer ignored; quoted commas; `"9.36"` → 936; `DEBIT`/`CREDIT`; "Paid to"/"Received from"/"Payment to"; a row with an unknown type is skipped and counted; not-a-statement → `null`; Windows line endings; BOM. Matcher: exact; ±3 min inside/outside; one-to-one (2 rows, 1 entry); same minute, two entries; different account → not a match; entry with no account → match; pending suggestion and dismissed tombstone count; deleted transaction does not (OQ-1); `maybe` band edges (3 min + 1 ms, 30 min); idempotent second import; date range. Service: no notification posted; undo removes only pending; saved items survive undo; amount with paise round-trips.

### 48.9 Process and risks

| Risk | Handling |
|---|---|
| Adding `'import'` to `source` breaks a `=== 'sms'` branch | Each use reviewed (§48.2 D65); tests for the three call sites |
| A wrong match hides a genuinely new payment | The window is small and measured; `maybe` rows are shown, not hidden; the *Already recorded* list can be opened and read |
| PhonePe changes its CSV | Header-name detection, a clear "doesn't look like a PhonePe statement" error, nothing written on failure |
| New dependency needs a native rebuild | `npx expo prebuild --platform android` before the Gradle build; the release workflow already runs prebuild |
| Real payment data in the repo | The sample file is **never committed**; test fixtures are invented rows with the same shapes |
| Import floods the Review Queue | Date-range control; *Save all* with the Default category (CR-12) |

### 48.10 Open questions

- ~~**OQ-1**~~ — *Resolved 2026-12-24:* a deleted transaction does **not** count as recorded; it comes back as New.
- **OQ-2** — Direct-to-Transactions switch — later or never?
- **OQ-3** — Canara statement format — needs a real sample from the owner.

### 48.11 As built — phases 1–3 (2026-12-24)

- **Domain** (`src/domain/statement/`): `csv.ts` (RFC-4180 reader), `phonepe-csv.ts` (`readPhonePeCsv`, `parseAmountMinor`, `parseStatementDateTime`), `match.ts` (`classifyStatementRows`), `import-sender.ts` (`importSender`, `isImportSender`, `batchIdOf`, `importKeyMaterial`), `types.ts` (the 3-minute / 30-minute windows). Checked against the owner's real 124-row file (counts only: 104 debits, 20 credits, one account, 6 decimal amounts, 0 skipped).
- **Service** (`src/services/statement-import/`): `read`, `accounts` (a remembered choice is the setting `import.account.<last4>`), `preview` (`buildPreview`, `importKeysFor`, `importKeyIsHeld`), `commit` (`commitImport`, `undoImport`), `controller` (the flow), `index`.
- **UI:** `src/app/import-statement.tsx` (+ `.web.tsx` Android-only notice), `features/statement-import/import-sheet.tsx` (one sheet, `importStatement`, for *Which account?* and *wrong file*), Settings › Data row, the *Imported* chip on `SuggestionCard`, "Imported from a statement" on Transaction details, `stores/statement-import-flow.ts`.
- **Changes to existing code:** `source` gains `'import'` (TS enum only); `write-confirmed-transaction.ts` and `respond.ts` (Save all) set it from the `import:` tag; `transfers.ts` treats an import like an SMS row for auto-linking; `reconcile.ts` and the group summary (`countNotifiablePending`) skip imports; the toast store and `Toast` gained an optional second action; three icons added.
- **Deviations from the draft, all small:** *Custom* dates are two day-steppers (From / To, bounded by the file) instead of a calendar; *Create account "XX9672"* creates a bank account with those digits straight away (marked **New** in My accounts, renamable) instead of opening the account sheet; the Review Queue card keeps its existing text (type, account, time) and gains only the chip, it does not show the payee, as today's cards do not either; a key held only by a *confirmed* suggestion whose transaction was deleted counts as free (D63, OQ-1).
- **Needs a prebuild:** new dependency `expo-document-picker`; run `npx expo prebuild --platform android` before the next Gradle build.
- **Tests:** domain 44, service 15, controller 10, preview page 8, sheet 3, plus `write-confirmed` (+1), `reconcile` (new), `data` (+1). `typecheck` and `lint` clean.
- **To check on a phone:** the picker accepts the PhonePe CSV from Downloads or Telegram; the preview counts; Add, then the snackbar with Undo / View; the Review Queue chip; Save all saves them as imports; importing the same file again offers nothing; a non-PhonePe CSV shows the wrong-file sheet.
