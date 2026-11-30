#!/usr/bin/env bash
# Cria labels, milestones e issues do roadmap a partir de scripts/issues.json (só REST API).
# Uso: ./scripts/create-issues.sh owner/repo
set -euo pipefail
REPO="$1"
FILE="$(dirname "$0")/issues.json"

jq -r '.labels[] | @tsv' "$FILE" | while IFS=$'\t' read -r name color; do
  gh api "repos/$REPO/labels" -f name="$name" -f color="$color" >/dev/null 2>&1 || true
done

jq -r '.milestones[]' "$FILE" | while read -r title; do
  gh api "repos/$REPO/milestones" -f title="$title" >/dev/null 2>&1 || true
done

MS_JSON=$(gh api "repos/$REPO/milestones?state=all&per_page=100")
EXISTING=$(gh api "repos/$REPO/issues?state=all&per_page=100" --jq '.[].title')

jq -c '.issues[]' "$FILE" | while read -r row; do
  ms=$(jq -r '.[0]' <<<"$row"); title=$(jq -r '.[1]' <<<"$row")
  label=$(jq -r '.[2]' <<<"$row"); body=$(jq -r '.[3]' <<<"$row")
  grep -Fxq "$title" <<<"$EXISTING" && continue
  num=$(jq -r --arg t "$ms" '.[] | select(.title==$t) | .number' <<<"$MS_JSON")
  gh api "repos/$REPO/issues" -f title="$title" -f body="$body" -f "labels[]=$label" -F milestone="$num" >/dev/null
  echo "✓ $title"
done
