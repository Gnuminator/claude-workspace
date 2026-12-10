#!/bin/sh
# Runs every check this repo's CI runs (the Self check workflow calls this file). Run it before every push.
# Needs node 20 or newer and python3. The pin check (step 5) also needs the gh CLI signed in.
set -e
cd "$(dirname "$0")/.."

echo "1/6 secrets"
node scripts/secret-scan.mjs

echo "2/6 em and en dashes"
# The two characters are built from bytes, so this file holds none itself and the check also scans this file.
em=$(printf '\342\200\224')
en=$(printf '\342\200\223')
# -a reads every file as text, so a NUL byte cannot hide a dash (-I would skip such a file).
hits=$(grep -ral --exclude-dir=.git --exclude-dir=node_modules -F -e "$em" -e "$en" . 2>&1) && status=0 || status=$?
if [ "$status" -eq 0 ]; then
  echo "$hits"
  echo "Found em or en dashes in the files above. Use commas, colons or plain hyphens."
  exit 1
elif [ "$status" -ne 1 ]; then
  echo "Dash check could not read some files:"; echo "$hits"
  exit 1
fi

echo "3/6 JavaScript syntax"
# File names are passed NUL separated (-print0, xargs -0), so a space or odd character in a name cannot drop a file.
find . \( -name .git -o -name node_modules \) -prune -o \( -name '*.js' -o -name '*.mjs' -o -name '*.cjs' \) -print0 | xargs -0 -n1 node --check

echo "4/6 tests (every *.test.mjs in the repo, any folder)"
if [ -z "$(find . \( -name .git -o -name node_modules \) -prune -o -name '*.test.mjs' -print -quit)" ]; then
  echo "No tests found."; exit 1
fi
find . \( -name .git -o -name node_modules \) -prune -o -name '*.test.mjs' -print0 | xargs -0 node --test

echo "5/6 workflow sha pins are on main"
node scripts/check-workflow-pins.mjs

echo "6/6 plugin and marketplace manifests are valid JSON"
python3 -m json.tool .claude-plugin/marketplace.json > /dev/null
python3 -m json.tool plugins/workspace/.claude-plugin/plugin.json > /dev/null

echo "preflight passed"
