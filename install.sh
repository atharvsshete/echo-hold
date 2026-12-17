#!/bin/sh
set -eu

src=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
uuid=echo-hold@local
dest=${XDG_DATA_HOME:-"$HOME/.local/share"}/gnome-shell/extensions/$uuid

install -d "$dest"
install -m 644 "$src/metadata.json" "$src/extension.js" "$dest/"

/usr/bin/python3 - "$uuid" <<'PY'
import sys
from gi.repository import Gio

settings = Gio.Settings.new("org.gnome.shell")
uuid = sys.argv[1]
enabled = settings.get_strv("enabled-extensions")
if uuid not in enabled:
    if not settings.set_strv("enabled-extensions", [*enabled, uuid]):
        sys.exit("Could not update org.gnome.shell enabled-extensions")
    Gio.Settings.sync()
PY

printf 'Installed %s\n' "$dest"
