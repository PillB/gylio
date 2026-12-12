#!/usr/bin/env bash
# The everyday command: deploys exactly what is on main, in five numbered stages (PyArcana's redeploy, same shape).
#   1/5 stops unless the checkout is on main, and on any uncommitted change other than worker/wrangler.jsonc (shown);
#   2/5 restores worker/wrangler.jsonc, pulls fast-forward only, checks HEAD equals origin/main;
#   3/5 stops unless every CI check on that commit passed on GitHub (GYLIO_SKIP_CI_CHECK=1 skips, out loud);
#   4/5 installs from the lockfiles as CI does;
#   5/5 runs setup.sh: token, database, migrations, build, deploy, then waits for gylio.app to serve this commit and
#       runs the live checks (GYLIO_SKIP_LIVE_CHECK=1 skips that last part, out loud).
set -euo pipefail
# shellcheck source=lib.sh
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"

cd "$REPO_ROOT"
stage "1/5  Checking the branch"
[ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || die "This checkout is not on main (it is on $(git rev-parse --abbrev-ref HEAD)). Run: git checkout main"

dirty="$(git status --porcelain --untracked-files=no | grep -v ' worker/wrangler.jsonc$' || true)"
if [ -n "$dirty" ]; then
  say "Uncommitted changes:"
  say "$dirty"
  git diff --stat -- . ':(exclude)worker/wrangler.jsonc' || true
  die "Commit or discard these first; a deploy must match main."
fi

say "On main, no other local changes."

stage "2/5  Updating to the latest main"
git checkout -- worker/wrangler.jsonc
git pull --ff-only || die "Could not fast-forward main."
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "HEAD is not origin/main after pulling."
say "Deploying commit $(git rev-parse --short HEAD): $(git log -1 --format=%s)"

stage "3/5  Checking that CI passed on this commit"
check_ci_green "$(git rev-parse HEAD)"

stage "4/5  Installing dependencies from the lockfiles"
${GYLIO_INSTALL_CMD:-npm ci} || die "Installing the site's dependencies from the lockfile failed."
(cd worker && ${GYLIO_INSTALL_CMD:-npm ci}) || die "Installing the Worker's dependencies from the lockfile failed."

stage "5/5  Cloudflare setup, deploy and live check"
exec bash "$LIB_DIR/setup.sh"
