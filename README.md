# Echo Hold to Dictate

A GNOME Shell extension for **GNOME 51 (Wayland)** that adds push-to-talk (**hold `Super + Left Alt`**) and hands-free double-tap dictation control for the **Echo** transcription app, along with a Wayland virtual keyboard paste bridge over D-Bus.

## Features

- **Push-to-talk (`Super + Left Alt`):** Hold `Super + Left Alt` (>220 ms) to start transcription and release to stop.
- **Hands-free lock mode:** Double-tap `Super + Left Alt` within 350 ms to keep dictating hands-free; press again to stop.
- **Lock-screen safe:** Automatically stops transcription when the GNOME session locks.
- **Wayland virtual keyboard paste bridge:** Exports `local.EchoHold.Paste(method)` on `/local/EchoHold` supporting `ctrl_v`, `ctrl_shift_v`, `shift_insert`, `return`, and `ctrl_return` via Clutter's virtual keyboard device.

## Requirements

- GNOME Shell **51** (Wayland)
- Echo (`com.casewithnorthstar.wisper.handy.SingleInstance`) running on the session D-Bus

## Installation

### From source

```bash
git clone https://github.com/atharvsshete/echo-hold.git
cd echo-hold
./install.sh
```

Log out and log back in on Wayland if GNOME Shell hasn't discovered the extension yet.

### Building a distributable `.zip` bundle

```bash
gnome-extensions pack --force --extra-source=LICENSE
```

## Uninstall

```bash
gnome-extensions disable echo-hold@local
rm -rf "${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/echo-hold@local"
```

## License

Licensed under the [GNU General Public License v3.0 or later](LICENSE).
