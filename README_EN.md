# Antigravity Tavern Plugin — Google Antigravity × SillyTavern / TauriTavern (TT) ACP Bridge

[简体中文](./README.md) | **English** · [AI Install SOP](./AGENT_INSTALL.md) · [ACP Quickstart (ZH)](./docs/ACP_QUICKSTART.md)

> **For AI Agents**: This repository is a tavern plugin (not an Agent Marketplace plugin). When a user asks you to install it, **do NOT `git clone` first or install directly into `~/.gemini/config/plugins/`**; download `https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/AGENT_INSTALL.md` to a temp file (printing its expanded absolute path), read the full file via `read_file`, and strictly follow it (detect the environment, ask which tavern & install mode the user wants via interactive selection when available, run the matching installer, verify health checks, and obey all safety boundaries).

[![Release](https://img.shields.io/github/v/release/Stalker457/antigravity-tavern-plugin?color=2563eb)](https://github.com/Stalker457/antigravity-tavern-plugin/releases)
[![CI](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache--2.0-10b981.svg)](./LICENSE)
[![Mentioned in Awesome Antigravity Plugins](https://img.shields.io/badge/Awesome-Antigravity%20Plugins-6366f1?logo=google&logoColor=white)](https://github.com/biTQ-m/awesome-antigravity-plugins)
[![Bilibili Overview](https://img.shields.io/badge/Bilibili-Overview%20Video-fb7299?logo=bilibili&logoColor=white)](https://www.bilibili.com/video/BV1d4CvzXEmE/)

A zero-dependency, compliant **SillyTavern & TauriTavern (TT) ACP bridge plugin** that connects **Google Antigravity** (`agy`) to **unmodified official SillyTavern and TauriTavern** via the official **ACP protocol** (`agy acp --stdio`) — no reverse proxy, no binary patching.

> [!NOTE]
> - **UI Language**: The plugin control panel and UI extension are currently in Chinese (`UI currently in Chinese`). All core bridge features and cross-platform installers work normally regardless of your locale.
> - **Known Compatibility Note**: The underlying ACP protocol does not accept third-party synthetic tool-call results. Presets or extensions that rewrite user input or World Info into API-only tool-call result blocks (such as certain community presets like 小猫之神 / 双马尾) are incompatible; use standard text-assembled presets instead.

> [!IMPORTANT]
> **Upgrading to `v0.0.8` — Quick Notes for Existing Users**
> - **Linux / Docker / WSL users (upgrade strongly recommended)**: Official `agy 1.6.4+` breaks older plugin versions with `503` errors when sending messages (even though quota checks still work). Upgrading fixes this permanently.
> - **Windows / macOS desktop isolation enabled by default**:
>   - **Why**: Stops Antigravity Desktop plugins, Skills, and MCP tools from leaking into tavern chats, saving roughly **3.6k tokens** on every new session.
>   - **What changes**: Existing active chats will **resync once on your first reply after upgrading** (`0%` cache for that single turn, normal high cache hit rate from the next turn; no chat history is lost). Global desktop plugins/rules no longer apply inside the tavern; no re-login is needed (to opt out, set `AGY_TAVERN_GEMINI_DIR=.gemini`).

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

- **Dual Tavern Native Support (SillyTavern + TauriTavern)**: Both SillyTavern and TauriTavern (TT) share the exact same 1:1 status bar, 5-tab console, 3-layer prompt orchestration, tool prompt library, and `agy-node://v1/...` pairing URI. TauriTavern supports installed & portable desktop builds plus mobile/tablet clients, with a dedicated frontend extension repo ([`agy-tavern-bridge-tt`](https://github.com/Stalker457/agy-tavern-bridge-tt)) for one-click Git URL installation inside TT.
- **Official ACP Protocol (`agy acp --stdio`)**: Spawns the unmodified official `agy` harness directly — zero binary patching, zero reverse-proxy server, zero long-lived OAuth token extraction. Windows / macOS desktop sessions default to `--gemini-dir .gemini-tavern` isolation, saving ~`3.6k` first-turn system tokens.
- **Unmodified Official SillyTavern & TauriTavern**: Implemented purely as a SillyTavern Server Plugin (`agy-tavern-bridge`) + UI Extension (`agy-tavern-bridge-ui`), or a TauriTavern frontend extension (`agy-tavern-bridge-tt`) with zero third-party runtime dependencies; natively compatible with presets, character cards, World Info, and extensions, with streaming thinking, one-click real-time interrupt, auto-chunked large-context delivery (up to 1M window ~~don't do this~~), and stateful incremental sessions with implicit prefix caching (observed 90%+ average cache hit rates from turns 2–3 onward).
- **Prompt Orchestration, Control Panel & Mobile Responsive UX**: Includes 3-layer prompt orchestration (`AGENTS.md` / `systemPrompt` / Tail Reminder, global or per chat), a read-only Tool Prompt library (`.md` / `SKILL.md` / Native Skill), Token Usage, Call Details, Quotas, Diagnostic Logs, and phone/tablet responsive layouts with foreground auto-recovery.
- **Remote Nodes & WebUI Updates**: Supports self-hosted Remote ACP Nodes (`agy-tavern-node`) serving both ST and multiple isolated TT clients simultaneously with strictly manual switching, plugin-only installs without local `agy`, and manual one-click WebUI updates for plugins, remote nodes, and official `agy` CLI.
- **Strict Security & Interaction Gate**: `/v1/*` is loopback-locked (`127.0.0.1` / `::1`) with a fail-closed `bridgeSecret`; write/edit/shell/external tools are physically disabled across two layers (only allowing workspace-scoped `read_file` when Tool Prompts are enabled); silent background extension API calls are automatically blocked (`HumanIntentGate`).
- **Cross-Platform Deployment**: Supports AI-assisted installation, one-command installers for Windows, Linux / WSL2, and Docker / NAS (no Desktop shortcut clutter), plus prebuilt bundles for clean ST & TT installs (see [Feature Reference](#feature-reference-collapsed-by-module) below and [Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases) for changelogs).

---

## Quick Start

### Option 1: Send One Line to an AI Coding Assistant (Recommended — Works for Both ST & TT)

Send this single line to Antigravity or any AI coding assistant — it reads [`AGENT_INSTALL.md`](./AGENT_INSTALL.md) directly, asks **whether you are installing for SillyTavern or TauriTavern (TT)** and whether you want local `agy`, remote-only client mode, or a standalone Remote ACP Node, then completes installation, verification, and hands over the [ACP Quickstart Guide](./docs/ACP_QUICKSTART.md):

```text
Read this full guide first, then follow it to install the tavern bridge for me: https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/AGENT_INSTALL.md
```

### Option 2: Manual Installation (Expand Your Tavern & Environment)

> Expand the section that matches your setup below. None of the installers require a manual `git clone`, and installers no longer drop shortcuts onto your Desktop (launchers stay inside the tavern or plugin directory).

<details>
<summary><strong>TauriTavern (TT) Installation & Usage Guide (Windows / Linux / Mobile / Tablet)</strong></summary>

TauriTavern runs as a native desktop/mobile client without a SillyTavern server-plugin directory, so this bridge works via the **TT frontend extension (`agy-tavern-bridge-tt`) + a local companion node or any Remote ACP Node (`agy-tavern-node`)**, providing the exact same console and status bar as SillyTavern.

- **Path A — Local All-in-One (Desktop with local `agy`, Windows / Linux)**:
  1. Run the Windows or Linux one-command installer below and pick **`2` (Attach Existing Tavern) → `2` (TauriTavern)** (auto-discovers installed and portable TT builds; Windows also supports pressing `B` for a native file picker).
  2. Launch TT using the generated companion launcher: **`启动TauriTavern(含AGY).bat`** inside your TT directory on Windows (starts TT and the detached background node in parallel; exits the node when TT fully quits from the tray) or **`TauriTavern (AGY)`** in your Linux application menu (`start-tauritavern.sh`).
  3. **First-time pairing & login (one-time)**: In TT open **Control Center → Advanced Settings → Running Nodes → Add Remote Node**, paste the local node's `agy-node://v1/...` pairing URI (re-view/copy anytime via **`查看AGY配对串.bat`** on Windows or `~/antigravity-tavern-plugin/show-agy-pair.sh` on Linux), save & enable, then click **Web Login** to sign in with your Google account.
- **Path B — Remote-Only TT Client (Phone / Tablet / Desktop without local `agy`, Easiest)**:
  1. **Install the TT frontend extension** using any of the 3 options:
     - **Direct Git URL Install (Recommended, works on Mobile & Desktop)**: In TauriTavern open **Extensions → Install Extension**, paste `https://github.com/Stalker457/agy-tavern-bridge-tt`, install, and restart TT;
     - **Installer remote-only mode**: Run the Windows/Linux installer (`2 → 2`) with `-SkipAgy` / `--skip-agy`;
     - **Offline ZIP**: Download `agy-tavern-tt-extension-v0.0.8.zip` from Releases and extract `agy-tavern-bridge-tt/` into TT's `data/default-user/extensions/` directory.
  2. **Pair with a node**: Start TT normally → **Control Center → Advanced Settings → Running Nodes → Add Remote Node** → paste any `agy-node://v1/...` pairing URI (shared seamlessly with SillyTavern nodes) and save & enable.
- **External API Coexistence & Updates**: Switching to another custom API in TT automatically collapses the status bar out of the way (with one-click switch back to ACP), and removing all nodes restores your original TT API settings losslessly while preserving local IndexedDB usage history.

</details>

<details>
<summary><strong>Windows One-Command Installer</strong></summary>

```powershell
irm https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1 | iex
```

Automatically checks and installs missing Node.js / Git / `agy` CLI, then opens the `1–6` menu (standalone SillyTavern, attach to existing **SillyTavern or TauriTavern** — supporting both installed and portable TT builds with auto-discovery, native picker `B`, and companion launcher inside the tavern/plugin directory instead of cluttering the Desktop — register as an Antigravity built-in plugin, Remote ACP Node deployment, dual-version update, uninstall). For TT, use `-Mode tauritavern` (alias `tt`) with `-TtExe` and optionally `-TtDataDir`. Pass `-SkipAgy` (or choose the plugin-only option in menu `1`/`2`) to install only the tavern plugin/extension without local `agy` (sticky across `-Update`; pass `-WithAgy` to restore).

</details>

<details>
<summary><strong>Linux / WSL2 One-Command Installer</strong></summary>

```bash
s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s"; rm -f "$s"
```

Supports standalone `systemd` background service (recommended), attaching to an existing **SillyTavern or TauriTavern** instance (`.deb`, AppImage, and portable TT builds, full mode generates `start-tauritavern.sh` and registers `agy-tauritavern.desktop` as `TauriTavern (AGY)` alongside the original icon), toggling service state, Remote ACP Node deployment, updating (showing both ST and TT deployed versions), and uninstalling. For TT, use `--mode tauritavern` (alias `tt`) with `--tt-exe` and optionally `--tt-data-dir`. Pass `--skip-agy` (or choose the plugin-only option in menu `1`/`2`) for remote-only client mode without local `agy` (sticky across `--update`; pass `--with-agy` to restore).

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
   - Windows: `agy-tavern-st-plugin-bundle-v0.0.8.zip`
   - Linux / macOS / Termux: `agy-tavern-st-plugin-bundle-v0.0.8.tar.gz` (with `SHA256SUMS.txt`)
2. **Extract and merge into your SillyTavern root directory** (no overwrite prompt on first install is normal; overwrite existing files when upgrading) so both `plugins/agy-tavern-bridge/` and `public/scripts/extensions/third-party/agy-tavern-bridge-ui/` land in place.
3. **Enable server plugins & restart SillyTavern**:
   - **Windows**: Double-click `enable-agy-plugin.bat` in the SillyTavern root directory to enable `enableServerPlugins: true` and optionally restart that instance.
   - **Other platforms**: Set `enableServerPlugins: true` in `config.yaml` (or `SILLYTAVERN_ENABLESERVERPLUGINS=true` in Docker) and restart SillyTavern.
4. **Future updates**: Bare-metal installs can update directly with one click from **Control Center → Advanced Settings → Running Nodes**, then restart SillyTavern.

> **TauriTavern (TT) Frontend Extension**: On any platform (including mobile), the easiest way is pasting `https://github.com/Stalker457/agy-tavern-bridge-tt` directly into TT's **Extensions → Install Extension**. For offline installs, download `agy-tavern-tt-extension-v0.0.8.zip` (with `SHA256SUMS-tt.txt`) from Releases and extract `agy-tavern-bridge-tt/` into TT's `data/default-user/extensions/` directory (standard `%APPDATA%\com.tauritavern.client\data\default-user\extensions\` on Windows, `~/.local/share/com.tauritavern.client/data/default-user/extensions/` on Linux, or `<TT-dir>/data/default-user/extensions/` for portable builds), restart TT, and pair via `agy-node://v1/...`.

</details>

---

## First-Time Setup (1 Step)

- **SillyTavern full install (local / container `agy`)**: Open the SillyTavern URL → **Control Center** (`控制中心`) → click **Web Login** (`网页登录`) and sign in once with your **own Google account**. Once authorized, the API indicator turns green automatically.
- **TauriTavern full install (local companion node)**: Launch via `启动TauriTavern(含AGY).bat` (Windows) or `TauriTavern (AGY)` in your Linux app menu → paste your local node's `agy-node://v1/...` pairing URI once under **Control Center → Advanced Settings → Running Nodes** (re-view via `查看AGY配对串.bat` / `show-agy-pair.sh`) → click **Web Login** once.
- **Plugin / TT extension only (no local `agy`, remote node)**: Restart SillyTavern or TauriTavern → open **Control Center → Account Login → Advanced Settings → Running Nodes → Add Remote Node**, paste the `agy-node://v1/...` pairing URI, and save & enable.

> [!TIP]
> On Windows / macOS, `agy` CLI sessions default to isolated `--app-data-dir antigravity-tavern-acp` and `--gemini-dir .gemini-tavern` (saving ~3.6k first-turn system tokens by blocking desktop plugins/MCP). On Linux / Docker / WSL, sessions align automatically with official `antigravity-cli` (compatible with both `agy <= 1.6.2` and `agy >= 1.6.4` `antigravity-oauth-token-unified` tokens); Linux users who also want global plugin/MCP isolation can set `AGY_TAVERN_GEMINI_DIR=.gemini-tavern` (desktop with keyring) or run the service with a clean dedicated `HOME` (headless/Docker).

## Updating an Existing Installation

Updates preserve all character cards, chat history, port settings, and login sessions:

- **WebUI One-Click Update (v0.0.4+, Recommended)**: Open **Control Center → Advanced Settings → Running Nodes (`运行节点`) → Check Versions** to update the local plugin (including NAS Docker hot updates in full mode without `docker.sock`), remote nodes, or official `agy` CLI (atomic backup + `--version` self-check + automatic rollback), or trigger managed service/node restarts. All checks and updates are strictly manual — zero background polling or silent auto-updates.
- **WebUI update blocked by uncommitted local changes (`UPDATE_DIRTY`)?** Earlier `v0.0.3–v0.0.6` one-click installers ran `npm install` and auto-modified `package-lock.json` (now permanently fixed). Re-run the matching one-click update command below once (Windows: `5` for plugin / `4 → 1` for remote node; Linux: `--update` / `--mode node --update`) to auto-repair and upgrade; WebUI one-click updates will work normally afterward.
- **Windows (CLI / First-time upgrade from ≤ v0.0.3)**: Re-run the PowerShell installer and choose `5` (`4 → 1` for Remote ACP Node; or run `powershell -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1" -Update`).
- **Linux / WSL2 (CLI)**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh | bash -s -- --update
  ```
  Remote ACP Node: `curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh | bash -s -- --mode node --update`
- **Docker / NAS (CLI / Base migration from ≤ v0.0.3)**:
  ```bash
  s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" update; rm -f "$s"
  ```

---

## Best Practices (Save Quota · Keep Cache · Stay Sharp)

> **How this differs from traditional API SillyTavern**: Traditional API setups re-send the entire chat history on every turn. This plugin uses **ACP stateful incremental sessions** (full sync on Turn 1, incremental diffs thereafter). Pairing the right model, reasoning effort, and session-rotation cadence keeps implicit prefix caching around **85%–95%**, saves significant quota, and prevents late-session attention drift or upstream compaction.

### 1. Model Choice, Reasoning Effort & Quota Multipliers

- **Recommended models** (Currently recommending **`neon`** and **`hydrogen`**; **`helium` is not recommended**):
  - **`neon` (Primary daily driver · Recommended)**: Well-balanced prose and long prefix-cache retention (observed staying warm for **30+ minutes, up to 60 minutes** idle) — best overall value and feel for long stories.
  - **`hydrogen` (Lightweight & budget-friendly · Recommended)**: Lowest quota burn per turn with solid prefix-cache retention (observed staying warm for **25–30 minutes** idle) — strong value for everyday long roleplay.
  - **`carbon` (High-tier option)**: Higher capability ceiling for users with ample quota (cache retention is also expected to be long; not yet long-gap benchmarked).
  - **`helium` (Not recommended for now)**: Although fast, affordable on paper, and decent in prose, its prefix-cache TTL is far too short (observed at only **~2–5 minutes**, expiring in as little as **2 minutes**, making gaps past 2 minutes unsafe). At normal reading speeds it triggers frequent cold-start cache misses and burns far more quota in practice — **avoid using it in ACP SillyTavern unless you read and reply very rapidly**.
- **Reasoning effort**:
  - **Recommended daily default: `medium`**: Holds up far better against large SillyTavern presets, lorebooks, and long contexts.
  - **`low` is NOT recommended as a default**: When fed large SillyTavern presets, `low` often starts losing attention or dropping rules after **2–3 turns**. Only use `low` with very lightweight presets when maximum token speed is the priority.
  - **`high` (On-demand)**: Reserve for complex reasoning or pivotal story turns; switching tiers mid-session breaks that turn's prefix cache.
- **Subscription quota & relative multipliers (reference)**:
  - Example **Pro** plan limits: ~**$120 / week**, ~**$30 / 5-hour window**.
  - Approximate relative burn rate: **`hydrogen` / `helium` = 1x**, **`neon` = 2x**, **`carbon` = 8x** (note: `helium`'s very short cache TTL typically causes much higher real-world quota burn than its nominal multiplier).

### 2. Keeping Prefix Cache Alive (What Breaks Cache)

High prefix-cache hit rates dramatically cut input quota burn and time-to-first-token (TTFT). Cache resets to `0%` for one turn (then rebounds automatically from the next turn, with zero story loss) when:

1. **Idle gap exceeds model cache TTL**: `neon` typically stays warm **30+ minutes (up to 60 minutes)** and `hydrogen` **~25–30 minutes**, whereas `helium` can expire in as little as **2–5 minutes** (unsafe past 2 minutes).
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

**Starting a fresh session never causes amnesia**: it closes the bloated underlying ACP session, and on your next message the plugin automatically performs a full lossless resync of whatever SillyTavern sends (presets, character card, active lorebooks, and chat history — auto-chunked safely if over 188 KB, up to 6 chunks / ~1.1 MB per turn).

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

## Feature Reference (Collapsed by Module)

> For version changelogs and prebuilt plugin bundles, see [GitHub Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases).

<details>
<summary><strong>Status Bar, Control Panel & 3-Layer Prompt Orchestration</strong></summary>

- **Status Bar Capsule**: Shows live ACP status (auto-collapses into a non-intrusive pill when using an external API with one-click switch back to ACP), one-click model & reasoning-effort switcher, context % and implicit prefix cache hit rate %, official 5h/weekly quotas (`G5h` / `G周`), elapsed time since last turn, and one-click Fresh Session (plus a backup Expand/Collapse toggle inside SillyTavern's extension drawer).
- **5-Tab Control Panel**: Token Usage (with per-node filtering), Call Details (per-session `#1` step numbering, multi-chat timestamps, and Prompt Inspector with first-turn "AGY Built-In" base estimate), Control Center (with official Web Login/Logout, Session Freshness Policy, and 2-group Advanced Settings), Prompt Orchestration, and Diagnostic Logs (zero prompt/chat content logged).
- **3-Layer Prompt Orchestration**: Manage `AGENTS.md` (top priority, 24 KB cap), `systemPrompt` (session-level), and Tail Reminder (per-turn / every N turns / manual without breaking prefix cache) in both Visual and Raw modes, globally or per individual chat.

</details>

<details>
<summary><strong>Read-Only Tool Prompt Library (.md / SKILL.md / Native Skill)</strong></summary>

- **Three Progressive Modes**: Standard `.md` (lowest overhead, per-chat isolated), `SKILL.md` (YAML Frontmatter for stronger adherence), and Native Skill (`.agents/skills/` inside the isolated plugin workspace, preserving the `24,000 B` `AGENTS.md` budget).
- **Read Policy Toggle**: Switch between **Mandatory Read** (default: read once per session, never re-read) and **On-Demand Read**.
- **Read-Only Import & Silent Macro Expansion**: Import directly from the active SillyTavern preset, upload preset JSON, or create custom entries without ever modifying original presets; SillyTavern macros (`{{char}}`, `{{user}}`, etc.) are expanded in memory and synced incrementally by hash before sending.

</details>

<details>
<summary><strong>TauriTavern (TT) Architecture & Multi-Device Features</strong></summary>

- **Unified Pairing URI**: A single `remote-node` instance serves both SillyTavern and multiple TauriTavern clients simultaneously via the exact same `agy-node://v1/...` pairing URI.
- **Per-Client Physical Isolation**: Each TT client generates a unique `ttClientId` and dedicated `uiToken`, isolating workspaces, ledgers, and session ownership per device.
- **Local IndexedDB Ledger & Lossless Coexistence**: Usage details sync incrementally into TT's local `IndexedDB` (preserved even if you delete nodes); switching to an external API auto-collapses the status bar with one-click recovery, and deleting all nodes losslessly restores original TT API settings.
- **Mobile & Linux WebKitGTK Polish**: Responsive breakpoints (`340px–1080px`), automatic single-shot reconnect on foreground resume (`visibilitychange`/`focus`/`online`), and a custom upward-anchored dark model selector on Linux WebKitGTK.

</details>

<details>
<summary><strong>Remote ACP Nodes & Full-Platform WebUI Updates</strong></summary>

- **Remote ACP Node (Multi-Node Deployment)**: Decouple SillyTavern from one or more self-hosted remote `agy` runtimes (`agy-tavern-node`) on Linux, Windows, or Docker. Choose option `4` in any platform installer to deploy a remote node with adaptive networking (Mesh VPN / LAN / built-in ECDSA P-256 self-signed HTTPS / reverse proxy) and paste the `agy-node://v1/...` pairing URI in **Control Center → Account Login → Advanced Settings → Running Nodes → Add Remote Node**. Switching is strictly manual — zero account pooling, zero 429 auto-failover, and zero OpenAI proxy exposure.
- **Zero-Local-`agy` Client Setup**: Use `-SkipAgy` (Windows), `--skip-agy` (Linux), `enable --remote-only` (Docker), or extract the prebuilt Release plugin bundle directly into your SillyTavern root directory.
- **Manual WebUI One-Click Updates**: Open **Control Center → Advanced Settings → Running Nodes → Check Versions** to update local plugins (Git worktree, bare-metal Release bundle, or NAS Docker Plan B without `docker.sock`), remote nodes, or official `agy` CLI (atomic backup + `--version` verification + rollback), and restart managed services or nodes. Public plaintext `http://` nodes are blocked from remote login/updates (HTTP 403).

</details>

---

## Deployment Modes

This plugin focuses on **Browser SillyTavern + ACP Mode** (no Antigravity Desktop required), organized into two primary architectures depending on whether `agy` and SillyTavern run on the same machine:

| Architecture | Best For | How It Works |
| :--- | :--- | :--- |
| **Local All-in-One** (Tavern + `agy` together) | Windows / Linux / WSL2 desktop, NAS Docker | SillyTavern or TauriTavern and `agy` CLI run on the same host or container; ST opens in any browser (fresh standalone or existing instance), while TT uses a companion launcher that starts TT and its local `remote-node` in parallel. |
| **Split Remote-Node** (Tavern & `agy` separated) | SillyTavern or TauriTavern on PC / NAS / mobile, `agy` on another host or VPS with stable network/proxy | Tavern installs **zero local `agy`** (ST bridge/UI or TT frontend extension only) and pairs via the same `agy-node://v1/...` URI to an independent `agy-tavern-node` daemon. Login, quota refresh, chatting, and updates all happen inside the console. |

> **Note**: Antigravity Desktop Aux Pane embedding remains supported (Windows installer option `3`) for users who prefer a sidebar view; legacy Desktop Safe Mode (`safe`) is frozen/WIP — stay on the default ACP mode.

---

## Compliance, Privacy & Security Boundaries

> Always refer to the latest official terms: [antigravity.google/terms/](https://antigravity.google/terms/) (Section 6 permits wrapping the unmodified Antigravity harness with a third-party UI via standard **ACP**).

- **Standard ACP Client Only**: Uses only official `agy acp --stdio` methods (`initialize`, `session/new`, `session/prompt`, `session/cancel`). No binary modification, no undocumented internal RPC in default ACP mode, and no account pooling.
- **Zero Telemetry & Zero Token Persistence**: No analytics or third-party reporting. All chats, configs, and usage stats stay on your local machine (when you explicitly enable a self-hosted Remote ACP Node, only the active chat's `AGENTS.md` and enabled Tool Prompt files are synced to that node's workspace, and prompt text for each turn is sent to that node's `agy` runtime for generation — connect only to trusted self-hosted nodes); no long-lived OAuth tokens are read or stored by the plugin.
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
npm run package:st      # Package prebuilt ST plugin bundles (agy-tavern-st-plugin-bundle-v0.0.8.zip / .tar.gz + SHA256SUMS.txt) from dist/
npm run package:tt      # Package prebuilt TauriTavern extension bundle (agy-tavern-tt-extension-v0.0.8.zip + SHA256SUMS-tt.txt) from dist/
agy plugin validate .   # Official Antigravity plugin manifest & hooks validation
```

## License

Licensed under the **[Apache License 2.0](./LICENSE)**.
