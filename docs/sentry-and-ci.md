# Maestro, Sentry, CI & Releases — a plain-language setup guide

This doc explains four pieces of the project that need a human to finish or run them:

1. **Maestro** — optional end-to-end testing (drives the real app on a real device/emulator).
   One flow written, never run yet.
2. **Sentry** — optional crash reporting. Installed but not wired to an account yet.
3. **CI** — the automatic checker that runs every time you push code to GitHub. Already
   working; this explains what it is and how to read it.
4. **Releases** — the automatic pipeline that builds a signed APK and publishes it to GitHub
   whenever you push a version tag. Already working (first real release: `v1.0.0`).

None of the four block development. You can build every feature without touching any of them.

---

## Part 1 — Maestro (a robot that taps through your app for you)

### What Maestro is, in one paragraph

You know how you've been testing the app by installing it and tapping around yourself? Maestro is
a free tool that does that *for* you, automatically. You write down the steps once — "tap this
button, type this number, check that this text shows up" — in a plain text file, and Maestro
replays those exact steps on your phone or emulator, every time, without you touching anything.
It's like a recording of your testing routine that plays itself back.

### Why bother, when you already test by hand?

Because a plain script like `adb` can only say "tap at this exact pixel spot on the screen" — it
has no idea what a button *is*, and it can't check whether the app actually did the right thing
afterward. It just taps blindly. Maestro is smarter: you tell it "tap the button that says Add",
and it finds that button by its label, wherever it happens to be. It can also *check* things —
"after I tap Add, does the word 'Added' show up?" — and tell you pass or fail. That's something
plain `adb` simply can't do.

A lot of the bugs found while building this app (a popup not closing, the phone's Back button not
working, a fast double-tap breaking something) only show up when something is actually running on
a real screen, with real animations and real timing — the kind of thing that's easy to miss when
testing by hand once, but exactly what a repeatable automatic script is good at catching every
time.

### What's already done

- One test script already exists: `e2e/j4-manual-add.yaml`. It walks through adding a transaction
  by hand — open the Add screen, type in an amount, pick a category and a payment method, tap
  Add, check that the "saved" message shows up.
- **It has never actually been run, not even once.** It was written without Maestro installed and
  without a phone/emulator connected, so think of it as a rough first draft. The very first time
  you run it, something will probably not quite match (maybe a button's exact wording is slightly
  off) and it'll need a small fix. That's normal and expected — not a sign anything is broken.

### A couple of words you'll run into

| Word | In plain terms |
|---|---|
| **Maestro CLI** | The actual program you install on your computer, similar to how you already have `adb`. "CLI" just means you type commands for it rather than clicking icons. |
| **Flow** | One script — one text file listing the steps to run. `e2e/j4-manual-add.yaml` is one flow. |
| **Step** | One instruction inside a flow, like "tap this" or "check that this text is visible." |

### How to actually use it, step by step

#### 1. Install Maestro (a one-time thing)

This is separate from the app itself — you don't run `npm install` for it, same as you didn't for
`adb`. The exact install instructions can change, so rather than copy a command from here that
might go out of date, use the official page:

<https://maestro.mobile.dev/getting-started/installing-maestro>

After installing, check it worked by typing this in your terminal:

```bash
maestro --version
```

If it prints a version number, you're set.

#### 2. Get the app running on your phone or emulator

Nothing new here — use the exact same build you've already been testing with. Just make sure
either your phone is plugged in and shows up when you run `adb devices`, or an Android emulator
is open.

#### 3. Run the script

Type this:

```bash
maestro test e2e/j4-manual-add.yaml
```

Maestro will open the app by itself and start tapping through the steps, right in front of you.
You'll see it happening live on the screen. If a step can't find what it's looking for, Maestro
stops and prints exactly which step failed and why.

#### 4. If (when) it fails the first time, fix it

Since nobody has run this script before, expect the first attempt to trip up somewhere — usually
because the text it's looking for doesn't exactly match what's on screen. Read the error message,
open the `e2e/j4-manual-add.yaml` file, and adjust that one line. Then run it again. Repeat until
it gets all the way through.

#### 5. After that, it's done

There's nothing ongoing to maintain. It's not hooked up to run automatically anywhere (see Part 3
below on CI) — you just run the same command by hand whenever you want to double-check that flow
still works, for example right before you plan to ship a build.

### What it's not for

- **You don't need this.** Everything still works fine without it — it's an extra safety net, not
  a requirement. Skipping it entirely costs nothing.
- It doesn't run automatically on GitHub (see Part 3) — it needs a real phone or emulator, which
  GitHub's automatic checks don't have. You run it yourself, by hand, whenever you want to.
- It's separate from the other automatic tests already in this project (the ones that run inside
  `npm test`) — those check the code's logic quickly without needing a phone at all; Maestro
  checks the real, finished app the way a person actually uses it, which is slower but closer to
  the real experience.

### Does it cost anything?

No — the tool itself is free to install and run on your own computer/phone. (Maestro's company
also sells a paid cloud service that runs your scripts on servers instead of your own device —
this project doesn't use that, and you don't need it.)

---

## Part 2 — Sentry (crash reporting)

### What Sentry is, in one paragraph

When an app crashes on a real user's phone, the developer normally has no idea it happened.
Sentry is a service that catches the crash, records the technical details (which line of code
blew up, on what phone, running what app version), and shows it to you on a website dashboard.
You fix bugs you'd otherwise never hear about.

### Why CoinFlow uses it very carefully

CoinFlow holds financial data, so the spec (`SPEC/SPEC-implementation.md` §33.4, decision D34) locks
down Sentry hard:

- **Off by default.** The code only starts Sentry when the user turns on a "Send crash reports"
  switch in Settings. If they never do, Sentry never runs and the app never talks to the network
  at all.
- **Scrubbed.** Even when on, it sends stack traces only — never a transaction amount, a merchant
  name, an account, or the text of an SMS.

So Sentry is a "nice to have for debugging", not a core dependency. If you skip this whole
section, the app still works; you just won't get crash reports.

### What's already done

- `@sentry/react-native` is installed.
- `app.json` has `"@sentry/react-native"` in the `plugins` list and an empty
  `extra.sentryDsn` string waiting for a value.
- Because there's no account yet, `npx expo` commands print this **harmless warning**:

  ```
  [@sentry/react-native/expo] Missing config for organization, project.
  ```

  That's expected until you do the steps below. It does not break anything.

### Vocabulary you'll hit

| Term | What it actually means |
|---|---|
| **Organization** (org) | Your Sentry account's top-level name. You pick it at signup, e.g. `ck-workforce`. Its short form is the "org slug". |
| **Project** | One app inside your org. You'll make one called `coinflow`. Its short form is the "project slug". |
| **DSN** | A URL that tells the app *where* to send crash reports. Safe to put in the app — it can only *submit* crashes, not read them. Looks like `https://abc123@o456.ingest.sentry.io/789`. |
| **Auth token** | A secret key used **only at build time** to upload "source maps" (files that turn minified crash traces back into readable code). This one is sensitive — never commit it. |

### Step-by-step

#### 1. Make a Sentry account

Go to <https://sentry.io/signup/> and sign up (the free "Developer" plan is plenty). During
setup it asks for an **organization name** — this becomes your org slug.

#### 2. Create the project

- In Sentry: **Projects → Create Project**.
- Platform: choose **React Native**.
- Name it `coinflow`. This becomes your project slug.
- Sentry shows you a **DSN** on the next screen. Copy it. (You can always find it later under
  **Settings → Projects → coinflow → Client Keys (DSN)**.)

#### 3. Put the DSN in the app

Open `app.json` and paste the DSN into the empty field:

```jsonc
"extra": {
  "router": {},
  "sentryDsn": "https://PASTE_YOUR_DSN_HERE@o0.ingest.sentry.io/0",
  "eas": { ... }
}
```

This value is not secret — it's fine to commit it.

#### 4. Fill in the plugin config

Still in `app.json`, change the plugin entry from the bare string:

```jsonc
"@sentry/react-native"
```

to the configured form:

```jsonc
[
  "@sentry/react-native",
  {
    "organization": "your-org-slug",
    "project": "coinflow",
    "url": "https://sentry.io/"
  }
]
```

Keep it **last** in the `plugins` array (it wraps the app's startup code and adds a build hook —
`SPEC/SPEC-implementation.md` §35.2). After this, the "Missing config" warning goes away.

#### 5. Create the auth token (only needed for real release builds)

You can skip this until you're doing an EAS `production` build.

- Sentry: **Settings → Auth Tokens → Create New Token**.
- Scopes: `project:releases` and `org:read` are enough.
- Copy the token. **Do not put it in `app.json` or any committed file.**
- Give it to EAS as a secret instead:

  ```bash
  npx eas secret:create --scope project --name SENTRY_AUTH_TOKEN --value "your-token"
  ```

  EAS injects it only during cloud builds. Locally, you'd put it in a `.env` file (already
  git-ignored via `.env*.local`) or your shell environment.

#### 6. Confirm the wiring later

When feature work reaches the Settings screen and the crash-reporting toggle
(`SPEC/SPEC-implementation.md` §33.4), the code path is: toggle ON → `Sentry.init()` runs with the
DSN → force a test crash → the event appears in your Sentry dashboard within a minute, carrying
**no** financial fields. Until that screen exists there's nothing to test.

### One more note: blocked install script

During `npm install` you'll see a warning that `@sentry/cli` has a "postinstall script not yet
covered by allowScripts". That's this machine's npm security setting refusing to auto-run a
downloaded script. `@sentry/cli` is only used to upload source maps during release builds. If a
release build ever complains that the Sentry CLI binary is missing, run:

```bash
npm exec -- sentry-cli --version   # triggers the download once
```

or approve it explicitly with `npm install-scripts approve @sentry/cli`.

---

## Part 3 — CI (the automatic checker)

### Is it a GitHub feature? Yes.

CI here is **GitHub Actions** — a service built into GitHub. There's no separate account, no
extra signup, no server to run. GitHub sees a file at `.github/workflows/ci.yml` in your repo
and starts obeying it automatically.

"CI" stands for *continuous integration*. In practice it means: **every time code lands on
GitHub, a fresh computer in the cloud checks it and tells you pass or fail.**

### What our CI actually does

The file `.github/workflows/ci.yml` says, in English:

> Whenever someone pushes to `master`, or opens a pull request against `master`:
> spin up a clean Ubuntu machine, install Node 22, run `npm ci` to install dependencies
> exactly as locked, then run three checks in order —
>
> 1. `npm run typecheck` — TypeScript compiles with no type errors (`tsc --noEmit`)
> 2. `npm run lint` — ESLint finds no problems (`expo lint`)
> 3. `npm run test:ci` — all Jest unit tests pass (`jest --ci --coverage`)
>
> If any one fails, the whole run is marked failed.

These are the same three commands you can run on your own machine. CI just guarantees nobody
forgets, and that it passes on a clean checkout (not "works on my machine").

### How to read it

- **On GitHub:** every commit gets a tiny ✓ or ✗ next to it. Click it, or open the **Actions**
  tab, to see which step failed and the full logs.
- **On a pull request:** there's a "Checks" section at the bottom. Green = safe to merge.
- **Email:** GitHub emails you when a run you caused fails.

### When CI fails

1. Open the Actions tab, click the red run, click the failed step, read the log.
2. Reproduce locally with the same command (`npm run typecheck` / `npm run lint` / `npm run test`).
3. Fix, commit, push. CI re-runs automatically on the new commit.

### Run the checks before you push (recommended)

```bash
npm run typecheck && npm run lint && npm run test
```

If that passes locally, CI will almost certainly pass too.

### Optional: make CI mandatory

By default CI *reports* pass/fail but doesn't *stop* a broken merge. To block merging when CI is
red:

**GitHub repo → Settings → Branches → Add branch ruleset (or protection rule) for `master` →
enable "Require status checks to pass" → select the `checks` job.**

Do this once you're working with pull requests. For solo direct-to-`master` work it's optional.

### What CI here does NOT do

- No app build, no Android emulator, no Maestro end-to-end tests (Part 1). Those need the native
  SMS module and a dev client, which are too heavy for CI (`SPEC/SPEC-implementation.md` §34.0).
  They're run by hand against an EAS `development` build before a release.
- It doesn't deploy or publish anything — that's a separate workflow, Part 4 below.

### Cost

GitHub Actions is free for public repos. For a private repo you get 2,000 free minutes/month;
this job takes ~2–3 minutes per run, so a normal week is well under the limit.

---

## Part 4 — Releases (the automatic APK builder)

### What it is, in one paragraph

A second, separate GitHub Actions workflow — `.github/workflows/release.yml` — that does the
opposite of a routine check. Instead of running on every push, it only wakes up when you push a
**version tag** (`v1.0.0`, `v1.0.1`, ...), and when it does, it actually builds a real, signed
Android APK on GitHub's own servers and publishes it as a **GitHub Release**, with the APK
attached as a downloadable file. Nothing runs on your own machine.

### Why this exists

Building a signed release APK by hand means: run `expo prebuild`, decode/point at your keystore,
run Gradle, find the output file, rename it, upload it somewhere, tell people the new link. This
workflow does all of that in one push. The download link never changes between releases either
— see below.

### What the release now checks for you (CR-44 — the app updates itself from these releases)

CoinFlow can now tell you a newer version exists and download it from this very release page (Settings › App updates). To make that safe, the release workflow refuses to publish when something is off:

- **The tag must equal the app's version.** `v2.3.0` needs `"version": "2.3.0"` in `app.json`. (If the APK said 2.2.0 inside while the tag said 2.3.0, every phone would be offered the "new" version forever.)
- **The built APK must report that same version, and a `versionCode` higher than the previous release's.** Bump `android.versionCode` in `app.json` on every release — Android refuses an update whose code is not higher.
- **It must be signed with the release key.** The key's SHA-256 fingerprint is `2719b07b693dd48a7897aa3def4129de6b066d281e8f3d20ed20f4e5c6add7a9`; the workflow fails if the APK carries a different one (a different key would make every update fail on every phone). Keep a backup of the keystore somewhere safe outside the repo — if it is ever lost, nobody can update in place again.
- **A checksum file is published next to the APK.** `coinflow.apk.sha256` (written by the workflow) is what the app compares its download against. If you ever publish a release by hand, upload that file too — without it the app offers only "Download in browser".

**Before you tag:** bump `version` and `android.versionCode` in `app.json`, commit, then `git tag vX.Y.Z && git push origin vX.Y.Z`. If you build locally with Gradle from an existing `android/` folder, run `npx expo prebuild --platform android` first so the folder picks up the new version and any manifest changes.

### The one link that always works

**https://github.com/CKarthikeshwar/coinflow/releases/latest/download/coinflow.apk**

GitHub resolves `/releases/latest/download/<filename>` to whichever release is newest, as long
as every release uses the same asset filename — which this workflow always does
(`coinflow.apk`, on purpose). Put this link anywhere (your website, a README, a chat message)
and it never goes stale.

### How to cut a release

```bash
git tag v1.0.1
git push origin v1.0.1
```

That's the entire manual step. Pushing the tag is what triggers everything else.

### What actually happens, step by step

> Whenever a tag matching `v*` is pushed:
> spin up a clean Ubuntu machine, install Node 22 and Java 17, run `npm ci`, then —
>
> 1. `npx expo prebuild --platform android` — generates a fresh native `android/` project.
>    That folder is never committed to git, so this always starts from scratch, same as a clean
>    checkout on any machine.
> 2. A local Expo config plugin (`plugins/with-android-signing.js`) runs automatically during
>    that prebuild step and adds a real release-signing config to the generated
>    `android/app/build.gradle` — without it, a freshly generated project has no idea how to
>    sign a release build at all.
> 3. The actual release keystore is decoded from a GitHub secret
>    (`ANDROID_KEYSTORE_BASE64`) into a real file, and its password/alias/key-password are read
>    from three more secrets — see "One-time setup" below.
> 4. `./gradlew assembleRelease` builds the real, signed APK.
> 5. The output file is renamed to the fixed name `coinflow.apk` (see "The one link" above for
>    why the name has to stay fixed).
> 6. The APK is published as a GitHub Release, tagged with whatever version tag you pushed.

### One-time setup (already done for this repo)

Four repository secrets, added once under **GitHub repo → Settings → Secrets and variables →
Actions**:

| Secret | What it is |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | The release keystore file (`coinflow-release.jks`), base64-encoded |
| `ANDROID_KEYSTORE_PASSWORD` | The keystore's store password |
| `ANDROID_KEY_ALIAS` | The key's alias inside the keystore |
| `ANDROID_KEY_PASSWORD` | The key's own password |

To turn a `.jks` file into the base64 text a secret needs (PowerShell):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("coinflow-release.jks")) | Set-Clipboard
```

### A real bug this pipeline hit on its first run (and the fix)

The very first attempt failed with `error: Auth token is required for this request. Please run
'sentry-cli login' and try again!` — `@sentry/react-native`'s Gradle hook tries to upload this
build's source maps to Sentry automatically, and CI has no Sentry auth token to do that with
(see Part 2, step 5, above — that token setup was written for EAS builds, not this pipeline).
Rather than wire up a token for a feature (crash-report symbolication) that isn't fully turned
on yet anyway, `release.yml` sets `SENTRY_DISABLE_AUTO_UPLOAD=true` for the build step, which
skips that upload cleanly. Crash reporting itself is unaffected — it's still opt-in at runtime
(Settings › Data) regardless of this.

If you later want properly symbolicated crash reports from these exact release builds, the real
fix is adding a fifth repository secret, `SENTRY_AUTH_TOKEN` (created the same way Part 2 step 5
describes), passing it through to the Gradle step's `env:` block in `release.yml`, and removing
the `SENTRY_DISABLE_AUTO_UPLOAD` line.

### When a release run fails

Same recipe as CI: **Actions tab → click the red run → click the failed step → read the log.**
The most likely failure mode is a wrong/expired secret (Gradle will say something about the
keystore or a bad password) — double-check the four secrets above rather than assuming the
workflow file itself is broken.

### Cost

Same GitHub Actions free tier as CI (Part 3) — but a real Gradle build is much heavier than a
typecheck/lint/test run. Expect roughly 15–25 minutes of runner time per release, not 2–3
minutes. Still comfortably inside the free-tier minutes for occasional releases.
