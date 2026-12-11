#!/usr/bin/env bash
# Runs a command; if it fails, repeats the end of its output as an error
# annotation so the failure is visible without opening the full log.
name="$1"; shift
log="$(mktemp)"
set -o pipefail
if "$@" 2>&1 | tee "$log"; then
  exit 0
fi
status=$?
tail -c 3500 "$log" | sed -e 's/%/%25/g' | tr '\n' '|' | sed -e 's/|/%0A/g' > "$log.tail"
echo "::error title=${name} failed::$(cat "$log.tail")"
exit $status
