# Implicit state machines in Gylio

> Round SM-1 (2026-11-11). Every place where the app moves between named states without an explicit machine, what the
> states and transitions are, what was wrong with them, and what changed. Diagrams are Mermaid (GitHub renders them).
> Findings are logged in [wiki/INDEX.md](wiki/INDEX.md) (SM-1 … SM-9) and the steps in [wiki/LEDGER.md](wiki/LEDGER.md).

How the inventory was made: searched the code for status, phase, step and mode unions, `setStatus`/`setStep`/`setPhase`
calls, boolean pairs that together mean a state (`active` + `completed`), and timers, then read each owner and every
caller. A state machine counts here when the person can see its state or when two parts of the app depend on it.

| # | Machine | Owner | States | Verdict |
|---|---|---|---|---|
| 1 | Record sync engine | `src/core/sync/engine.ts` | idle, syncing, waiting(offline / paused / rate-limited / server-error), closed, signed-out, other-account | **Fixed** (SM-1) |
| 2 | Whole-device account save | `src/features/account/AccountSyncContext.tsx` | off, checking, saving, saved, offline, conflict, tooLarge | **Fixed** (SM-5, SM-6, SM-7) |
| 3 | Which sync runs | `flag.ts`, `WholeDeviceSaving.tsx`, `backgroundSync.ts` | record sync / whole-device save / legacy queue | Documented, see "Open" |
| 4 | Legacy change queue | `src/core/utils/offlineSync.ts`, `backgroundSync.ts` | pending, retry, conflict | No change |
| 5 | Focus timer (Pomodoro) | `src/core/context/timerMachine.ts` (new) | idle, focus·running, focus·paused, break·running, break·paused | **Rebuilt** (SM-2, SM-3, SM-4) |
| 6 | Time tracker run | `src/features/timetracking/TimeTrackerContext.tsx` | none, running(ok / away / over), stopped-with-undo | **Fixed** (SM-8) |
| 7 | Task status and rewards | `src/features/tasks/hooks/useTasks.ts` | pending, completed (+ points, streaks) | **Fixed** (SM-9) |
| 8 | Account data gate | `src/core/account/accountGate.ts` | wait, signed-out, same, claim, switch + quiet / waiting / offline / local | No defect found |
| 9 | Sign-out | `src/features/account/SignOutSection.tsx` | idle, confirm, busy, failed | No defect found |
| 10 | Onboarding | `src/hooks/useOnboardingFlow.jsx` | step 0..2, complete; hydrated | Redundant writes, harmless |
| 11 | Guided tour | `src/core/context/GuidedTourContext.tsx` | inactive, selector, active(step n), completed | Unused action noted |
| 12 | Entitlement (Pro) | `src/features/billing/EntitlementContext.tsx` | none, cached, live; loading; error | Late answer noted |
| 13 | Gamification switch | `src/core/hooks/useGamification.ts` | on (default), off after hydration | Race noted |
| 14 | Daily mode, calendar view, theme, motion | small hooks | two or three values each | Trivial, no defect |

---

## 1. Record sync engine

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> syncing: a change, poll, online, visible, "Try now"
    syncing --> idle: pass succeeded
    syncing --> waiting: 503 paused / 429 / 5xx / network failure (pause with retryAt)
    syncing --> closed: 503 SIGNUP_CLOSED (recheck in hours)
    syncing --> signed_out: no token / 401 twice
    syncing --> other_account: device data belongs to another account
    waiting --> syncing: retryAt reached
    closed --> syncing: recheck time reached
    other_account --> syncing: person links the data to this account
    idle --> waiting_offline: browser offline
    waiting --> waiting_offline: browser offline (pause kept)
    waiting_offline --> waiting: browser online, server pause still running
    waiting_offline --> idle: browser online, no pause (then a pass runs)
```

**SM-1 (fixed): a network blip erased a pause the server asked for, and hid states that need the person.**
`setOnline(false)` wrote "waiting/offline" over *any* state except syncing; `setOnline(true)` then cleared the pause
whenever the shown state was "waiting/offline". So 429 or `SYNC_PAUSED` with `Retry-After: 1800`, then the Wi-Fi
dropping for a second, sent the next request at once: the client broke the server's back-off, the very contract that
protects a usage-limited backend. The same overwrite hid **closed** and **other-account** (the one state that asks
the person to choose) for as long as the device was offline.
*Root cause:* the shown state was used as the record of *why* the engine was paused; `pauseReason` already held that.
*Fix:* coming back online clears only a pause whose reason is the network; going offline replaces only idle or
waiting, and the held state is shown again when the network returns. Tests: `engine.test.ts`, "the network drops
while sync is already held back for another reason" (3 of 4 failed before the fix).

## 2. Whole-device account save

```mermaid
stateDiagram-v2
    [*] --> off: signed out
    off --> checking: signed in
    checking --> saved: in sync
    checking --> saving: upload / push
    checking --> conflict: both sides have data ("ask")
    checking --> reload: restore / fresh start
    checking --> offline: request failed (retry every 60 s and on "online")
    saved --> saving: data changed (every 15 s, on hide, "Save now")
    saving --> saved
    saving --> conflict: 409 with a newer copy
    saving --> saving: 409 with no copy at all, sent again as the first copy
    saving --> tooLarge: 413 (not re-sent until the data changes)
    saving --> offline
    conflict --> reload: "Use account copy"
    conflict --> saving: "Keep this device's data"
    saved --> off: signed out (answers still on their way are dropped)
```

**SM-5 (fixed): two saves from the same version made the second a conflict with the device's own data.** Only the
15-second save took the `busy` lock; "Save now", the first sync's upload and the conflict choice did not. A press of
"Save now" while the background save was on its way sent a second PUT with the same `baseVersion`; the server took
one and refused the other with 409, and the person was asked to choose between two copies of their own data.
*Fix:* one `exclusive()` lock for every path; "Save now" waits for the conflict choice.

**SM-6 (fixed): a state with nothing behind it.** A 409 with `state: null` (the account copy is gone, e.g. the
server fell back from MongoDB to SQLite, or the row was reset) set status `conflict` with `conflict = null`: the
banner hides itself (no copy to describe), and the save loop, gated on `conflict`, retried every 15 seconds for ever.
*Fix:* the device copy is sent again from version 0 as the account's first copy.

**SM-7 (fixed): answers for a person who has signed out.** A first sync or save still on its way when the person
signed out (or switched) could set `saving`/`conflict`, open the conflict banner on the sign-in screen, or restore and
reload another person's copy. *Fix:* every continuation checks it is still for the same person; signing out also
clears a pending conflict.

## 3. Which sync runs (documented)

```mermaid
flowchart LR
    A{VITE_SYNC_ENABLED} -- true --> R[Record sync engine]
    A -- false --> W[Whole-device save, Clerk builds]
    B{VITE_API_BASE_URL set and sync off} -- yes --> L[Legacy change queue]
```

The record engine and the whole-device save never run together (`WholeDeviceSaving`). The legacy queue and the
whole-device save *can* run together in a Clerk build with `VITE_API_BASE_URL`: they write different data to
different routes of the same Express server, so they do not collide, but the account then holds the tasks twice in
two shapes. Left as is: retiring the legacy queue is a product decision about the Express deploy, not a defect.

## 4. Focus timer (rebuilt)

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> focus_running: start
    focus_running --> focus_paused: pause
    focus_paused --> focus_running: resume (same start time, new deadline)
    focus_running --> break: deadline reached, logs a full focus, counts a session
    focus_running --> short_break: skip, logs the focus so far, counts no session
    focus_paused --> short_break: skip
    break --> focus_paused: deadline reached (logs the full break) or skip
    focus_running --> idle: stop, logs the focus so far
    focus_paused --> idle: stop
    break --> idle: stop (a cut-short break is not logged)
    focus_running --> focus_running: start (same or another task), logs the focus so far
    state break {
        [*] --> running: autoStartBreak
        [*] --> paused: otherwise
    }
```

All rules live in one pure reducer (`timerMachine.ts`); the provider only feeds it the clock and saves what it logs.

**SM-2 (fixed): a hidden tab stretched the block.** The countdown subtracted 1 per `setInterval` tick. Chrome wakes
timers of a hidden tab about once a minute after five minutes ("intensive wake-up throttling", Chrome 88+), so a
25-minute block left in a background tab ran for far longer, and its log said 25 minutes. *Fix:* the phase ends at a
wall-clock deadline (`endsAt`); ticks only refresh the display, and one late tick finishes every phase that is due,
each from the moment the previous one ended. Also catches up after the page was closed (at most one focus block).

**SM-3 (fixed): finished time lost.** Logged stretches sat in one slot that only the Tasks screen saved. A block that
ended while the person was on another screen was overwritten by the break after it; a failed save (the database still
opening) cleared the entry anyway; side effects ran inside state updaters, which React StrictMode calls twice; a reload
lost the running block. *Fix:* entries queue in the machine and the provider saves them oldest first, keeps an entry
until it is saved, retries a failed save, never starts the same save twice; the machine is kept on this device
(`gylio:focusTimer:v1`, device-only) and survives a reload; other tabs follow it (`storage` event), and appending a
log entry skips one already there, so two tabs that both see a block end add it once.

**SM-4 (fixed): contradictory counts.** Skipping a focus block counted it as a finished session (and could earn the
long break), while its log entry said `completed: false`, so "Session 4" disagreed with the task card's completed
sessions. Resuming moved `phaseStartedAt`; switching task from a paused block dropped the time worked; settings of 0
made a phase end at once or the long break never come. *Fix:* only a full block counts (the Pomodoro Technique's own
rule: an interrupted pomodoro does not count); resume keeps the start; every way of leaving a focus block logs it;
settings are clamped to whole numbers in sane bounds. The clock is `role="timer"` instead of a live region that a
screen reader read out every second; the phase label is the live part.

## 5. Time tracker and focus timer together

**SM-8 (fixed): the same minutes counted twice.** Starting the tracker stopped the focus timer, but starting the focus
timer left the tracker running. Worked time is focus + tracked, so the overlap counted twice and skewed the estimate
calibration built on it. *Fix:* starting the focus timer saves and stops the tracker run.

## 6. Task status and rewards

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> completed: complete (points and task streak once per task)
    completed --> pending: reopen (no points taken back, none paid again)
```

**SM-9 (fixed), three parts.**
- *A loop that paid:* every pending → completed edge paid 10 points, so complete / reopen / complete paid again, and
  a step ticked on and off paid 5 each time. *Fix:* `core/utils/rewardLedger.ts` pays each task and step once.
  It is kept in this device's storage: the whole-device account save carries it to other devices, but the record
  sync (`VITE_SYNC_ENABLED` builds) sends only the five tables, so there a task completed on one device can pay again
  on another. With rewards turned off nothing is marked paid. Non-punitive: reopening takes nothing away.
- *An unreachable state:* the daily focus streak (with its skip tokens) was written only by `useTasks().startPomodoro`,
  which nothing calls, so "Daily focus streak" on the Rewards screen could never grow. *Fix:* the focus timer pays 10
  points and the focus streak when a full block is saved (only the tab whose save added it); the dead timer and its
  notification code are removed.
- *A toggle on a stale copy:* Daily Mode showed its own fresh list but completed through another list's cached
  status, which could flip a task it meant to complete back to pending. *Fix:* it says `'completed'`.

## 7. Account data gate and sign-in wait (no defect found)

```mermaid
stateDiagram-v2
    [*] --> wait: sign-in loading
    wait --> signed_out
    wait --> same: owner is this account
    wait --> claim: nobody owns the device
    wait --> switch: another account owns it (set aside, reload)
    state wait {
        quiet --> waiting: 600 ms online
        quiet --> offline: 600 ms offline
        waiting --> local: 4 s and the owner was signed in
        offline --> local: owner was signed in
    }
```

Checked: every `GateStep` has an outcome, a refused switch keeps the data hidden (`no-room`), and the wait never opens
data after a sign-out. Tests already cover each line (`accountGate.test.ts`).

## 8. Sign-out (no defect found)

`idle → confirm → busy → (page leaves) | failed`; "keep data" goes `idle → busy` directly. Buttons are disabled while
busy, failure leaves both paths available, the confirm panel stays open after a failed removal.

## 9. Onboarding, tour, entitlement, gamification (noted, not changed)

- **Onboarding:** each action writes the state in its updater *and* the effect writes it again. Same value, so no
  wrong state; a redundant write per step. Left alone: changing it touches the first-run path for no visible gain.
- **Tour:** `startTour()` is exported but unused; on a completed tour it would reopen at the last step with
  `active && completed`. Nothing calls it, so no person can reach that state today.
- **Entitlement:** a `refresh()` answer that arrives after sign-out can set the entitlement while `userId` is null;
  `resolvePlan` returns free without a user, and an account switch reloads the page, so no wrong plan is shown.
- **Gamification switch:** the on-screen switch reads its saved value asynchronously and starts as *on*. Paying used
  to trust that in-memory value, so points earned in the first moment after load were paid even with rewards turned
  off. Fixed in round 4: the saved value is read at the moment of paying.

## Red team

Four adversarial reviews of every change, each by a reviewer that had not seen the reasoning above, each followed by
fixes and tests before the next one.

**Round 1** found, and this round fixed:
- *Tracker saved twice across tabs.* The tracker run is per tab; once the focus timer followed other tabs, starting
  it in tab B made tab A stop its own copy of the tracker run too, with a different end time, which the
  start-and-end duplicate check did not catch. One start is now one stretch: the check matches kind + start time.
- *Credit lost when the browser discards a tab.* Chrome's Memory Saver reloads a discarded tab, which the closed-page
  rule (`wake`, added in this branch) read as "closed at the last tick". Fixed in round 1 with `document.wasDiscarded`;
  round 2 then showed the rule itself was inconsistent, and it was removed (below).
- *A press after the deadline, before the next tick.* Stop, skip and pause did not finish a phase whose deadline had
  passed, so a full block was logged as interrupted (no points, no session), and skip could skip the break it had
  already reached. Each now finishes due phases first.
- *Account save:* "Save now", the first upload and the conflict choice now wait their turn for the lock instead of
  being dropped while a background save runs, and read the version once it is their turn; a failed request for the
  previous person no longer sets the new person's status.
- *Timer settings* now reach every open tab, so two tabs cannot start different phases at the same deadline.

**Round 2** found, and this round fixed:
- *The closed-page rule credited the same absence differently by route.* A block left while the page was closed was
  paused at the last moment a page saw it, but the same gap while the laptop slept or the tab was frozen was credited
  through the next tick, and a phone screen turned off mid-block (the normal way to use a Pomodoro timer) would have
  paused it. Removed: a block always ends at its deadline, like every mainstream Pomodoro timer and a kitchen timer.
  The credit stays bounded: one focus block per press of start or resume, because the focus after a break waits
  paused.
- *Start pressed after the deadline* logged a full block as interrupted; it now finishes due phases first, like
  stop, skip and pause.
- *The tracker in a second tab* showed "stopped" with an Undo that removed nothing, and counted the stop twice in
  analytics, when the other tab had already saved the run. It now honours "already saved", and Undo finds the run by
  its start.
- *Opening with both a tracker run and a focus timer kept* stopped the run at load time, counting every hour since
  and the overlap. It now ends the run when the focus timer's phase began, and only a change (the timer starting)
  stops a run.
- *Account copy restored while a focus timer ran:* the timer kept this device's task ids, which the account copy
  gives to other tasks. It is now dropped on restore and on a fresh start.
- *A request that never answers* held the save lock (and "Save now") for ever; requests now give up after 20 seconds.

Accepted: a reload in the instant between the database write and the queue update loses that block's points (the
time is kept); two steps with the same text in one task pay once, and renaming a done step pays again; another tab's
running clock shows the full length for up to one second after it follows a change.

**Round 3** checked every test against its fix by reverting each fix in a copy (29 mutations) and every claim in this
document against the code. It found, and this round fixed:
- *Six fixes no test would have caught if reverted* (Undo by start, Daily Mode asking for "completed", the save lock
  being released after a save, the stale-answer guard on a save, a fresh start dropping the timer, sign-out closing
  a pending choice) and a timeout test that did not check the 20 seconds. Each now has a test that fails without it.
- *A tracker run kept beside a later timer phase* was ended at the start of the *current* phase, so the first focus
  block counted twice. The timer now keeps when the run started (`runStartedAt`), and a focus that waited after a
  break starts when it is resumed, so its entry no longer spans the wait.
- *With rewards off, a completion still used up its one payment.* Nothing is marked paid while rewards are off.
- *This document* said the reward ledger follows the person to every device; corrected above.

Accepted after round 3: a hung sign-in token request (`getToken`) is not covered by the 20-second limit; restoring an
account copy saved before the ledger existed can pay old completions once more.

**Round 4** went after what the earlier rounds had left as "noted". It found, and this round fixed:
- *Rewards turned off could still pay in the first moment after load* (see section 9). `applyRewardsProgress` and the
  once-only claim now read the saved switch when they pay, not the value a component last rendered with.
- *Deleting the task a timer was running on left the timer going*, counting toward a task that no longer existed
  (its entries were then dropped on save). Deleting a task from the list now stops its timer first.
- *A stale comment* on the reward ledger repeated the corrected "follows every device" claim.
- *Three unused strings* (`tasks.startFocus`, `tasks.focusComplete`, `tasks.focusBlockLabel`), left from the removed
  second timer, are gone from both dictionaries.

Accepted after round 4: a task deleted on another device, or a paused focus left for days, keeps its timer until it
is stopped or another one starts; its time is dropped when the task is missing, nothing is paid for it.

**Review on the pull request** found two more, both fixed with tests:
- *A save still waiting its turn went out after its person had signed out or switched*, with the next person's
  sign-in. A save now checks who is signed in before it sends anything, and nothing is sent once the provider is gone.
- *Restoring from a file, or undoing a restore, kept this device's focus timer.* The timer is now dropped inside
  `applySnapshot`, the one place every replacement goes through.

## Trade-offs taken

- **Persisting the focus timer** adds cross-tab and reload states that did not exist. Covered by tests (reload,
  pause in another tab, same entry from two tabs) and by idempotent saving: one start is one stretch, so a retried
  or repeated save adds it once.
- **A block left running while the app is closed is credited when its deadline passes**, as a timer, not a
  presence detector. Someone who starts a block and walks away gets that one block (never more: the next focus
  waits paused). The tracker, which is open-ended, keeps its "were you away?" question.
- **Skipped focus no longer counts toward the long break.** Someone who skips blocks often will see the long break
  later than before. This follows the Pomodoro Technique; if people expect the old behaviour, a setting is cheap.
- **A cut-short break is not logged.** Breaks never counted toward worked time; logging partial ones only added rows.
- **Points are paid once per task, keyed by id, and per step by its text.** Renaming a step makes it payable again;
  reopening never takes points back. Chosen to stay non-punitive.
- **A missing account copy is re-uploaded.** If a future feature deletes account data on purpose, it must also clear
  each device's saved version, or the device will bring the data back.


## Supplemental state-machine audit — 2026-11-27

**Scope:** source inspection of the current navigation, Connection Lab, monthly budget selection,
calendar links and record sync. The earlier 14-row inventory and its historical four red-team
rounds remain intact. These additional candidates are not a claim of exhaustive execution or
production validation. PR #143 covers the Worker protocol; PR #144 covers the UI transitions.

| Machine / owner | States and invariant | Finding / evidence |
|---|---|---|
| Connection Lab `features/connectionLab/model/practice.ts` | prompt → feedback → next prompt or completed; prompt may skip; completed may restart | A scene could be counted as both answered and skipped. Separate lesson IDs could disagree. Explicit phase and one identity; 96 two-scene combinations in model tests; 36 answer controls per locale in browser tests, CI pending. |
| Monthly budget `features/budget/hooks/useBudgetData.ts` | typed month → existing row or no row → create → active | Old active ID survived typing an uncreated month. A write could target the previous month. Derive from month; two-period browser regression added, CI pending. |
| Linked calendar/task `features/calendar/hooks/useCalendarData.ts` | unlinked → event created → reciprocal link → event removed → task unlinked | Two separate DB writes; interrupted operations or concurrent conversions may leave orphan/multiple links. Cross-tab lifecycle test added; atomic link mutation and recovery still needed. |
| Budget form / undo `features/budget/hooks/useValidatedForm.ts`, `useUndoableRemovals.ts` | editing → invalid or submit → saved; remove → undo window → expiry | Need prove double submit, failure, undo across navigation, and pending async write cannot change a different period. |
| Routine `features/routines/hooks/useRoutines.ts` | loading → due/steps → done today → recurrence | Local DB; no routine entity in record sync. Review clock rollover, repeat taps, skipped days, and device isolation. |
| Social plan `features/social/hooks/useSocialPlans.ts` | loading → planned → steps → reminder scheduled/denied/expired | Local DB and notification ID map; review remount, cancellation, permissions and duplicate reminders. Not a synchronized entity. |
| PWA update `core/utils/serviceWorker.ts` | not registered → installed/waiting → active / offline cache | Old client compatibility matters for new DELETE query; real upgrade test still required. |
| Record-level quota / conflict `worker/src/index.ts` | absent → create → live/versioned update → tombstone | SQL experiment reproduced check-then-insert and stale delete. PR #143 uses transaction-level quota and guarded delete; Worker runtime tests pending. |

### Connection Lab candidate (explicit phase, not an adaptive social simulation)

```mermaid
stateDiagram-v2
    [*] --> Selection
    Selection --> Prompt: select lesson
    Prompt --> Feedback: choose answer once
    Prompt --> Advance: skip
    Feedback --> Advance: next / finish
    Advance --> Prompt: next independent situation
    Advance --> Complete: last situation
    Complete --> Prompt: restart
    Prompt --> Selection: back
    Feedback --> Selection: back
    Complete --> Selection: back
```

The fictional reaction is not a prediction about a real person. The six lessons have independent
scenes, not a branching dialogue tree. Do not treat the skip count as learning or infer consent.
The proposed 24-lesson expansion (#125) needs separate learning objectives, actual branches,
research-to-content mapping and an opt-in evaluation with users.

### Budget and linked-event invariants

```mermaid
flowchart TD
    M[Selected month] --> F{Budget for this month?}
    F -->|Yes| A[Render and mutate matching budget]
    F -->|No| B[Empty period]
    B -->|Open / add income| C[Create budget for selected month]
    C --> A
    A -->|Change month| M
    T[Task: unlinked] -->|Convert| E[Create linked event]
    E --> L[Update reciprocal task link]
    L -->|Delete event| U[Clear task link; keep task]
    E -. Interrupted write .-> R[Recovery / atomicity gap]
```

Cross-tab contract: clicking a tab changes navigation, not account ownership or stored data.
Tasks and Calendar share the task/event relationship; Budget and debt-related task actions share
explicit links, not unrelated totals. Only tasks, events, budgets, transactions and debts belong to
the current record-sync allowlist (`core/sync/appData.ts`). Routines, social plans, Connection Lab
progress and rewards must not be described as synced through that protocol. Connection Lab
choices and focus selection are view-local; navigation resets the practice session.

### Four-pass review ledger (targeted source review; execution pending)

1. **Transition safety:** reject duplicate answers and skip-after-answer; eliminate stale budget
   selection; identify calendar multi-write risk. Model and browser regressions authored.
2. **Concurrency/data ownership:** SQLite reproduced two Worker SQL defects. D1 guards and
   two-client tests authored; existing owner-scoping route documentation kept in lockstep.
   No new Mongo pool, distributed lock, or infrastructure.
3. **Integration/compatibility:** retain old unversioned DELETE callers temporarily (they can
   still delete a newer record if they do not send a version), retain existing navigation
   gating, bilingual text and independent practice semantics; test all eight tabs after actions.
   Unverified: old/new PWA upgrade, remote conflict recovery, failure/undo across reload.
4. **Evidence and release:** distinguish six shipped exercises from 24 planned; no field study
   demonstrates improved relationships. Browser tests are not deployment proof. Full CI,
   live health, non-destructive public smoke and separate disposable two-account tests remain gates.

**Sources:** [Playwright best practices](https://playwright.dev/docs/best-practices),
[Cloudflare D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/),
[Cloudflare D1 consistency](https://developers.cloudflare.com/d1/worker-api/d1-database/#withsession).
See the [deployment runbook](PRODUCTION_DEPLOYMENT.md) and
[research ledger](research/connection-lab-ledger.md). No production claim without a live check.


## Round SM-2 — 2026-11-30 (cross-screen, cross-tab, live browser)

**Method.** Built on the 2026-11-11 inventory and the 2026-11-27 audit rather than redoing them. This round added
three things the earlier ones lacked: (1) a Playwright sweep that presses every visible control once on all nine screens
and fails on a page error, a console error, a failed app request, a missing `<main>`, an unnamed control or a dead
internal link (`e2e/click-everything.spec.ts`); (2) a first-week and first-month simulation on a moving clock that opens
all eight screens after each step (`e2e/usage-simulation.spec.ts`); (3) tests on the **real** on-device database for
every state that two screens or two tabs share, instead of mocks. Each fix below has a test that failed on the old code.

### New and re-checked machines

| # | Machine | Owner | States | Verdict |
|---|---|---|---|---|
| 15 | Task ↔ event link | `useCalendarData.ts`, `linkRepairs.ts` | unlinked, linked, dangling, one-sided | **Fixed** (SM-10, SM-11) |
| 16 | Routine day and step state | `useRoutines.ts` | due, step done, done today, log of days | **Fixed** (SM-12) |
| 17 | Social plan reminder | `useSocialPlans.ts` | none, scheduled, replaced, cancelled | **Fixed** (SM-13) |
| 18 | Record merge on update | `useDB.ts` (`definedOnly`) | field set, field cleared, field not mentioned | **Fixed** (SM-10) |

### The link between a task and its event

```mermaid
stateDiagram-v2
    [*] --> unlinked
    unlinked --> linked: schedule / convert (event written, then task written)
    linked --> unlinked: event deleted (task's link cleared)
    linked --> one_sided: second write lost (tab closed, older build, event synced before task)
    unlinked --> dangling: event deleted, old build could not clear the task's link
    one_sided --> linked: calendar opens, planLinkRepairs points the task back
    dangling --> unlinked: calendar opens, planLinkRepairs clears the link
```

The pair is still two writes. `planLinkRepairs` repairs only the two cases that cannot be wrong and leaves every other
disagreement (a task pointing at an event that names a different task) alone. A single atomic write would need a
transaction around both rows in `useDB`; the on-device database already saves a transaction once, so that is the next
step if the repair is ever seen firing.

### Two tabs, one database

```mermaid
sequenceDiagram
    participant A as Tab A (opened Monday)
    participant DB as localStorage database
    participant B as Tab B (opened Monday, kept open)
    A->>DB: complete routine (log: Mon)
    DB-->>B: storage event, announceDataChanged
    B->>DB: reload rows (shows Mon)
    Note over B: before: B kept its Monday-morning copy
    B->>DB: read saved row, add Tue, write
    Note over DB: log: Mon, Tue (before: Tue only)
```

Screens that hold rows now follow `onDataChanged`: tasks, calendar, budget, daily command centre, **routines, social
plans**. Rewards, settings and Connection Lab keep view-local or single-writer state.

### Accepted and open

- A reminder is a timer of the page that set it; deleting a plan in a second tab cannot cancel the first tab's timer.
- Yesterday's unfinished task is not on Today (Upcoming shows it as overdue). Not changed: needs a product decision on
  non-punitive wording; see wiki INDEX.
- Terms and Privacy links are plain anchors and reload the app.
- Routines, social plans, Connection Lab progress, rewards and the focus timer are not in the record-sync allowlist; they
  do not follow the person to another device through the record protocol.
- Not testable in this environment: WebKit (browser download blocked) and the live site (`gylio.app` does not resolve
  from the sandbox). CI covers WebKit; a live check is in [STACK.md](STACK.md).

### Red-team passes on this round's changes

| Pass | Looked at | Found | Done |
|---|---|---|---|
| 1 | The diff, read as an attacker of each invariant | `scheduleReminder` can cancel only reminders this page set; a second tab's timer is out of reach (accepted, above). The new link repair runs on every calendar open, so it must be idempotent: it is (a second run plans nothing). | recorded |
| 2 | Every caller of the changed updaters, for code that passed `null` meaning "keep" | none relied on it. One caller (the task edit form, `plannedDate: plannedDate \|\| null`) had been silently broken by the same bug: clearing a date in the edit form did nothing. It now works. | none |
| 3 | Mutation: reverted each behaviour in a copy and ran its test | five mutations (null treated as "keep", routine written from the stale copy, no following of other tabs, no cancel on delete, no cancel when the reminder is removed): each failed its test. | none |
| 4 | Cross-feature: full unit and e2e suites in Chromium, i18n parity, complexity ceiling | see ledger | see ledger |
