#!/bin/sh
# Start the remote browser page. Firefox needs the GTK libraries from the pixi env.
cd "$(dirname "$0")" || exit 1
# Stop an earlier copy started from this folder (and only this one).
for pid in $(pgrep -f '[s]erver.mjs'); do
  [ "$(readlink /proc/$pid/cwd)" = "$PWD" ] && kill "$pid" && sleep 5
done
LD_LIBRARY_PATH="$HOME/app/.pixi/envs/default/lib"
export LD_LIBRARY_PATH
setsid nohup "$HOME/app/.pixi/envs/web-express/bin/node" server.mjs > log 2>&1 < /dev/null &
