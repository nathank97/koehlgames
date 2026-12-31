#!/bin/bash
# Four Chrome and four Safari-engine windows in one battle, with uneven delays between them. A separate program compares every
# window's checksums. Everybody keeps giving orders, and a new battle starts when one is won. Part way through, one window is corrupted on purpose and others are frozen for 6 seconds.
#   bash eight.sh <seconds>      645 seconds gives a full 10 minutes
#   EXTRA='men=400&land=2&map=4' bash eight.sh <seconds>      400 soldiers each (3,200), mountains, the biggest map
# Nothing is drawn, so eight fit on a small machine.
# Needs Linux with: google-chrome, webkit2gtk-driver and xvfb (Ubuntu packages), and the npm package ws (set NODE_PATH to it).
SECS=$1; H=$(cd "$(dirname "$0")" && pwd); cd "$(mktemp -d)"; mkdir run
node "$H/rig.js" > run/rig.log 2>&1 & echo $! > run/pids
Xvfb :8 -screen 0 1600x1000x24 > /dev/null 2>&1 & echo $! >> run/pids
sleep 1; export DISPLAY=:8; U="http://127.0.0.1:8091/frontier-skirmish/"
CH="google-chrome --no-first-run --no-sandbox --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"
$CH --user-data-dir=run/c0 --window-size=460,300 --window-position=0,0 "$U?i=0&role=host&draw=0&$EXTRA" > run/c0.log 2>&1 & echo $! >> run/pids
sleep 6
for i in 1 2 3; do $CH --user-data-dir=run/c$i --window-size=400,300 --window-position=$((i*400)),0 "$U?i=$i&draw=0#room-TSTA" > run/c$i.log 2>&1 & echo $! >> run/pids; done
for i in 4 5 6 7; do /usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser --geometry=460x300 "$U?i=$i&draw=0#room-TSTA" > run/w$i.log 2>&1 & echo $! >> run/pids; done
if [ "$SECS" -gt 500 ]; then (sleep 250; curl -s "http://127.0.0.1:8091/do?i=5&c=harm"; sleep 120; curl -s "http://127.0.0.1:8091/do?i=6&c=freeze"; sleep 60;  curl -s "http://127.0.0.1:8091/do?i=2&c=freeze") & fi
if [ "$SECS" -le 500 ]; then (sleep $((SECS/2)); curl -s "http://127.0.0.1:8091/do?i=5&c=harm"; sleep 15; curl -s "http://127.0.0.1:8091/do?i=6&c=freeze") & fi
sleep $SECS; curl -s http://127.0.0.1:8091/report > report.json;
for p in $(cat run/pids); do kill $p 2>/dev/null; done
node "$H/sumup.js" report.json
