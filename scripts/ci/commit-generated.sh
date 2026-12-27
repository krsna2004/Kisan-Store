#!/usr/bin/env bash
# Build the website and push the generated files to BRANCH.
#
# Each attempt starts from the newest commit on the branch (including CMS
# edits saved while an earlier build was running), rebuilds, and pushes.
# If the push is rejected because someone pushed in the meantime, the attempt
# is repeated from the new latest commit, so no CMS edit is ever overwritten
# and the generated files always match the newest content.
#
# Runs only in GitHub Actions (or when ALLOW_LOCAL_CI_SCRIPT=1 in a throwaway
# clone): it hard-resets the working copy to the remote branch.
#
# Usage: scripts/ci/commit-generated.sh <branch>
set -euo pipefail

BRANCH="${1:?usage: commit-generated.sh <branch>}"
ATTEMPTS="${ATTEMPTS:-4}"

if [ "${GITHUB_ACTIONS:-}" != "true" ] && [ "${ALLOW_LOCAL_CI_SCRIPT:-}" != "1" ]; then
  echo "Refusing to run outside GitHub Actions: this script discards local changes." >&2
  exit 2
fi

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

for attempt in $(seq 1 "$ATTEMPTS"); do
  echo "::group::Attempt ${attempt}: build from the latest ${BRANCH}" 2>/dev/null || true
  git fetch --quiet origin "$BRANCH"
  git reset --quiet --hard "origin/$BRANCH"
  git clean --quiet -fd -- products schemes astawan blog hi feed.xml llms-full.txt content/product-pages content/blog-pages content/schemes-pages content/astawan-pages content/reports assets/resized feeds/chatgpt-products.csv feeds/chatgpt-products-report.json
  echo "Building from $(git rev-parse --short HEAD): $(git log -1 --format=%s)"

  node scripts/build.mjs
  node scripts/ci/stage-generated.mjs

  if git diff --cached --quiet; then
    echo "No generated changes to commit."
    exit 0
  fi

  git commit --quiet -m "Build content indexes and product pages"
  if git push --quiet origin "HEAD:${BRANCH}"; then
    echo "Pushed generated files as $(git rev-parse --short HEAD)."
    if [ "$BRANCH" = "main" ] && [ "${GITHUB_ACTIONS:-}" = "true" ] && [ "${ALLOW_LOCAL_CI_SCRIPT:-}" != "1" ]; then
      node scripts/integrations/indexnow.mjs --since HEAD~1 || true
    fi
    exit 0
  fi

  echo "Push rejected (usually because new commits, such as a Pages CMS save, arrived on ${BRANCH} during the build). Rebuilding from the latest commit."
  echo "::endgroup::" 2>/dev/null || true
  sleep $((attempt * 5))
done

echo "Could not push generated files after ${ATTEMPTS} attempts. The next build will retry." >&2
exit 1
