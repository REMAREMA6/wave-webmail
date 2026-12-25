#!/bin/sh
# Check every control of the running page from the machine itself.
cd "$(dirname "$0")" || exit 1
base="http://127.0.0.1:7860/k/$(cat key)/"
screen() { curl -s -m20 -o /tmp/remote-view.jpg -w "screen %{http_code} %{size_download} " "${base}shot"; sha256sum /tmp/remote-view.jpg | cut -c1-8; }
press() { echo "$1 $(curl -s -m30 -o /dev/null -w '%{http_code}' -X POST -d "$2" "$base$1")"; }
screen
press click '{"x":520,"y":450}'
press type '{"text":"abc"}'
press clear '{}'
press key '{"name":"Tab"}'
press scroll '{"dy":500}'
press reload '{}'
sleep 3
screen
curl -s -o /dev/null -w "page %{http_code} %{size_download}\n" "$base"
curl -s -o /dev/null -w "without key %{http_code}\n" http://127.0.0.1:7860/
rm -f /tmp/remote-view.jpg
