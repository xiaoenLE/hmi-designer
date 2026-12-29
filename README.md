# WebHMI Designer V2

**English** | [简体中文](README.zh-CN.md)

Build and run human–machine interface (HMI) screens in a browser. Start with the built-in machine simulator, then connect your controls to a PLC using Modbus TCP, the TS600 TCP address profile, or OPC UA.

**V2.1.28** · [Source branch](https://github.com/xiaoenLE/hmi-designer/tree/v2) · [V1 documentation](https://github.com/xiaoenLE/hmi-designer/tree/master)

V2 uses one WebSocket connection per page for live values, alarms, sign-in, and project changes. Keep the frontend and backend on the same major version. The browser loads JavaScript modules directly, with no frontend build step. Python's standard library covers the server and Modbus TCP. OPC UA and the native Windows window have optional dependencies.

[Quick start](#quick-start) · [Screen design](#design-a-screen) · [Recipes and history](#recipes-and-history) · [Languages](#translate-a-project) · [AI assistant](#ai-assistant) · [Simulators](#test-without-hardware) · [Devices](#connect-a-device) · [Deployment](#deploy-a-project) · [Development](#development) · [Shortcuts](#keyboard-and-mouse-shortcuts)

## Quick start

To get the V2 sources in a separate directory, run the first two commands below. If you already have a V2 checkout, run the last command from its root with Python 3. On Windows you can also double-click [start_server.bat](start_server.bat).

```sh
git clone --branch v2 --single-branch https://github.com/xiaoenLE/hmi-designer.git hmi-designer-v2
cd hmi-designer-v2
python server/server.py
```

Open [localhost on port 8866](http://127.0.0.1:8866/). Always load the interface through the server. Opening `index.html` as a local file prevents the browser from loading the JavaScript modules.

| Address | What opens |
| --- | --- |
| [`/`](http://127.0.0.1:8866/) | The operator screen for visitors and the editor for a signed-in administrator |
| [`/login`](http://127.0.0.1:8866/login) | Sign in with an account or leave the username blank to use the original administrator password. |
| [`/run`](http://127.0.0.1:8866/run) | The operator screen even when an administrator is signed in |

**Try the demo before connecting a device.** On a fresh installation, the sample project simulates a single-wire cutting machine. Its seven screens include automatic and manual operation, I/O monitoring, settings, alarm history, and an alarm details dialog. A script updates simulated speed, temperature, tension, and production counts every 500 ms.

1. Open the login page. On first use, leave the username blank. The initial password is `admin123`. Change it before deployment with `set_password.bat YOUR_NEW_PASSWORD` or `python server/server.py --set-password YOUR_NEW_PASSWORD`. Replace the placeholder with your own password.
2. Choose **New** (新建) and select a blank project or the built-in demo. Stay in memory simulation while learning the controls.
3. Press **F5** to preview your changes. Press **Esc** to dismiss an open overlay or return from the editor preview.
4. Press **Ctrl+S** to save your work. To publish the current project to the operator screen, choose **Project → Save to server** (工程 → 存到服务器). Refresh the runtime page to load the saved project.

> **Access to the operator screen can allow variable writes and device connection changes without an administrator login.** Keep the default loopback binding while testing. Restrict access to trusted operators before connecting equipment.

### Save, export, and recover

| Task | Where the project goes |
| --- | --- |
| **Save** or **Ctrl+S** | With a file picker, choose a local file once and subsequent saves update it. In contexts such as remote HTTP without a file picker, the project stays in the browser. |
| **Save as** or **Download project file** | Create a portable `.LE` file for transfer or backup. The editor also opens legacy `.json` projects. |
| **Save to server** | Publish the current project as `server/data/hmi_project.LE` on the server. The runtime loads this copy. |
| **Restore previous project** | Recover the previous browser copy after creating a project, opening a file, or loading a project from the server. |

V2.1.28 stores the current project and one backup in IndexedDB, with up to 20 MB for each. It migrates the older browser cache automatically. Different browsers, hostnames, and ports have separate storage. Export a file before clearing browser data.

A project carries the panel layout and PLC connection settings. When opening a project on another machine, check the proposed connection before accepting it.

## Design a screen

### Place and reuse controls

Drag controls from the toolbox or double-click an item to place it at `(40, 40)`. Use the Properties panel to edit geometry, appearance, variable bindings, and actions. Dock panels along an edge, drag a tab into the canvas to float it, or double-click the floating title bar to dock it again.

- **Layout** — Select several controls to align, distribute, group, or duplicate them. Multi-copy can increment names and addresses and create variables for repeated equipment.
- **Shared backgrounds** (公共底) — Put a navigation bar, status lamps, or a common header on one background and apply it to several pages. Double-click a background control from a normal page to edit the shared definition.
- **Pages and popups** — Organize pages by type, configure navigation and return actions, or open a modal popup. Export one page as `.page.json` and import it through the page list in another project.
- **Widget packs** — Right-click selected controls to export a `.hmiw.json` file. Right-click empty canvas space in the destination project to import it. The pack carries bindings, actions, groups, and referenced variables. Review unresolved page links after import. **Ctrl+Z** undoes the entire import.

Custom packs can contain executable JavaScript and CSS. Review the renderer source before accepting an import. The [widget pack guide](docs/widget-pack.md) describes the file format.

### Bind values and actions

In the Variables panel, create a variable and choose its type. Leave its address empty for an internal HMI value. For a connected device, use the address formats below. **Ctrl+F** finds references and can replace a variable across the project. With a bound control selected, the search starts with that control's variable. In 2.1.28, enable **Control text** (控件文本) to search names, labels, button captions, and drop-down options. Select a result to locate the control on the canvas.

| Control | Typical configuration |
| --- | --- |
| Button or lamp | Display a Boolean state. A momentary button writes on press and release. A toggle inverts the value on each click. |
| Numeric input or display | Set the type, decimal places, and unit. An input can use fixed limits or values from other variables. |
| Drop-down list | Enter one option per line, either a label or a `label=value` pair. |
| Trend or XY plot | Start, stop, and clear captures on the screen or bind the actions to Boolean variables. Set the tick counts for the two axes separately. |
| Alarm bar, active list, or history | Define alarm conditions and messages, then choose how operators see active and historical events. |

New buttons can use the same variable for state and action. Check both bindings when separate command and feedback signals are required. A button can also require a sustained press before it triggers.

When numeric range checking is enabled, the on-screen keyboard shows the allowed range and disables confirmation for invalid input. Inline fields also reject out-of-range entries on Enter or focus loss. The on-screen keyboard blocks other controls by default to prevent accidental taps.

### Trends and numeric scaling

A time trend can sample up to eight channels. Choose a variable, color, scale, and offset per channel. Use an XY plot to compare two values directly. Pausing or stopping a capture removes its channels from that capture's polling requirements.

For a fixed-point integer, two decimal places display a raw value of `123` as `1.23`. Check the display, keyboard input, and increment size in simulation before connecting a writable value.

### Internal variables and scripts

Internal variables belong to the project and can be shared by controls and scripts. Enable **Retain** (保持) to keep a value across server restarts. The server batches writes to `server/data/retain_vars.json` at two-second intervals. Restoring a retained value does not send it to a PLC.

For example, create an internal integer named `shiftCount` with initial value `0`. Run this snippet from a script trigger to increment it and record its value.

```js
hmi.v.shiftCount = hmi.v.shiftCount + 1
hmi.log("Shift count", hmi.v.shiftCount)
```

- Start typing `hmi.v.` for completion. The editor supports array indexes and can collapse the script editor.
- `hmi.v.name` reads or writes a declared variable. Use bracket notation for names with spaces or array indexes. An undeclared property raises an error in the script log.
- `hmi.has("name")` checks whether a variable exists. `hmi.get("name")` returns `undefined` for a missing name. `hmi.set("name", value)` writes a value.
- `hmi.g` holds temporary state shared between scripts during a runtime session. Use a retained variable for state that must survive a restart.
- `hmi.sim()` lets a simulation script check whether the HMI is using memory simulation before generating values.

Press **Ctrl+Shift+J** for the live script log. The server history view reads daily `logs/script-YYYY-MM-DD.log` files and includes `hmi.log()`, `hmi.warn()`, and runtime errors. Set retention and daily limits in **Project → Log settings**. The default retention period is three days.

## Recipes and history

### Save a parameter set

1. Under **Project → Recipe address configuration** (工程 → 配方地址配置), select variables by name or PLC address. Deploy the project to make that selection available on the operator screen.
2. Add a **Recipe** control. Choose **Save current values**, enter a name, and confirm before overwriting an existing recipe. If a required value cannot be read, the existing recipe is preserved.
3. Open the recipe manager with **Ctrl+Shift+M** or a configured screen button. In the editor preview you can also use the context menu. Review the values, target device, and current machine state before applying a recipe.

**Save** updates the stored parameter set. **Apply** sends values to the device. Review the result for each variable and confirm the readback. With backend authentication enabled, saving, applying, and deleting recipes require administrator access.

The **Recipe data editor** shows a variable per row and a recipe per column. Edit cells, save a column, or create a new recipe. To request additional values for a page, enter a single name such as `rSpeed`, an array group such as `speedSettings`, or an inclusive range such as `speedSettings[1..20]`.

### Review operations and measurements

- **Operation log** records manual writes received by the server and recipe saves, applications, and deletions. It excludes script writes and incoming samples. Administrators can filter the most recent 200 entries in the widget. The server keeps up to 2,000 entries.
- **History** samples up to 256 variables every 500–60,000 ms and retains 1–90 days of records. Under **Project → History**, select a time range and variables to export as CSV. The recorder reads the current data source. For unattended device logging, start the server with `--poll-always` so polling continues when no runtime page is open.

## Translate a project

1. Open **Project → Languages / Translation** (工程 → 多语言 / 翻译) and add a language code such as `en` or `pt-BR`.
2. Export the translation CSV. Fill in the target text for labels, buttons, units, alarm messages, and other screen text. Preserve placeholders such as `{name}` and `{count}`.
3. Import the table and preview the language. Repeated source phrases share a translation. Adjust the language's font scale from 50% to 200% if text no longer fits. Editing a translated text property updates that language only.
4. At runtime, press **Ctrl+Shift+Y** or tap the screen with two fingers to choose a language. The translations travel with the project. Each browser remembers its own selection.

## AI assistant

Administrators can open **Project → Tools → AI assistant** (工程 → 工具 → AI 助手). Select a provider, configure a model, and test the connection. Options include a local LM Studio server and hosted providers with a compatible chat completions interface.

Try a small request in a copy of the demo project.

> Create a page named Line overview. Add four status lamps in one row and a numeric display below them. Use internal variables and leave the device addresses empty.

The assistant can edit pages, controls, bindings, alarms, and scripts. It can also translate the project as one undoable change. For large projects, the tools support searches and paginated lists. Use unique names or the IDs returned by the tools when multiple controls share a name.

Review changes in preview. **Ctrl+Z** undoes project edits. Destructive operations require an explicit option in the panel. Hosted models may receive prompts and project details. Keep credentials out of prompts and source control. The backend stores provider profiles in `server/data/ai.json` and supports `HMI_AI_KEY`, `HMI_AI_BASE_URL`, and `HMI_AI_MODEL`. See the [AI assistant guide](docs/ai-assistant.md).

## Accounts and control permissions

Under **Project → Users and roles**, administrators manage accounts. Administrators can edit projects and manage settings. An operator account opens the runtime and has limited configuration access for device connections. Control-level permissions let the project author restrict specific actions on a screen.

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

### TS600 TCP

Select **TS600 TCP** for TS600 device addresses. This profile uses Modbus TCP with a different address map. Match the PLC port and unit ID, typically `502` and `1`. For example, `D100` maps to holding register 100 and `M0` to coil 0. See the [TS600 address guide](docs/ts600-modbus-tcp.md) for the remaining device areas and word order.

### OPC UA nodes

Select **OPC UA**, enter the endpoint, and choose the identity and connection settings supported by the server. Test the connection to inspect namespaces. For an address with no explicit `ns=`, the editor uses the default namespace. Verify its index on the server before importing variables.

Browse nodes online or import a CODESYS symbol configuration XML file offline. The address is the complete NodeId, for example `ns=4;s=|var|CODESYS Control Win V3.Application.PLC_PRG.bRun`. The server provides type information. Use the endpoint diagnostics if the server rejects anonymous access or the configured identity.

### Polling and reconnects

- The backend indicator shows the polling state. By default, the server polls while a runtime client is active. Use `--poll-always` for diagnostics and history collection when no runtime page is open.
- The acquisition set includes the visible page, its shared background, active trend channels across pages, and alarm conditions. Adjacent Modbus reads are grouped. OPC UA can request multiple nodes at once.
- When a link drops, device writes stop. After a connection or device change, the runtime waits for a fresh read before accepting device writes. Internal variables remain local. A disconnected device stays in the selected device mode until you explicitly return to memory simulation.
- The server handles polling independently of browser timers. A frozen browser tab can pause front-end scripts. Keep time-critical machine logic in the controller.

## Deploy a project

1. Change the initial administrator password. Sign in and configure the device connection. Confirming the PLC dialog saves connection settings in `plc.json`. The backend tries to reconnect at startup.
2. Use **Save to server** to write `hmi_project.LE`. This is the file the operator screen loads. Keep a separate project export for backup. If the new file is absent, the server can still read an older `hmi_project.json`. Saving writes the new file and preserves the original.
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

### Windows desktop client

Run [install_desktop.bat](install_desktop.bat) once to install pywebview and check Microsoft Edge WebView2. Then open [start_hmi_window.bat](start_hmi_window.bat). The desktop client starts its own backend on loopback and selects a free port if 8866 is busy. Closing the native window stops that backend.

Use `--fullscreen` for a touch panel, `--edit` to start in the editor, or `--port`, `--width`, `--height`, and `--data-dir` to customize the launch. If the launcher falls back to a browser, closing the tab leaves the server running.

Run only one backend per data directory. The desktop launcher and standalone server otherwise share the same files.

### Data and logs

A source checkout uses `server/data/` for data and `logs/` for logs. Override these paths with `HMI_DATA_DIR` and `HMI_LOG_DIR`. The Windows installer normally uses `%ProgramData%\HMI-Designer\data` for data. It prefers the installation directory's `logs` folder and falls back to a writable log directory if necessary.

| File | Contents |
| --- | --- |
| `hmi_project.LE` | Project deployed to the runtime |
| `plc.json` | Saved device connection |
| `vars.json` / `retain_vars.json` | Variable data and retained internal values |
| `alarm_history.json` | Alarm history, stored separately from the project |
| `auth.json` / `sessions.json` | Administrator password hash and persisted session information |
| `users.json` | Named user accounts and roles |
| `recipes.json` | Saved parameter sets |
| `operations.jsonl` | Recent manual operations |
| `history.json` and `history/` | Sampling configuration and daily records |
| `settings.json` | Machine-specific log settings |

Protect backups of this directory because they can contain device credentials and site configuration.

### Updates and recovery

The editor compares [version.json](version.json) with the configured update manifest. **Use the V2 update channel** (target path `release/version-v2.json`). V1 has a separate manifest and an incompatible communication protocol.

Plan for a service restart when applying an update. The updater backs up replaced files under `_code_backup` in the data directory and skips site data. The restart helper opens a WebSocket and checks the version in the `hello` frame. If the expected version fails to respond within 45 seconds, the helper rolls back.

For a failed update, check `_update/status.json` in the data directory and the daily `update-YYYY-MM-DD.log`. For manual recovery use `python server/_restart.py --rollback` from a source checkout or `WebHMIDesigner.exe --hmi-update-helper --rollback` for an installed copy. Restart the normal launcher afterward if needed.

The installer contains the launcher and runtime. Routine updates replace the application files in `app\`. If a release requires a newer launcher, use the matching installer. The [packaging guide](docs/build-release.md) covers installer builds, application archives, and release checks.

## Development

| Component | Location |
| --- | --- |
| Browser entry point and styles | [index.html](index.html), [css](css) |
| Editor and runtime | [js/editor](js/editor), [js/runtime](js/runtime) |
| Browser API client | [js/api/backend.js](js/api/backend.js) |
| Widget registry and built-in controls | [registry.js](js/widgets/registry.js), [definitions](js/widgets/defs) |
| Server entry point and request handling | [server.py](server/server.py), [handler.py](server/core/handler.py), [api.py](server/core/api.py) |
| Protocol registry and adapters | [server/comm](server/comm), [address model](server/addr_model.py), [communication guide](docs/comm-arch.md) |
| Browser and backend tests | [test](test), [suite map](tools/suite-map.json) |

### WebSocket protocol

HTTP serves the pages and static assets and upgrades `/api/ws` to a WebSocket. The V2 frontend uses this single connection for application data. A reverse proxy must forward WebSocket upgrades. V1 HTTP API clients and SSE consumers need to migrate to the V2 protocol.

1. On connection, the server sends a `hello` frame with the build, version, capabilities, session state, and device status.
2. The client sends requests with an `id`. For an RPC request, the `path` and `method` fields belong inside a `call` frame. For example, this read-only request lists the supported protocols.

```json
{"t":"call","id":1,"method":"GET","path":"/api/comm/protocols","body":{}}
```

3. Match the `ack` frame by ID. Its `ok`, `status`, and `data` fields describe the result. The connection also carries variable changes, alarms, and status updates independently of requests.

For integration details, see the [JavaScript client](js/api/wschannel.js), [WebSocket bridge](server/core/wsbridge.py), and [server dispatcher](server/core/api.py).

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

The suites cover browser startup, project persistence, the control list, search, runtime language switching, and the AI assistant. The [Chinese manual](README.zh-CN.md) includes performance measurements and notes for individual tests.

## Keyboard and mouse shortcuts

| In the editor | Action |
| --- | --- |
| F5 / Esc | Start preview / close an overlay or leave preview |
| Ctrl+S | Save the project to the selected local file or browser storage |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy, cut, or paste controls across pages |
| Ctrl+D / Ctrl+Shift+D | Duplicate / configure multiple copies |
| Ctrl+G / Alt+click | Group the selection / select one member of a group |
| Ctrl+F / Ctrl+A | Find variables or control text / select all controls on the page |
| Delete | Delete selected unlocked controls |
| Arrow keys / Shift+Arrow | Move by 1 or 10 pixels |
| Hold Ctrl while dragging | Temporarily disable grid snapping |
| Ctrl+mouse wheel | Zoom around the pointer |
| Ctrl+= / Ctrl+- / Ctrl+0 / Ctrl+9 | Zoom in, zoom out, reset to 100%, or fit the window |
| Double-click a page name | Rename the page |

| At runtime | Action |
| --- | --- |
| Ctrl+Shift+E or F8 | Open the editor, signing in if required |
| Ctrl+Shift+M | Open the recipe manager |
| Ctrl+Shift+Y or two-finger tap | Choose the project language |
| Ctrl+Shift+L | Open device connection settings |
| Ctrl+Shift+V | Toggle the variable monitor |
| Ctrl+Shift+J | Toggle the script log |
| Ctrl+Shift+F | Cycle through actual size, fit, and stretch to fill |

Further reading in Chinese includes the [complete manual](README.zh-CN.md), [widget pack reference](docs/widget-pack.md), [release procedure](docs/build-release.md), and [Gitea operations guide](docs/gitea-ops.md).
