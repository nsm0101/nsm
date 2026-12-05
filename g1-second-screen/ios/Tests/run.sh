#!/usr/bin/env bash
# Builds and runs the bridge's host test against the vendored ScouterKit core.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
sk=$here/../../vendor/scouter_kit/src
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
flags=(-O1 -DSCOUTER_G1_NO_BLUEZ -I"$sk" -I"$here/../Core")
for f in "$sk"/vm/vm.c "$sk"/vm/vm_gfx.c; do cc -std=c11 "${flags[@]}" -c "$f" -o "$out/$(basename "$f").o"; done
for f in "$sk"/base/scouter_kit.cpp "$sk"/g1/scouter_kit_g1.cpp "$sk"/c/scouter_kit_c.cpp \
         "$here"/../Core/skios.cpp "$here"/skios_test.cpp; do
  c++ -std=c++20 "${flags[@]}" -w -c "$f" -o "$out/$(basename "$f").o"
done
c++ -o "$out/skios_test" "$out"/*.o -lpthread
"$out/skios_test"
