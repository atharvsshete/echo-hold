import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const APP_ID = 'com.casewithnorthstar.wisper.handy.SingleInstance';
const APP_PATH = '/com/casewithnorthstar/wisper/handy/SingleInstance';
const APP_IFACE = 'org.SingleInstance.DBus';
const ACCELERATORS = ['<Super>Alt_L', '<Alt>Super_L'];
const DBUS_PATH = '/local/EchoHold';
const DBUS_IFACE_XML = `
<node>
  <interface name="local.EchoHold">
    <method name="Paste">
      <arg type="s" direction="in" name="method"/>
    </method>
  </interface>
</node>`;

export class HoldGesture {
    static HOLD_MS = 220;
    static DOUBLE_TAP_MS = 350;

    constructor(emit, schedule, cancel) {
        this._emit = emit;
        this._schedule = schedule;
        this._cancel = cancel;
        this._pressed = false;
        this._locked = false;
        this._active = false;
        this._held = false;
        this._holdTimer = null;
        this._stopTimer = null;
    }

    press() {
        if (this._pressed)
            return;

        if (this._locked) {
            this._locked = false;
            this._active = false;
            this._emit('stop');
            this._pressed = true;
            return;
        }

        if (this._stopTimer !== null) {
            this._cancelTimer('_stopTimer');
            this._locked = true;
            this._pressed = true;
            return;
        }

        this._pressed = true;
        this._held = false;
        if (!this._active) {
            this._active = true;
            this._emit('start');
        }
        this._holdTimer = this._schedule(HoldGesture.HOLD_MS, () => {
            this._holdTimer = null;
            if (this._pressed)
                this._held = true;
        });
    }

    release() {
        if (!this._pressed)
            return;

        this._pressed = false;
        if (this._locked)
            return;

        if (this._holdTimer !== null) {
            this._cancelTimer('_holdTimer');
        }

        if (!this._active)
            return;

        if (this._held) {
            this._active = false;
            this._emit('stop');
            return;
        }

        this._stopTimer = this._schedule(HoldGesture.DOUBLE_TAP_MS, () => {
            this._stopTimer = null;
            if (this._active && !this._pressed && !this._locked) {
                this._active = false;
                this._emit('stop');
            }
        });
    }

    stopImmediately() {
        this._cancelTimer('_holdTimer');
        this._cancelTimer('_stopTimer');
        const wasActive = this._active;
        this._pressed = false;
        this._locked = false;
        this._active = false;
        this._held = false;
        if (wasActive)
            this._emit('stop');
    }

    reset() {
        this._cancelTimer('_holdTimer');
        this._cancelTimer('_stopTimer');
        const wasActive = this._active;
        this._pressed = false;
        this._locked = false;
        this._active = false;
        this._held = false;
        if (wasActive)
            this._emit('cancel');
    }

    _cancelTimer(field) {
        if (this[field] === null)
            return;
        const timer = this[field];
        this[field] = null;
        this._cancel(timer);
    }
}

class EchoHoldExtension extends Extension {
    enable() {
        this._connections = [];
        this._actions = [];
        this._pollId = 0;
        this._virtualKeyboard = null;
        this._dbus = null;

        const actionMap = {
            start: ['Echo', '--start-transcription'],
            stop: ['Echo', '--stop-transcription'],
            cancel: ['Echo', '--cancel'],
        };
        this._gesture = new HoldGesture(
            action => this._execute(actionMap[action]),
            (milliseconds, callback) => GLib.timeout_add(
                GLib.PRIORITY_DEFAULT, milliseconds, () => {
                    callback();
                    return GLib.SOURCE_REMOVE;
                }),
            sourceId => GLib.Source.remove(sourceId),
        );

        for (const accelerator of ACCELERATORS) {
            const action = global.display.grab_accelerator(
                accelerator, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT);
            if (action === 0) {
                console.error(`Echo: could not grab ${accelerator}`);
                continue;
            }
            const bindingName = Meta.external_binding_name_for_action(action);
            Main.wm.allowKeybinding(bindingName, Shell.ActionMode.NORMAL);
            this._actions.push(action);
        }

        if (this._actions.length > 0) {
            this._connections.push([global.display, global.display.connect(
                'accelerator-activated', (_display, action) => {
                    if (this._actions.includes(action))
                        this._onShortcutActivated();
                })]);
        }

        this._connections.push([Main.sessionMode, Main.sessionMode.connect('updated', () => {
            if (Main.sessionMode.isLocked)
                this._releaseForLock();
        })]);

        this._dbus = Gio.DBusExportedObject.wrapJSObject(DBUS_IFACE_XML, this);
        this._dbus.export(Gio.DBus.session, DBUS_PATH);

        if (Main.sessionMode.isLocked)
            this._releaseForLock();
    }

    disable() {
        if (this._dbus) {
            this._dbus.unexport();
            this._dbus = null;
        }
        this._virtualKeyboard = null;
        if (this._gesture) {
            this._gesture.reset();
            this._gesture = null;
        }
        if (this._pollId !== 0) {
            GLib.Source.remove(this._pollId);
            this._pollId = 0;
        }
        for (const [object, id] of this._connections ?? [])
            object.disconnect(id);
        this._connections = [];
        for (const action of this._actions ?? [])
            global.display.ungrab_accelerator(action);
        this._actions = [];
    }

    Paste(method) {
        if (Main.sessionMode.isLocked)
            return;
        const sequence = this._pasteKeySequence(method);
        if (!sequence)
            throw new Error(`Unsupported paste method: ${method}`);
        if (!this._virtualKeyboard) {
            const seat = Clutter.get_default_backend().get_default_seat();
            this._virtualKeyboard = seat.create_virtual_device(
                Clutter.InputDeviceType.KEYBOARD_DEVICE);
        }
        const nowUs = GLib.get_monotonic_time();
        for (const [keyval, pressed] of sequence) {
            this._virtualKeyboard.notify_keyval(
                nowUs,
                keyval,
                pressed ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED,
            );
        }
    }

    _pasteKeySequence(method) {
        switch (method) {
            case 'ctrl_v':
                return [
                    [Clutter.KEY_Control_L, true],
                    [Clutter.KEY_v, true],
                    [Clutter.KEY_v, false],
                    [Clutter.KEY_Control_L, false],
                ];
            case 'ctrl_shift_v':
                return [
                    [Clutter.KEY_Control_L, true],
                    [Clutter.KEY_Shift_L, true],
                    [Clutter.KEY_v, true],
                    [Clutter.KEY_v, false],
                    [Clutter.KEY_Shift_L, false],
                    [Clutter.KEY_Control_L, false],
                ];
            case 'shift_insert':
                return [
                    [Clutter.KEY_Shift_L, true],
                    [Clutter.KEY_Insert, true],
                    [Clutter.KEY_Insert, false],
                    [Clutter.KEY_Shift_L, false],
                ];
            case 'return':
                return [
                    [Clutter.KEY_Return, true],
                    [Clutter.KEY_Return, false],
                ];
            case 'ctrl_return':
                return [
                    [Clutter.KEY_Control_L, true],
                    [Clutter.KEY_Return, true],
                    [Clutter.KEY_Return, false],
                    [Clutter.KEY_Control_L, false],
                ];
            default:
                return null;
        }
    }

    _onShortcutActivated() {
        if (Main.sessionMode.isLocked || !this._gesture)
            return;
        this._gesture.press();
        if (this._pollId === 0)
            this._pollId = GLib.timeout_add(
                GLib.PRIORITY_DEFAULT, 20, () => this._pollModifiers());
    }

    _pollModifiers() {
        if (!this._gesture)
            return GLib.SOURCE_REMOVE;

        const [, , modifiers] = global.get_pointer();
        const altMask = Clutter.ModifierType.MOD1_MASK;
        const superMask = Clutter.ModifierType.SUPER_MASK |
            Clutter.ModifierType.MOD4_MASK;
        if ((modifiers & altMask) !== 0 && (modifiers & superMask) !== 0)
            return GLib.SOURCE_CONTINUE;

        this._pollId = 0;
        this._gesture.release();
        return GLib.SOURCE_REMOVE;
    }

    _releaseForLock() {
        if (this._pollId !== 0) {
            GLib.Source.remove(this._pollId);
            this._pollId = 0;
        }
        this._gesture?.stopImmediately();
    }

    _execute(argv) {
        Gio.DBus.session.call(
            APP_ID,
            APP_PATH,
            APP_IFACE,
            'ExecuteCallback',
            new GLib.Variant('(ass)', [argv, GLib.get_home_dir()]),
            null,
            Gio.DBusCallFlags.NO_AUTO_START,
            -1,
            null,
            (connection, result) => {
                try {
                    connection.call_finish(result);
                } catch (error) {
                    console.error(`Echo command failed: ${error.message}`);
                }
            },
        );
    }
}

export default EchoHoldExtension;
