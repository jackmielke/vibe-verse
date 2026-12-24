#!/bin/sh
# The whole bake, in order (about an hour on four cores). WORK is the work folder.
set -e
WORK=${1:?work folder}; D=$(dirname "$0")
mkdir -p "$WORK/bake"
python3 "$D/prep.py" "$WORK"
for L in golden blue lamps; do
  N=$( [ $L = golden ] && echo 128 || ([ $L = blue ] && echo 160 || echo 192) )
  for A in shell things; do python3 "$D/bake.py" "$WORK" map $L $A $N; done
done
for L in golden blue lamps; do python3 "$D/bake.py" "$WORK" probe $L 96; done
echo ALLDONE
