# Antigravity Tavern Plugin

[简体中文](./README.md) | **English** · [AI Install SOP](./AGENT_INSTALL.md)

> **For AI Agents**: When a user asks you to install this repository, read and follow [`AGENT_INSTALL.md`](./AGENT_INSTALL.md) directly (detect the environment, ask which install mode the user wants, run the matching installer, verify health checks, and obey all safety boundaries).

[![Release](https://img.shields.io/github/v/release/Stalker457/antigravity-tavern-plugin?color=2563eb)](https://github.com/Stalker457/antigravity-tavern-plugin/releases)
[![CI](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache--2.0-10b981.svg)](./LICENSE)
[![Mentioned in Awesome Antigravity Plugins](https://img.shields.io/badge/Awesome-Antigravity%20Plugins-6366f1?logo=google&logoColor=white)](https://github.com/biTQ-m/awesome-antigravity-plugins)
[![Bilibili Overview](https://img.shields.io/badge/Bilibili-Overview%20Video-fb7299?logo=bilibili&logoColor=white)](https://www.bilibili.com/video/BV1d4CvzXEmE/)

A zero-dependency, compliant bridge plugin that connects **Google Antigravity** to **unmodified official SillyTavern** via the official **ACP protocol** (`agy acp --stdio`).

> [!NOTE]
> - **UI Language**: The plugin control panel and UI extension are currently in Chinese (`UI currently in Chinese`). All core bridge features and cross-platform installers work normally regardless of your locale.
> - **Known Compatibility Note**: The underlying ACP protocol does not accept third-party synthetic tool-call results. Presets or extensions that rewrite user input or World Info into API-only tool-call result blocks (such as certain community presets like 小猫之神 / 双马尾) are incompatible; use standard text-assembled presets instead.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/images/console-usage.png" alt="Dark-blue Console v0.0.3: Token Usage, Cache Hit Rate & Quota" />
      <br /><sub>Control Panel (v0.0.3) · Token Usage, 81%+ Prefix Cache Hit & Official Quotas</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/images/console-prompt-tools.png" alt="Dark-blue Console v0.0.3: Prompt Orchestration & Read-Only Tool Prompts" />
      <br /><sub>Prompt Orchestration & Read-Only Tool Prompts (SKILL.md / Native Skill)</sub>
    </td>
  </tr>
</table>

## Key Highlights

- **Official ACP Protocol (`agy acp --stdio`)**: Spawns the unmodified official `agy` harness directly — zero binary patching, zero reverse-proxy server, zero long-lived OAuth token extraction.
- **Unmodified Official SillyTavern**: Implemented purely as a SillyTavern Server Plugin (`agy-tavern-bridge`) and UI Extension (`agy-tavern-bridge-ui`) with zero third-party runtime dependencies; natively compatible with presets, character cards, World Info, and extensions, with streaming thinking, ~3 ms interrupt, and 90%+ prefix cache hit rates.
- **Prompt Orchestration & Control Panel**: Includes 3-layer prompt orchestration (`AGENTS.md` / `systemPrompt` / Tail Reminder, global or per chat) and a read-only Tool Prompt library (`.md` / `SKILL.md` / Native Skill), plus Token Usage, Call Details, Quotas, and Diagnostic Logs.
- **Remote Nodes & WebUI Updates**: Supports self-hosted Remote ACP Nodes (`agy-tavern-node`) with strictly manual switching, plugin-only installs without local `agy`, and manual one-click WebUI updates for plugins, remote nodes, and official `agy` CLI.
- **Strict Security & Interaction Gate**: `/v1/*` is loopback-locked (`127.0.0.1` / `::1`) with a fail-closed `bridgeSecret`; write/edit/shell/external tools are physically disabled across two layers (only allowing workspace-scoped `read_file` when Tool Prompts are enabled); silent background extension API calls are automatically blocked (`HumanIntentGate`).
- **Cross-Platform Deployment**: Supports one-command installers for Windows, Linux / WSL2, and Docker / NAS, plus prebuilt plugin bundles for clean SillyTavern installs (see [Feature Guide](#feature-guide-collapsed-by-version) below for per-version details).

---

## Quick Start

### Option 1: Send One Line to an AI Coding Assistant (Recommended)

Send this single line to Antigravity or any AI coding assistant — all install steps, mode questions (fresh SillyTavern / existing SillyTavern / plugin-only without local `agy` / remote node only), health checks, and safety boundaries are documented in [`AGENT_INSTALL.md`](./AGENT_INSTALL.md):

```text
Please install this SillyTavern plugin for me: https://github.com/Stalker457/antigravity-tavern-plugin
```

### Option 2: Manual Installation (Expand Your Environment)

> Expand the section that matches your setup below. None of the installers require a manual `git clone`.

<details>
<summary><strong>Windows One-Command Installer</strong></summary>

```powershell
irm https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1 | iex
```

Automatically checks and installs missing Node.js / Git / `agy` CLI, then opens the `1–6` menu (standalone SillyTavern, attach to existing SillyTavern with auto-discovery and `B` native folder picker, register as an Antigravity built-in plugin embedded inside the Desktop app, Remote ACP Node deployment, update, uninstall). Pass `-SkipAgy` (or choose the plugin-only option in menu `1`/`2`) to install only the SillyTavern bridge & UI console without local `agy` (sticky across `-Update`; pass `-WithAgy` to restore).

</details>

<details>
<summary><strong>Linux / WSL2 One-Command Installer</strong></summary>

```bash
s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s"; rm -f "$s"
```

Supports standalone `systemd` background service (recommended), attaching to an existing SillyTavern instance, toggling service state, Remote ACP Node deployment, updating, and uninstalling. Pass `--skip-agy` (or choose the plugin-only option in menu `1`/`2`) for remote-only client mode without local `agy` (sticky across `--update`; pass `--with-agy` to restore).

</details>

<details>
<summary><strong>Docker / NAS One-Command Installer</strong></summary>

```bash
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s"; rm -f "$s"
```

Detects running SillyTavern containers and overlays the bridge cleanly under `<sillytavern-dir>/agy-bridge/` without changing `docker-compose.yml` or `config/config.yaml`. The script can also start a fresh official SillyTavern container (`enable --init-st`) or deploy a standalone `agy-tavern-node` container (`node-enable`).

- **Full mode**: Mounts `server-plugin` and `ui-extension` with write access for one-click WebUI updates without `docker.sock`.
- **Remote-only plugin mode (`enable --remote-only` or `--skip-agy`)**: Skips `agy` and keeps the original ST image with read-only (`:ro`) plugin mounts; update on the host via `bash agy-bridge/docker-setup.sh update` (add `--bundle-file` or `--bundle-dir` for offline updates).

</details>

<details>
<summary><strong>Manual Plugin Bundle (Cross-Platform, Server + UI Only)</strong></summary>

> This plugin consists of both a **Server Plugin** (`plugins/agy-tavern-bridge/`) and a **UI Extension** (`public/scripts/extensions/third-party/agy-tavern-bridge-ui/`, under 3 MB combined, zero third-party dependencies). SillyTavern's built-in "Install Extension via Git URL" only installs frontend UI files and cannot install the server plugin.

1. Download the prebuilt bundle from [GitHub Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases/latest):
   - Windows: `agy-tavern-st-plugin-bundle-v0.0.6.zip`
   - Linux / macOS / Termux: `agy-tavern-st-plugin-bundle-v0.0.6.tar.gz` (with `SHA256SUMS.txt`)
2. **Extract and merge into your SillyTavern root directory** (no overwrite prompt on first install is normal; overwrite existing files when upgrading) so both `plugins/agy-tavern-bridge/` and `public/scripts/extensions/third-party/agy-tavern-bridge-ui/` land in place.
3. **Enable server plugins & restart SillyTavern**:
   - **Windows**: Double-click `enable-agy-plugin.bat` in the SillyTavern root directory to enable `enableServerPlugins: true` and optionally restart that instance.
   - **Other platforms**: Set `enableServerPlugins: true` in `config.yaml` (or `SILLYTAVERN_ENABLESERVERPLUGINS=true` in Docker) and restart SillyTavern.
4. **Future updates**: Bare-metal installs can update directly with one click from **Control Center → Advanced Settings → Running Nodes**, then restart SillyTavern.

</details>

---

## First-Time Setup (1 Step)

- **Full install (local / container `agy`)**: Open the SillyTavern URL → **Control Center** (`控制中心`) → click **Web Login** (`网页登录`) and sign in once with your **own Google account**. Once authorized, the API indicator turns green automatically.
- **Plugin-only install (no local `agy`, remote node)**: Restart SillyTavern → open **Control Center → Account Login → Advanced Settings → Running Nodes → Add Remote Node**, paste the `agy-node://v1/...` pairing URI, and save & enable.

> [!TIP]
> The `agy` CLI login state is separate from Antigravity Desktop and is persisted inside an isolated `--app-data-dir antigravity-tavern-acp` directory.

## Updating an Existing Installation

Updates preserve all character cards, chat history, port settings, and login sessions:

- **WebUI One-Click Update (v0.0.4+, Recommended)**: Open **Control Center → Advanced Settings → Running Nodes (`运行节点`) → Check Versions** to update the local plugin (including NAS Docker hot updates in full mode without `docker.sock`), remote nodes, or official `agy` CLI (atomic backup + `--version` self-check + automatic rollback), or trigger managed service/node restarts. All checks and updates are strictly manual — zero background polling or silent auto-updates.
- **Windows (CLI / First-time upgrade from ≤ v0.0.3)**: Re-run the PowerShell installer and choose `5` (or run `powershell -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1" -Update`).
- **Linux / WSL2 (CLI)**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh | bash -s -- --update
  ```
- **Docker / NAS (CLI / Base migration from ≤ v0.0.3)**:
  ```bash
  s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" update; rm -f "$s"
  ```

---

## Best Practices (Save Quota · Keep Cache · Stay Sharp)

> **How this differs from traditional API SillyTavern**: Traditional API setups re-send the entire chat history on every turn. This plugin uses **ACP stateful incremental sessions** (full sync on Turn 1, incremental diffs thereafter). Pairing the right model, reasoning effort, and session-rotation cadence keeps implicit prefix caching around **85%–95%**, saves significant quota, and prevents late-session attention drift or upstream compaction.

### 1. Model Choice, Reasoning Effort & Quota Multipliers

- **Recommended models**:
  - **`neon` (Primary daily driver)**: Well-balanced prose and long prefix-cache retention (observed staying warm for **30+ minutes**, even ~40 minutes idle) — best overall value and feel for long stories.
  - **`carbon` (High-tier option)**: Higher capability ceiling for users with ample quota (cache retention is also expected to be long; not yet long-gap benchmarked).
  - **`hydrogen` / `helium` (Lightweight option)**: Lowest quota burn per turn, but noticeably shorter prefix-cache TTL (observed expiring after **~7–8 minutes** idle) — better for rapid back-and-forth sessions.
- **Reasoning effort**:
  - **Recommended daily default: `medium`**: Holds up far better against large SillyTavern presets, lorebooks, and long contexts.
  - **`low` is NOT recommended as a default**: When fed large SillyTavern presets, `low` often starts losing attention or dropping rules after **2–3 turns**. Only use `low` with very lightweight presets when maximum token speed is the priority.
  - **`high` (On-demand)**: Reserve for complex reasoning or pivotal story turns; switching tiers mid-session breaks that turn's prefix cache.
- **Subscription quota & relative multipliers (reference)**:
  - Example **Pro** plan limits: ~**$120 / week**, ~**$30 / 5-hour window**.
  - Approximate relative burn rate: **`hydrogen` / `helium` = 1x**, **`neon` = 2x**, **`carbon` = 8x**.

### 2. Keeping Prefix Cache Alive (What Breaks Cache)

High prefix-cache hit rates dramatically cut input quota burn and time-to-first-token (TTFT). Cache resets to `0%` for one turn (then rebounds automatically from the next turn, with zero story loss) when:

1. **Idle gap exceeds model cache TTL**: `neon` typically stays warm **30+ minutes**, while `hydrogen` / `helium` can expire in **~7–8 minutes**.
2. **Switching models or reasoning tiers mid-session**: Different models or thinking tiers do not share cached prefixes.
3. **Mutating dynamic text near the top of the prompt**: Extensions or lorebook entries that rewrite timestamps, random seeds, or status blocks near the top of the system prompt invalidate everything after them — place frequently changing injections near the end (low depth).
4. **Major edits to older turns, repeated swipes, or full preset swaps**: Rewriting earlier history invalidates the prefix (and triggers a fresh session when **Auto Clean on Major Edits** is enabled).
5. **Manual/auto session refresh, node switch, read-only tool toggle, or backend restart**: Turn 1 of any new ACP session is always `0%` cached and warms back up from Turn 2 onward (keeping `read_file` disabled when unused also saves ~`2.2K` tokens of built-in tool instructions).
6. **Enabling "Stateless per Turn (Experimental)"**: Recreates the session every turn (`0%` cache); leave off outside debugging.

### 3. When to Rotate Sessions (Enable "Periodic Auto Refresh")

Over long stateful sessions, cumulative diff patches, dynamic lorebook churn, and old history noise gradually dilute attention. Even though Gemini advertises a **1M** context window, Antigravity performs **upstream auto-compaction** once context crosses roughly **512K** — which can unpredictably summarize away character details and wipe your prefix cache.

Based on real-world long roleplay measurements (~4,000 Chinese chars / turn with standard presets, averaging **10K–20K tokens/turn**, mean ~**14.5K/turn**), **20–30 turns** brings context near 400K:

- **300K**: Good point to start considering a refresh;
- **400K (Sweet spot)**: Best time to rotate sessions for attention + cache efficiency;
- **500K (Hard ceiling)**: **Must refresh** before risking upstream auto-compaction at ~512K.

**Recommended setting** (**Control Center → Session Freshness Policy → Periodic Auto Refresh (`定期自动换新`)**):
- **By turns**: **20–30 turns** (default: `25`);
- **By context**: **300K–400K tokens** (default: `350K`; avoid setting above `450K`);
- Also enable **Auto Clean on Major Edits (`大改自动洗白`)** so major rewrites/preset swaps reset cleanly without disturbing normal incremental turns.

### 4. How Is Memory Handled After a Fresh Session?

**Starting a fresh session never causes amnesia**: it closes the bloated underlying ACP session, and on your next message the plugin automatically performs a full lossless resync of whatever SillyTavern sends (presets, character card, active lorebooks, and chat history — auto-chunked safely if over 188 KB).

However, a fresh session only clears *session-level accumulation noise* — it cannot shrink the raw chat history that SillyTavern itself sends on Turn 1. If raw history alone exceeds your threshold, the plugin pauses context-based auto-refresh (anti-loop guard) and prompts you to trim context. Recommended long-story memory strategy:

1. **Top recommendation: Pair with a SillyTavern database / memory summary extension** (e.g., table memory, vector/external database plugins) so long-term lore lives in the database while the chat window only sends recent turns — keeping every refreshed session lean.
2. **Alternatives without a database plugin**:
   - Set a sensible **Max Context** limit in SillyTavern (e.g., 250K–300K) so older turns slide out automatically; or
   - Periodically summarize completed arcs (built-in Summarize or manual notes into Author's Note / Lorebook), `/hide` the summarized older turns, and click **Fresh Session**.

### 5. When to Manually Click "✨ Fresh Session"

- After wrapping up a story arc, jumping to a new chapter/scene, or summarizing & hiding older turns;
- When status-bar context approaches **400K**, or the model begins repeating itself, forgetting lore, or ignoring formatting rules;
- Right after changing **Control Center system prompts, prompt layers, or read-only tool toggles** so changes take effect immediately;
- After heavily editing/deleting older turns or swapping presets (when **Auto Clean on Major Edits** is off);
- Whenever the status bar shows a freshness hint, or after a long idle break when cache has already expired and context is large.

### 6. Accessing SillyTavern from a Phone or Another Device (Loopback-Only by Default)

For security, standalone installs bind strictly to **localhost (`127.0.0.1`)** by default, so only the host machine can open SillyTavern initially:

| Install Type | Default Access | How to Allow Phones / Other Devices |
| :--- | :--- | :--- |
| **Windows Standalone** (menu `1`) | Localhost `127.0.0.1` only | Open SillyTavern in your **host browser** → **Control Center → Advanced Settings → Engine & Service → Service Management → LAN Access**, set a password (recommended) via the wizard, and confirm restart. LAN URLs for phones are displayed automatically (`/v1` remains strictly loopback-only). |
| **Linux / WSL2 / VPS Standalone** (menu `1`) | Localhost `127.0.0.1` only | **Local Desktop / WSL2**: Same WebUI toggle in the host browser;<br>**Headless Linux Server / VPS**: The WebUI toggle requires strict loopback access for safety — pass `--host 0.0.0.0` (with password/whitelist enabled) when configuring via CLI, or access over **SSH tunnel / Tailscale / reverse proxy**. |
| **Docker / NAS** | Port published, but ST 1.19+ defaults to `whitelistMode: true` (may return `403`) | Not managed by the WebUI toggle; enable `basicAuthMode: true`, add trusted IPs to `whitelist` in `config/config.yaml`, or follow the installer prompt. |
| **Existing SillyTavern / Manual Bundle** | **Preserves your existing network settings** | Keeps whatever remote/local access your SillyTavern already had; to expose a localhost-only instance, edit `listen: true` and `basicAuthMode` / `whitelist` in its own `config.yaml`. |

> **Prefer not to configure it manually?** Just tell Antigravity: **"Enable phone / LAN access for my SillyTavern and set an access password"** — it can configure it for your install type automatically (on public servers, always keep password protection enabled or use Tailscale / an SSH tunnel; never expose SillyTavern unauthenticated to the public internet).

---

## Feature Guide (Collapsed by Version)

<details>
<summary><strong>v0.0.6: Official Web Login & Logout, Remote Auth/Model Self-Heal, Windows Quota Fixes, Narrative Agent Isolation & Chunking Tuning</strong></summary>

### Official Web Login, Logout & Cross-Node Guards
- **Official Login & Logout Flow**: Uses official `agy login --no-browser` (with automatic fallback for older CLIs) and adds an explicit **Logout** (`退出登录`) button in Control Center with 5-second in-place second-click confirmation, invoking `agy logout` on local or remote nodes and clearing model, quota, context, and in-memory prompt-trace caches on confirmation.
- **Cross-Node & Active-Turn Safety**: `start`, `submit`, `cancel`, and `logout` all validate `expectedNodeId` so switching nodes in another tab can never misroute an authorization code; active local or remote turns (including gaps between multi-chunk sends) reject auth writes with HTTP 409, and transport teardown defers until the active turn finishes.
- **Console & Status-Bar Concurrency Guards**: Auth actions, manual refreshes, and usage dashboard metadata sync share monotonic generation/token guards (preserving the login wizard on 409 `auth_busy`), and status-bar quota refreshes plus first-paint sync drop stale cross-node or post-logout responses.

### Remote Auth Sync, Model Dropdown Self-Heal & Drawer Toggle
- **Fixed Remote "Signed-Out Loop"**: Reconciles remote auth against `agy login --status` (30s cache, single-flight dedup, 30s post-login grace window), stops treating onboarding banners as signed out, and adds per-node `authEpoch` so late health or quota probes cannot resurrect a logged-out account.
- **Fixed Greyed-Out Remote Model Picker & Quota Mismatch**: Stops caching empty remote model lists for 5 minutes, distinguishes unconfirmed (`unknown`) cold-start SSE states from authoritative sign-out so newly loaded models are not wiped, enables remote lazy probing with late SSE recovery and post-auth backfill, fixes remote `STATUS_UPDATE` overwriting remote quotas with local ledger data, and clears stale remote model/quota caches on reconnect while reporting real auth state.
- **Extension Drawer Status-Bar Toggle**: Adds a bidirectional **Expand / Collapse Status Bar** button inside SillyTavern's `Antigravity Tavern Bridge` extension drawer so users can always restore the status bar even when third-party themes hide the collapsed capsule.

### Windows CLI Resolution, Official Quota Protocol & Batch Hardening
- **Fixed Windows Quota Failures**: Resolves native `agy.exe` and `%LOCALAPPDATA%\agy\bin\agy.exe` before `PATH`-verified `.cmd`/`.bat` shims so missing `PATH` entries no longer short-circuit on `agy.cmd`; shares a hardened `cmd.exe /d /v:off /s /c` wrapper that removes Node 24 `DEP0190` warnings and blocks delayed expansion, embedded quotes, and control characters (login paths remain strictly `shell: false` with zero `.cmd`/`.bat`).
- **Quota Parsing & Diagnostics**: Hardens `/usage` TSV parsing (UTF-8 BOM, ANSI escapes, 3-column rows), preserves `--app-data-dir` isolation with dedicated unsupported-flag classification, aligns remote (35s) and frontend (45s) timeouts, keeps same-epoch cached quotas on refresh failure without reporting false success, and maps common internal error codes to clear messages.

### Narrative Agent Isolation, Prompt Inspector & Chunk Limit Tuning
- **Dedicated Narrative Agent & Session Concurrency**: Maintains `.agents/agents/agy-tavern-narrative.md` per workspace (toggling `read_file` vs `tools: []` dynamically, with automatic fallback when an older `agy` CLI rejects `--agent`), serializes concurrent first-time session creation per `chatKey`, enforces `expectedSessionId` on local multi-chunk sends, and displays a clear prompt-change notice with a one-click session refresh button in Control Center.
- **Per-Node Prompt Inspector, Built-In Base Row & Usage Details Polish**: Isolates in-memory prompt traces strictly by `nodeId` so switching back to local never displays remote turn bodies, removes recency guessing on short-ID prefix collisions, introduces a Gemini-calibrated local token estimator, and adds a read-only "AGY Built-In" (`AGY 内置`) row at the top of first-turn full sends showing dynamically estimated underlying system-prompt overhead; Usage Details now numbers steps per session starting at `#1` and appends compact `MM-DD HH:MM` timestamps for standard SillyTavern multi-chat saves so same-character chats remain distinguishable.
- **Chunk Limit & Consistent KiB Units**: Raises `ACP_USER_INPUT_SAFE_CHUNK_BYTES` from `180,000 B` to `188,000 B` (based on `agy 1.6.1` measurements: 192,000 B hard cap, ~416 B wrapper overhead, zero CRLF expansion), unifies chunk notice messages, SSE `totalKb`, and diagnostics on `1 KB = 1024 B` (reporting safe limit vs ~187 KB hard cap), eliminates spread-push stack overflow on dense inputs, and fails closed if chunk planning errors on oversized text.

</details>

<details>
<summary><strong>v0.0.5: Clean SillyTavern Remote-Only Setup, Release-Bundle WebUI Self-Update & Installer UX Polish</strong></summary>

### Clean SillyTavern Client Setup (Zero Local `agy`)
- **Sticky Remote-Only Mode Across Installers**: Windows (`-SkipAgy`), Linux (`--skip-agy`), and Docker (`enable --remote-only`) can install only the SillyTavern bridge & console without local `agy`. The preference is persisted across subsequent updates (restore local `agy` anytime with `-WithAgy` / `--with-agy` / `--full`).
- **Prebuilt Release Bundles**: Extract `agy-tavern-st-plugin-bundle-v0.0.5.zip` (or `.tar.gz` + `SHA256SUMS.txt`) directly into your SillyTavern root directory. The Windows ZIP includes an interactive `enable-agy-plugin.bat` helper that enables `enableServerPlugins: true` and optionally restarts that SillyTavern instance.
- **Non-Destructive Zero-Node Bootstrap**: Auto-generates and persists `bridgeSecret` on first boot without hijacking your existing SillyTavern Custom API until a remote node is explicitly activated, and shows a clear dismissible onboarding banner if the server plugin returns HTTP 404.

### Bare-Metal Release-Bundle WebUI Self-Update & Console Polish
- **Zero-Dependency WebUI Self-Update (`release-bundle`)**: Bare-metal installs from Release ZIPs or standard external copies can check and update directly from **Control Center → Advanced Settings → Running Nodes** without local `agy`, Git, npm, or `tar` — downloading the official GitHub Release `.tar.gz`, verifying `SHA256SUMS.txt`, and atomically replacing the 5 core plugin files before prompting a restart.
- **Export Pairing URI in Edit Dialog**: Edit any existing remote node and use the compact **Export Pairing URI** button (5-second in-place two-click confirmation, zero flicker/dropped clicks, clipboard-first with zero plaintext persisted in DOM, plus a temporary readonly fallback with a Hide button when clipboard access is blocked).
- **UI & Stability Fixes**: Compact "Local Not Installed" card when local `agy` is absent, fixed sticky zero-node banners after activating a remote node, and revision-guarded the Edit Node modal so background state refreshes never tear down dialog DOM or swallow clicks.

### High-Recall Installer Discovery & UX Polish
- **Multi-Signal SillyTavern Discovery**: Removes the rigid `silly|tavern` folder-name filter and validates structural fingerprints across the current & script directories (self, up to 4 ancestors, arbitrary-named 1st-level children), previously attached roots, all local fixed drives and common install containers, read-only Windows desktop `.lnk` shortcuts, and Linux `/proc/<pid>/cwd` running Node processes.
- **Native Windows Folder Picker (`B`)**: Press `B` in the interactive Windows installer to open the native Folder Browser Dialog — no more manually copying paths in elevated terminals where drag-and-drop is blocked by UIPI.
- **Streamlined Flows**: Upfront `enableServerPlugins: true` consent, `--quiet` export to avoid duplicate completion banners, targeted running-instance restart prompts with port-release polling, and clearer Docker `remote-only` uninstall & menu-3 wording.

</details>

<details>
<summary><strong>v0.0.4: Remote ACP Nodes, Full-Platform WebUI One-Click Updates & 2-Group Advanced Settings</strong></summary>

### Control Center & 2-Group Advanced Settings

- **Slimmed Control Center**: The main view focuses on 4 high-frequency cards (Runtime & Session Status, Account Login, Session Freshness Policy, Usage Guide).
- **Advanced Settings (2 Groups)**:
  - **Running Nodes (`运行节点`, default)**: Unified hub to add, test, switch, check versions, update the local plugin or remote nodes, upgrade `agy` CLI, and restart the Tavern service (Launcher / NAS Docker / Linux `systemd`) or remote nodes.
  - **Engine & Service (`引擎与服务`)**: Ordered top-to-bottom as **Service Management** (LAN access toggle for Launcher-managed installs) → **Incremental Engine Compatibility** (assistant prefill compatibility) → **Engine Mode**.

### Full-Platform WebUI One-Click Updates

- **Strictly Manual**: Zero background polling or silent auto-updates. Clicking **Update Plugin / Update Node** executes immediately (with same-commit short-circuiting); **Upgrade `agy`**, **Restart Node**, and **Restart Service** require a **5-second second-click confirmation** and block during active generation (HTTP 409).
- **Local Plugin**: Linux / Windows Git installs build in an isolated worktree with lockfile-aware `npm ci` and automatic rollback on failure; **NAS Docker full mode (Plan B)** builds inside the container and atomically publishes to writable bind-mounted plugin volumes with **zero `/var/run/docker.sock`**. In `remote-only` mode, the plugin directories are read-only (`:ro`). Run `bash agy-bridge/docker-setup.sh update` on the host.
- **Remote Nodes**: Linux `systemd`, silent windowless Windows `node.exe` respawn, and Docker `/data/runtime-dist/` Plan B hot updates.
- **In-Place Safe `agy` CLI Upgrade**: Downloads from the fixed `antigravity.google` official installer, backs up the existing binary, verifies `--version`, auto-rolls back on any failure, and hot-reloads idle ACP child processes without restarting SillyTavern.
- **Security Guards**: Public plaintext `http://` nodes are hard-blocked from remote updates, `agy` upgrades, restarts, and web login (HTTP 403). No custom repo URL, branch, script URL, or shell arguments are accepted from the WebUI.

### Remote ACP Node (Multi-Node Deployment)

Advanced users can decouple the SillyTavern host (frontend, chat saves, prompt orchestration) from one or more self-hosted remote `agy` runtimes (`agy-tavern-node`) on Linux, Windows, or Docker:

- **Strictly Manual Switching**: Every node switch is explicitly triggered by the user — zero account pooling, zero 429 auto-failover, and zero load balancing.
- **Private Internal Protocol Only**: `agy-tavern-node` exposes only `/node/v1/*` with constant-time 256-bit Bearer authentication and per-IP rate limiting — never `/v1/chat/completions` or any public OpenAI proxy.
- **One-Click Deployment & Pairing**: Choose option `4` in any platform installer to deploy a remote node with adaptive networking (Mesh VPN / LAN / built-in ECDSA P-256 self-signed HTTPS / reverse proxy) and paste the generated `agy-node://v1/...` pairing URI in **Advanced Settings → Running Nodes → Add Remote Node**.
- **Per-Node Usage Filtering**: Filter token usage statistics by active node, individual node, or all nodes combined.

#### Connecting an Existing Clean SillyTavern (Zero Local `agy`)

Because SillyTavern's built-in "Install Extension via Git URL" can only install frontend UI extensions and cannot install server plugins (`agy-tavern-bridge`), an existing clean SillyTavern instance needs both the server bridge plugin and UI console installed together (under 3 MB combined, zero third-party dependencies). Two fast paths are supported:

1. **Option 1 (Recommended): One-Command Installers in Remote-Only Client Mode (Auto-Config, Zero Manual Edits & Sticky Updates)**
   - **Windows**: Choose menu `2` (or `1`) and pick the plugin-only option (skip local `agy`), or pass `-SkipAgy` directly (remembered across `-Update`; pass `-WithAgy` to restore local `agy`).
   - **Linux**: Choose menu `2` (or `1`) and skip local `agy`, or pass `--skip-agy` directly (remembered across `--update`; pass `--with-agy` to restore local `agy`).
   - **Docker / NAS**: Choose menu `1` and pick Remote-Only Plugin Mode, or run `enable --remote-only` (alias `--skip-agy`). This preserves the official ST image and custom Compose overrides without rebuilding the image or installing `agy`. Use a local plugin bundle (`--bundle-file` or `--bundle-dir`) to install offline without a proxy. The default online installer requires host access to GitHub Releases, through a proxy if needed. Use `--bundle-sha256` to verify a bundle file and `--full` to switch back to full mode.
2. **Option 2 (Offline / Manual / macOS / Termux): Prebuilt GitHub Release Plugin Bundle (Extract & Go)**
   - Download `agy-tavern-st-plugin-bundle-v0.0.6.zip` (or `agy-tavern-st-plugin-bundle-v0.0.6.tar.gz` + `SHA256SUMS.txt`) from GitHub Releases.
   - **Extract and merge into your SillyTavern root directory (no overwrite prompt on first install is normal; overwrite existing files when upgrading)** — `plugins/agy-tavern-bridge/` and `public/scripts/extensions/third-party/agy-tavern-bridge-ui/` are pre-arranged so both server and UI plugins land in place in a single extraction.
   - Enable server plugins: on Windows, double-click `enable-agy-plugin.bat` in the SillyTavern root directory to enable `enableServerPlugins: true` and optionally auto-restart that SillyTavern instance; on other platforms, ensure `enableServerPlugins: true` in `config.yaml` (or set `SILLYTAVERN_ENABLESERVERPLUGINS=true` in Docker) and restart SillyTavern. No local `agy`, no Git/Node build, and no disabling CSRF required (`bridgeSecret` is auto-generated and persisted on first boot). On bare-metal installs, subsequent updates can be checked and installed with one click from **Control Center → Advanced Settings → Running Nodes**, then take effect after restarting SillyTavern.

**Pairing**: Restart SillyTavern, open **Control Center → Advanced Settings → Running Nodes → Add Remote Node**, paste the `agy-node://v1/...` pairing URI, and save & enable to start chatting.

</details>

<details>
<summary><strong>v0.0.3: Read-Only Tool Prompt Library (.md / SKILL.md / Native Skill) & Read Policy</strong></summary>

- **Three Progressive Modes**: Standard `.md` (lowest overhead, per-chat isolated), `SKILL.md` (YAML Frontmatter for stronger adherence), and Native Skill (`.agents/skills/` inside the isolated plugin workspace, preserving the `24,000 B` `AGENTS.md` budget).
- **Read Policy Toggle**: Switch between **Mandatory Read** (default: read once per session, never re-read) and **On-Demand Read**.
- **Read-Only Import & Silent Macro Expansion**: Import directly from the active SillyTavern preset, upload preset JSON, or create custom entries without ever modifying original presets; SillyTavern macros (`{{char}}`, `{{user}}`, etc.) are expanded in memory and synced incrementally by hash before sending.

</details>

<details>
<summary><strong>v0.0.2: Dark-Blue Control Panel, Status Bar Capsule & 3-Layer Prompt Orchestration</strong></summary>

- **Status Bar Capsule**: Shows live ACP status, one-click model & reasoning-effort switcher, context % and implicit prefix cache hit rate %, official 5h/weekly quotas (`G5h` / `G周`), elapsed time since last turn, and one-click Fresh Session.
- **5-Tab Control Panel**: Token Usage, Call Details (with prompt & diff inspector), Control Center, Prompt Orchestration, and Diagnostic Logs (zero prompt/chat content logged), with automatic last-tab memory.
- **3-Layer Prompt Orchestration**: Manage `AGENTS.md` (top priority, 24 KB cap), `systemPrompt` (session-level), and Tail Reminder (per-turn / every N turns / manual without breaking prefix cache) in both Visual and Raw modes, globally or per individual chat.

</details>

---

## Deployment Modes

This plugin focuses on **Browser SillyTavern + ACP Mode** (no Antigravity Desktop required), organized into two primary architectures depending on whether `agy` and SillyTavern run on the same machine:

| Architecture | Best For | How It Works |
| :--- | :--- | :--- |
| **Local All-in-One** (SillyTavern + `agy` together) | Windows / Linux / WSL2 desktop, NAS Docker | SillyTavern and `agy` CLI run on the same host or container; open SillyTavern directly in any browser with optional headless background service. Supports fresh standalone installs or attaching to an existing SillyTavern. |
| **Split Remote-Node** (SillyTavern & `agy` separated) | SillyTavern on PC / NAS / Android Termux, `agy` on another host or VPS with stable network/proxy | SillyTavern installs **zero local `agy`** (only the <3 MB bridge & UI plugin) and pairs via a single `agy-node://v1/...` URI to an independent `agy-tavern-node` daemon. Login, quota refresh, chatting, and updates all happen inside the SillyTavern WebUI. |

> **Note**: Antigravity Desktop Aux Pane embedding remains supported (Windows installer option `3`) for users who prefer a sidebar view; legacy Desktop Safe Mode (`safe`) is frozen/WIP — stay on the default ACP mode.

---

## Compliance, Privacy & Security Boundaries

> Always refer to the latest official terms: [antigravity.google/terms/](https://antigravity.google/terms/) (Section 6 permits wrapping the unmodified Antigravity harness with a third-party UI via standard **ACP**).

- **Standard ACP Client Only**: Uses only official `agy acp --stdio` methods (`initialize`, `session/new`, `session/prompt`, `session/cancel`). No binary modification, no undocumented internal RPC in default ACP mode, and no account pooling.
- **Zero Telemetry & Zero Token Persistence**: No analytics or third-party reporting. All chats, configs, and usage stats stay strictly on your local machine; no long-lived OAuth tokens are read or stored by the plugin.
- **Hard Loopback & Tool Isolation**: `/v1/*` is bound to `127.0.0.1` / `::1` with mandatory non-empty `bridgeSecret` (fail-closed) so it can never be exposed as a public OpenAI-compatible proxy. All write/shell/network tools are physically blocked via `.agents/hooks.json` and client-side permission denial.
- **Manual Remote-Node Switching & Personal Compliant Use**: Supports strictly **manual switching** between user-self-hosted Remote ACP Nodes, with zero account pooling, zero automatic 429 failover, zero round-robin load balancing, and zero cross-node quota aggregation. Intended strictly for personal compliant use under official terms; the plugin ships with no jailbreak prompts or presets, and users are responsible for keeping their presets compliant.
- **Third-Party Domains (On-Demand Only)**: `accounts.google.com` (official `agy` CLI web login); `github.com`, `api.github.com`, `raw.githubusercontent.com` (install scripts, manual online updates, and Docker / non-Git version checks); `antigravity.google` plus HTTPS redirects to official Google download domains (`*.google.com`, `*.googleapis.com`, `*.gstatic.com`, for installing/upgrading the official `agy` CLI); `nodejs.org` and `deb.nodesource.com` (installing Node.js when missing); `ghcr.io` (`ghcr.io/sillytavern/sillytavern:latest`) and Docker Hub (`node:24-bookworm-slim`, for Docker / NAS deployment and base image builds); `api.ipify.org` and `ifconfig.me` (optional public IPv4 lookup during remote-node setup when no public IP is provided, without uploading any chat or config data).

For detailed configuration (`bridge-config.json`), prompt orchestration docs, and the full terms-of-service comparison table, see the [Chinese README](./README.md).

---

## Development

```bash
npm ci
npm run typecheck       # Strict TypeScript check
npm run build           # Typecheck + multi-entry esbuild bundle + node:* purity check
npm run package:st      # Package prebuilt ST plugin bundles (agy-tavern-st-plugin-bundle-v0.0.6.zip / .tar.gz + SHA256SUMS.txt) from dist/
agy plugin validate .   # Official Antigravity plugin manifest & hooks validation
```

## License

Licensed under the **[Apache License 2.0](./LICENSE)**.
