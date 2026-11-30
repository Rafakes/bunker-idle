#!/usr/bin/env bash
# Cria labels, milestones e issues do roadmap a partir de scripts/issues.json.
# Uso: ./scripts/create-issues.sh owner/repo
set -euo pipefail
REPO="$1"
FILE="$(dirname "$0")/issues.json"

jq -r '.labels[] | @tsv' "$FILE" | while IFS=$'\t' read -r name color; do
  gh label create "$name" --color "$color" -R "$REPO" --force >/dev/null
done

jq -r '.milestones[]' "$FILE" | while read -r title; do
  gh api "repos/$REPO/milestones" -f title="$title" >/dev/null 2>&1 || true
done

jq -c '.issues[]' "$FILE" | while read -r row; do
  ms=$(jq -r '.[0]' <<<"$row"); title=$(jq -r '.[1]' <<<"$row")
  label=$(jq -r '.[2]' <<<"$row"); body=$(jq -r '.[3]' <<<"$row")
  gh issue create -R "$REPO" --title "$title" --body "$body" --label "$label" --milestone "$ms" >/dev/null
  echo "✓ $title"
done
