#!/usr/bin/env bash
# Secret-scan af alle filer og hele git-historikken. Fejler ved fund.
set -euo pipefail
cd "$(dirname "$0")/.."
files() { git ls-files -z --cached --others --exclude-standard; }

echo "1/3 secretlint: $(files | tr -cd '\0' | wc -c) filer"
files | xargs -0 -n 40 npx --no-install secretlint

echo "2/3 secretlint: git-historik, $(git rev-list --all --count) commits"
git log --all -p --no-color | npx --no-install secretlint --stdinFileName=historik.diff

echo "3/3 token-formater og private mailadresser i filer, historik og forfattere (fund vises aldrig i fuld form)"
pattern='shp(at|ss|ca|pa)_[0-9a-fA-F]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|[A-Za-z0-9._%+-]+@(gmail|hotmail|outlook|live)\.[a-z]+'
fund=0
# Filer: kun filnavn vises, aldrig det fundne indhold.
while IFS= read -r -d '' f; do
  if grep -aqE "$pattern" -- "$f"; then echo "FUND i fil: $f (indhold skjult)"; fund=1; fi
done < <(files)
# Historik og forfattere: kun commit-hash vises.
while IFS= read -r h; do
  if git show --no-color --format='%an %ae %cn %ce %B' "$h" | grep -aqE "$pattern"; then echo "FUND i commit: $h (indhold skjult)"; fund=1; fi
done < <(git rev-list --all)
if [ "$fund" -ne 0 ]; then
  echo "FUND: push ikke"
  exit 1
fi
echo "Ingen fund"
