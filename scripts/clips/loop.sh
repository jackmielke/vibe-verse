#!/bin/sh
# Keep filming until nothing is pending; re-reads the catalog each pass.
cd "$(dirname "$0")/../.."
while true; do
  node scripts/clips/run.mjs "$@" | tee -a /tmp/clips-run.log
  tail -n 400 /tmp/clips-run.log | grep -q "^0 takes" && break
  sleep 20
done
