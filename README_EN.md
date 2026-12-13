# Antigravity Tavern Plugin

[简体中文](./README.md) | **English**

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
- **Unmodified Official SillyTavern**: Implemented purely as an official SillyTavern Server Plugin (`agy-tavern-bridge`) and UI Extension (`agy-tavern-bridge-ui`) with zero third-party runtime dependencies.
- **Full SillyTavern Ecosystem Compatibility**: Works natively with character cards, presets, World Info, and extensions, with true streaming reasoning/thinking, ~3 ms real-time interrupt, and 90%+ implicit prefix cache hit rates.
- **3-Layer Prompt Orchestration & Read-Only Tool Prompts (v0.0.2 / v0.0.3)**: Manage `AGENTS.md`, `systemPrompt`, and Tail Reminder globally or per chat (Visual + Raw editor), plus an optional read-only Tool Prompt library supporting `.md`, `SKILL.md`, and native `.agents/skills/` modes.
- **Strict Security & Interaction Gate**: `/v1/*` is loopback-locked (`127.0.0.1` / `::1`) with a fail-closed `bridgeSecret`; write/edit/shell/external tools are physically disabled across two layers (only narrowly allowing `read_file` inside the plugin workspace when Tool Prompts are explicitly enabled); silent background extension API calls are automatically blocked (`HumanIntentGate`).
- **One-Command Cross-Platform Deployment**: Supports Windows (Desktop Aux Pane / Headless CLI), Linux / WSL2 (`systemd`), and Docker / NAS overlay deployments without modifying existing `docker-compose.yml` or `config.yaml`.

---

## Quick Start

### Option 1: Let an AI Coding Assistant Install It (Recommended)

Copy and paste the following prompt to Antigravity or any AI coding assistant (full agent SOP: [`AGENT_INSTALL.md`](./AGENT_INSTALL.md)):

```text
Please install this SillyTavern bridge plugin for me: https://github.com/Stalker457/antigravity-tavern-plugin

Strictly follow AGENT_INSTALL.md in the repository:
1. Detect my environment (Windows Desktop / Linux Headless / Docker-NAS) and confirm the install mode with me first;
2. Run the single matching installer command;
3. Verify all post-install health checks in AGENT_INSTALL.md and report the result;
4. Do NOT modify ~/.gemini/config/config.json, other plugin folders, SillyTavern source code, or my existing docker-compose.yml / config/config.yaml;
5. Do NOT read or print any credentials, ANTIGRAVITY_CSRF_TOKEN, or bridgeSecret;
6. Do NOT sign in to Google on my behalf. Give me the SillyTavern URL so I can sign in myself.
```

### Option 2: Manual One-Command Installer

Run the matching command from any directory — no manual `git clone` required. Each script launches an interactive menu covering install, start/stop, update, and uninstall.

#### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1 | iex
```

Automatically checks and installs missing Node.js / Git / `agy` CLI, then opens the `1–5` menu (standalone SillyTavern, attach to existing SillyTavern, Antigravity Desktop Aux Pane deployment, update, uninstall).

#### Linux / WSL2 / Server

```bash
curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o /tmp/setup-linux.sh && bash /tmp/setup-linux.sh
```

Supports standalone `systemd` background service (recommended), attaching to an existing SillyTavern instance, toggling service state, updating, and uninstalling.

#### Docker / NAS

```bash
curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o /tmp/docker-setup.sh && bash /tmp/docker-setup.sh
```

Detects running SillyTavern containers and overlays the bridge cleanly under `<sillytavern-dir>/agy-bridge/` without touching existing `docker-compose.yml` or `config/config.yaml` (or bootstraps a fresh official SillyTavern container if none is running).

---

## First-Time Login (1 Step)

Open the SillyTavern URL printed by the installer:

1. Open **Control Center** (`控制中心`, top-right status bar) → click **Web Login** (`网页登录`) and sign in once with your **own Google account** (or run `agy acp --login` directly in your terminal if preferred).
2. Once authorized, the API indicator turns green automatically — return to chat and start talking immediately.

> [!TIP]
> The `agy` CLI login state is separate from Antigravity Desktop and is persisted inside an isolated `--app-data-dir antigravity-tavern-acp` directory.

## Updating an Existing Installation

Updates preserve all character cards, chat history, port settings, and login sessions:

- **Windows**: Re-run the PowerShell installer and choose `4` (or run `powershell -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1" -Update`).
- **Linux / WSL2**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh | bash -s -- --update
  ```
- **Docker / NAS**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o /tmp/docker-setup.sh && bash /tmp/docker-setup.sh update
  ```

---

## Deployment Modes

| Mode | Best For | Notes |
| :--- | :--- | :--- |
| **Desktop + Standalone Browser** | Local full-screen SillyTavern experience | Direct chat in your browser with full UI |
| **Desktop Aux Pane** | Embedding local or remote SillyTavern inside Antigravity | Supports `remoteStUrl` in `bridge-config.json` for zero-port-exposure proxying |
| **Headless (`--headless-acp`)** | Linux servers, WSL2, Docker / NAS, pure CLI | Runs without Antigravity Desktop; graceful `SIGINT` / `SIGTERM` shutdown |

---

## Compliance, Privacy & Security Boundaries

> Always refer to the latest official terms: [antigravity.google/terms/](https://antigravity.google/terms/) (Section 6 permits wrapping the unmodified Antigravity harness with a third-party UI via standard **ACP**).

- **Standard ACP Client Only**: Uses only official `agy acp --stdio` methods (`initialize`, `session/new`, `session/prompt`, `session/cancel`). No binary modification, no undocumented internal RPC in default ACP mode, and no account pooling.
- **Zero Telemetry & Zero Token Persistence**: No analytics or third-party reporting. All chats, configs, and usage stats stay strictly on your local machine; no long-lived OAuth tokens are read or stored by the plugin.
- **Hard Loopback & Tool Isolation**: `/v1/*` is bound to `127.0.0.1` / `::1` with mandatory non-empty `bridgeSecret` (fail-closed) so it can never be exposed as a public OpenAI-compatible proxy. All write/shell/network tools are physically blocked via `.agents/hooks.json` and client-side permission denial.
- **Single-Account Personal Use Only**: Intended strictly for personal single-account use. The plugin ships with no jailbreak prompts or presets; users are responsible for keeping their presets compliant.

For detailed configuration (`bridge-config.json`), prompt orchestration docs, and the full terms-of-service comparison table, see the [Chinese README](./README.md).

---

## Development

```bash
npm ci
npm run typecheck       # Strict TypeScript check
npm run build           # Typecheck + multi-entry esbuild bundle + node:* purity check
agy plugin validate .   # Official Antigravity plugin manifest & hooks validation
```

## License

Licensed under the **[Apache License 2.0](./LICENSE)**.
