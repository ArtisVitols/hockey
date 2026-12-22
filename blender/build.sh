#!/bin/sh
# Rebuild every model. Each target is an independent Blender process.
cd "$(dirname "$0")/.." || exit 1
fail=0
for t in ${*:-sticks skater goalie crowd props}; do
  case $t in crowd|props) s=build_arena ;; *) s=build_players ;; esac
  blender -b --factory-startup --python-exit-code 1 -P "blender/$s.py" -- "$t" > "/tmp/hockey-build-$t.log" 2>&1 &
  pids="$pids $!"
done
for p in $pids; do wait "$p" || fail=1; done
grep -hE '^(WROTE|TRIANGLES|ATTRIBUTES|EYE|Error|Traceback|\w*Error)' $(for t in ${*:-sticks skater goalie crowd props}; do echo "/tmp/hockey-build-$t.log"; done)
exit $fail
