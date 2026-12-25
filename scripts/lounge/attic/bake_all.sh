#!/bin/sh
# The Attic's whole bake, in order (about an hour on four cores). WORK is the work folder,
# holding tex/ (lounge textures.py, then attic/textures.py) and sky_golden/blue.exr (skybase.py, sky.py).
set -e
WORK=${1:?work folder}; D=$(cd "$(dirname "$0")/.." && pwd); export ROOM=attic
mkdir -p "$WORK/bake"
python3 "$D/attic/build.py" "$WORK"
python3 "$D/prep.py" "$WORK"
for L in golden blue lamps; do
  N=$( [ $L = golden ] && echo 128 || ([ $L = blue ] && echo 160 || echo 192) )
  for A in shell things; do python3 "$D/bake.py" "$WORK" map $L $A $N; done
done
for L in golden blue lamps; do python3 "$D/bake.py" "$WORK" probe $L 96; python3 "$D/bake.py" "$WORK" air $L 96; done
echo ALLDONE
