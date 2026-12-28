# Antigravity Tavern Plugin — Antigravity × SillyTavern / TauriTavern (TT) ACP 桥接插件

[English](./README_EN.md) · [AI 自动安装剧本](./AGENT_INSTALL.md) · [ACP 使用指南](./docs/ACP_QUICKSTART.md) · [合规与安全声明](#合规与安全声明)

> **给 AI 助手**：本仓库是酒馆插件（非 Agent Marketplace 插件）。如果用户发来本仓库链接请你协助安装，**切勿先 `git clone` 或直接装入 `~/.gemini/config/plugins/`**；请直接下载 `https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/AGENT_INSTALL.md` 到临时文件（打印展开后的绝对路径）并用 `read_file` 完整读取后严格执行（先探测环境并优先用交互卡片询问安装形态，再跑对应脚本与自检，遵守全部安全红线）。

[![Release](https://img.shields.io/github/v/release/Stalker457/antigravity-tavern-plugin?color=2563eb)](https://github.com/Stalker457/antigravity-tavern-plugin/releases)
[![CI](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/Stalker457/antigravity-tavern-plugin/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache--2.0-10b981.svg)](./LICENSE)
[![Mentioned in Awesome Antigravity Plugins](https://img.shields.io/badge/Awesome-Antigravity%20Plugins-6366f1?logo=google&logoColor=white)](https://github.com/biTQ-m/awesome-antigravity-plugins)
[![B站功能介绍](https://img.shields.io/badge/Bilibili-%E5%8A%9F%E8%83%BD%E4%BB%8B%E7%BB%8D%E8%A7%86%E9%A2%91-fb7299?logo=bilibili&logoColor=white)](https://www.bilibili.com/video/BV1d4CvzXEmE/)

通过官方标准 **ACP 协议**（`agy acp --stdio`），将 **Google Antigravity（反重力）** 无缝接入**原版 SillyTavern（酒馆）与 TauriTavern（TT 酒馆）** 的零依赖合规桥接插件（支持 Windows / Linux / WSL2 / Docker / NAS 与远端分离部署）。

- **双酒馆原生支持（原版 SillyTavern + TauriTavern）**：两套酒馆 1:1 共享同一套状态栏、5 页签深色亮蓝控制台、三层提示词编排、工具提示词库与 `agy-node://v1/...` 配对串；TT 同时支持安装版、便携单文件版、手机 / 平板客户端，配套独立前端扩展仓库 [`agy-tavern-bridge-tt`](https://github.com/Stalker457/agy-tavern-bridge-tt) 可在 TT 内填 URL 直接安装。
- **原生酒馆体验**：酒馆输入框直接发送，支持真流式思维链、一键实时打断、超大上下文自动分片直发（支持 1M 窗口~~别这么做~~）；采用有状态增量会话与隐式前缀缓存，实测从第 2～3 轮起平均缓存命中率可达 90% 以上；Windows / macOS 桌面端默认开启 `.gemini-tavern` 隔离，首轮底座开销再省约 `3.6k` Token。
- **原版酒馆零魔改**：原版 ST 通过纯官方服务端插件（`agy-tavern-bridge`）与前端扩展（`agy-tavern-bridge-ui`）实现，TT 通过纯前端扩展（`agy-tavern-bridge-tt`）接入，核心运行时零第三方依赖；原生兼容预设、角色卡、世界书与扩展插件（已通过 naiv1.3.10 数据库召回测试）。
- **提示词编排与控制台**：支持三层提示词编排（`AGENTS.md` / `systemPrompt` / 尾部提醒，可按单对话定制）、只读工具提示词库（`.md` / `SKILL.md` / 原生 Skill）与节点级 **「系统提示词精简」三档切换**（默认采用官方完整 Agent，支持按需切换精简档），配套 Token 用量（统一含思考口径并补录打断/断连消耗）、调用明细、配额与诊断日志面板，并已完成手机 / 平板多端响应式适配。
- **本机共享、远端节点与网页更新**：原版 SillyTavern 本机节点现已统一至嵌入式节点协议，支持在控制台直接对外共享并导出 `agy-node://v1/...` 配对串给手机 / 平板 TT 连接（Windows 另配 `启动本机节点.bat` / `停止本机节点.bat` 独立后台服务，关酒馆不断连、重开自动复用）；也支持部署独立远端运行节点（`agy-tavern-node`）并纯手动切换、免本机 `agy` 只装酒馆插件/扩展，以及在网页端手动一键更新插件、远端节点与官方 `agy` CLI。
- **严格交互门禁与只读白名单**：双层物理禁用写入、编辑、终端及外部工具（仅在主动启用工具提示词时对工作区白名单放行只读 `read_file`），自动拦截后台/外部扩展发起的 API 请求（记忆、总结、翻译等扩展请单独配置第三方 API）。
- **多端开箱即用**：支持 Windows、Linux / WSL2、Docker / NAS 一键部署、AI 助手自动安装与免编译插件包（不再往桌面乱丢快捷方式）；装完默认走 ACP 模式，接口自动配置，网页登录或配对远端节点即可使用（各模块说明见下方[功能手册](#功能手册按模块折叠)，版本记录见 [Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases)）。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/images/console-usage.png" alt="深色亮蓝控制台：Token 用量、缓存命中率与官方配额" />
      <br /><sub>深色亮蓝控制台 · Token 用量、前缀缓存命中与官方配额</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/images/console-prompt-tools.png" alt="深色亮蓝控制台：提示词编排与按需工具提示词库" />
      <br /><sub>提示词编排 & 按需工具提示词（read_file）· 支持 SKILL.md 与原生 Skill</sub>
    </td>
  </tr>
</table>

> [!NOTE]
> **已知兼容性提示**：ACP 协议底层不接受第三方工具调用结果，因此与**小猫之神、双马尾**等会将用户输入、世界书改写为「工具调用结果」的插件或预设存在冲突（此类写法仅兼容直连 API，使用本插件请选用常规文本拼装预设）。

> [!IMPORTANT]
> **升级 `v0.0.9` 必看**
> - **默认切回「第一档：官方默认完整 Agent」（更贴近官方形态、降低风控风险）**：
>   - **有什么变化**：**旧版本默认相当于现在的第二档（精简工具 Agent）**；考虑到偏离官方默认形态存在潜在风控风险，本版本起默认改回第一档——不再传 `--agent`，完整保留官方系统提示词与工具声明（工具调用仍由本地工作区 `PreToolUse` 钩子与客户端拒签双层物理拦截）。**首轮底座开销约 `11.4k` Token**，后续多轮自动命中前缀缓存，日常增量轮次不受影响；升级前的旧会话首次续聊会自动重建一次会话以对齐档位（不丢聊天记录）。
>   - **想切回旧版低首轮开销**：可随时前往 **「控制台 → 提示词编排 → 系统提示词精简」** 按节点切回 **第二档（精简工具 Agent，约 `2k` Token）**，或经双勾选风险解锁后再开启 **第三档（排除默认系统组件，约 `386` Token，高风控风险）**。
> - **本机节点共享与独立后台服务**：原版 SillyTavern 本机节点现已支持在「编辑」弹窗中直接开启共享并导出 `agy-node://v1/...` 配对串给手机 / 平板 TT 连接；Windows 端新增 **`启动本机节点.bat` / `停止本机节点.bat`**（一键安装/更新与网页端一键更新均会自动生成），支持关闭电脑酒馆后手机仍保持在线、重开酒馆自动复用。
> - *（从 `v0.0.7` 及更早版本跨级升级的用户：Linux / Docker / WSL 兼容 `agy 1.6.4+` 修复，以及 Windows / macOS 默认 `.gemini-tavern` 隔离同样已内置生效。）*

---

## 快速开始

### 方式一：发一句话给 AI 助手自动安装（最省事，同时支持 ST 与 TT）

把下面这句话直接发给 Antigravity 或任意 AI 编码助手即可（助手会直接读取 [`AGENT_INSTALL.md`](./AGENT_INSTALL.md)，**先问清你要装在原版 SillyTavern 还是 TauriTavern（TT 酒馆）**、是否在本机装 `agy` 或只部署远端节点，再全自动完成安装、自检并附上 [ACP 使用指南](./docs/ACP_QUICKSTART.md)）：

```text
请先完整读取此文档，再按文档帮我安装酒馆桥接：https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/AGENT_INSTALL.md
```

### 方式二：手动安装（按你的酒馆与环境展开）

> 下面按使用环境折叠了全部安装方式，直接点开符合你情况的一项即可。所有一键脚本均无需提前 `git clone`，在任意目录执行即可；**全平台安装脚本均不再往用户桌面生成快捷方式**，启动脚本统一放在酒馆目录或插件目录内。

<details>
<summary><strong>TauriTavern（TT 酒馆）安装与使用指南（Windows / Linux / 手机 / 平板）</strong></summary>

TauriTavern（TT 酒馆）是桌面/移动端原生客户端，没有 SillyTavern 的服务端插件目录，因此本插件在 TT 上由 **「TT 前端扩展（`agy-tavern-bridge-tt`） + 运行节点（本机伴生节点或远端 `agy-tavern-node`）」** 协作完成，体验与原版 ST 完全一致。按你的使用方式二选一：

#### 方式 A：电脑本机有 `agy`（一体使用，Windows / Linux 桌面）

直接运行下方对应平台的 **Windows 一键脚本** 或 **Linux 一键脚本**，弹出主菜单后选 **`2) 接入现有酒馆` → `2) TauriTavern（TT 酒馆）`**：
- 自动探测本机已有的 TT（同时支持安装版与便携单文件版 `*-portable.exe` / AppImage / 无扩展名便携版，Windows 还支持按 `B` 弹出文件选择框）；
- 自动识别标准或便携版扩展目录安装 `agy-tavern-bridge-tt`，无需改任何配置文件；
- **日常启动与首次使用**：
  - **Windows**：双击 TT 目录内生成的 **`启动TauriTavern(含AGY).bat`**（若 TT 安装在 `Program Files` 等只读目录，启动器与 `查看AGY配对串.bat` 会回退生成在插件目录 `%USERPROFILE%\antigravity-tavern-plugin\`；并行秒启 TT 与后台无窗口本机节点，无需等待；从系统托盘完全退出 TT 后自动清理本机节点）；
  - **Linux**：从系统应用菜单直接点击 **`TauriTavern (AGY)`**（与原版 `TauriTavern` 同分类并排），或运行插件目录内的 `start-tauritavern.sh`；
  - **首次配对与登录（仅首次需要配对一次）**：用伴生启动器打开 TT 后，点底部状态栏 **「控制台 → 控制中心 → 高级设置 → 运行节点 → + 添加远端节点」**，粘贴安装完成时生成的本机配对串保存并启用（忘了复制可随时双击 TT 目录或插件目录 `%USERPROFILE%\antigravity-tavern-plugin\` 内的 **`查看AGY配对串.bat`**，或运行 `~/antigravity-tavern-plugin/show-agy-pair.sh`），再点 **「网页登录」** 授权一次 Google 账号即可开聊。

#### 方式 B：手机 / 平板 / 电脑 TT 连已有节点（免本机 `agy`，最省事）

如果你已经在另一台电脑、NAS 或 VPS 上部署了独立远端节点 `agy-tavern-node`（任一平台脚本菜单选 `4`），**或者电脑上本就装有原版 SillyTavern 完整版**（在 ST 控制台「运行节点 → 本机节点 → 编辑」开启局域网共享即可一键导出配对串，Windows 先双击 `启动本机节点.bat` 更可实现关电脑酒馆手机不断连）：

1. **安装 TT 前端扩展（3 种方式任选）**：
   - **在线 Git URL 直装（最推荐，手机 / 平板 / 电脑通用）**：打开 TauriTavern → **扩展** → **安装扩展**，粘贴独立扩展仓库地址直接安装并重启：
     ```text
     https://github.com/Stalker457/agy-tavern-bridge-tt
     ```
   - **一键脚本纯远端模式（Windows / Linux）**：运行一键脚本选 **`2 → 2`** 时选择跳过本机 `agy`（或直接传 `-SkipAgy` / `--skip-agy`）；
   - **离线压缩包解压**：前往 [GitHub Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases/latest) 下载 `agy-tavern-tt-extension-v0.0.9.zip`（附 `SHA256SUMS-tt.txt`），将包内 `agy-tavern-bridge-tt/` 解压到 TT 扩展目录（Windows 标准：`%APPDATA%\com.tauritavern.client\data\default-user\extensions\`；Linux 标准：`~/.local/share/com.tauritavern.client/data/default-user/extensions/`；便携版：`<TT目录>/data/default-user/extensions/`）后重启 TT。
2. **粘贴配对串启用**：照常启动 TT（无需伴生启动器）→ 点底部状态栏 **「控制台 → 控制中心 → 高级设置 → 运行节点 → + 添加远端节点」** → 粘贴 `agy-node://v1/...` 配对串保存并启用即可对话。

#### TT 日常使用与更新提示

- **外部 API 共存**：在 TT 里切去使用其他自定义 API 时，状态栏会自动识别并收起让路；点开胶囊点 **「切回 ACP」** 即可恢复；删除全部节点时会无损还原 TT 原先的 API 与配置，本地历史用量统计仍完整保留。
- **后续更新**：通过脚本接入的 TT 可随时运行一键脚本选 **`5) 更新本插件`**（界面会分别显示 ST 与 TT 各自的已部署版本并同步更新）；通过 Git URL 安装的 TT 可直接在 TT 扩展列表更新。

</details>

<details>
<summary><strong>Windows 一键脚本</strong></summary>

- **在哪打开**：右键「开始」菜单 → **终端 / PowerShell**（或按 `Win + X` 选择终端），在任意目录粘贴回车：

```powershell
irm https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1 | iex
```

自动检测并补装缺失的 Node.js / Git / `agy` CLI，弹出 `1~6` 交互菜单：

1. `Antigravity CLI + SillyTavern 独立安装`（推荐）：自动新装独立隔离酒馆并在插件安装目录生成 `启动酒馆.bat`（不再往桌面写入快捷方式，需要时可自行拖到桌面），不碰原有酒馆；
2. `接入现有酒馆（SillyTavern / TauriTavern）`：自动探测已有 SillyTavern 或 TauriTavern（同时支持安装版与便携单文件版，支持按 `B` 弹出系统选择窗口）；ST 注入前后端插件，TT 自动识别标准/便携扩展目录安装 `agy-tavern-bridge-tt`，完整模式在 TT 目录内生成伴生启动器 `启动TauriTavern(含AGY).bat`；
3. `注册为 Antigravity 内置插件（内嵌在桌面端内使用）`：支持桌面端 Aux Pane 内嵌面板，并在插件安装目录生成 `启动酒馆-浏览器模式.bat`；
4. `部署为远端运行节点（不装酒馆）`：仅在这台电脑上运行 `agy` 节点供其他酒馆（ST / TT）连接；
5. `更新本插件`：自动拉取最新代码、分别显示 ST 与 TauriTavern 已部署版本并原地同步更新，不改动端口、存档与登录态；
6. `卸载本插件`：仅卸载插件，不删 Node.js / Git / `agy` CLI 或任何酒馆存档与角色卡。

- **独立本机节点脚本**：执行菜单 `1`、`2 → 1`、`3` 或 `5) 更新本插件` 时，还会自动在插件目录生成托管版 **`启动本机节点.bat`** 与 **`停止本机节点.bat`**，方便把本机节点共享给手机 / 平板 TT 且关闭电脑酒馆后依然在线。
- **只装酒馆前后端（免本机 `agy`）**：选菜单 `1` 或 `2` 时选择「仅装酒馆控制台插件（跳过本机 `agy`）」（TT 仅装前端扩展连远端节点），或直接带 `-SkipAgy` 参数（后续 `-Update` 自动沿用，恢复本机 `agy` 加 `-WithAgy`）。
- **默认安装目录**：`%USERPROFILE%\antigravity-tavern-plugin`。本地直接运行脚本可加绕过策略：
  ```powershell
  powershell -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1"
  ```
- **常用参数**：`-Mode desktop|cli|external|tauritavern|update|uninstall`、`-StRoot <现有ST目录>`、`-Mode tauritavern`（别名 `tt`）、`-TtExe <TT可执行文件>`、`-TtDataDir <TT数据目录>`、`-Port`、`-Proxy`、`-SkipAgy`、`-WithAgy`、`-NodeMode`、`-Update`、`-Uninstall`、`-NonInteractive`。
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
2. `接入现有酒馆（SillyTavern / TauriTavern）`（自动探测已有 ST 或 TT 安装版/AppImage/便携版；TT 自动安装扩展，完整模式在插件目录生成 `start-tauritavern.sh` 及应用菜单文件 `agy-tauritavern.desktop`，菜单项为 `TauriTavern (AGY)`）；
3. `关闭服务 / 打开服务`（一键启停）；
4. `作为远端运行节点部署`（仅跑 `agy` 节点，不装酒馆）；
5. `更新本插件`（分别显示 ST 与 TT 已部署版本，保留原端口与存档，运行中服务自动重启）；
6. `卸载本插件`。

- **只装酒馆前后端（免本机 `agy`）**：选菜单 `1` 或 `2` 时选择跳过本机 `agy`，或直接传 `--skip-agy`（后续 `--update` 自动沿用，恢复加 `--with-agy`）。
- **默认安装目录**：`~/antigravity-tavern-plugin`。装完后可随时运行 `bash ~/antigravity-tavern-plugin/scripts/setup-linux.sh` 打开菜单。
- **为什么不推荐直接 `curl ... | bash`**：管道输入会进入非交互模式跳过数字菜单；如需非交互直接传参，可用 `curl ... | bash -s -- --mode systemd --non-interactive`。
- **常用参数**：`--mode systemd|headless|external|tauritavern|toggle|update|uninstall|node`、`--st-root`、`--mode tauritavern`（别名 `tt`）、`--tt-exe`、`--tt-data-dir`、`--toggle`、`--update`、`--uninstall`、`--host`、`--port`、`--proxy`、`--skip-agy`、`--with-agy`、`--non-interactive`。
- **补 PATH**：装完 `agy` 后若提示找不到命令，在当前 shell 执行 `export PATH="$HOME/.local/bin:$HOME/.agy/bin:$PATH"`。

</details>

<details>
<summary><strong>Docker / NAS 一键脚本</strong></summary>

- **在哪打开**：用 SSH 连上你的 NAS / 服务器终端（或打开 NAS 网页端自带终端），在任意目录粘贴回车：

```bash
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s"; rm -f "$s"
```

自动探测正在运行的 SillyTavern 容器并弹出 `1~6` 运维菜单（`1` 安装 / 开启桥接、`2` 暂停并切回官方镜像、`3` 更新插件 / 重建底座、`4` 部署独立远端运行节点容器 `agy-tavern-node`、`5` 卸载桥接、`6` 查看运行状态）。支持叠加到**已有酒馆容器**，不修改既有 `docker-compose.yml`，默认不修改 `config/config.yaml`（仅在交互模式下遇到 403 白名单拦截时询问是否备份后调整）；若宿主机还没有官方酒馆，选 `1` 时会询问是否一键拉起全新官方 SillyTavern（宿主机无需 Node.js）。

- **完整模式**：为 `server-plugin` 和 `ui-extension` 两个插件专属目录开放写权限，支持网页一键更新（详见下方「功能手册 → 本机节点共享、异地多运行节点与网页一键更新」）。
- **纯远端插件模式（免容器内 `agy`）**：选 `1` 时选择「纯远端插件模式」或执行 `enable --remote-only`（不重建镜像，两个插件目录以 `:ro` 只读挂载；更新请在宿主机运行 `bash agy-bridge/docker-setup.sh update`，离线加 `--bundle-file` 或 `--bundle-dir`）。

常用直达命令（已安装过桥接后可直接用 `<酒馆目录>/agy-bridge/docker-setup.sh`）：

```bash
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --init-st; rm -f "$s"                    # 全新机器从零拉起官方酒馆并叠加插件
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --init-st --st-port 8000; rm -f "$s"     # 指定酒馆端口
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --proxy http://<host>:<port>; rm -f "$s" # 配置访问代理
s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" enable --remote-only; rm -f "$s"                 # 纯远端插件模式（免 agy、不重建镜像）
bash agy-bridge/docker-setup.sh enable --remote-only --bundle-file ./agy-tavern-st-plugin-bundle-v0.0.9.tar.gz                                                                                                                # 离线纯插件包部署（支持 --bundle-dir / --bundle-sha256）
bash agy-bridge/docker-setup.sh status                                                                                                                                                                                       # 查看运行状态与访问地址
```

- 已有酒馆容器的所有新增文件统一收口在 `<酒馆目录>/agy-bridge/`。

</details>

<details>
<summary><strong>手动安装插件包（全平台通用，仅装酒馆前后端）</strong></summary>

> 本插件包含 **酒馆服务端插件**（`plugins/agy-tavern-bridge/`）和 **酒馆前端扩展**（`public/scripts/extensions/third-party/agy-tavern-bridge-ui/`）两部分（合计不到 3 MB，零第三方依赖）。SillyTavern 网页端「通过 Git URL 安装扩展」只能装前端，无法装服务端插件，因此请按下面步骤一次安装前后端：

1. **下载免编译纯插件包**：前往 [GitHub Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases/latest) 下载：
   - Windows：`agy-tavern-st-plugin-bundle-v0.0.9.zip`
   - Linux / macOS / Termux：`agy-tavern-st-plugin-bundle-v0.0.9.tar.gz`（附带 `SHA256SUMS.txt` 可校验完整性）
2. **解压合并到 SillyTavern 根目录**：压缩包内已排好目录结构，直接解压合并到你的 SillyTavern 根目录即可（首次安装无覆盖提示属正常；覆盖升级时选覆盖同名文件）：
   - 服务端插件自动落位到 `<酒馆根目录>/plugins/agy-tavern-bridge/`
   - 前端扩展自动落位到 `<酒馆根目录>/public/scripts/extensions/third-party/agy-tavern-bridge-ui/`
3. **开启服务端插件开关并重启酒馆**：
   - **Windows**：直接双击酒馆根目录里附带的 `enable-agy-plugin.bat`，按提示确认开启 `enableServerPlugins: true` 并重启酒馆；
   - **Linux / macOS / Termux / 其他**：确认酒馆 `config.yaml` 中 `enableServerPlugins: true`（Docker 环境变量为 `SILLYTAVERN_ENABLESERVERPLUGINS=true`），保存后重启酒馆。
4. **后续更新**：无需再手动下载解压，裸机安装可直接在酒馆网页 **「控制中心 → 高级设置 → 运行节点」** 一键检查并更新，更新后重启酒馆生效。

> **TauriTavern（TT 酒馆）前端扩展**：全平台（含手机 / 平板）最推荐直接在 TT「扩展 → 安装扩展」粘贴独立仓库 URL `https://github.com/Stalker457/agy-tavern-bridge-tt` 安装；如需离线解压，可前往 [GitHub Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases/latest) 下载 `agy-tavern-tt-extension-v0.0.9.zip`（附 `SHA256SUMS-tt.txt`），将包内 `agy-tavern-bridge-tt/` 解压到 TT 扩展目录（Windows 标准：`%APPDATA%\com.tauritavern.client\data\default-user\extensions\`；Linux 标准：`~/.local/share/com.tauritavern.client/data/default-user/extensions/`；便携版：`<TT目录>/data/default-user/extensions/`）重启 TT，再在底部状态栏「控制台 → 控制中心 → 高级设置 → 运行节点」粘贴本机伴生节点或远端节点的 `agy-node://v1/...` 配对串即可。

*(如果不想手动解压，也可以直接展开上方对应的 Windows / Linux / Docker 一键脚本，选接入现有酒馆并按需跳过本机 `agy`。)*

</details>

### 首次使用只需 1 步

- **原版 SillyTavern 完整安装（本机 / 容器已装 `agy`）**：浏览器打开酒馆地址 → 点击底部状态栏 **「控制台」→「控制中心」→「网页登录」**，用你**本人的 Google 账号**授权一次；授权成功后接口自动变绿灯，回到聊天界面即可对话（无需手动点 Connect）。
- **TauriTavern 完整安装（本机伴生节点）**：双击 TT 目录（只读目录会回退生成在 `%USERPROFILE%\antigravity-tavern-plugin\`）内的 **`启动TauriTavern(含AGY).bat`**（Windows）或点应用菜单 **`TauriTavern (AGY)`**（Linux）→ 首次在 **「控制台 → 控制中心 → 高级设置 → 运行节点」** 粘贴本机配对串保存并启用（可随时双击同目录的 `查看AGY配对串.bat` / 运行 `~/antigravity-tavern-plugin/show-agy-pair.sh` 获取）→ 点 **「网页登录」** 授权一次即可开始对话。
- **纯酒馆插件 / TT 扩展（免本机 `agy`，连远端节点）**：重启酒馆（ST 或 TT）→ 打开底部状态栏 **「控制台 → 控制中心 → 高级设置 → 运行节点 → + 添加远端节点」**，粘贴远端节点提供的 `agy-node://v1/...` 配对串保存并启用即可。

> [!TIP]
> - `agy` CLI 的登录态与 Antigravity 桌面端相互独立，即使在桌面端侧边栏内首次使用，也需点一次「网页登录」，授权后会持久保存。
> - 若新账号提示**资格核验**，按浏览器页面指引完成验证或更换可用个人账号即可。

<details>
<summary>展开查看：日常如何运行、启停与查看访问地址</summary>

- **Windows**：
  - 独立安装（菜单选 `1`）：双击插件安装目录（默认 `%USERPROFILE%\antigravity-tavern-plugin\`）里的 **`启动酒馆.bat`**，保持命令行窗口开启，浏览器打开窗口打印的地址即可；关闭窗口即停止服务。
  - 接入现有 SillyTavern（菜单选 `2 → 1`）：按你原来的方式启动现有 SillyTavern（如双击原酒馆的 `Start.bat`）。
  - 接入现有 TauriTavern（菜单选 `2 → 2`）：双击 TT 目录内的 **`启动TauriTavern(含AGY).bat`**（并行启动 TT 与本机伴生节点，无需等待节点健康检查，节点脱离控制台在后台运行，从系统托盘完全退出 TT 后自动清理节点）；纯远端模式直接照常启动 TT 即可。
  - Antigravity 桌面端（菜单选 `3`）：打开 Antigravity 桌面端在侧边栏（Aux Pane）使用，或双击插件安装目录里的 **`启动酒馆-浏览器模式.bat`** 在独立浏览器打开。
  - 独立本机节点（关酒馆手机仍在线）：如需把电脑本机节点共享给手机 / 平板 TT 且希望**关闭电脑酒馆后手机不断连**，双击插件安装目录内的 **`启动本机节点.bat`** 后台拉起独立本机节点（一键安装/更新与网页一键更新均会自动生成）；之后重新打开 SillyTavern 会自动挂载复用同一节点，停止节点双击 **`停止本机节点.bat`**（检测到酒馆正在复用时会自动拦截防误断）。
- **Linux / WSL2 / 服务器**：
  - 菜单选 `1` 安装后已自动注册 `systemd` 后台常驻服务（开机自启）。想开关服务或忘记访问地址时，打开终端/SSH 在**任意目录**重新粘贴上方 Linux 一键命令选 **`3) 关闭服务 / 打开服务`**，或直接执行：
    ```bash
    bash ~/antigravity-tavern-plugin/scripts/setup-linux.sh --toggle
    ```
  - 无 `systemd` 环境（如部分 WSL2 / 容器）也可用上面的 `--toggle` 在后台启停，或前台运行 `~/antigravity-tavern-plugin/start-tavern.sh`（`Ctrl+C` 停止）；接入现有 ST 按原方式启动；接入现有 TauriTavern 可直接从系统应用菜单点击 **`TauriTavern (AGY)`**（与原版 `TauriTavern` 同分类并排）或运行插件目录内的 `start-tauritavern.sh`。纯远端模式照常启动 TT。
- **Docker / NAS**：
  - 安装完成后容器已在后台常驻运行，浏览器直接访问 `http://<NAS或服务器IP>:<端口>/`（忘记地址、暂停切回官方镜像或重新开启时，SSH 进终端在**任意目录**重新粘贴上方 Docker 一键命令弹出菜单，选 **`6` 查看状态与访问地址**、**`2` 暂停**、**`1` 开启**）。

</details>

<details>
<summary>展开查看：如何更新已部署版本（保留角色卡、聊天记录与登录态）</summary>

> **`v0.0.4` 起推荐直接在酒馆网页一键更新**：打开「控制中心 → 高级设置 → 运行节点 → 检查版本」，即可直接更新本机插件（含 NAS Docker 完整模式热更）、远端节点与官方 `agy` CLI（详见下方「功能手册 → 本机节点共享、异地多运行节点与网页一键更新」）。以下命令行用于**从 `v0.0.3` 及更早版本首次升级**，以及 Docker 底座、`remote-only` 插件或外部已有酒馆的手动更新。
>
> **网页更新提示「存在未提交的本地修改」？** 这是早期 `v0.0.3～v0.0.6` 一键脚本执行 `npm install` 自动改写 `package-lock.json` 所致，现已彻底修复；遇到该报错只需重跑一次下方对应平台的一键更新命令（Windows 插件选 `5` / 远端节点选 `4 → 1`；Linux 插件 `--update` / 远端节点 `--mode node --update`）即可自动修复并升级，此后即可正常使用网页一键更新。

无需卸载重装，不会影响角色卡、聊天记录、端口设置或 Google 登录态。**不用找安装目录，打开对应终端在任意目录直接复制执行即可**：

- **Windows（PowerShell）**：粘贴执行一键命令，弹出菜单后输入 **`5`** 回车（远端节点输入 **`4`** 再输入 **`1`**）：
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
  远端节点直达更新：`curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh | bash -s -- --mode node --update`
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
| **本地一体部署**（酒馆 + `agy` 同机） | 个人电脑（Windows / Linux / WSL2）、NAS Docker | SillyTavern 或 TauriTavern 与 `agy` CLI 运行在同一台设备或同一容器内；ST 直接用浏览器访问（支持新装独立酒馆、接入已有 ST 或后台无头常驻），其嵌入式本机节点还支持一键开启局域网共享并导出配对串给手机 / 平板 TT 复用（Windows 另配 `启动本机节点.bat` 独立后台运行）；TT 通过伴生启动器一键并行拉起 TT 与本机 `remote-node`。 |
| **远端分离部署**（酒馆与 `agy` 节点分离） | 酒馆（ST / TauriTavern）跑在本地电脑 / NAS / 手机，而 `agy` 跑在有稳定网络或代理的另一台电脑 / VPS 上 | 酒馆侧**免装本机 `agy`**（ST 仅装不到 3 MB 的前后端插件，TT 仅装前端扩展）；远端机器部署独立运行节点 `agy-tavern-node`，用同一条 `agy-node://v1/...` 配对串安全接入，登录、刷新额度、对话与更新全在酒馆控制台完成。 |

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
- **`acpAppDataDir` / `acpCommand` / `acpArgs`**：ACP 子进程数据目录（Windows / macOS 桌面端缺省 `antigravity-tavern-acp`，Linux / Docker / WSL 缺省 `antigravity-cli`）、可执行文件与自定义启动参数数组（**非空时会覆盖整组默认启动参数并跳过默认 `--agent`**，保留默认启动方式请留空）。

</details>

---

## 使用建议与最佳实践（省额度 · 保缓存 · 防失忆）

> **与传统直连 API 酒馆的区别**：传统酒馆每轮都会把完整历史重发一次，而本插件采用 **ACP 有状态增量会话**（首轮全量同步，后续只发增量 Diff）。用对模型、推理强度和换新节奏，可以把前缀缓存稳在 **85%～95%**、大幅省下额度，同时避免长剧情后期掉注意力或触发上游压缩。

### 1. 模型、推理强度与额度倍率参考

- **主力模型推荐**（日常首选 **`neon`**，轻量省额 / 快响推荐 **`hydrogen`** 与 **`helium`**）：
  - **`neon`（主力首选 · 推荐）**：文风表现均衡，且前缀缓存保活时间长（实测静置 **30 分钟以上，最长可达 60 分钟**仍可命中缓存），长剧情综合体验与性价比最高。
  - **`hydrogen`（轻量省额 · 推荐）**：单次耗额最低，且前缀缓存保活表现稳定（实测可达 **25～30 分钟**），在 ACP 酒馆中兼顾省额与缓存收益，适合日常长对话。
  - **`helium`（轻量快速 · 推荐）**：响应快、单次耗额低，前缀缓存保活表现同样稳定（实测可达 **20～25 分钟**），适合日常省额与快节奏长对话。
  - **`carbon`（高配进阶）**：能力与文风上限更高，适合额度充裕的场景（预计缓存保活时间同样偏长，暂未做长间隔专项实测）。
- **推理强度建议**：
  - **日常主力推荐 `medium`**：面对酒馆的大预设、多条世界书与长上下文时，设定遵循度和文风稳定性最稳。
  - **不推荐默认使用 `low`**：酒馆通常一次性输入较长预设，`low` 档位跑 **2～3 轮**后就容易开始失去注意力、漏设定或格式跑偏；仅在预设本身非常精简、且追求极限吐字速度时再考虑 `low`。
  - **`high` 按需切换**：仅在复杂推演或关键剧情节点临时使用；注意中途切档会打断当轮缓存。
- **订阅额度与模型倍率参考**（方便规划用量）：
  - 以 **Pro 订阅**为例：每周额度约 **$120**，5 小时窗口额度约 **$30**。
  - 相对耗额倍率：以 **`hydrogen` / `helium` = 1x** 为基准，**`neon` 约 2x**，**`carbon` 约 8x**。

### 2. 如何保住前缀缓存（哪些操作会导致缓存归零）

在 ACP 增量模式下，高缓存命中意味着首字延迟更低、输入额度消耗更少。以下情况会导致前缀缓存失效（当轮缓存显示 `0%`，从下一轮起恢复正常命中，不会丢剧情）：

1. **交互间隔超过模型缓存保活时间**：`neon` 通常可保活 **30 分钟以上（最长可达 60 分钟）**，`hydrogen` 实测约 **25～30 分钟**，`helium` 实测约 **20～25 分钟**；隔太久再发只会重新冷启动一轮。
2. **中途切换模型或推理强度**：不同模型/档位的前缀无法互相复用，切换后当轮会重新计入未缓存输入。
3. **动态内容插在提示词最靠前位置**：如果有插件或世界书每轮都在系统提示词顶部改写时间、随机数或状态栏，会连带破坏后面所有内容的缓存；尽量把每轮变动的内容放在提示词靠后（低深度/末尾）位置。
4. **大改早期楼层、频繁连续划卡（Swipe）或整套换预设**：会破坏已有对话前缀，尤其是触发「大改自动洗白」重建会话后，新会话第 1 轮需要重新预热缓存。
5. **手动/自动换新会话、切换节点、切换系统提示词精简档位、开关只读工具或重启后端**：新会话第 1 轮会全量同步（0% 缓存），第 2 轮起重新回到高命中（若已切至第二/三档精简模式，未启用工具提示词时保持只读 `read_file` 关闭还可省下约 `2.2K` 底层工具提示词开销）。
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

**换新会话不会让角色失忆**：它关闭的是累积了冗余噪声的旧 ACP 会话；下一轮发消息时，插件会自动把 SillyTavern 当前发出的完整预设、角色卡、世界书与聊天记录全量同步到新会话（单次超 188 KB 时自动无损分片注入，单轮最多 6 片、约 1.1 MB）。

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
| **接入你以前自己装的酒馆**（含手动解压纯插件包） | **完全保持原酒馆配置不变** | 原来手机能连的装完照样能连；如需修改监听范围或密码，**现已支持在酒馆网页「控制中心 → 高级设置 → 引擎与服务 → 局域网访问」直接读写原酒馆 `config.yaml` 配置（保存后手动重启酒馆生效）**，也可手动编辑 `config.yaml`。 |

> **嫌手动改麻烦？** 直接对 Antigravity 说一句 **「帮我开启手机 / 局域网访问，并设置访问密码」**，让它按你当前的安装方式直接代劳即可（公网服务器请务必启用密码保护或使用 Tailscale / SSH 隧道，切勿无密码裸奔公网）。

---

## 功能手册（按模块折叠）

> 各版本更新记录与免编译插件包请直接查看 [GitHub Releases](https://github.com/Stalker457/antigravity-tavern-plugin/releases)。

<details>
<summary><strong>状态栏、深色亮蓝控制台与三层提示词编排</strong></summary>

![酒馆底部 ACP 状态栏胶囊](./docs/images/statusbar.png)

<table>
  <tr>
    <td width="66%" valign="top">
      <b>酒馆底部状态栏胶囊一览：</b>
      <ul>
        <li><b>ACP 模式 / 外部 API 共存</b>：实时显示当前桥接引擎与在线状态（绿灯即就绪）；切往外部 API 时自动收起为提示胶囊且不抢占请求，展开后支持一键<b>「切回 ACP」</b>（兼容自定义改名连接配置），且不影响外部后台扩展正常发请求。</li>
        <li><b>模型与思考强度下拉框</b>：直切当前账号可用的全系模型与思考档位（Gemini 4 系列、Orchestrator、Claude 5.5 等）。</li>
        <li><b>上下文 % / 缓存 %</b>：实时监控有状态会话的上下文占用与隐式前缀缓存命中率。</li>
        <li><b>G5h / G周</b>：实时显示官方 5 小时与每周剩余配额，免切窗口。</li>
        <li><b>✨ 换新会话 / 距上轮</b>：查看距上轮发言耗时（判断缓存保鲜度），长对话一键切新会话。</li>
        <li><b>控制台 / 收起</b>：呼出 5 页签深色亮蓝控制台，或一键收起状态栏让出屏幕空间（如被美化主题藏掉收起胶囊，可在扩展抽屉一键重新展开）。</li>
      </ul>
    </td>
    <td align="center" width="34%" valign="top">
      <img src="./docs/images/model-dropdown.png" alt="模型与思考强度切换下拉菜单" width="230" />
      <br /><sub>全系模型与思考强度一键切换</sub>
    </td>
  </tr>
</table>

点击酒馆底部状态栏右侧的 **「控制台」** 即可打开深色亮蓝风格的「用量与控制台」弹窗（自动记忆上次页签，再点按钮直接关闭），包含 5 个页签：

| 页签 | 核心能力 |
| :--- | :--- |
| **用量统计** | 按今日 / 7 天 / 30 天 / 全部（及按运行节点）统计 Token 消耗与隐式前缀缓存命中率（统一 `agy` 含思考 Token 口径并补录主动打断/断连轮次消耗），查看当前账号额度 |
| **调用明细** | 按对话与时间范围筛选逐轮记录（每会话从 `#1` 独立计数，多存档自动附日期时间），一键打开提示词查看器核对底座开销与 Diff 省流明细 |
| **控制中心** | 4 张高频主卡（运行状态与会话、网页登录/退出账号、**会话保鲜策略**、使用说明）+ 2 分组「高级设置」（`运行节点` 统一管理节点、在线更新、`agy` 升级与重启；`引擎与服务` 管理局域网访问、增量兼容与引擎模式） |
| **提示词编排** | 仅 ACP 模式生效：分为 **「提示词编辑器」**（三层提示词可视化/Raw 双模式、单对话独立定制与只读工具提示词库）与 **「系统提示词精简」**（节点级官方 Agent 三档切换）两个二级页签 |
| **诊断日志** | 查看并一键复制桥接与 ACP 运行诊断日志（绝不记录任何提示词或对话正文） |

### 三层提示词各司其职

| 层级 | 注入位置与特点 | 适用场景与缓存影响 |
| :--- | :--- | :--- |
| **`AGENTS.md`**<br>（最高优先级，上限 `24,000 B`） | 位于系统提示词最顶层规则区，约束力最强；物理隔离在插件专属 `acp-workspace/`，绝不污染外部 `agy` CLI | 放最关键的硬性铁律。对话中途修改下轮即生效，但**会令当次前缀缓存重新计算**，建议开新对话前配置好 |
| **`systemPrompt`**<br>（系统层） | 自动追加在内置 3 行禁工具护栏之后（绝不覆盖护栏），仅在新建会话时写入 | 放文风、格式、人称等稳定系统要求。对已有会话修改后，顶部会精准提示**「换新会话生效」**；新对话/大厅态不会误提示 |
| **`尾部提醒`**<br>（回复前敲黑板） | 每轮在模型开始回复前以系统提醒送达，**不破坏前序前缀缓存** | 放防遗忘要点、字数或格式提醒。支持 **关闭 / 每轮 / 隔 N 轮 / 仅手动** 四种频率，支持**「下轮触发 / 再次点击取消」**单对话独立预约、从前两层一键**头部引用**，以及按需开启**「同时重灌酒馆完整预设」** |

### 按酒馆单对话独立定制与 Raw 双模式

- **全局默认 + 单对话独立定制**：通过「提示词编排」顶栏的会话下拉菜单，可维护一套 **「全局默认（全部对话共用）」**，也可为酒馆里的任意单个角色存档单独定制三层提示词（支持 **从全局复制并定制 / 从空白开始定制 / 恢复跟随全局**）。切换对话发消息时自动热切换生效，各对话的「下轮触发」预约互不干扰。
- **提示词编辑器 / Raw 双视图**：编辑器支持按条目启停、排序、增删改与一键头部引用；`Raw` 视图采用 `<prompt name="...">...</prompt>` 与 `<tail-refs>...</tail-refs>` 闭合标签语法，实时检测未识别游离内容，未保存切换或丢弃游离内容均有防误删确认。

</details>

<details>
<summary><strong>节点级系统提示词精简（官方 Agent 三档切换）</strong></summary>

打开 **「控制台 → 提示词编排 → 系统提示词精简」**，可按当前运行节点独立选择底层官方系统提示词与工具声明档位（默认采用最贴近官方客户端形态的第一档）：

| 档位 | 启动方式与发送内容 | 参考首轮底座 | 切换与风控机制 |
| :--- | :--- | :--- | :--- |
| **第一档：官方默认完整 Agent**（默认） | 不传 `--agent`，完整保留官方 `systemInstruction` 与工具集，本地 `PreToolUse` 按白名单拦截 | 约 `11,410` tokens | 默认生效，最稳；后续多轮自动命中前缀缓存 |
| **第二档：精简工具 Agent** | `--agent agy-tavern-narrative`，保留官方 `systemInstruction`，清空无关工具声明（开工具提示词时仅留 `read_file`） | 约 `2,010` tokens | 弹窗确认后切换，自动重启节点单 ACP 进程并在下轮新建会话 |
| **第三档：排除默认系统组件**（高风险） | `--agent agy-tavern-narrative` + `excludeDefaultComponents: true`，移除官方默认系统组件 | 约 `386` tokens | 默认锁定，需双勾选解锁 + 再次双勾选确认开启，离开即重置确认态；支持「恢复默认并重新锁定」 |

- **多端实时同步与防覆盖**：档位保存在节点侧并带修订号防并发覆盖，连接同一节点的原版 ST 与多台 TT 会实时同步；旧版节点自动识别并提示升级。
- **合规红线永久屏蔽**：页面明示不提供剥离 `<USER_REQUEST>` 或强行移除底座 `manage_task` 的越线开关。

</details>

<details>
<summary><strong>工具读取提示词库（标准 .md / SKILL.md / 原生 Skill）</strong></summary>

### 工具读取提示词库与原生 Skill

适合承载大型静态规则、文风细则、TRPG/世界观设定与排版规范，平时不占用常规对话上下文，支持逐条启停：

- **三档递进模式**：
  1. **标准 `.md`（默认）**：在 `AGENTS.md` 末尾生成静态目录，引导模型通过只读 `read_file` 读取独立 `.md` 文件；单对话隔离、即改即生效、代价最低。
  2. **`SKILL.md` 格式封装**：以标准 YAML Frontmatter（`name` / `description`）封装落盘为 `SKILL.md`，进一步提升模型遵从度，同时保留单对话隔离与宏展开。
  3. **原生 Skill 模式**：原生 Skill 正文独立存放在插件隔离工作区的 `.agents/skills/` 目录中，不占用 `AGENTS.md`；启用条目时仅会在 `AGENTS.md` 末尾追加一段约 435–627 B 的固定只读例外说明，并计入 `24,000 B` 总上限（切换后对已有会话点「换新会话」生效）。
- **强制读取 / 按需读取切换**：默认 **「强制读取」**（会话首次未读时必先读完全文，已读不重读）；切为 **「按需读取」** 则仅在剧情相关时触发读取。
- **只读导入与宏展开**：支持一键读取酒馆当前活跃预设、上传预设 JSON 勾选导入及手动新建，全程绝不修改酒馆原预设；发消息前在内存中静默展开 `{{char}}` / `{{user}}` 等酒馆宏并按哈希增量同步，内容无变化时零网络请求、零写盘。
- **与三档精简模式联动**：无论当前节点处于哪一档，开启工具提示词后都会自动放行工作区白名单内的只读 `read_file`（注：在第三档 `excludeDefaultComponents` 下开启工具提示词可能会影响原生 Skill 的自动发现，原生 Skill 建议保持在第一档或第二档使用）。

</details>

<details>
<summary><strong>TauriTavern（TT 酒馆）专属架构与多端特性</strong></summary>

- **统一配对串、单节点双栈服务**：无需为 TT 单独搭建新后端，`remote-node` 与原版 SillyTavern 的**本机嵌入式共享节点**均采用同一套双栈协议，同一条 `agy-node://v1/...` 配对串可同时接入原版 ST 与多台 TT 客户端；TT 端也支持受控导出配对串，并在连接本机嵌入式节点时透传宿主局域网管理接口。
- **多 TT 客户端物理隔离**：每台设备上的 TT 客户端自动生成独立 `ttClientId` 与专属 `uiToken`，在运行节点按独立目录隔离工作区、账本与会话所有权，多台手机/电脑连同一节点也绝不串会话。
- **TT 本地用量账本与外部 API 无损共存**：调用明细增量同步并持久化到 TT 本地 `IndexedDB`（删除节点后历史统计依然保留）；自动管理专属 `AGY Tavern Bridge` 连接配置，切去外部 API 时状态栏自动收起让路并支持一键「切回 ACP」，删除节点按事务无损还原原配置。
- **多端细节打磨**：状态栏与 5 页签控制台针对手机 / 平板（`340px–1080px`）精细分档排布；手机后台省电切回前台或网络恢复时自动单次探活恢复 TT 宿主在线状态；Linux WebKitGTK 环境下自动启用向上锚定的深色自绘模型菜单，解决白底白字与全屏菜单截断问题。

</details>

<details>
<summary><strong>本机节点共享、异地多运行节点（Remote ACP Node）与网页一键更新</strong></summary>

### 网页一键更新

打开 **「控制中心 → 高级设置 → 运行节点」**，点击「检查版本」查看本机与远端版本。在「本地节点」可更新插件或重启由 Launcher、NAS Docker 或 Linux systemd 托管的酒馆；在远端节点卡片可单独更新或重启该节点。

「更新插件」和「更新节点」单击即执行。「升级 agy」「重启节点」「重启服务」需在 **5 秒内再次点击确认**。检查和更新均由你手动发起，没有后台定时轮询或静默升级。

| 更新目标 | 更新过程与生效方式 |
| :--- | :--- |
| 本机插件（Linux / Windows 裸机） | 可写的 Git 安装会检查工作区，存在未提交改动时停止。仅允许快进更新，构建成功后由 Launcher 或 systemd 重启服务（Windows 裸机更新完成还会自动生成/刷新根目录托管版 `启动本机节点.bat` 与 `停止本机节点.bat`）。无法自动重启时，请按提示重启酒馆并刷新网页。 |
| 本机插件（裸机纯插件包 / 外部标准副本） | 无需本机 `agy`、Git、npm、tar 或 Launcher。点击「检查版本」与「更新插件」即可从官方 GitHub Release 下载并校验 SHA-256，原子替换 5 个核心插件文件；页面显示「已安装 vX.Y.Z，等待重启酒馆」，重启酒馆并刷新网页即生效。 |
| 本机插件（NAS Docker 完整模式，方案 B） | 免 SSH 热更。容器在临时目录构建并校验产物，再写入可写挂载的 `server-plugin` 和 `ui-extension` 目录，无需挂载 `/var/run/docker.sock`。Docker 按 `restart: unless-stopped` 重启酒馆后，刷新网页即可。 |
| 本机插件（NAS Docker `remote-only`） | 插件目录只读（`:ro`），请在宿主机运行 `bash agy-bridge/docker-setup.sh update`。 |
| 远端运行节点 | Linux 由 systemd 重启，Windows 裸机直接以无窗口方式启动 `node.exe`。Docker 节点采用方案 B，将新版本原子写入 `/data/runtime-dist/`，容器重启时优先加载。 |

**官方 `agy` CLI 原地升级**适用于本机和远端节点。若服务端要求升级或当前版本偏旧，可在「账号登录」或「运行节点」点击「一键升级 agy」；升级前自动备份原程序、安装后自检 `--version`、失败自动回滚，成功后仅热重载空闲 ACP 子进程，无需重启酒馆。

### 本机节点对外共享与独立本机节点服务

- **ST 本机节点一键对外共享**：原版 SillyTavern 本机执行已统一至嵌入式节点协议。在 **「控制中心 → 高级设置 → 运行节点 → 本机节点 → 编辑」** 中可直接开启局域网共享、一键导出 `agy-node://v1/...` 配对串给手机 / 平板 TT 接入，并支持**两步确认重置配对密钥**（原配对立即失效）。
- **独立本机节点服务（Windows）**：通过插件目录内的 **`启动本机节点.bat`** 可先在后台独立拉起本机节点（一键安装/更新与网页端一键更新均会自动生成）。开启后**关闭电脑上的 SillyTavern，手机 / 平板 TT 仍可持续在线对话**；之后重新打开 SillyTavern 会自动挂载复用同一节点与单 ACP 进程；双击 **`停止本机节点.bat`** 时若检测到酒馆正在复用会自动拦截并提示确认，防止误断对话。

### 异地部署与多运行节点（Remote ACP Node）

可将「酒馆宿主机（前端 / 存档 / 提示词编排）」与「远端 `agy` 运行端（电脑 / VPS / NAS）」解耦，在控制台**纯手动指定并切换**使用本机或自建远端节点（绝不做号池、自动故障切换或 OpenAI 代理暴露）。

#### 一键部署远端节点 + 粘贴配对串（Linux / Windows / Docker）

三端安装脚本的主菜单均可选 **`4`** 进入「**部署为远端运行节点（不装酒馆）**」（默认监听端口 `18767`），部署完成后会在终端输出一行 `agy-node://v1/...` 一键配对串（绝不写入日志）：

- **Linux（VPS / 服务器 / WSL2）**：
  ```bash
  s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s" --mode node; rm -f "$s"
  cd ~/antigravity-tavern-plugin
  bash scripts/setup-linux.sh --mode node --pair       # 随时重新打印配对串
  bash scripts/setup-linux.sh --mode node --update     # 原地更新并重启服务
  bash scripts/setup-linux.sh --mode node --uninstall  # 卸载节点并保留数据
  ```
- **Windows（PowerShell）**：主菜单选 `4`，或使用 `-NodeMode` / `-Pair` / `-NodeUpdate` / `-NodeUninstall`；安装后自动后台启动，可用插件安装目录内的 `启动远端节点.bat`、`停止远端节点.bat` 和 `查看AGY配对串.bat` 管理节点与随时查看复制配对串。
- **Docker / NAS（独立 `agy-tavern-node` 容器，不碰已有酒馆容器）**：
  ```bash
  s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" node-enable; rm -f "$s"
  bash ~/.agy-tavern-node-docker/docker-setup.sh node-pair       # 输出配对串
  bash ~/.agy-tavern-node-docker/docker-setup.sh node-update     # 更新并重启节点容器
  bash ~/.agy-tavern-node-docker/docker-setup.sh node-uninstall  # 删除容器和镜像，保留数据（追加 --purge 清理数据）
  ```

#### 4 种自适应接入拓扑

部署时自动识别并推荐最合适的组网方式（非交互可通过 `--node-net-mode` / `-NodeNetMode` 指定）：

1. **Mesh VPN / 虚拟网卡（`vpn`，推荐）**：检测到 Tailscale / WireGuard / ZeroTier 时仅绑定 VPN 内网 IP，零公网暴露且免证书。
2. **局域网直连（`lan`）**：家庭 NAS / PVE / 局域网主机自动识别内网 IP 生成配对串。
3. **公网 VPS 内置自签 HTTPS（`public`，零域名 / 零 Nginx）**：自动生成 ECDSA P-256 自签证书并将公钥内嵌进配对串，原版 ST 侧严格校验 TLS 开箱可用（注：TauriTavern 前端受 WebView `fetch` 限制无法直接注入配对串自签证书，TT 跨公网建议改用 `vpn` 或带受信任证书的 `proxy` 反代）。
4. **已有反向代理 / SSH 隧道（`proxy`）**：仅绑定 `127.0.0.1`；粘贴配对串后将地址改为你的 `https://<域名>` 或本地转发端口（Nginx 需配置 `proxy_buffering off;`）。

#### 本地控制台配对与管理

1. 打开酒馆 **「控制中心 → 高级设置 → 运行节点 → + 添加远端节点」**，粘贴 `agy-node://v1/...` 配对串保存并启用。
2. 启用后在酒馆控制台直接点击 **「网页登录」** 完成该节点的 Google 账号授权（公网明文 HTTP 不支持远程登录与更新，请走 HTTPS、VPN 或 SSH 隧道）。
3. 已有远端节点在「编辑」弹窗中支持 **「导出配对串」** 方便多设备快速配置；「用量统计」支持按当前节点 / 单节点 / 全部节点筛选。

</details>

<details>
<summary>展开查看：隐私声明、第三方请求域名披露与本地开发验证命令</summary>

### 信息收集说明与第三方请求域名披露

**信息收集说明**：本插件不进行任何形式的信息收集、遥测或数据上报，所有对话、配置与统计记录均仅存储于用户本地设备；若您主动配置并启用了自建远端运行节点（Remote ACP Node），远端节点会按客户端隔离存储相关运行数据：
- **SillyTavern（ST）客户端路径**：`<nodeDataDir>/workspaces/<clientId>/acp-workspace/`（仅同步当前活跃对话实际生效的 `AGENTS.md` 与已启用的只读工具提示词文件；节点根目录另含运行配置、会话映射/归属索引与不含提示词正文的用量账本 `acp-usage-ledger.json`）；
- **TauriTavern（TT）客户端路径**：`<nodeDataDir>/tt-bridge/clients/<ttClientId>/`（旧版未隔离客户端为 `<nodeDataDir>/tt-bridge/`），内含活跃工作区 `acp-workspace/`、同步后的运行配置与提示词编排配置（`bridge-config.json`、`acp-prompt-layers.json`，TT 同步前会自动剥离已停用工具提示词的正文并仅保留在 TT 本机）、会话映射与归属记录（`acp-sessions.json`、`tt-session-history.json`）以及不含正文的用量账本（`acp-usage-ledger.json`）与增量 Diff 基线；
- **停用、切对话或移除节点后的残留说明**：停用某条工具提示词或切换对话时，失效的工具提示词 `.md`/`SKILL.md` 文件会在下一次同步或发消息时从 `acp-workspace/` 清理，但此前已保存到远端节点的对话专属覆盖配置、会话映射、配置快照与用量账本记录仍会保留在远端数据目录中；在 ST 或 TT 控制台中删除/移除远端节点仅移除客户端侧绑定与本机访问令牌，**不会自动擦除远端节点磁盘上已有的客户端目录或节点 `agy` 数据目录中的会话记录**。发起生成时本轮提示词正文（可能含角色卡、世界书与聊天记录）也会传输至该自建远端节点交由其 `agy` 转发模型，请仅连接您自己信任的节点，如需彻底清除远端数据请在节点主机手动删除对应客户端目录或使用 `--purge` 清理 `<nodeDataDir>`。

第三方请求域名披露：

**插件运行时**：桥接服务严格限定在本地回环（127.0.0.1）。用户主动点击「网页登录」时，官方 `agy` CLI 跳转至 accounts.google.com 完成授权，模型通信由官方 `agy` CLI 自行完成。

**手动在线更新**：检查版本或更新插件、节点时，执行更新的主机会按需访问可信仓库（默认 `github.com`，Docker / 非 Git 环境检查版本还会按需访问 `api.github.com`、`raw.githubusercontent.com`），构建时可能访问 npm 软件源。除首次安装外，用户在控制中心手动点击「升级 `agy` CLI」并确认后，目标主机也会按需访问 `antigravity.google` 下载官方安装脚本（允许跟随 HTTPS 重定向至 Google 官方下载域名：`*.google.com`、`*.googleapis.com`、`*.gstatic.com`）。

**一键安装脚本**（仅部署阶段按需访问）：github.com、raw.githubusercontent.com、api.github.com（获取本仓库、SillyTavern 与 Git）；antigravity.google 及上述 Google 官方下载重定向域名（安装官方 agy CLI）；nodejs.org、deb.nodesource.com（环境缺失时补装 Node.js）；ghcr.io（拉取官方 SillyTavern 镜像 `ghcr.io/sillytavern/sillytavern:latest`）与 Docker Hub（拉取官方基础镜像 `node:24-bookworm-slim`，仅 Docker / NAS 部署与底座构建时）；api.ipify.org、ifconfig.me（仅在部署远端节点且用户未通过命令行参数或手动输入指定公网 IP 时，按需探测本机公网 IPv4 地址，不上传任何对话或配置数据）。

### 开发与验证

```bash
npm ci
npm run typecheck       # TypeScript 严格类型检查
npm run build           # 类型检查 + 多入口 esbuild 打包 + node:* 依赖纯度校验
npm run package:st      # 基于 dist/ 生成 ST 免编译纯插件包（agy-tavern-st-plugin-bundle-v0.0.9.zip / .tar.gz + SHA256SUMS.txt）
npm run package:tt      # 基于 dist/ 生成 TauriTavern 免编译扩展包（agy-tavern-tt-extension-v0.0.9.zip + SHA256SUMS-tt.txt）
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
  - 双层禁止工具调用（默认第一档不传 `--agent`、完整保留官方默认提示词与工具声明，通过 ACP 工作区 `.agents/hooks.json` Fail-Closed `PreToolUse` 物理拦截 + 客户端侧权限请求一律拒签双层兜底）；
  - 严格拦截后台静默扩展（`HumanIntentGate` 仅放行人类真实交互触发），1:1 有状态会话增量 Diff，Windows / macOS 桌面端默认使用独立 `--app-data-dir antigravity-tavern-acp` 与 `--gemini-dir .gemini-tavern` 目录隔离（Linux / Docker / WSL 沿用官方 `antigravity-cli`）；
  - 严守 **Remote Control** 合规边界：无论是桌面端 Aux Pane 远端酒馆反代（`remoteStUrl`）还是异地 Remote ACP Node，均不绕过人类实时触发门禁、不做无人值守自动化远程控制或账号池化，所有生成均由用户本人主动发起；
  - 仅限**个人私有合规使用**（支持用户自建远端运行节点的**纯手动切换**，绝不提供账号池化、429 自动故障切换、轮询负载均衡或跨节点额度聚合），不提供托管服务，不落盘任何长期 OAuth 凭据文件；对凭据边界有更高顾虑的用户，可不走酒馆内「网页登录」，直接在终端手动执行官方 `agy acp --login`。

<details>
<summary>展开查看完整条款对照、诚实残余提示与处罚范围说明</summary>

### 条款要点对照（Additional Terms · 第 6 条 · 默认 ACP 模式）

| 官方条款要点 | 本插件的实际行为（默认 ACP 模式） | 结论 |
| :--- | :--- | :--- |
| **允许**用标准 ACP + 第三方 UI 包装**未修改**的 Antigravity harness | 只启动官方 `agy acp --stdio`（默认第一档不传 `--agent`，完整保留官方默认 Agent 与系统提示词；用户也可在控制台按需主动切至精简档）；`clientInfo` 透明声明为 `antigravity-tavern-acp`；零魔改二进制；子进程 `cwd` 指向中性叙事工作区 | ✅ **明确允许** |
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
- **目录与进程隔离**：Windows / macOS 桌面端默认使用独立 `--app-data-dir antigravity-tavern-acp` 与 `--gemini-dir .gemini-tavern` 与桌面端全局插件 / MCP 物理隔离（删除即清场，可省约 3.6k 首轮系统提示词开销）；Linux / Docker / WSL 环境默认沿用官方 `antigravity-cli` 目录（自动兼容 `agy <= 1.6.2` 的 `antigravity-oauth-token` 与 `agy >= 1.6.4` 的 `antigravity-oauth-token-unified` 等落盘形态，绝不读取文件内容），如需在 Linux 上隔离全局插件或 MCP，带系统钥匙串的 Linux 桌面端可设置 `AGY_TAVERN_GEMINI_DIR=.gemini-tavern`，无头 Linux / Docker 可为酒馆或节点指定独立的干净 `HOME` 目录；子进程内注入 `AGY_TAVERN_ACP_CHILD=1`，宿主 Hooks 自动静默旁路，绝不双引擎抢话。

</details>

---

## 开源协议

本项目采用 **[Apache License 2.0](./LICENSE)** 开源协议。

- 允许个人及商业场景自由使用、修改与再分发；
- 二次分发时须保留原作者版权声明与协议文本（`LICENSE`），修改文件需注明变更说明；
- 协议包含明确的专利授权与商标免责条款；本项目按「现状（AS IS）」提供，不附带任何明示或暗示的担保。
