# WebHMI Designer

**English** | [简体中文](README.zh-CN.md)

Build human–machine interface (HMI) screens in a browser. Drag controls onto a canvas, bind them to variables, and test the project with simulated data. When the hardware is ready, map the same variables to Modbus TCP addresses or OPC UA nodes.

The browser loads native JavaScript modules directly. The Python server uses the standard library for the editor, runtime, and Modbus TCP. OPC UA and the Windows desktop window have optional dependencies.

[Quick start](#quick-start) · [Screen design](#design-a-screen) · [Device simulators](#test-without-hardware) · [Device connections](#connect-a-device) · [Deployment](#deploy-a-project) · [Development](#development) · [Shortcuts](#keyboard-and-mouse-shortcuts)

## Quick start

From the repository root, run the following command with Python 3. On Windows you can also double-click [start_server.bat](start_server.bat).

```sh
python server/server.py
```

Open [localhost on port 8866](http://127.0.0.1:8866/). Always load the interface through the server. Opening `index.html` as a local file prevents the browser from loading the JavaScript modules.

| Address | What opens |
| --- | --- |
| [`/`](http://127.0.0.1:8866/) | The operator screen for visitors and the editor for a signed-in administrator |
| [`/login`](http://127.0.0.1:8866/login) | Administrator sign-in |
| [`/run`](http://127.0.0.1:8866/run) | The operator screen even when an administrator is signed in |

**Try the demo before connecting a device.** On a fresh installation, the sample project simulates a single-wire cutting machine. Its seven screens include automatic and manual operation, I/O monitoring, settings, alarm history, and an alarm details dialog. A script updates simulated speed, temperature, tension, and production counts every 500 ms.

1. Open the login page and sign in. The initial password is `admin123`. Change it before deployment with `set_password.bat YOUR_NEW_PASSWORD` or `python server/server.py --set-password YOUR_NEW_PASSWORD`. Replace the placeholder with your own password.
2. Choose **New** (新建) and select a blank project or the built-in demo. Stay in memory simulation while learning the controls.
3. Press **F5** to preview your changes. Press **Esc** to dismiss an open overlay or return from the editor preview.
4. Save a local JSON copy with **Ctrl+S**. When you are ready to update the operator screen, choose **Tools → Save to server** (工具 → 存到服务器). Refresh the runtime page to load the saved project.

> **The operator screen can write variables without an administrator login.** The login protects configuration changes. Keep the default loopback binding while testing and restrict network access to trusted operators when deploying.

## Design a screen

### Place and reuse controls

Drag controls from the toolbox or double-click an item to place it at `(40, 40)`. Use the Properties panel to edit geometry, appearance, variable bindings, and actions. Dock panels along an edge, drag a tab into the canvas to float it, or double-click the floating title bar to dock it again.

- **Layout** — Select several controls to align, distribute, group, or duplicate them. Multi-copy can increment names and addresses and create variables for repeated equipment.
- **Shared backgrounds** (公共底) — Put a navigation bar, status lamps, or a common header on one background and apply it to several pages. Double-click a background control from a normal page to edit the shared definition.
- **Pages and popups** — Organize pages by type, configure navigation and return actions, or open a modal popup. Export one page as `.page.json` and import it through the page list in another project.
- **Widget packs** — Right-click selected controls to export a `.hmiw.json` file. Right-click empty canvas space in the destination project to import it. The pack carries bindings, actions, groups, and referenced variables. Review unresolved page links after import. **Ctrl+Z** undoes the entire import.

Custom packs can contain executable JavaScript and CSS. Review the renderer source before accepting an import. The [widget pack guide](docs/widget-pack.md) describes the file format.

### Bind values and actions

In the Variables panel, create a variable and choose its type. Leave its address empty for an internal HMI value. For a connected device, use the address formats below. **Ctrl+F** finds references and can replace a variable across the project. With a bound control selected, the search starts with that control's variable.

| Control | Typical configuration |
| --- | --- |
| Button or lamp | Display a Boolean state. A momentary button writes on press and release. A toggle inverts the value on each click. |
| Numeric input or display | Set the type, decimal places, and unit. An input can use fixed limits or values from other variables. |
| Drop-down list | Enter one option per line, either a label or a `label=value` pair. |
| Trend | Select up to eight channels to compare sampled values. |
| Alarm bar, active list, or history | Define alarm conditions and messages, then choose how operators see active and historical events. |

New buttons can use the same variable for state and action. Check both bindings when separate command and feedback signals are required. A button can also require a sustained press before it triggers.

When numeric range checking is enabled, the on-screen keyboard shows the allowed range and disables confirmation for invalid input. Inline fields also reject out-of-range entries on Enter or focus loss. The on-screen keyboard blocks other controls by default to prevent accidental taps.

### Internal variables and scripts

Internal variables belong to the project and can be shared by controls and scripts. Enable **Retain** (保持) to keep a value across server restarts. The server batches writes to `server/data/retain_vars.json` at two-second intervals. Restoring a retained value does not send it to a PLC.

For example, create an internal integer named `shiftCount` with initial value `0`. Run this snippet from a script trigger to increment it and record its value.

```js
hmi.v.shiftCount = hmi.v.shiftCount + 1
hmi.log("Shift count", hmi.v.shiftCount)
```

- `hmi.v.name` reads or writes a declared variable. Use bracket notation for names with spaces or array indexes. An undeclared property raises an error in the script log.
- `hmi.has("name")` checks whether a variable exists. `hmi.get("name")` returns `undefined` for a missing name. `hmi.set("name", value)` writes a value.
- `hmi.g` holds temporary state shared between scripts during a runtime session. Use a retained variable for state that must survive a restart.
- `hmi.sim()` lets a simulation script check whether the HMI is using memory simulation before generating values.

Press **Ctrl+Shift+J** for the live script log. The server history view reads daily `logs/script-YYYY-MM-DD.log` files and includes `hmi.log()`, `hmi.warn()`, and runtime errors. Set retention and daily limits in **Project → Log settings**. The default retention period is three days.

### Operator permissions

Open **Project → Permission management** (工程 → 权限管理), enable levels, and assign passwords. Higher levels appear farther down the list and include lower-level permissions. Assign a required level to individual controls, including the alarm history control if clearing records should be restricted.

The idle timeout is in minutes. A value of zero disables automatic locking. Operators can sign out manually. Changing pages does not clear an unlocked level. The project stores these passwords in a reversible form. Treat them as an operator interface feature and protect the project file and network separately.

## Test without hardware

The demo works in memory without another process. To test the full network path, start a simulator in a second terminal and leave the main server running.

### Modbus TCP simulator

```sh
python server/plc_sim.py --port 15020 --web-port 8899
```

1. Open the [simulator console](http://127.0.0.1:8899/). Set a value for holding register `%MW96`.
2. In the designer, create an integer variable with that address and bind a numeric display to it.
3. Open **PLC**, choose **Modbus TCP**, and enter `127.0.0.1` and port `15020`. Confirm and enter runtime. Compare the display with the simulator value.
4. Disable communication (从站通讯) in the simulator to exercise the disconnect indicator. Change the simulated value while disconnected, enable communication again, and wait for a fresh reading.

[start_plc_sim.bat](start_plc_sim.bat) starts the simulator on its default Modbus port, `502`. The command above uses a different port to avoid conflicts. Use the same port in both the simulator and the designer. The simulator also accepts `--import-csv` followed by a variable table.

### OPC UA simulator

Install the optional Python dependency in the environment used by the server. Restart the main server after installing it.

```sh
python -m pip install "asyncua<2"
python server/opcua_sim.py
```

Use endpoint `opc.tcp://127.0.0.1:4841/hmi/` and open the [OPC UA simulator console](http://127.0.0.1:8898/). The demo nodes include Boolean, numeric, string, read-only, and array examples. You can generate waveforms and check incoming client writes in the communication log.

To simulate an exported CODESYS project, run `python server/opcua_sim.py --import-symbol-xml OPCUA.Device.Application.xml` and import the [same symbol file](OPCUA.Device.Application.xml) in the editor. This gives both sides matching node identifiers.

## Connect a device

Use the **PLC** dialog to select the protocol, configure the endpoint, and test the connection. Confirm the device identity, address mapping, data types, and permissions before enabling controls that write to equipment.

### Modbus TCP addresses

The HMI acts as the client. Set the device host, port, station ID, and polling interval. The following examples use the project's Invtmatic/CODESYS mapping. Verify the memory layout against your controller's documentation.

| Address | Meaning in this mapping |
| --- | --- |
| `%MW96` | Holding register 96, one 16-bit word |
| `%MD48` | Two words with `%MW96` low and `%MW97` high |
| `%MB194` | Low byte of `%MW97` |
| `%MX195.0` | Bit 8 of `%MW97` |
| `%QX0` / `%QX1.2` | Output coils |
| `%QB2` / `%QW0` / `%QD8` | Groups of 8, 16, or 32 output coils |
| `%IX0` / `%IX1.2` | Read-only discrete inputs |
| `%IW5` / `%IB200` / `%ID60` | Read-only input register, byte, or double word |
| `HR100` / `4x0100` / `40101` | Legacy holding register notation |

### OPC UA nodes

Select **OPC UA**, enter the endpoint, and choose the identity and connection settings supported by the server. Test the connection to inspect namespaces. For an address with no explicit `ns=`, the editor uses the default namespace. Verify its index on the server before importing variables.

Browse nodes online or import a CODESYS symbol configuration XML file offline. The address is the complete NodeId, for example `ns=4;s=|var|CODESYS Control Win V3.Application.PLC_PRG.bRun`. The server provides type information. Use the endpoint diagnostics if the server rejects anonymous access or the configured identity.

### Polling and reconnects

- The server normally polls while a runtime client is active. Use `--poll-always` for diagnostics that require device reads while editing. The backend indicator and [health endpoint](http://127.0.0.1:8866/api/health) show polling status.
- The acquisition set includes the visible page, its shared background, trend channels across pages, and alarm conditions. Adjacent Modbus reads are grouped. OPC UA can request multiple nodes at once.
- When a link drops, device writes stop. After a connection or device change, the runtime waits for a fresh read before accepting device writes. Internal variables remain local. A disconnected device stays in the selected device mode until you explicitly return to memory simulation.
- The server handles polling independently of browser timers. A frozen browser tab can pause front-end scripts. Keep time-critical machine logic in the controller.

## Deploy a project

1. Change the initial administrator password. Sign in and configure the device connection. Confirming the PLC dialog saves connection settings in `plc.json`. The backend tries to reconnect at startup.
2. Use **Save to server** to write `hmi_project.json`. This is the file the operator screen loads. Keep a separate project export for backup.
3. On a local workstation, open [the runtime](http://127.0.0.1:8866/run). For a dedicated Windows operator station, use the desktop launcher described below. Sign out of the editor when you finish. Administrator sessions can persist across restarts for up to 12 hours.

### Server options

Run from the repository root. Choose the command that fits your setup.

```sh
# Use another port without opening a browser
python server/server.py --port 9000 --no-browser

# Keep polling without an active runtime client
python server/server.py --poll-always
```

The default listener is `127.0.0.1:8866`. For access from another workstation on a trusted network, bind the server with `--host` and the intended interface address. The client opens `http://<server-address>:8866/run`. Binding to `0.0.0.0` listens on all IPv4 interfaces. Avoid exposing the runtime to the public internet.

On Windows, [stop_server.bat](stop_server.bat) accepts an optional port. Check which process owns that port before stopping it. The legacy [start_designer.bat](start_designer.bat) forwards to the server launcher.

### Windows desktop window

Run [install_desktop.bat](install_desktop.bat) once to install pywebview and check Microsoft Edge WebView2. Then open [start_hmi_window.bat](start_hmi_window.bat). The desktop client starts its own backend on loopback and selects a free port if 8866 is busy. Closing the native window stops that backend.

Use `--fullscreen` for a touch panel, `--edit` to start in the editor, or `--port`, `--width`, `--height`, and `--data-dir` to customize the launch. If the launcher falls back to a browser, closing the tab leaves the server running.

Run only one backend per data directory. The desktop launcher and standalone server otherwise share the same files.

### Data and logs

In a source checkout, data lives in `server/data/` and logs in `logs/`. Override these locations with `HMI_DATA_DIR` and `HMI_LOG_DIR`. The Windows installer uses `%ProgramData%\HMI-Designer\data` and `%ProgramData%\HMI-Designer\logs`.

| File | Contents |
| --- | --- |
| `hmi_project.json` | Project deployed to the runtime |
| `plc.json` | Saved device connection |
| `vars.json` / `retain_vars.json` | Variable data and retained internal values |
| `alarm_history.json` | Alarm history, stored separately from the project |
| `auth.json` / `sessions.json` | Administrator password hash and persisted session information |
| `settings.json` | Machine-specific log settings |

Protect backups of this directory because they can contain device credentials and site configuration.

### Updates and recovery

The editor checks [version.json](version.json) against the configured update source. A notification lets you choose when to update. Plan for a service restart. The updater backs up replaced files under `_code_backup` in the data directory and skips site data. The restart helper checks `/api/health` and rolls back if the expected version fails to respond within 45 seconds.

For a failed update, check `_update/status.json` in the data directory and the daily `update-YYYY-MM-DD.log`. For manual recovery use `python server/_restart.py --rollback` from a source checkout or `WebHMIDesigner.exe --hmi-update-helper --rollback` for an installed copy. Restart the normal launcher afterward if needed.

The installer contains the launcher and runtime. Routine updates replace the application files in `app\`. If a release requires a newer launcher, use the matching installer. The [packaging guide](docs/build-release.md) covers installer builds, application archives, and release checks.

## Development

| Component | Location |
| --- | --- |
| Browser entry point and styles | [index.html](index.html), [css](css) |
| Editor and runtime | [js/editor](js/editor), [js/runtime](js/runtime) |
| Browser API client | [js/api/backend.js](js/api/backend.js) |
| Widget registry and built-in controls | [registry.js](js/widgets/registry.js), [definitions](js/widgets/defs) |
| Python entry point and HTTP routes | [server.py](server/server.py), [routes.py](server/core/routes.py) |
| Protocol adapters | [modbus.py](server/modbus.py), [opcua.py](server/opcua.py) |
| Browser and backend tests | [test](test), [suite map](tools/suite-map.json) |

### API overview

The browser prefers one WebSocket connection at `/api/ws` for updates, writes, acknowledgments, and device status. It falls back to server-sent events at `/api/events` when WebSocket support is unavailable.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Build, server capabilities, data source, and polling status |
| `GET /api/session`, `POST /api/login`, `POST /api/logout` | Administrator session |
| `GET /api/vars`, `POST /api/vars` | Read values or write a variable from the runtime |
| `POST /api/vars/declare` | Declare variable metadata and the acquisition set |
| `GET /api/project`, `POST /api/project` | Fetch the deployed project or save a new copy as administrator |
| `GET /api/plc`, `POST /api/plc` | Inspect status or change the connection as administrator |
| `POST /api/opcua/browse`, `POST /api/opcua/parse-xml` | Browse nodes or parse exported symbols as administrator |
| `GET /api/alarms`, `POST /api/alarms` | Read and maintain runtime alarm history |

### Extend the editor

To add a widget type, create `js/widgets/defs/<type>.js` using a similar control as a starting point. Register the definition, import it in [defs/index.js](js/widgets/defs/index.js), and refresh the editor. Keep the type identifier stable because saved projects reference it. See [Adding a widget](docs/add-widget.md) for the property schema and renderer.

To change the built-in example, edit the project in the designer, save its JSON, and run `python tools/gen-demo-project.py my-project.json`. This regenerates [demo-project.js](js/data/demo-project.js). The generator omits the user's panel layout.

### Tests and performance

The browser suites use Node.js, Playwright Core, and Chromium. Check the local workspace and browser paths expected by the tests. The [suite runner](tools/run-suites.mjs) starts isolated backends and selects relevant tests using the suite map.

```sh
python tools/check-syntax.py
node tools/run-suites.mjs --changed --list
node tools/run-suites.mjs --changed
node tools/run-suites.mjs verify-select
node tools/run-suites.mjs --all
```

For large projects the editor renders visible table rows and updates individual controls when properties change. In the project's headless Chromium measurements, redrawing a 10,000-variable panel took 9 ms, editing one alarm in a list of 2,000 took 4 ms, and changing a property on a 1,000-control canvas took 1.5 ms. These figures describe the original test machine. The [full Chinese manual](README.zh-CN.md) includes the benchmark comparisons, long-running memory tests, and individual regression suites.

## Keyboard and mouse shortcuts

| In the editor | Action |
| --- | --- |
| F5 / Esc | Start preview / close an overlay or leave preview |
| Ctrl+S | Save a local project JSON file |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy, cut, or paste controls across pages |
| Ctrl+D / Ctrl+Shift+D | Duplicate / configure multiple copies |
| Ctrl+G / Alt+click | Group the selection / select one member of a group |
| Ctrl+F / Ctrl+A | Find a variable / select all controls on the page |
| Delete | Delete selected unlocked controls |
| Arrow keys / Shift+Arrow | Move by 1 or 10 pixels |
| Hold Ctrl while dragging | Temporarily disable grid snapping |
| Ctrl+mouse wheel | Zoom around the pointer |
| Ctrl+= / Ctrl+- / Ctrl+0 / Ctrl+9 | Zoom in, zoom out, reset to 100%, or fit the window |
| Double-click a page name | Rename the page |

| At runtime | Action |
| --- | --- |
| Ctrl+Shift+E | Switch to the editor, signing in if required |
| Ctrl+Shift+L | Open device connection settings |
| Ctrl+Shift+V | Toggle the variable monitor |
| Ctrl+Shift+J | Toggle the script log |
| Ctrl+Shift+F | Cycle through actual size, fit, and stretch to fill |

Further reading in Chinese includes the [complete manual](README.zh-CN.md), [widget pack reference](docs/widget-pack.md), [release procedure](docs/build-release.md), and [Gitea operations guide](docs/gitea-ops.md).
