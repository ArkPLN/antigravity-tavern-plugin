# Antigravity Tavern Plugin

[English](./README_EN.md) · [AI 自动安装剧本](./AGENT_INSTALL.md) · [合规与安全声明](#合规与安全声明)

> **给 AI 助手**：如果用户发来本仓库链接请你协助安装，请直接阅读并严格执行 [`AGENT_INSTALL.md`](./AGENT_INSTALL.md)（先探测环境并询问用户安装形态，再执行对应命令与自检，遵守全部安全红线）。

[![Release](https://img.shields.io/github/v/release/Stalker457/antigravity-tavern-plugin?color=2563eb)](https://github.com/Stalker457/antigravity-tavern-plugin/releases)
[![CI](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache--2.0-10b981.svg)](./LICENSE)
[![Mentioned in Awesome Antigravity Plugins](https://img.shields.io/badge/Awesome-Antigravity%20Plugins-6366f1?logo=google&logoColor=white)](https://github.com/biTQ-m/awesome-antigravity-plugins)
[![B站功能介绍](https://img.shields.io/badge/Bilibili-%E5%8A%9F%E8%83%BD%E4%BB%8B%E7%BB%8D%E8%A7%86%E9%A2%91-fb7299?logo=bilibili&logoColor=white)](https://www.bilibili.com/video/BV1d4CvzXEmE/)

通过官方标准 **ACP 协议**（`agy acp --stdio`），将 Google Antigravity 无缝接入**原版 SillyTavern** 的零依赖合规桥接插件。

- **原生酒馆体验**：酒馆输入框直接发送，支持真流式思维链、3ms 实时打断、1M 超长上下文直发~~别这么做~~与 90%+ 隐式前缀缓存命中。
- **原版 SillyTavern 零魔改**：纯官方服务端插件（`agy-tavern-bridge`）与前端扩展（`agy-tavern-bridge-ui`）实现，核心运行时零第三方依赖；原生兼容预设、角色卡、世界书与扩展插件（已通过 naiv1.3.10 数据库召回测试）。
- **提示词编排与控制台**：支持三层提示词编排（`AGENTS.md` / `systemPrompt` / 尾部提醒，可按单对话定制）与只读工具提示词库（`.md` / `SKILL.md` / 原生 Skill），配套 Token 用量、调用明细、配额与诊断日志面板。
- **远端节点与网页更新**：支持部署独立远端运行节点（`agy-tavern-node`）并纯手动切换，支持免本机 `agy` 只装酒馆前后端插件，并可在网页端手动一键更新插件、远端节点与官方 `agy` CLI。
- **严格交互门禁与只读白名单**：双层物理禁用写入、编辑、终端及外部工具（仅在主动启用工具提示词时对工作区白名单放行只读 `read_file`），自动拦截后台/外部扩展发起的 API 请求（记忆、总结、翻译等扩展请单独配置第三方 API）。
- **多端开箱即用**：支持 Windows、Linux / WSL2、Docker / NAS 一键部署与免编译插件包；装完默认走 ACP 模式，接口自动配置，网页登录或配对远端节点即可使用（各版本细节见下方[功能详解](#功能详解按版本折叠)）。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/images/console-usage.png" alt="深色亮蓝控制台 v0.0.3：Token 用量、缓存命中率与官方配额" />
      <br /><sub>深色亮蓝控制台（v0.0.3）· Token 用量、81%+ 前缀缓存命中与官方配额</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/images/console-prompt-tools.png" alt="深色亮蓝控制台 v0.0.3：提示词编排与按需工具提示词库" />
      <br /><sub>提示词编排 & 按需工具提示词（read_file）· 支持 SKILL.md 与原生 Skill</sub>
    </td>
  </tr>
</table>

> [!NOTE]
> **已知兼容性提示**：ACP 协议底层不接受第三方工具调用结果，因此与**小猫之神、双马尾**等会将用户输入、世界书改写为「工具调用结果」的插件或预设存在冲突（此类写法仅兼容直连 API，使用本插件请选用常规文本拼装预设）。

---

## 快速开始

### 方式一：发一句话给 AI 助手自动安装（最省事）

把下面这句话直接发给 Antigravity 或任意 AI 编码助手即可（详细步骤与安全红线已写在仓库的 [`AGENT_INSTALL.md`](./AGENT_INSTALL.md) 中，助手会自动读取，先问清你要**新装酒馆 / 接入现有酒馆 / 只装酒馆前后端（免 `agy`） / 部署远端节点**，再自动完成安装与自检）：

```text
请帮我安装一下这个酒馆插件：https://github.com/Stalker457/antigravity-tavern-plugin
```

### 方式二：手动安装（按你的使用环境展开）

> 下面按使用环境折叠了全部安装方式，直接点开符合你情况的一项即可。所有脚本均无需提前 `git clone`，在任意目录执行即可。

<details>
<summary><strong>Windows 一键脚本</strong></summary>

- **在哪打开**：右键「开始」菜单 → **终端 / PowerShell**（或按 `Win + X` 选择终端），在任意目录粘贴回车：

```powershell
irm https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1 | iex
```

自动检测并补装缺失的 Node.js / Git / `agy` CLI，弹出 `1~6` 交互菜单：

1. `Antigravity CLI + SillyTavern 独立安装`（推荐）：自动新装独立隔离酒馆并生成桌面快捷方式 `启动酒馆.bat`，不碰原有酒馆；
2. `接入现有 SillyTavern`：自动探测已有酒馆（支持按 `B` 弹出系统选择文件夹窗口）并注入前后端插件；
3. `注册为 Antigravity 内置插件（内嵌在桌面端内使用）`：支持桌面端 Aux Pane 内嵌面板，并生成 `启动酒馆-浏览器模式.bat`；
4. `部署为远端运行节点（不装酒馆）`：仅在这台电脑上运行 `agy` 节点供其他酒馆连接；
5. `更新本插件`：自动拉取最新代码、重新构建并按原有形态原地同步，不改动端口、存档与登录态；
6. `卸载本插件`：仅卸载插件，不删 Node.js / Git / `agy` CLI 或任何酒馆存档与角色卡。

- **只装酒馆前后端（免本机 `agy`）**：选菜单 `1` 或 `2` 时选择「仅装酒馆控制台插件（跳过本机 `agy`）」，或直接带 `-SkipAgy` 参数（后续 `-Update` 自动沿用，恢复本机 `agy` 加 `-WithAgy`）。
- **默认安装目录**：`%USERPROFILE%\antigravity-tavern-plugin`。本地直接运行脚本可加绕过策略：
  ```powershell
  powershell -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1"
  ```
- **常用参数**：`-Mode desktop|cli|external|update|uninstall`、`-StRoot <现有酒馆目录>`、`-Port`、`-Proxy`、`-SkipAgy`、`-WithAgy`、`-NodeMode`、`-Update`、`-Uninstall`、`-NonInteractive`。
- **注意**：Antigravity 桌面端安装包**不包含**独立的 `agy` CLI；脚本会自动补装，如需手动安装可执行 `irm https://antigravity.google/cli/install.ps1 | iex`。

</details>

<details>
<summary><strong>Linux / WSL2 一键脚本</strong></summary>

- **在哪打开**：打开系统终端 / WSL2 终端，或用 SSH 连上你的 Linux 服务器，在任意目录粘贴回车：

```bash
s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s"; rm -f "$s"
```

自动检测并补装依赖，弹出 `1~6` 交互菜单：

1. `独立安装并注册 systemd 后台服务`（推荐，无 systemd 环境自动降级为前台启动脚本）；
2. `接入现有 SillyTavern`（自动探测已有酒馆并注入前后端插件）；
3. `关闭服务 / 打开服务`（一键启停）；
4. `作为远端运行节点部署`（仅跑 `agy` 节点，不装酒馆）；
5. `更新本插件`（保留原端口与存档，运行中服务自动重启）；
6. `卸载本插件`。

- **只装酒馆前后端（免本机 `agy`）**：选菜单 `1` 或 `2` 时选择跳过本机 `agy`，或直接传 `--skip-agy`（后续 `--update` 自动沿用，恢复加 `--with-agy`）。
- **默认安装目录**：`~/antigravity-tavern-plugin`。装完后可随时运行 `bash ~/antigravity-tavern-plugin/scripts/setup-linux.sh` 打开菜单。
- **为什么不推荐直接 `curl ... | bash`**：管道输入会进入非交互模式跳过数字菜单；如需非交互直接传参，可用 `curl ... | bash -s -- --mode systemd --non-interactive`。
- **常用参数**：`--mode systemd|headless|external|toggle|update|uninstall|node`、`--st-root`、`--toggle`、`--update`、`--uninstall`、`--host`、`--port`、`--proxy`、`--skip-agy`、`--with-agy`、`--non-interactive`。
- **补 PATH**：装完 `agy` 后若提示找不到命令，在当前 shell 执行 `export PATH="$HOME/.local/bin:$HOME/.agy/bin:$PATH"`。

</details>

<details>
<summary><strong>Docker / NAS 一键脚本</strong></summary>

- **在哪打开**：用 SSH 连上你的 NAS / 服务器终端（或打开 NAS 网页端自带终端），在任意目录粘贴回车：

```bash
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s"; rm -f "$s"
```

自动探测正在运行的 SillyTavern 容器并弹出 `1~6` 运维菜单（`1` 安装 / 开启桥接、`2` 暂停并切回官方镜像、`3` 更新插件 / 重建底座、`4` 部署独立远端运行节点容器 `agy-tavern-node`、`5` 卸载桥接、`6` 查看运行状态）。支持叠加到**已有酒馆容器**，不修改既有 `docker-compose.yml` 与 `config/config.yaml`；若宿主机还没有官方酒馆，选 `1` 时会询问是否一键拉起全新官方 SillyTavern（宿主机无需 Node.js）。

- **完整模式**：为 `server-plugin` 和 `ui-extension` 两个插件专属目录开放写权限，支持[网页一键更新](#网页一键更新)。
- **纯远端插件模式（免容器内 `agy`）**：选 `1` 时选择「纯远端插件模式」或执行 `enable --remote-only`（不重建镜像，两个插件目录以 `:ro` 只读挂载；更新请在宿主机运行 `bash agy-bridge/docker-setup.sh update`，离线加 `--bundle-file` 或 `--bundle-dir`）。

常用直达命令（已安装过桥接后可直接用 `<酒馆目录>/agy-bridge/docker-setup.sh`）：

```bash
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --init-st; rm -f "$s"                    # 全新机器从零拉起官方酒馆并叠加插件
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --init-st --st-port 8000; rm -f "$s"     # 指定酒馆端口
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --proxy http://<host>:<port>; rm -f "$s" # 配置访问代理
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --remote-only; rm -f "$s"                 # 纯远端插件模式（免 agy、不重建镜像）
bash agy-bridge/docker-setup.sh enable --remote-only --bundle-file ./agy-tavern-st-plugin-bundle-v0.0.6.tar.gz                                                                                                                # 离线纯插件包部署（支持 --bundle-dir / --bundle-sha256）
bash agy-bridge/docker-setup.sh status                                                                                                                                                                                       # 查看运行状态与访问地址
```

- 已有酒馆容器的所有新增文件统一收口在 `<酒馆目录>/agy-bridge/`。

</details>

<details>
<summary><strong>手动安装插件包（全平台通用，仅装酒馆前后端）</strong></summary>

> 本插件包含 **酒馆服务端插件**（`plugins/agy-tavern-bridge/`）和 **酒馆前端扩展**（`public/scripts/extensions/third-party/agy-tavern-bridge-ui/`）两部分（合计不到 3 MB，零第三方依赖）。SillyTavern 网页端「通过 Git URL 安装扩展」只能装前端，无法装服务端插件，因此请按下面步骤一次安装前后端：

1. **下载免编译纯插件包**：前往 [GitHub Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases/latest) 下载：
   - Windows：`agy-tavern-st-plugin-bundle-v0.0.6.zip`
   - Linux / macOS / Termux：`agy-tavern-st-plugin-bundle-v0.0.6.tar.gz`（附带 `SHA256SUMS.txt` 可校验完整性）
2. **解压合并到 SillyTavern 根目录**：压缩包内已排好目录结构，直接解压合并到你的 SillyTavern 根目录即可（首次安装无覆盖提示属正常；覆盖升级时选覆盖同名文件）：
   - 服务端插件自动落位到 `<酒馆根目录>/plugins/agy-tavern-bridge/`
   - 前端扩展自动落位到 `<酒馆根目录>/public/scripts/extensions/third-party/agy-tavern-bridge-ui/`
3. **开启服务端插件开关并重启酒馆**：
   - **Windows**：直接双击酒馆根目录里附带的 `enable-agy-plugin.bat`，按提示确认开启 `enableServerPlugins: true` 并重启酒馆；
   - **Linux / macOS / Termux / 其他**：确认酒馆 `config.yaml` 中 `enableServerPlugins: true`（Docker 环境变量为 `SILLYTAVERN_ENABLESERVERPLUGINS=true`），保存后重启酒馆。
4. **后续更新**：无需再手动下载解压，裸机安装可直接在酒馆网页 **「控制中心 → 高级设置 → 运行节点」** 一键检查并更新，更新后重启酒馆生效。

*(如果不想手动解压，也可以直接展开上方对应的 Windows / Linux / Docker 一键脚本，选接入现有酒馆并跳过本机 `agy`。)*

</details>

### 首次使用只需 1 步

- **完整安装（本机 / 容器已装 `agy`）**：浏览器打开酒馆地址 → 点击右上角 **「控制中心」→「网页登录」**，用你**本人的 Google 账号**授权一次；授权成功后接口自动变绿灯，回到聊天界面即可对话（无需手动点 Connect）。
- **只装酒馆前后端（免本机 `agy`，连远端节点）**：重启酒馆后打开 **「控制中心」→「账号登录」→「高级设置」→「运行节点」→「+ 添加远端节点」**，粘贴远端节点提供的 `agy-node://v1/...` 配对串保存并启用即可。

> [!TIP]
> - `agy` CLI 的登录态与 Antigravity 桌面端相互独立，即使在桌面端侧边栏内首次使用，也需点一次「网页登录」，授权后会持久保存。
> - 若新账号提示**资格核验**，按浏览器页面指引完成验证或更换可用个人账号即可。

<details>
<summary>展开查看：日常如何运行、启停与查看访问地址</summary>

- **Windows**：
  - 独立安装（菜单选 `1`）：直接双击桌面的 **`启动酒馆.bat`**，保持命令行窗口开启，浏览器打开窗口打印的地址即可；关闭窗口即停止服务。
  - 接入现有酒馆（菜单选 `2`）：按你原来的方式启动现有 SillyTavern（如双击原酒馆的 `Start.bat`）。
  - Antigravity 桌面端（菜单选 `3`）：打开 Antigravity 桌面端在侧边栏（Aux Pane）使用，或双击桌面 **`启动酒馆-浏览器模式.bat`** 在独立浏览器打开。
- **Linux / WSL2 / 服务器**：
  - 菜单选 `1` 安装后已自动注册 `systemd` 后台常驻服务（开机自启）。想开关服务或忘记访问地址时，打开终端/SSH 在**任意目录**重新粘贴上方 Linux 一键命令选 **`3) 关闭服务 / 打开服务`**，或直接执行：
    ```bash
    bash ~/antigravity-tavern-plugin/scripts/setup-linux.sh --toggle
    ```
  - 无 `systemd` 环境（如部分 WSL2 / 容器）也可用上面的 `--toggle` 在后台启停，或前台运行 `~/antigravity-tavern-plugin/start-tavern.sh`（`Ctrl+C` 停止）；接入现有酒馆则按原方式启动。
- **Docker / NAS**：
  - 安装完成后容器已在后台常驻运行，浏览器直接访问 `http://<NAS或服务器IP>:<端口>/`（忘记地址、暂停切回官方镜像或重新开启时，SSH 进终端在**任意目录**重新粘贴上方 Docker 一键命令弹出菜单，选 **`6` 查看状态与访问地址**、**`2` 暂停**、**`1` 开启**）。

</details>

<details>
<summary>展开查看：如何更新已部署版本（保留角色卡、聊天记录与登录态）</summary>

> **`v0.0.4` 起推荐直接在酒馆网页一键更新**：打开「控制中心 → 高级设置 → 运行节点 → 检查版本」，即可直接更新本机插件（含 NAS Docker 完整模式热更）、远端节点与官方 `agy` CLI（详见[网页一键更新](#网页一键更新)）。以下命令行用于**从 `v0.0.3` 及更早版本首次升级**，以及 Docker 底座、`remote-only` 插件或外部已有酒馆的手动更新。

无需卸载重装，不会影响角色卡、聊天记录、端口设置或 Google 登录态。**不用找安装目录，打开对应终端在任意目录直接复制执行即可**：

- **Windows（PowerShell）**：粘贴执行一键命令，弹出菜单后输入 **`5`** 回车：
  ```powershell
  irm https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1 | iex
  ```
  免选菜单直达更新：
  ```powershell
  powershell -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1" -Update
  ```
- **Linux / WSL2（终端 / SSH）**：一条命令直达更新（自动拉取最新代码、重新编译并重启运行中的服务）：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh | bash -s -- --update
  ```
  （如果想先看版本对比并交互确认，执行 `s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s"; rm -f "$s"` 后输入 **`5`** 回车）
- **Docker / NAS（SSH 终端）**：在宿主机运行更新脚本（完整模式拉取源码并重新编译，`remote-only` 默认下载预构建插件包）：
  ```bash
  s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" update; rm -f "$s"
  ```
  （如需顺便拉取最新官方 SillyTavern 基础镜像，在 `update` 后追加 `--pull`；或去掉 `update` 进菜单后输入 **`3`** 回车）

</details>

---

## 部署与使用形态

本插件默认主打 **浏览器原版 SillyTavern + ACP 模式**（无需开启 Antigravity 桌面端），按 `agy` 与酒馆是否在同一台设备分为两种主力部署形态：

| 部署形态 | 适用场景 | 工作方式 |
| :--- | :--- | :--- |
| **本地一体部署**（酒馆 + `agy` 同机） | 个人电脑（Windows / Linux / WSL2）、NAS Docker | SillyTavern 与 `agy` CLI 运行在同一台设备或同一容器内，直接用浏览器访问酒馆即可；支持新装独立酒馆或接入你现有的酒馆，支持后台无头常驻。 |
| **远端分离部署**（酒馆与 `agy` 节点分离） | 酒馆跑在本地电脑 / NAS / 手机 Termux，而 `agy` 跑在有稳定网络或代理的另一台电脑 / VPS 上 | 酒馆侧**免装本机 `agy`**（仅装不到 3 MB 的前后端插件）；远端机器部署独立运行节点 `agy-tavern-node`，用一条 `agy-node://v1/...` 配对串安全接入，登录、刷新额度、对话与更新全在酒馆网页完成。 |

> **说明**：如果你偏好在 Antigravity 桌面端侧边栏（Aux Pane）内打开酒馆，Windows 一键脚本菜单 `3` 仍保留支持；早期桌面端安全模式（`safe`）已暂停维护，日常请直接使用默认 ACP 模式（历史说明见 [`docs/SAFE_MODE.md`](./docs/SAFE_MODE.md)）。

<details>
<summary>进阶配置（bridge-config.json）与无头启动参数</summary>

### 无头手动启动

```bash
# 默认严格回环 127.0.0.1（推荐先在本机验证）
node dist/launcher/index.mjs --headless-acp

# 局域网 / 手机访问（请配合酒馆访问控制使用）
node dist/launcher/index.mjs --headless-acp --host 0.0.0.0
```

| 参数 / 环境变量 | 说明 |
| :--- | :--- |
| `--headless-acp` / `AGY_TAVERN_HEADLESS_ACP=1` | 开启无头独立启动 |
| `--host <ip>` / `AGY_TAVERN_ST_HOST` | 监听地址，缺省 `127.0.0.1` |
| `--port <n>` | SillyTavern 端口，缺省自动分配空闲端口 |
| `--launcher-port <n>` | Launcher 壳页端口，缺省系统分配 |
| `--install-only` | 仅安装 / 更新 SillyTavern 并输出 JSON，不拉起服务 |

### 可选配置（`<PLUGIN_DATA>/bridge-config.json`）

```json
{
  "stHost": "127.0.0.1",
  "stPort": 8000,
  "bridgeSecret": "your-64-hex-secret",
  "engineMode": "acp",
  "acpSessionPolicy": "sticky",
  "acpAutoCleanOnDirty": false,
  "acpAutoRefresh": {
    "byTurns": true,
    "maxTurns": 25,
    "byContext": true,
    "maxContextTokens": 350000
  },
  "bypassPrefixes": ["[my-keepalive]", "!skip"],
  "overflowCacheDir": "/tmp/ctx-cache",
  "remoteStUrl": "<your-remote-sillytavern-origin>"
}
```

- **`engineMode`**：`"acp"`（缺省主力）或 `"safe"`（WIP 暂时搁置）；优先级：环境变量 `AGY_TAVERN_ENGINE_MODE` → 配置文件 → `"acp"`。
- **`acpSessionPolicy`**：ACP 会话保鲜策略，支持 `"sticky"`（常规增量，缺省）、`"auto_refresh"`（定期自动换新）与 `"stateless"`（每轮无状态，实验）。旧配置 `"auto_clean"` 启动时自动无损迁移为 `"sticky"` + `acpAutoCleanOnDirty: true`。
- **`acpAutoCleanOnDirty`**：独立开关（缺省 `false`），在 `sticky` / `auto_refresh` 模式下命中实质脏改（切换预设、删改较早楼层、连续重抽）时于下一轮发送前自动换新；`stateless` 模式下自动停用。
- **`acpAutoRefresh`**：`auto_refresh` 模式的触发条件（缺省双条件启用：`byTurns: true` / `maxTurns: 25`、`byContext: true` / `maxContextTokens: 350000`），含新会话首轮即超阈值的防死循环保护。
- **`bridgeSecret`**：桥接密钥，**务必保持非空**；为空时 `/v1/*` 一律拒绝（fail-closed）。
- **`bypassPrefixes`**：跳过酒馆桥接的前缀列表，默认内置 `!agy`（兼容全角 `！agy`）。
- **`overflowCacheDir`**：超长溢出本地缓存目录，缺省 `<os.tmpdir()>/ctx-cache`（可用 `AGY_TAVERN_OVERFLOW_CACHE_DIR` 覆盖）。
- **`systemMessageTemplate`**：可选外层包装模板（需包含 `{{content}}` 占位符）。
- **`remoteStUrl`**：桌面端纯代理开关（可用 `AGY_TAVERN_REMOTE_ST_URL` 覆盖），填写后跳过本地 ST 启动，直接在本机 `127.0.0.1` 反代远端酒馆。
- **`acpAppDataDir` / `acpCommand` / `acpArgs`**：ACP 子进程隔离数据目录（缺省 `antigravity-tavern-acp`）、可执行文件与附加参数。

</details>

---

## 使用建议与最佳实践（省额度 · 保缓存 · 防失忆）

> **与传统直连 API 酒馆的区别**：传统酒馆每轮都会把完整历史重发一次，而本插件采用 **ACP 有状态增量会话**（首轮全量同步，后续只发增量 Diff）。用对模型、推理强度和换新节奏，可以把前缀缓存稳在 **85%～95%**、大幅省下额度，同时避免长剧情后期掉注意力或触发上游压缩。

### 1. 模型、推理强度与额度倍率参考

- **主力模型推荐**：
  - **`neon`（主力首选）**：文风表现均衡，且前缀缓存保活时间长（实测静置 **30 分钟以上**、甚至 40 分钟左右仍可命中缓存），长剧情综合体验与性价比最高。
  - **`carbon`（高配进阶）**：能力与文风上限更高，适合额度充裕的场景（预计缓存保活时间同样偏长，暂未做长间隔专项实测）。
  - **`hydrogen` / `helium`（轻量备选）**：单次耗额最低，但前缀缓存保活时间明显较短（实测约 **7～8 分钟**不交互即可能失效），更适合短平快或连续紧凑对话。
- **推理强度建议**：
  - **日常主力推荐 `medium`**：面对酒馆的大预设、多条世界书与长上下文时，设定遵循度和文风稳定性最稳。
  - **不推荐默认使用 `low`**：酒馆通常一次性输入较长预设，`low` 档位跑 **2～3 轮**后就容易开始失去注意力、漏设定或格式跑偏；仅在预设本身非常精简、且追求极限吐字速度时再考虑 `low`。
  - **`high` 按需切换**：仅在复杂推演或关键剧情节点临时使用；注意中途切档会打断当轮缓存。
- **订阅额度与模型倍率参考**（方便规划用量）：
  - 以 **Pro 订阅**为例：每周额度约 **$120**，5 小时窗口额度约 **$30**。
  - 相对耗额倍率：以 **`hydrogen` / `helium` = 1x** 为基准，**`neon` 约 2x**，**`carbon` 约 8x**。

### 2. 如何保住前缀缓存（哪些操作会导致缓存归零）

在 ACP 增量模式下，高缓存命中意味着首字延迟更低、输入额度消耗更少。以下情况会导致前缀缓存失效（当轮缓存显示 `0%`，从下一轮起恢复正常命中，不会丢剧情）：

1. **交互间隔超过模型缓存保活时间**：`neon` 通常可保活 **30 分钟以上**，`hydrogen` / `helium` 约 **7～8 分钟**就可能过期；隔太久再发只会重新冷启动一轮。
2. **中途切换模型或推理强度**：不同模型/档位的前缀无法互相复用，切换后当轮会重新计入未缓存输入。
3. **动态内容插在提示词最靠前位置**：如果有插件或世界书每轮都在系统提示词顶部改写时间、随机数或状态栏，会连带破坏后面所有内容的缓存；尽量把每轮变动的内容放在提示词靠后（低深度/末尾）位置。
4. **大改早期楼层、频繁连续划卡（Swipe）或整套换预设**：会破坏已有对话前缀，尤其是触发「大改自动洗白」重建会话后，新会话第 1 轮需要重新预热缓存。
5. **手动/自动换新会话、切换节点、开关只读工具或重启后端**：新会话第 1 轮会全量同步（0% 缓存），第 2 轮起重新回到高命中（未启用工具提示词时保持只读 `read_file` 关闭，还可省下约 `2.2K` 底层工具提示词开销）。
6. **开启「每轮无状态（实验）」策略**：每轮都强制重建会话，缓存几乎恒为 0%，非排障测试不建议开启。

> **保缓存小技巧**：跑同一段剧情时固定模型与 `medium` 档位；尽量在缓存保活窗口内连续对话；日常微调不要动太早的楼层，动态世界书/变量尽量放靠后。

### 3. 多少轮 / 多少上下文换会话（强烈推荐开启「定期自动换新」）

有状态长会话运行越久，不仅聊天记录越长，旧会话里还会累积多轮 Diff 补丁、世界书进出痕迹与历史噪声，导致注意力逐渐稀释。此外，尽管 Gemini 模型理论窗口为 **1M**，但 Antigravity 上游内置**自动上下文压缩**，上下文超过 **512K** 后就可能先触发上游自动压缩——既会把关键设定折损成不可控摘要，也会直接打断前缀缓存。

以酒馆常见中长回复（单轮约 4000 字、标准预设）实测参考：单轮上下文增量通常在 **10K～20K（均值约 14.5K）**，大约 **20～30 轮**就会接近 400K 水位：

- **300K**：可以考虑换新会话；
- **400K（黄金换新点）**：最推荐的换新时机，兼顾长线连贯度与注意力/缓存收益；
- **500K（硬红线）**：**必须换新会话**，务必赶在触及 512K 上游自动压缩前主动洗白。

**推荐配置**：在 **控制中心 → 会话保鲜策略** 中开启 **「定期自动换新」**：
- **按轮数换新**：建议 **20～30 轮**（默认 `25` 轮）；
- **按上下文占用换新**：建议 **300K～400K tokens**（默认 `350K`，不建议高于 `450K`）；
- **大改自动洗白**：建议同步勾选，仅在大改早期楼层、连续划卡或整套换预设时才自动重建，平时不动缓存。

### 4. 换新会话后，剧情记忆怎么控制？

**换新会话不会让角色失忆**：它关闭的是累积了冗余噪声的旧 ACP 会话；下一轮发消息时，插件会自动把 SillyTavern 当前发出的完整预设、角色卡、世界书与聊天记录全量同步到新会话（单次超 188 KB 时自动无损分片注入）。

需要注意的是，换新会话只能洗掉旧会话里的「过程冗余」，**洗不掉酒馆本轮自己发出的纯聊天体量**。如果聊到上百楼仍把全部楼层直接发给模型，单轮本身超过阈值后换新也压不下来（插件内置防死循环保护：新会话首轮已超阈值时会自动暂停按上下文换新并提示整理上下文）。因此长剧情建议按以下优先级控制记忆：

1. **最优先推荐：搭配酒馆数据库 / 记忆总结插件**（如表格记忆、外置数据库/向量记忆插件）：长期设定与历史事件交由数据库管理，聊天窗只保留近期楼层，每次换新会话都能把上下文稳稳拉回清爽水位。
2. **不使用数据库插件时的替代方案**：
   - 在 SillyTavern 中设置合理的 **最大上下文长度**（如 250K～300K），由酒馆自动滑窗截断最早楼层；
   - 或每隔一段剧情用酒馆自带 Summarize / 手动总结写入作者注释或世界书，再将已总结的早期楼层隐藏（`/hide`），随后点一次「换新会话」。

### 5. 什么情况下建议主动点「✨ 换新会话」？

- 剧情告一段落、大跨度切场景/换章节，或刚做完一轮阶段总结并隐藏旧楼层；
- 状态栏上下文接近 **400K**，或明显感觉模型开始复读、忘设定、不遵守格式规范；
- 修改了 **控制台系统提示词 / 提示词编排 / 只读工具开关**，需要让新设置立刻生效；
- 刚大幅修改/删除了多条早期楼层，或整套切换了预设/角色卡核心设定（且未开「大改自动洗白」）；
- 状态栏「✨ 换新会话」按钮出现保鲜提醒，或缓存长时间归零且旧会话已经较臃肿时。

### 6. 手机 / 非本机设备如何访问酒馆（默认仅本机可访问）

出于安全考虑，本插件独立安装的酒馆默认**仅监听本机回环地址（`127.0.0.1`）**，装完后默认只能在本机打开。不同安装形态开放给手机或其他设备的方法如下：

| 安装方式 | 默认访问范围 | 如何开放给手机 / 非本机设备 |
| :--- | :--- | :--- |
| **Windows 独立安装**（脚本菜单 `1`） | 仅本机 `127.0.0.1` | 在**本机浏览器**打开酒馆 → **控制中心 → 高级设置 → 引擎与服务 → 服务管理 → 局域网访问**，按向导设访问密码（推荐）一键开启并自动重启，开启后页面会自动列出手机可打开的局域网地址（`/v1` 模型接口仍严格锁定本机）。 |
| **Linux / WSL2 / VPS 独立安装**（脚本菜单 `1`） | 仅本机 `127.0.0.1` | **本机桌面 / WSL2**：同上，在本机浏览器里点网页开关一键开启；<br>**无界面 Linux 服务器 / VPS**：网页开关为安全强制只允许本机回环修改，请在终端安装或重配时传 `--host 0.0.0.0`（并给酒馆设密码或白名单），或通过 **SSH 隧道 / Tailscale / 反向代理**访问。 |
| **Docker / NAS 部署** | 端口已映射，但原版 ST 1.19+ 默认 `whitelistMode: true`（外机可能 403） | 网页开关不接管 Docker；请在酒馆 `config/config.yaml` 中开启 `basicAuthMode: true` 设密码、将可信 IP 加入 `whitelist`，或按脚本交互提示调整白名单。 |
| **接入你以前自己装的酒馆**（含手动解压纯插件包） | **完全保持原酒馆配置不变** | 原来手机能连的装完照样能连；如果原酒馆原本仅本机可访，请直接修改原酒馆 `config.yaml`（开启 `listen: true` 并配置 `basicAuthMode` / `whitelist`）。 |

> **嫌手动改麻烦？** 直接对 Antigravity 说一句 **「帮我开启手机 / 局域网访问，并设置访问密码」**，让它按你当前的安装方式直接代劳即可（公网服务器请务必启用密码保护或使用 Tailscale / SSH 隧道，切勿无密码裸奔公网）。

---

## 功能详解（按版本折叠）

<details>
<summary><strong>v0.0.6：新版登录与退出登录、远端认证与模型自愈、Windows 额度修复、叙事 Agent 隔离与分片调优</strong></summary>

### 新版网页登录、退出登录与跨节点安全
- **官方登录与退出链路升级**：网页登录改用官方 `agy login --no-browser`（旧版 CLI 不支持时自动降级回退），控制中心新增 **「退出登录」** 按钮（5 秒原地二次确认），本地与远端节点均调用官方 `agy logout` 并在确认退出后清空模型、官方额度、上下文与运行期提示词轨迹缓存。
- **跨节点与生成期保护**：登录流程（发起、提交授权码、取消）与退出登录统一校验 `expectedNodeId`，防止跨标签页切换节点时误把授权码发往其他节点；本地与远端正在生成回复（含多片发送间隙）期间自动拦截登录/退出操作（HTTP 409），且后台驱动回收改为回合结束后延迟执行，避免中断正在生成的回复。
- **控制台与状态栏并发防覆写**：控制台账号操作、手动刷新与用量看板统一互斥并受代际保护，409 冲突时保留当前授权码向导；状态栏刷新额度与首屏账号同步同样受节点/账号代际保护，避免切节点或退出后旧响应晚到覆写状态。

### 远端节点认证同步、模型自愈与状态栏入口
- **修复远端节点“未登录死循环”**：接入 `agy login --status` 官方登录态对账（30 秒缓存 + 并发合并 + 登录后 30 秒宽限期），移除将引导页误判为未登录的逻辑，并为每个远端节点维护独立 `authEpoch`，阻止晚到的健康探测或额度响应在退出登录后复活旧账号。
- **修复远端模型下拉框变灰与额度串台**：修复远端冷启动空模型列表进入 5 分钟缓存、以及冷启动未确认状态被 SSE 误判为退出登录而清空模型列表的问题，新增远端懒探测、超时晚到补发与认证恢复自动补拉；修复远端 `STATUS_UPDATE` 广播回退显示本机官方额度的问题，并让远端重连清空旧模型/额度缓存后返回真实认证状态。
- **扩展抽屉新增「展开 / 收起状态栏」按钮**：在 SillyTavern 扩展抽屉 `Antigravity Tavern Bridge` 中新增与状态栏双向同步的展开/收起按钮，避免部分主题或美化插件隐藏收起胶囊后无法重新打开状态栏。

### Windows CLI 解析、官方额度与批处理加固
- **修复 Windows 额度更新失败**：修正 Windows 运行时命令解析顺序，避免 `PATH` 中缺失 `agy` 时被 `agy.cmd` 短路而漏掉 `%LOCALAPPDATA%\agy\bin\agy.exe` 直装路径；抽离共享 `cmd.exe /d /v:off /s /c` 封装，消除 Node 24 `DEP0190` 警告并阻止延迟变量展开与非法引号/控制字符注入（登录链路继续严禁 `.cmd/.bat` 且固定 `shell: false`）。
- **额度协议与诊断优化**：增强官方 `/usage` TSV 解析（兼容 UTF-8 BOM、ANSI 控制码与 3 列行），保留 `--app-data-dir` 隔离并明确识别旧版 CLI 不支持该参数的报错；对齐远端（35s）与前端（45s）超时、失败时保留同账号上次可用缓存且不再伪装成功，并补齐常见内部错误码的中文提示。

### 叙事专用 Agent、提示词检视器隔离与分片调优
- **ACP 叙事专用 Agent 与会话并发隔离**：工作区自动维护 `.agents/agents/agy-tavern-narrative.md`（按是否开启只读 `read_file` 动态切换工具白名单，旧版 `agy` 不支持 `--agent` 时自动降级重试）；修复同对话并发首次建档可能创建重复会话的问题，本地分片严格校验 `expectedSessionId` 防止中途静默切换会话；控制台系统提示词变更后展示清晰提醒与一键刷新会话按钮。
- **提示词检视器跨节点隔离、首轮底座可视化与调用明细优化**：按运行节点严格隔离运行期 RAM 提示词轨迹，切回本机不再混入远端对话正文；取消短 ID 前缀冲突时的按时间猜测逻辑，引入更贴近 Gemini 分词特性的本地 Token 估算器，并在全量首轮发送区顶部新增只读「AGY 内置」估算行动态展示底层系统提示词开销；调用明细步序改为按会话独立从 `#1` 计数，同角色多存档自动附加精简日期时间后缀（`MM-DD HH:MM`）便于区分。
- **单轮分片安全上限调整与 KB 口径统一**：基于 `agy 1.6.1` 实测（底层硬限 192,000 B、协议包装外壳约 416 B、零 CRLF 膨胀），将单轮安全分片上限从 `180,000 B` 调整为 `188,000 B`，减少常规输入提前拆片；分片提示、SSE 载荷与诊断词库统一按 `1 KB = 1024 B` 换算并动态展示安全上限与底层约 `187 KB` 硬限，同时消除极端超长输入分片规划的数组展开溢栈风险并在异常超限时严格拒发。

</details>

<details>
<summary><strong>v0.0.5：纯净酒馆免 agy 接入、发布包网页一键更新与高识别率安装体验升级</strong></summary>

### 纯净酒馆分离接入（零本机 `agy`）
- **三端免 `agy` 客户端模式**：Windows（`-SkipAgy`）、Linux（`--skip-agy`）、Docker（`enable --remote-only`）均可跳过本机 `agy` 直接向已有酒馆注入控制台插件；偏好自动持久化，后续更新绝不回弹（需要时可通过 `-WithAgy` / `--with-agy` / `--full` 恢复）。
- **免编译 Release 纯插件包**：发布包（`agy-tavern-st-plugin-bundle-v0.0.5.zip` / `.tar.gz` + `SHA256SUMS.txt`）已预排服务端与前端目录，解压合并即可用；Windows ZIP 内置交互式 `enable-agy-plugin.bat`，一键开启 `enableServerPlugins: true` 并可选自动重启当前酒馆。
- **零节点零破坏自举**：无本机 `agy` 且尚未启用远端节点时，自动生成持久化 `bridgeSecret` 正常启动控制台，绝不抢占用户原有的酒馆自定义 API；仅保存远端节点但未启用前同样保持原 API 不变；服务端插件未开启（HTTP 404）时顶部展示清晰引导横幅。

### 裸机发布包网页一键自更新与控制台体验打磨
- **纯 Node 网页一键更新（`release-bundle`）**：解压 ZIP / 外部标准副本安装的裸机酒馆，无需本机 `agy`、Git、npm 或 `tar`，直接在「控制中心 → 高级设置 → 运行节点」点击「检查版本 / 更新插件」，自动从官方 GitHub Release 下载 `.tar.gz` 并严格校验 `SHA256SUMS.txt`，原子替换核心插件文件后提示重启生效。
- **编辑远端节点「导出配对串」**：编辑已有远端节点时，在「粘贴一键配对串」行内提供低调的「导出配对串」按钮（5 秒原地二次确认、无闪烁不吞点击、优先复制剪贴板且不留明文在 DOM，剪贴板不可用时提供只读临时框与「隐藏」按钮）。
- **紧凑本机卡片与状态修复**：本机未安装节点时自动收紧为简洁「本地未安装」卡片；修复添加并启用远端节点后偶发残留「尚未配置运行节点」提示的问题；修复后台状态刷新重建弹窗 DOM 导致误吞点击的问题。

### 安装脚本高识别率探测与全流程顺手化
- **多路高识别率酒馆探测**：Windows 与 Linux 安装脚本取消 `silly|tavern` 文件夹名硬过滤，按酒馆文件结构指纹扫描当前目录与脚本目录（自身 + 向上 4 级 + 向下任意名称 1 级）、历史接入记录、全固定盘符与常见安装容器；Windows 额外支持桌面 `.lnk` 快捷方式只读反查，Linux 支持当前用户运行中 `node` 进程 `/proc/<pid>/cwd` 反查。
- **Windows 原生选择文件夹弹窗兜底**：接入现有酒馆时可按 `B` 直接弹出系统原生“选择文件夹”窗口，避免管理员 PowerShell 无法拖入路径的问题。
- **全流程收口**：前置确认 `enableServerPlugins: true`、`--quiet` 静默导出避免重复打印完成横幅、检测外部酒馆运行态并在完成前自动询问精准重启（含端口释放轮询）、细化 Docker `remote-only` 卸载提示文案与菜单 3 桌面内置插件说明。

</details>

<details>
<summary><strong>v0.0.4：异地多运行节点、全平台网页一键更新与控制中心 2 分组重构</strong></summary>

### 控制中心与高级设置

控制中心主视图精简为 4 张常用卡片，依次是「运行状态与会话」「账号登录」「会话保鲜策略」「使用说明」。在「账号登录」中点击 **「高级设置」**，即可切换 2 个分组。

- **运行节点**（默认）可添加、测试或切换节点，统一检查版本、更新本机插件或远端节点、升级各节点的 `agy`，以及重启酒馆服务或远端节点。
- **引擎与服务**依次提供「服务管理」「增量引擎兼容」「引擎模式」。局域网访问开关仅适用于本机 Launcher 托管的酒馆，其他环境会显示配置提示。

### 网页一键更新

打开「高级设置 → 运行节点」，点击「检查版本」查看本机与远端版本。在「本地节点」可更新插件，或点击「重启服务」重启由 Launcher、NAS Docker 或 Linux systemd 托管的酒馆。其他外部酒馆的重启按钮不可用。在远端节点卡片点击「重启节点」只重启该节点。

「更新插件」和「更新节点」单击即执行。「升级 agy」「重启节点」「重启服务」需在 **5 秒内再次点击确认**。检查和更新均由你手动发起，没有后台定时轮询或静默升级。仅在等待重启时限时探测服务是否恢复。

| 更新目标 | 更新过程与生效方式 |
| :--- | :--- |
| 本机插件（Linux / Windows 裸机） | 可写的 Git 安装会检查工作区，存在未提交改动时停止。仅允许快进更新，构建成功后由 Launcher 或 systemd 重启服务。无法自动重启时，请按提示重启酒馆并刷新网页。 |
| 本机插件（裸机纯插件包 / 外部标准副本） | 无需本机 `agy`、Git、npm、tar 或 Launcher。点击「检查版本」与「更新插件」即可从官方 GitHub Release 下载并校验 SHA-256，原子替换 5 个核心插件文件；页面显示「已安装 vX.Y.Z，等待重启酒馆」，重启酒馆并刷新网页即生效。 |
| 本机插件（NAS Docker 完整模式，方案 B） | 免 SSH 热更。容器在临时目录构建并校验产物，再写入可写挂载的 `server-plugin` 和 `ui-extension` 目录，无需挂载 `/var/run/docker.sock`。Docker 按 `restart: unless-stopped` 重启酒馆后，刷新网页即可。 |
| 本机插件（NAS Docker `remote-only`） | 插件目录只读（`:ro`），请在宿主机运行 `bash agy-bridge/docker-setup.sh update`。 |
| 远端运行节点 | Linux 由 systemd 重启，Windows 裸机直接以无窗口方式启动 `node.exe`。Docker 节点采用方案 B，将新版本原子写入 `/data/runtime-dist/`，容器重启时优先加载。 |

接入已有 SillyTavern 且未由 Launcher 托管时，网页只提供手动更新命令。在插件仓库目录执行复制的命令，将 `<SillyTavern>` 替换为实际酒馆根目录，完成后重启酒馆。如果旧版因安装器生成的启动脚本报 `UPDATE_DIRTY`，可先用原安装脚本更新一次，无需删除启动文件。

完整模式下的旧版 Docker 只读挂载或旧节点镜像暂不支持网页热更。请按页面提示在宿主机执行一次迁移，酒馆使用 `bash agy-bridge/docker-setup.sh update`，独立节点使用 `bash ~/.agy-tavern-node-docker/docker-setup.sh node-update`。

**官方 `agy` CLI 原地升级**适用于本机和远端节点。若服务端要求升级（`AGY_CLI_UPDATE_REQUIRED`），或当前节点的版本低于建议基线，可直接在「账号登录」点击「一键升级 agy」。升级器先备份当前程序，再从固定的 `antigravity.google` 官方地址获取对应平台的安装脚本。安装后立即运行 `agy --version` 自检，安装或自检失败会自动回滚。成功后只热重载空闲的 `agy acp` 子进程，无需重启酒馆或节点主进程。

**更新保护**：目标正在生成回复或已有更新任务时，服务返回 HTTP 409，请等任务结束后重试。公网明文 `http://` 节点的更新与升级请求会被拦截（HTTP 403），请改用 HTTPS 或私网连接。后端仅使用预设可信源，不接受网页传入的仓库地址、分支、脚本地址、命令或 shell 参数，防止命令注入。

### 异地部署与多运行节点（Remote ACP Node）

高阶用户可将「本地酒馆宿主机（前端 / 存档 / 提示词编排）」与「远端 `agy` 运行端（VPS）」解耦，在控制台按需**手动指定并切换**使用本机或自建远端 VPS 上的 `agy` 运行端；未配置远端节点时，默认单节点体验零变化。

#### 定位与安全红线

- **严格纯手动切换，绝不做号池或自动故障切换**：所有节点切换必须由用户在控制台显式手动点击触发；严禁任何 `429` 自动故障切换（auto-failover）、多节点轮询负载均衡或跨节点剩余额度池聚合，官方 `/usage` 查询仅针对当前活跃节点单次按需执行。
- **仅暴露私有内部协议，绝不充当 OpenAI 代理**：远端轻量服务 `agy-tavern-node`（`dist/remote-node/index.mjs`）仅提供插件私有 `/node/v1/*` 协议，**绝不暴露 `/v1/chat/completions` 或任何 OpenAI 兼容端点**；节点程序默认仅监听 `127.0.0.1:18767`，安装脚本按所选组网方式设置监听地址，所有接口强制常量时间校验 256-bit `nodeSecret`（`0o600` 落盘，含单 IP 防爆破限流），本地酒馆仍牢牢执行 `HumanIntentGate` 人类意图门禁。
- **支持本机无 `agy` 的纯远端形态**：若本机未安装或未登录 `agy` CLI，`local` 节点会自动标记为不可用，可直接在控制台添加并显式启用远端节点作为运行端。
- **远端工作区最小范围同步**：启用远端节点发送消息时，仅将当前活跃对话生效的 `AGENTS.md` 与已启用的工具读取提示词文件同步至您自建远端节点的 `<nodeDataDir>/clients/<clientInstanceId>/acp-workspace/`（绝不上传其他对话的独立提示词文件）；切换对话时会自动清理远端不再属于当前对话的旧文件，也可直接清理或卸载远端节点数据目录彻底清除。

#### 一键部署远端节点 + 粘贴配对串（Linux / Windows / Docker）

三端安装脚本的主菜单均可选 **`4`** 进入「**部署为远端运行节点（不装酒馆）**」选项，部署完成后会在当前终端输出一行 `agy-node://v1/...` 一键配对串（**绝不写入任何日志文件**）：

- **Linux（VPS / 服务器 / WSL2）**：
  ```bash
  # 交互部署（保留终端输入，自动清理临时脚本），也可在主菜单选 4：
  s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s" --mode node; rm -f "$s"
  cd ~/antigravity-tavern-plugin  # 默认安装目录
  bash scripts/setup-linux.sh --mode node --pair       # 随时重新打印配对串
  bash scripts/setup-linux.sh --mode node --update     # 原地更新并重启 agy-tavern-node.service
  bash scripts/setup-linux.sh --mode node --uninstall  # 卸载节点并移除安装目录，保留节点数据
  ```
- **Windows（PowerShell）**：主菜单选 `4`「**部署为远端运行节点（不装酒馆）**」，或使用 `-NodeMode` / `-Pair` / `-NodeUpdate` / `-NodeUninstall`；安装后自动后台启动，可用桌面的 `停止远端节点.bat` 和 `启动远端节点.bat` 管理节点。
- **Docker / NAS（独立 `agy-tavern-node` 容器，绝不触碰已有 `sillytavern` 容器）**：
  ```bash
  s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" node-enable; rm -f "$s"  # 启动独立 agy-tavern-node 容器
  bash ~/.agy-tavern-node-docker/docker-setup.sh node-pair       # 按需输出 agy-node://v1/... 配对串
  bash ~/.agy-tavern-node-docker/docker-setup.sh node-update     # 更新并重启节点容器
  bash ~/.agy-tavern-node-docker/docker-setup.sh node-uninstall  # 删除节点容器和镜像，保留数据。追加 --purge 会删除数据和登录态
  ```

**部署时的选择**

- 默认端口为 `18767`。可通过 Linux `--port`、Windows `-NodePort` 或 Docker `--node-port` 指定。交互部署时若端口已占用，请换一个空闲端口。
- 开机自启需要确认。回车同意，输入 `n` 仅本次启动。Linux 和 Docker 非交互部署默认不开启自启。Linux 无可用的 systemd 用户服务时使用 `nohup`，停止命令和 PID 文件路径见安装输出。
- Linux 可用 `systemctl --user stop agy-tavern-node.service` 停止，改用 `restart` 重启或 `disable` 取消自启。Docker 可用 `docker stop agy-tavern-node` 和 `docker start agy-tavern-node` 暂停和恢复。
- 终端登录默认回车跳过，配对后直接在酒馆控制台点击「网页登录」更方便；如有安全顾虑想在终端登录再输入 `y`，用鼠标选中授权链接后右键复制或按 `Ctrl+Shift+C`，按 `Ctrl+C` 会中断登录。配对串含节点密钥，请勿转发或写入日志。

#### 智能绑网与 4 种自适应接入拓扑

Linux / Docker 交互部署优先推荐 VPN。未发现 VPN 时，识别到云主机或仅有 `10.x` 内网地址且能探测到公网出口时推荐 `3`，其他情况推荐 `2`。Linux 检测到活跃的 ufw 或 firewalld 时，选择 `2` 或 `3` 后会询问是否放行端口。云主机还需在安全组或 VPC 防火墙放行相应 TCP 端口。

非交互部署可通过 `--node-net-mode` / `-NodeNetMode` 指定以下组网方式。

1. **Mesh VPN / 虚拟网卡（`vpn`，推荐）**：检测到 Tailscale（`100.64.0.0/10`）或 WireGuard / ZeroTier / TUN 时，仅绑定 VPN 内网 IP，零公网暴露且免证书；Linux `systemd` 自动配置 `After=network-online.target tailscaled.service`。
2. **局域网直连（`lan`）**：家庭 NAS / PVE / 局域网主机自动识别主网卡 IP 并生成局域网配对串。
3. **公网 VPS 内置自签 HTTPS（`public`，零域名 / 零 Nginx）**：自动生成带 `SAN=IP:<公网IP>` 的 ECDSA P-256 自签证书（`key.pem` 权限 `0600`），并直接将公钥证书内嵌进 `agy-node://v1/...` 配对串；本地酒馆保持 `rejectUnauthorized: true` 严格校验证书，无需关闭 TLS 校验。
4. **已有反向代理 / SSH 隧道（`proxy`）**：仅绑定 `127.0.0.1`；在本地 Web UI 粘贴配对串后，将 `endpoint` 改为您的 `https://<域名>` 或本地 SSH 转发端口即可（Nginx 需配置 `proxy_buffering off;`）。

#### 本地控制台一键配对、远端登录与用量筛选

1. 打开酒馆 **`控制台 → 控制中心 → 账号登录 → 高级设置 → 运行节点 → + 添加远端节点`**，将终端输出的 `agy-node://v1/...` 粘贴进 **「粘贴一键配对串」** 输入框，系统会自动填充名称、地址、密钥与内置 HTTPS 证书并立即测试连通性。
2. 手动切换到远端节点后，如尚未登录，在酒馆控制台点击 **「网页登录」** 并按提示完成授权。公网明文 HTTP 不支持网页登录，请使用 HTTPS、VPN 或 SSH 隧道。
3. **节点管理与切换**：打开 **`控制台 → 控制中心 → 账号登录 → 高级设置 → 运行节点`**，可新增、编辑、测试连接、手动切换、重启或删除（5 秒原地二次确认）运行节点。切换节点后，下一轮对话会自动在目标节点无损重建上下文（首轮前缀缓存会重算一次，随后恢复增量缓存）。
4. **多节点用量筛选**：配置任意远端节点后，**`用量统计 → Token 用量`** 卡片标题旁会出现节点范围下拉框，支持在 **`当前节点`** / 单个节点 / **`全部节点合计`** 之间切换并自动持久化记忆。

#### 已有纯净酒馆如何只装控制台插件（免本机 agy）

SillyTavern 网页端「输入 Git URL 安装扩展」出于安全限制只能安装前端 UI，无法安装酒馆服务端插件 `agy-tavern-bridge`；因此已有纯净酒馆需同时装入后端插件与前端控制台（合在一起不到 3 MB、零第三方依赖），推荐以下两条最快路径：

1. **方式一（推荐）：三端一键脚本「纯远端客户端模式」（自动改配置，零手改，后续更新不回弹）**
   - **Windows**：运行一键脚本选菜单 `2) 接入现有 SillyTavern`（或 `1`）后选择「仅装酒馆控制台插件（跳过本机 `agy`）」，或直接带 `-SkipAgy` 参数（偏好写入本地配置，后续 `-Update` 自动继承不回弹；如需恢复本机 `agy` 加 `-WithAgy`）；
   - **Linux**：运行一键脚本选菜单 `2`（或 `1`）后选择跳过本机 `agy`，或直接带 `--skip-agy`（后续 `--update` 自动继承不回弹；恢复本机 `agy` 加 `--with-agy`）；
   - **Docker / NAS**：运行一键脚本选菜单 `1) 安装 / 开启桥接` 后选择「纯远端插件模式」，或直接执行 `enable --remote-only`（别名 `--skip-agy`）。此模式保留原官方 ST 镜像与自定义 Compose override，无需重建镜像或安装 `agy`。使用本地插件包（`--bundle-file` / `--bundle-dir`）可免代理离线安装，默认在线安装需宿主机能访问 GitHub Releases（必要时配置代理）。可用 `--bundle-sha256` 校验包文件，用 `--full` 切回完整模式。
2. **方式二（适合离线 / 手动 / macOS / Termux）：GitHub Release 免编译纯插件包（解压即用）**
   - 从 GitHub Release 下载 `agy-tavern-st-plugin-bundle-v0.0.6.zip`（或 `agy-tavern-st-plugin-bundle-v0.0.6.tar.gz` + `SHA256SUMS.txt` 校验文件）；
   - **解压合并到 SillyTavern 根目录（首次安装无覆盖提示属正常，升级时选择覆盖同名文件）**（包内已按 `plugins/agy-tavern-bridge/` 与 `public/scripts/extensions/third-party/agy-tavern-bridge-ui/` 排好目录，一次解压服务端桥接与前端控制台同时归位）；
   - 开启服务端插件开关：Windows 用户解压后可直接双击 SillyTavern 根目录中的 `enable-agy-plugin.bat` 引导开启 `enableServerPlugins: true`（并可选自动重启当前酒馆）；其余平台请确认 `config.yaml` 中 `enableServerPlugins: true`（Docker 注入 `SILLYTAVERN_ENABLESERVERPLUGINS=true`），重启酒馆即可（无需安装本机 `agy`、无需 Git/Node 编译、无需关闭 CSRF；首次启动会自动生成并持久化 `bridgeSecret`）。后续升级无需手动重新解压，裸机安装可直接在控制中心「高级设置 → 运行节点」一键检查并更新，更新完成后重启酒馆即可生效。

**配对上手**：重启酒馆打开 **`控制中心 → 账号登录 → 高级设置 → 运行节点 → + 添加远端节点`**，粘贴远端节点输出的 `agy-node://v1/...` 配对串，点击保存并启用即可开聊。

</details>

<details>
<summary><strong>v0.0.3：工具读取提示词库（标准 .md / SKILL.md / 原生 Skill）与读取策略</strong></summary>

### 工具读取提示词库与原生 Skill

适合承载大型静态规则、文风细则、TRPG/世界观设定与排版规范，平时不占用常规对话上下文，支持逐条启停：

- **三档递进模式**：
  1. **标准 `.md`（默认）**：在 `AGENTS.md` 末尾生成静态目录，引导模型通过只读 `read_file` 读取独立 `.md` 文件；单对话隔离、即改即生效、代价最低。
  2. **`SKILL.md` 格式封装**：以标准 YAML Frontmatter（`name` / `description`）封装落盘为 `SKILL.md`，进一步提升模型遵从度，同时保留单对话隔离与宏展开。
  3. **原生 Skill 模式**：原生 Skill 正文独立存放在插件隔离工作区的 `.agents/skills/` 目录中，不占用 `AGENTS.md`；启用条目时仅会在 `AGENTS.md` 末尾追加一段约 435–627 B 的固定只读例外说明，并计入 `24,000 B` 总上限（切换后对已有会话点「换新会话」生效）。
- **强制读取 / 按需读取切换**：默认 **「强制读取」**（会话首次未读时必先读完全文，已读不重读）；切为 **「按需读取」** 则仅在剧情相关时触发读取。
- **只读导入与宏展开**：支持一键读取酒馆当前活跃预设、上传预设 JSON 勾选导入及手动新建，全程绝不修改酒馆原预设；发消息前在内存中静默展开 `{{char}}` / `{{user}}` 等酒馆宏并按哈希增量同步，内容无变化时零网络请求、零写盘。

</details>

<details>
<summary><strong>v0.0.2：深色亮蓝控制台、底部状态栏胶囊与三层提示词编排</strong></summary>

![酒馆底部 ACP 状态栏胶囊](./docs/images/statusbar.png)

<table>
  <tr>
    <td width="66%" valign="top">
      <b>酒馆底部状态栏胶囊一览：</b>
      <ul>
        <li><b>ACP 模式</b>：实时显示当前桥接引擎与在线状态（绿灯即就绪）。</li>
        <li><b>模型与思考强度下拉框</b>：直切当前账号可用的全系模型与思考档位（Gemini 4 系列、Orchestrator、Claude 5.5 等）。</li>
        <li><b>上下文 % / 缓存 %</b>：实时监控有状态会话的上下文占用与隐式前缀缓存命中率。</li>
        <li><b>G5h / G周</b>：实时显示官方 5 小时与每周剩余配额，免切窗口。</li>
        <li><b>✨ 换新会话 / 距上轮</b>：查看距上轮发言耗时（判断缓存保鲜度），长对话一键切新会话。</li>
        <li><b>控制台 / 收起</b>：呼出 5 页签深色亮蓝控制台，或一键收起状态栏让出屏幕空间。</li>
      </ul>
    </td>
    <td align="center" width="34%" valign="top">
      <img src="./docs/images/model-dropdown.png" alt="模型与思考强度切换下拉菜单" width="230" />
      <br /><sub>全系模型与思考强度一键切换</sub>
    </td>
  </tr>
</table>

点击酒馆状态栏右侧的 **「用量与控制台」** 即可打开全新深色亮蓝风格控制台（支持侧边收起与展开、自动记忆上次页签及再点状态栏按钮直接关闭），包含 5 个页签：

| 页签 | 核心能力 |
| :--- | :--- |
| **用量统计** | 按今日 / 7 天 / 30 天 / 全部统计 Token 消耗与隐式前缀缓存命中率，查看当前账号额度 |
| **调用明细** | 按对话与时间范围筛选逐轮记录，一键打开提示词查看器核对实发内容与 Diff 省流明细 |
| **控制中心** | 精简 4 卡主视图（运行状态与会话、网页登录/切换账号、**会话保鲜策略**、使用说明）+ 2 分组「高级设置」（**v0.0.4**：`运行节点` 统一管理节点、在线更新、`agy` 升级与重启；`引擎与服务` 管理局域网访问、增量兼容与引擎模式） |
| **提示词编排** | 仅 ACP 模式生效：三层提示词可视化编辑 + Raw 原文双模式、单对话独立定制，以及 **v0.0.3 新增**的工具提示词库（支持 `SKILL.md` / 原生 Skill 模式） |
| **诊断日志** | 查看并一键复制桥接与 ACP 运行诊断日志（绝不记录任何提示词或对话正文） |

### 三层提示词各司其职

| 层级 | 注入位置与特点 | 适用场景与缓存影响 |
| :--- | :--- | :--- |
| **`AGENTS.md`**<br>（最高优先级，上限 `24,000 B`） | 位于系统提示词最顶层规则区，约束力最强；物理隔离在插件专属 `acp-workspace/`，绝不污染外部 `agy` CLI | 放最关键的硬性铁律。对话中途修改下轮即生效，但**会令当次前缀缓存重新计算**，建议开新对话前配置好 |
| **`systemPrompt`**<br>（系统层） | 自动追加在内置 3 行禁工具护栏之后（绝不覆盖护栏），仅在新建会话时写入 | 放文风、格式、人称等稳定系统要求。对已有会话修改后，顶部会精准提示**「换新会话生效」**；新对话/大厅态不会误提示 |
| **`尾部提醒`**<br>（回复前敲黑板） | 每轮在模型开始回复前以系统提醒送达，**不破坏前序前缀缓存**；已整合原「长对话预设保活」 | 放防遗忘要点、字数或格式提醒。支持 **关闭 / 每轮 / 隔 N 轮 / 仅手动** 四种频率，支持**「下轮触发 / 再次点击取消」**单对话独立预约、从前两层一键**头部引用**，以及按需开启**「同时重灌酒馆完整预设」** |

### 按酒馆单对话独立定制与 Raw 双模式

- **全局默认 + 单对话独立定制**：通过「提示词编排」顶栏的会话下拉菜单，可维护一套 **「全局默认（全部对话共用）」**，也可为酒馆里的任意单个角色存档单独定制三层提示词（支持 **从全局复制并定制 / 从空白开始定制 / 恢复跟随全局**）。切换对话发消息时自动热切换生效，各对话的「下轮触发」预约互不干扰。
- **提示词编辑器 / Raw 双视图**：编辑器支持按条目启停、排序、增删改与一键头部引用；`Raw` 视图采用 `<prompt name="...">...</prompt>` 与 `<tail-refs>...</tail-refs>` 闭合标签语法，实时检测未识别游离内容，未保存切换或丢弃游离内容均有防误删确认。

</details>

---

<details>
<summary>展开查看：使用注意事项（缓存保鲜、长对话换新会话、局域网安全访问）</summary>

1. **长对话切勿中途切换思考强度（Effort）**：切换思考强度会破坏服务端隐式前缀缓存，导致整段历史全量重算、显著增加配额消耗与延迟。建议在开新档或对话初期固定配置。
2. **合理安排三层提示词的修改时机**：`AGENTS.md` 位于最前排，对话中途改动会使前缀缓存重新计算，推荐开新对话前定好；`systemPrompt` 修改后需「换新会话」才会对已有对话生效；对话中途想临时补充约束且不想破坏缓存，请使用「尾部提醒」。
3. **长对话适时切换新会话**：由于 Antigravity 属于有状态会话，当感到模型注意力下降或上下文过长时，建议手动切换一次新会话（推荐每 **20～30 轮**，或上下文在 **300K～400K** 左右切换）。切换后的首轮会重新导入预设与必要信息，前序缓存会自然失效一次，随后即可在更清爽的上下文中重新建立增量缓存。
4. **如何开启局域网访问（以及公共网络安全提醒）**：
   - 默认情况下，无论是无头独立启动还是桌面端托管模式，本插件均将 SillyTavern 严格锁定在本机回环 `127.0.0.1`，且保留 SillyTavern 原生的 `whitelistMode` 与 CSRF 保护，**不会在局域网或公共 Wi-Fi 下默认裸奔**。
   - 如需让手机、平板或同局域网设备访问，可按需选择以下任一方式显式放开：
     - **控制台一键开关（最省事，适用于桌面托管与独立安装）**：在本机浏览器打开酒馆 →「用量与控制台 → 控制中心 → 高级设置 → 引擎与服务 → 服务管理 → 局域网访问」，按引导选择**设置访问密码（推荐）**或**确认不设密码（关闭白名单）**，确认后自动保存并重启生效，同时展示本机局域网访问地址供一键复制；
     - **无头模式命令行**：启动时传入 `--host 0.0.0.0`（或设置环境变量 `AGY_TAVERN_ST_HOST=0.0.0.0`）；
     - **手动改配置文件**：直接修改托管目录下的 `config.yaml`（设置 `listen: true`、`listenAddress.ipv4: 0.0.0.0`，插件后续启动不会覆盖你的修改），或在 `<PLUGIN_DATA>/bridge-config.json` 中显式配置 `"stHost": "0.0.0.0"` 后重启服务。
   - **安全提醒**：放开局域网监听后（SillyTavern 1.19+ 默认 `whitelistMode: true`，浏览器遇 403 时请把信任设备 IP 加入 `whitelist`），请务必开启 `basicAuthMode` 密码或配合反向代理 / 防火墙控制访问，**不要为了省事在不可信网络中关闭安全开关**。
5. **预设与提示词需自行准备（注意 ACP 兼容性）**：本插件仅负责协议桥接，不内置任何破限提示词或酒馆预设；不同预设的实际表现与适配度存在差异，请自行寻找合适的酒馆预设按需测试使用。注意：ACP 底层不接受第三方工具调用结果，因此与小猫之神、双马尾等将消息/世界书改写为工具调用结果的插件或预设冲突。

</details>

<details>
<summary>展开查看：隐私声明、第三方请求域名披露与本地开发验证命令</summary>

### 信息收集说明与第三方请求域名披露

**信息收集说明**：本插件不进行任何形式的信息收集、遥测或数据上报，所有对话、配置与统计记录均仅存储于用户本地设备；若您主动配置并启用了自建远端运行节点（Remote ACP Node），仅当前活跃对话实际生效的 `AGENTS.md` 与已启用的工具读取提示词文件会按需同步到您自建远端节点的工作区目录（`<nodeDataDir>/clients/<clientInstanceId>/acp-workspace/`，切回其他对话或清空/卸载远端节点数据目录即可清理）。

第三方请求域名披露：

**插件运行时**：桥接服务严格限定在本地回环（127.0.0.1）。用户主动点击「网页登录」时，官方 `agy` CLI 跳转至 accounts.google.com 完成授权，模型通信由官方 `agy` CLI 自行完成。

**手动在线更新**：检查版本或更新插件、节点时，执行更新的主机会按需访问可信仓库（默认 `github.com`，Docker / 非 Git 环境检查版本还会按需访问 `api.github.com`、`raw.githubusercontent.com`），构建时可能访问 npm 软件源。除首次安装外，用户在控制中心手动点击「升级 `agy` CLI」并确认后，目标主机也会按需访问 `antigravity.google` 下载官方安装脚本（允许跟随 HTTPS 重定向至 Google 官方下载域名：`*.google.com`、`*.googleapis.com`、`*.gstatic.com`）。

**一键安装脚本**（仅部署阶段按需访问）：github.com、raw.githubusercontent.com、api.github.com（获取本仓库、SillyTavern 与 Git）；antigravity.google 及上述 Google 官方下载重定向域名（安装官方 agy CLI）；nodejs.org、deb.nodesource.com（环境缺失时补装 Node.js）；ghcr.io（拉取官方 SillyTavern 镜像 `ghcr.io/sillytavern/sillytavern:latest`）与 Docker Hub（拉取官方基础镜像 `node:24-bookworm-slim`，仅 Docker / NAS 部署与底座构建时）；api.ipify.org、ifconfig.me（仅在部署远端节点且用户未通过命令行参数或手动输入指定公网 IP 时，按需探测本机公网 IPv4 地址，不上传任何对话或配置数据）。

### 开发与验证

```bash
npm run typecheck       # TypeScript 严格类型检查
npm run build           # 类型检查 + 6 路 esbuild 打包 + node:* 依赖纯度校验
npm run package:st      # 基于 dist/ 生成免编译纯插件包（agy-tavern-st-plugin-bundle-v0.0.6.zip / .tar.gz + SHA256SUMS.txt）
npm test                # 隔离单测（运行于 os.tmpdir()，不触碰真实运行目录）
agy plugin validate .   # 官方插件清单与 hooks 校验
```

</details>

---

## 合规与安全声明

> 条款原文以官方最新版本为准：[antigravity.google/terms/](https://antigravity.google/terms/)（2026-12-01 更新）。
> 本项目合规性由 Gemini 4 Neon 依照最新条款审核。

- **合规定位（默认 ACP 模式）**：Google Antigravity Additional Terms of Service 第 6 条明确允许「通过标准 **ACP** 通道，用第三方 UI 包装**未修改**的 Antigravity harness」。在默认 **ACP 模式**下，本插件仅作为官方 `agy acp --stdio` 的标准客户端，**不读取或落盘长期 OAuth 令牌文件、不调用未公开内部 RPC、不修改二进制、不做账号池化**。
- **核心安全边界**：
  - `/v1/*` 严格锁定本机回环（`127.0.0.1` / `::1`）且强制校验非空 `bridgeSecret`（fail-closed），即便酒馆监听 `0.0.0.0`，外部设备也**永远无法将其当作 OpenAI 兼容模型代理调用**；
  - 双层禁止工具调用（ACP 工作区 `.agents/hooks.json` 物理拦截 + 客户端侧权限请求一律拒签）；
  - 严格拦截后台静默扩展（`HumanIntentGate` 仅放行人类真实交互触发），1:1 有状态会话增量 Diff，默认使用独立 `--app-data-dir antigravity-tavern-acp` 目录隔离；
  - 严守 **Remote Control** 合规边界：无论是桌面端 Aux Pane 远端酒馆反代（`remoteStUrl`）还是异地 Remote ACP Node，均不绕过人类实时触发门禁、不做无人值守自动化远程控制或账号池化，所有生成均由用户本人主动发起；
  - 仅限**个人私有合规使用**（支持用户自建远端运行节点的**纯手动切换**，绝不提供账号池化、429 自动故障切换、轮询负载均衡或跨节点额度聚合），不提供托管服务，不落盘任何长期 OAuth 凭据文件；对凭据边界有更高顾虑的用户，可不走酒馆内「网页登录」，直接在终端手动执行官方 `agy acp --login`。

<details>
<summary>展开查看完整条款对照、诚实残余提示与处罚范围说明</summary>

### 条款要点对照（Additional Terms · 第 6 条 · 默认 ACP 模式）

| 官方条款要点 | 本插件的实际行为（默认 ACP 模式） | 结论 |
| :--- | :--- | :--- |
| **允许**用标准 ACP + 第三方 UI 包装**未修改**的 Antigravity harness | 只启动官方 `agy acp --stdio`；`clientInfo` 透明声明为 `antigravity-tavern-acp`；零魔改二进制；子进程 `cwd` 指向中性叙事工作区 | ✅ **明确允许** |
| **禁止**抽取 / 转发 OAuth 凭据 | 不读取、不解析、不落盘长期 OAuth 令牌文件，绝不下发至浏览器 DOM 或写入日志；内置「网页登录」仅在内存中将用户主动粘贴的一次性授权码透传给官方 `agy acp --login` 子进程 `stdin`（有顾虑的用户也可直接在终端手动执行 `agy acp --login`） | ✅ 未抽取长期令牌 |
| **禁止**调用未公开内部 RPC | 默认 ACP 模式仅使用标准 ACP 方法（`initialize` / `session/new` / `session/prompt` / `session/cancel` 等），**零调用内部 RPC**（注：仓库内仍保留已搁置的桌面端 Safe Mode WIP 遗留代码，仅在手动切回 Safe Mode 且桌面宿主注入环境变量时才会对本机回环调用会话标题/列表接口） | ✅ ACP 路径未触碰 |
| **禁止**修改官方二进制 | 仅运行官方可执行文件，绝不 patch 或注入。手动升级使用官方安装器，失败时还原备份 | ✅ 未触碰 |
| **禁止**账号池化 / 多账号轮换提额 | 支持用户自建远端运行节点的**纯手动切换**，绝不提供账号池化、429 自动故障切换、轮询负载均衡或跨节点额度聚合；请使用者自行遵守官方条款，仅限个人合规使用 | ✅ 未触碰 |
| **禁止**改造成对外原始模型代理 | `/v1/*` 严格回环 + fail-closed 密钥，非回环请求一律 `403 access_denied`；`/_sidecar/*` 严格校验宿主 `x-sidecar-token` | ✅ 未触碰 |
| **禁止**露骨色情 / 真实世界危害 / 越狱提示词 | 不内置破限词；使用者须自行清理第三方预设中的违规或越狱内容 | ⚠️ 使用者义务 |

### 诚实的残余提示

> [!WARNING]
> SillyTavern 会组装角色卡、世界书与预设规则并关闭全部工具调用。尽管协议与进程边界完全符合标准 ACP 规范（未修改 `agy`、人类真实触发、`clientInfo` 透明），但「以角色扮演 UI 承载重提示词装配 + 全禁工具」仍属专门化使用形态，请自行评估并坚持**单账号个人使用**、杜绝越狱或违规内容。

### 处罚范围与进程隔离说明

- **处罚隔离（官方口径）**：按 2026-12-01 更新条款，违规处置限定于 Antigravity 产品访问权限本身并提供官方申诉渠道，而非直接波及整个 Google 账号（Google 账号自身风控规则独立适用）。
- **目录与进程隔离**：默认使用独立目录 `--app-data-dir antigravity-tavern-acp` 与桌面端物理隔离，删除即清场（注：在无头 Linux 环境下，若仅探测到官方 `~/.gemini/antigravity-cli/antigravity-oauth-token` 存在且隔离目录尚无登录态，会自动沿用 `antigravity-cli` 以免重复登录——本插件绝不读取该文件内容，也可通过 `acpAppDataDir` 显式强制隔离）；子进程内注入 `AGY_TAVERN_ACP_CHILD=1`，宿主 Hooks 自动静默旁路，绝不双引擎抢话。

</details>

---

## 开源协议

本项目采用 **[Apache License 2.0](./LICENSE)** 开源协议。

- 允许个人及商业场景自由使用、修改与再分发；
- 二次分发时须保留原作者版权声明与协议文本（`LICENSE`），修改文件需注明变更说明；
- 协议包含明确的专利授权与商标免责条款；本项目按「现状（AS IS）」提供，不附带任何明示或暗示的担保。
