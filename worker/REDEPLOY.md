# Redeploy gylio.app (the everyday runbook)

This page is for every deploy after the first one. The first deploy, Clerk and the sign-up holder are in
[`docs/CLOUDFLARE_GO_LIVE_MANUAL.md`](../docs/CLOUDFLARE_GO_LIVE_MANUAL.md). The layout follows the billing Worker's
runbook in PyArcana (`workers/billing/REDEPLOY.md`): check first, run one command, check the live site, delete the
token, and know how to go back.

`worker/test/node/redeploy-runbook.test.ts` holds this page to the scripts: every line quoted here as script output
must exist in a script, every path must exist, and every `GYLIO_` override a script reads must be in the table at the end.

## Before you start (B1 to B5)

**B1. CI is green on `main`.** You do not have to look: stage 3 asks GitHub and stops if any check on the commit
failed, is still running, or is missing. Look yourself only if you want to know before you start:
https://github.com/PillB/gylio/actions?query=branch%3Amain. A merge to `main` takes about 25 minutes of CI before
stage 3 lets it through. Checks from workflows that a timer or a hand started (the synthetic monitor, the daily
dependency watch) are set aside and named, because they test the live site or the advisory list, not the commit:
a monitor that fails while gylio.app is down must not block the deploy that fixes it.

**B2. Node 24.** `node -v` prints `v24...` (22.18 is the oldest that works; `.nvmrc` pins 24).

**B3. The checkout is clean and on `main`.** The only local change allowed is the database id the scripts write into
`worker/wrangler.jsonc`; stage 2 puts that file back before pulling.

**B4. The Clerk key is on file.** `~/.config/gylio/clerk_publishable_key` holds the `pk_live_` key, or you export
`VITE_CLERK_PUBLISHABLE_KEY` in the window. It is public; the secret key (`sk_live_`) is never needed.

**B5. Make the deploy token now.** It must be an **Account API token** (Cloudflare dashboard, account `gylio`, Manage
Account, Account API Tokens, Create Token), not a user token from My Profile: the script checks it at Cloudflare's
account endpoint, which refuses user tokens even when they are valid. Use the Edit Cloudflare Workers template and add
Account, D1, Edit. The site is a custom domain, so if the deploy cannot attach `gylio.app` add Zone, DNS, Edit and Zone,
Zone, Read for that domain. Limit it to the `gylio` account, with an expiry of tomorrow. Copy it; you paste it at a hidden prompt in D1 and delete it in D3. Have the
account id ready too (Workers & Pages, right-hand column).

## D1. Run it

Copy the whole block into Terminal on your Mac:

```bash
cd ~/Documents/GitHub/gylio || exit 1
git checkout -- worker/wrangler.jsonc 2>/dev/null
git fetch origin main && git checkout main && bash worker/scripts/redeploy.sh
```

It prints five stages and stops at the first problem. Every stop before the deploy ends with `Nothing was deployed.`

| Stage | What it does | When it stops |
|---|---|---|
| `== 1/5  Checking the branch` | Checks you are on `main` with nothing else changed. | Another branch, or uncommitted changes (it lists them). |
| `== 2/5  Updating to the latest main` | Restores `worker/wrangler.jsonc`, pulls fast-forward only, prints `Deploying commit <sha>: <subject>`. | The pull cannot fast-forward. |
| `== 3/5  Checking that CI passed on this commit` | Asks GitHub for every check run on that commit. On success: `CI passed on <sha>: N checks green.` | A check failed, is still running, there are no checks, or GitHub cannot be reached. Wait for CI and run D1 again. |
| `== 4/5  Installing dependencies from the lockfiles` | `npm ci` at the root and in `worker/`, as CI does. | A lockfile does not match. |
| `== 5/5  Cloudflare setup, deploy and live check` | Asks for the account id (visible) and the token (hidden, prints `Token received (N characters).`), checks the token, applies D1 migrations, builds the site, deploys, then waits up to three minutes for gylio.app to serve this commit and runs the live checks. | See below. |

If Cloudflare refuses the token you get three tries. Stage 5 can stop after the Worker is already live: the build
went out but the site does not serve the new commit within three minutes, or a live check failed. That message says
`The Worker WAS deployed.` and never "Nothing was deployed". Go to D2, then R1 if the site is broken.

## D2. Check the live site

The script has already checked these; open them in a browser to see it yourself:

1. https://gylio.app/deployment.json shows the `git_sha` stage 2 printed.
2. https://gylio.app/api/v1/health shows `"ok":true`, `"database":true` and `"auth":true`.
3. https://gylio.app/ and https://gylio.app/tasks load the app, with no errors in the browser console.

The same check as item 1, from the Terminal window, prints `gylio.app serves <sha>` or stops with what it serves:

```bash
want="$(git rev-parse --short HEAD)"; got="$(curl -fsS https://gylio.app/deployment.json | node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).git_sha')"; [ "$got" = "$want" ] && echo "gylio.app serves $want" || echo "gylio.app serves $got, expected $want"
```

## D3. Delete the token

The run ends with `Last step: roll (regenerate) the deploy token in the Cloudflare dashboard and close this window.`
Delete the token you made in B5 (Manage Account, Account API Tokens, the three dots, Delete), then close the Terminal window so
nothing keeps it in memory.

## Going back (R1 to R3)

**R1. The site is broken after a deploy.** Cloudflare dashboard, Workers & Pages, `gylio-api`, Deployments, pick the
previous deployment, Rollback. This puts back the code and the site files at once. It does not undo database
migrations.

**R2. A migration was wrong.** Migrations only add; none drops data. Write a new migration that corrects it, merge it,
and run D1 again. Before risky schema work, take a backup with `bash worker/scripts/export.sh`.

**R3. You need to deploy while CI is down.** Only if you have run the checks yourself (`npm test` at the root and in
`worker/`): `GYLIO_SKIP_CI_CHECK=1 bash worker/scripts/redeploy.sh`. The run says `CI check SKIPPED` out loud.

## Every override the scripts read

| Variable | Default | What it changes |
|---|---|---|
| `GYLIO_SKIP_CI_CHECK` | unset | `1` skips stage 3 and says so (R3). |
| `GYLIO_SKIP_LIVE_CHECK` | unset | `1` skips the wait and live checks at the end of stage 5 and says so. |
| `GYLIO_LIVE_URL` | `https://gylio.app` | The site stage 5 checks. |
| `GYLIO_LIVE_TRIES` | `36` | How many times stage 5 reads `deployment.json`. |
| `GYLIO_LIVE_WAIT_MS` | `5000` | Milliseconds between those reads. |
| `GYLIO_GITHUB_API` | `https://api.github.com` | Where stage 3 asks for check runs and the workflow runs that started them. |
| `GYLIO_HOLDER_FILE` | `~/.config/gylio/holder` | The data holder's name (manual, section 4b). |
| `GYLIO_CLERK_KEY_FILE` | `~/.config/gylio/clerk_publishable_key` | The Clerk publishable key file. |
| `GYLIO_CF_API_BASE` | Cloudflare's API | Tests only: where the token is checked. |
| `GYLIO_WRANGLER` | the pinned wrangler through `npx` | Tests only: the wrangler command. |
| `GYLIO_INSTALL_CMD` | `npm ci` | Tests only: the install command in stage 4. |
| `GYLIO_BUILD_CMD` | `npm run build` | Tests only: the build command in stage 5. |
| `GYLIO_NODE_VERSION` | `node -v` | Tests only: the Node version the check reads. |
| `GYLIO_ENV_DIR` | an empty temp folder | Set by the script itself so Vite reads no stray `.env` file. |
