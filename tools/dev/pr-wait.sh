#!/usr/bin/env bash
# Waits until a pull request is merged and the app is published: tools/dev/pr-wait.sh 28
# Run it in the background. Prints failed checks and ends with 1. Needs `gh`.
n=${1:?number of the pull request}; cd "$(dirname "$0")/../.." || exit 1
repo=$(git remote get-url origin | sed -E 's#\.git$##; s#.*[/:]([^/]+/[^/]+)$#\1#')
head=$(gh api "repos/$repo/pulls/$n" -q .head.sha)
for _ in $(seq 100); do
  [ "$(gh api "repos/$repo/pulls/$n" -q .merged)" = true ] && merged=1 && break
  bad=$(gh api "repos/$repo/commits/$head/check-runs" -q '[.check_runs[]|select(.conclusion=="failure")|.name]|join(", ")')
  [ -n "$bad" ] && echo "FAILED: $bad" && exit 1
  sleep 25
done
[ -n "$merged" ] || { echo "not merged yet"; exit 1; }
echo merged
sha=$(gh api "repos/$repo/pulls/$n" -q .merge_commit_sha)
for _ in $(seq 60); do
  state=$(gh api "repos/$repo/actions/runs?per_page=5&branch=main" -q ".workflow_runs[]|select(.name==\"CI\" and .head_sha==\"$sha\")|.status+\" \"+(.conclusion//\"\")" | head -1)
  case "$state" in "completed success") echo published; exit;; completed*) echo "deploy: $state"; exit 1;; esac
  sleep 25
done
echo "timeout: $state"; exit 1
