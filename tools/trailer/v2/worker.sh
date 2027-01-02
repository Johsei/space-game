#!/bin/bash
# takes one line after the other from jobs.txt: script shot w spp a b
cd $(dirname "$0"); touch jobs.txt taken.txt; idle=0
while [ $idle -lt 720 ]; do
  j=$( (flock 9; n=$(wc -l < taken.txt); l=$(sed -n "$((n+1))p" jobs.txt); [ -n "$l" ] && echo "$l" >> taken.txt; echo "$l") 9>lock )
  if [ -z "$j" ]; then sleep 10; idle=$((idle+1)); continue; fi; idle=0; set -- $j; echo "$(date +%T) START $j" >> jobs.log
  for try in 1 2 3; do
  ../venv/bin/python $1.py $2 --w $3 --spp $4 --step 1 --a $5 --b $6 --out fin2 --sky ${7:-4096} > r_$2_$5.log 2>&1; grep -q '^DONE' r_$2_$5.log && break; echo "$(date +%T) AGAIN $j" >> jobs.log; sleep 20; done; echo "$(date +%T) END $j $(grep '^DONE\|Error' r_$2_$5.log | tail -1)" >> jobs.log
done
