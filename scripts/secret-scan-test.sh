#!/usr/bin/env bash
# Test af secret-scan: den skal blokere ægte fund og aldrig udskrive dem i fuld form.
set -uo pipefail
cd "$(dirname "$0")/.."
work=".scan-test-tmp"
rm -rf "$work"
trap 'rm -rf "$work"' EXIT
fail=0
check() { if ! eval "$2"; then echo "FEJL: $1"; fail=1; else echo "ok: $1"; fi; }

new_repo() {
  rm -rf "$work"; mkdir -p "$work/scripts"
  cp scripts/secret-scan.sh "$work/scripts/"
  ( cd "$work" && git init -q && git config user.name test && git config user.email "test@users.noreply.github.com" && git config commit.gpgsign false
    echo "ren" > a.txt && git add -A && git commit -q -m "start" )
}
scan() { ( cd "$work" && bash scripts/secret-scan.sh 2>&1 ); }

shop="shpat_$(printf 'a1b2c3d4%.0s' 1 2 3 4)"
gh="ghp_$(printf 'Zq7Lm9Xk2Pw4%.0s' 1 2 3)"
mail="privat.person@$(printf gmail).com"

new_repo
out=$(scan); code=$?
check "ren repo giver ingen fund" '[ "$code" -eq 0 ]'

new_repo
( cd "$work" && echo "token=$shop" > config.txt && git add -A && git commit -q -m "fejl" )
out=$(scan); code=$?
check "Shopify-token i fil blokeres" '[ "$code" -ne 0 ]'
check "token udskrives ikke" '! grep -qF "$shop" <<<"$out"'

new_repo
( cd "$work" && echo "x=$gh" > k.txt && git add -A && git commit -q -m "fejl" )
out=$(scan); code=$?
check "GitHub-token blokeres" '[ "$code" -ne 0 ]'
check "GitHub-token udskrives ikke" '! grep -qF "$gh" <<<"$out"'

new_repo
( cd "$work" && echo "kontakt $mail" > m.txt && git add -A && git commit -q -m "fejl" && git rm -q m.txt && git commit -q -m "fjern" )
out=$(scan); code=$?
check "privat mail kun i historikken blokeres" '[ "$code" -ne 0 ]'
check "mailadressen udskrives ikke" '! grep -qF "$mail" <<<"$out"'

new_repo
( cd "$work" && echo b > b.txt && git add -A && git -c user.email="$mail" commit -q -m "forfatter" )
out=$(scan); code=$?
check "privat forfatter-mail blokeres" '[ "$code" -ne 0 ]'
check "forfatter-mail udskrives ikke" '! grep -qF "$mail" <<<"$out"'

exit "$fail"
