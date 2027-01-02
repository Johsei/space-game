#!/bin/bash
# shot.sh file w frames shot... : test pictures, two at a time, then one sheet per shot
cd $(dirname "$0"); f=$1; w=$2; fr=$3; shift 3; rm -f $(dirname "$0")/t_*.sheet
printf '%s\n' "$@" | xargs -P${P:-1} -I{} sh -c "../venv/bin/python $f.py {} --w $w --spp ${SPP:-5} --frames $fr --out v2/t --sky 2048 > t_{}.log 2>&1"
for s in "$@"; do echo "== $s"; grep "^GUNS\|^FOE\|^HITS\|^BUILD\|^DONE\|^INFO\|rror:\|^  File.*v2/" t_$s.log | grep -v CUEW | cut -c1-240; ../venv/bin/python sheet.py $s $fr; done
