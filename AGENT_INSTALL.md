# AGENT_INSTALL.md — AI Agent 自动安装标准剧本（SOP）

> **读者是 AI Agent，不是人类。**
> 当用户要求你按本文件安装酒馆桥接/插件时，严格按顺序执行：
> **读红线 → 只读探测环境 → 询问安装形态 → 执行唯一安装路径 → 按模式自检 → 交付结果并附《ACP 核心使用指南》后停止**。
>
> **读取提醒**：本文件约 29 KB。若经终端拉取时出现输出截断，或需先落盘再读，下载到临时文件后请打印展开后的**绝对路径**，再用 `read_file` 完整读取（`read_file` 不接受 `$env:TEMP` 等未展开变量）。

- **仓库**：`https://github.com/Stalker457/antigravity-tavern-plugin`（TauriTavern 独立前端扩展仓库：`https://github.com/Stalker457/agy-tavern-bridge-tt`）
- **插件构成**：原版 SillyTavern 为服务端插件 `plugins/agy-tavern-bridge/` + 前端扩展 `public/scripts/extensions/third-party/agy-tavern-bridge-ui/`（缺一不可，不能只用网页 Git URL 装）；TauriTavern（TT 酒馆）仅需前端扩展 `data/default-user/extensions/agy-tavern-bridge-tt/`（配本机伴生节点或远端 `agy-tavern-node`，也支持直接在 TT 内用独立扩展仓库 URL 安装）。
- **默认引擎**：ACP 模式（`engineMode` 缺省即 `"acp"`），装完无需手工改接口。

> **给 Antigravity 等内置插件商店 AI Agent 的特别消歧**：
> - 本仓库是**酒馆（SillyTavern / TauriTavern）桥接插件**，**不是** Agent Marketplace 商店插件；**切勿**因 `search_marketplace` 搜不到而拒绝安装或引导去商店。
> - 仓库根目录虽有可选 `plugin.json`（仅用于 Windows `-Mode desktop` 侧边栏内嵌），但**严禁**跳过第 2 节直接装入 `~/.gemini/config/plugins/`；务必先探测环境并按 2.2 节向用户确认目标酒馆与形态。

---

## 0. 执行摘要

| 步骤 | 动作 | 判定 |
| :--- | :--- | :--- |
| 1 | 读完第 1 节安全红线 | **无例外遵守** |
| 2 | 只读探测环境（OS / Node / Git / `agy` / Docker） | 仅只读查询 |
| 3 | 若用户未说明形态，优先用 **`ask_question` 卡片**（无则简短提问）确认酒馆与形态 | 禁止擅自猜测 |
| 4 | 按选定形态执行唯一安装路径 | 成功后再自检 |
| 5 | 按第 4 节执行对应模式自检清单 | 全部 `PASS` 才算完成 |
| 6 | 按第 5 节交付结果，读取 `docs/ACP_QUICKSTART.md` 完整附上 6 条指南并停止 | **不代登录、不打印凭据、勿省略指南** |

> 禁止安装/自检之外的“顺手优化”（改无关配置、关安全开关、动其他插件目录、读凭据、替用户登录）。遇本剧本未覆盖异常时**停下来问用户**，不要猜。

---

## 1. 安全红线（Agent Must Obey）

| 编号 | 红线 | 具体含义 |
| :--- | :--- | :--- |
| **M1** | **严禁修改** `~/.gemini/config/config.json` 或任何其他插件目录 | 只允许写入本插件自身目录与 `bridge-config.json` |
| **M2** | **严禁修改**官方 SillyTavern 源码、用户既有 `docker-compose.yml` 与未授权 `config.yaml` | Docker 仅新增 `<ST目录>/agy-bridge/`；接入已有裸机 ST 如需开 `enableServerPlugins: true`，**须先征得用户确认**并保留 `config.yaml.agy-bak` 备份 |
| **M3** | **严禁读取、拷贝、打印**任何 OAuth 凭据、`ANTIGRAVITY_CSRF_TOKEN`、`bridgeSecret`、`nodeSecret` 或完整 `agy-node://v1/...` 配对串 | 不 `cat`/`Get-Content`/回显/写日志/贴入对话；自检只看 `ok: true` |
| **M4** | **禁止替用户登录 Google 账号** | 装完自检即停止，把地址交给用户本人点「网页登录」授权 |
| **M5** | **禁止擅自关闭安全开关** | `whitelistMode` / `basicAuthMode` / 防火墙等未经明确确认不得关闭；遇 403/401 只给指引 |
| **M6** | **禁止破坏性删除/覆盖** | 不 `rm -rf` 用户目录、不 `docker system prune`、不覆盖既有 compose / 存档 / 角色卡 |
| **M7** | **禁止改造成对外模型代理** | 不改 `/v1/*` 回环限制、不把 `bridgeSecret` 置空 |
| **M8** | **禁止泄露用户隐私** | 公开汇报不含内网 IP、本机绝对路径、账号邮箱等个人信息 |

**冲突优先级**：用户当场明确指令 > 本剧本红线 > 强行装完。若用户要求触碰 M1~M7，先说明风险由用户决定。

---

## 2. 环境探测与安装形态确认（必做）

### 2.1 只读环境探测

优先用无重定向、无报错红字的只读命令（支持并行调用；缺失 `node` / `git` / `agy` 没关系，一键脚本会自动补装）：

```powershell
# Windows（PowerShell，可合并为一条只读探测或并行执行）
node --version
git --version
Get-Command agy, docker -ErrorAction SilentlyContinue
```
> 注：Antigravity 桌面端安装包**不包含**独立 `agy` CLI；若 `Get-Command agy` 为空，可顺手检查 `Test-Path "$env:LOCALAPPDATA\agy\bin\agy.exe"`。

```bash
# Linux / macOS / WSL2
uname -s
node --version
git --version
command -v agy docker
```
> 注：若工具禁止命令串联或某命令缺失返回非零，可拆分单独只读查询。

### 2.2 询问目标酒馆与安装形态（除非用户消息已明确）

- **方式一（强烈推荐，Antigravity 等具备 `ask_question` 工具的 Agent 优先使用）**：直接调用 `ask_question` 弹出单选卡片，让用户一键点选：
  - **问题**：`请选择酒馆类型与安装形态`
  - **选项**（按以下顺序，推荐项置顶）：
    1. `(Recommended) 新装一套独立 SillyTavern + 本机 agy（不影响原有酒馆）` → 走 **选项 1**
    2. `接入我现有的 SillyTavern + 本机 agy` → 走 **选项 2**
    3. `接入我现有的 TauriTavern (TT 酒馆) + 本机 agy` → 走 **选项 4**
    4. `仅部署为远端运行节点 agy-tavern-node（供其他设备 ST / TT 连接）` → 走 **选项 6**
    5. `其他形态（免本机 agy 连远端节点 / 侧边栏内嵌 / 更新或卸载）` → 再发一次极简 `ask_question` 细分为：
       - `仅安装 ST 前后端插件（免本机 agy，连远端节点）` → **选项 3**
       - `仅安装 TauriTavern 前端扩展（免本机 agy，连远端节点）` → **选项 5**
       - `注册为 Antigravity 桌面端侧边栏内嵌插件（仅 Windows）` → **选项 1b**
       - `更新或卸载已有安装` → 对应更新/卸载命令
  - 若环境同时检测到 **Docker**，可在同一 `ask_question` 里加第 2 题询问「装在本机还是 Docker」。

- **方式二（无 `ask_question` 工具时的纯文本简短回退）**：
  > 请确认您要安装到哪个酒馆及形态（回复编号即可；如同时有 Docker 请注明，更新/卸载也可直接说）：
  > **A. 原版 SillyTavern（ST）**：`1.` 新装独立 ST + 本机 `agy`（推荐；Windows 如需内嵌侧边栏请注明 `1b`）｜`2.` 接入现有 ST + 本机 `agy`（可附路径）｜`3.` 仅装 ST 插件（免本机 `agy`，连远端节点）
  > **B. TauriTavern（TT）**：`4.` 接入现有 TT + 本机 `agy`（可附路径）｜`5.` 仅装 TT 前端扩展（免本机 `agy`，也可在 TT 扩展页直接填 `https://github.com/Stalker457/agy-tavern-bridge-tt`）
  > **C. 纯后端节点**：`6.` 只部署远端运行节点 `agy-tavern-node`

**拿到选择后的必要前置确认**：
- **选 `2` 或 `3`（接入现有 ST）且未给路径**：先只读探测常见目录（Windows 常见安装目录及桌面/开始菜单快捷方式；Linux `~/SillyTavern`、`~/sillytavern`、`/opt/SillyTavern` 等含 `server.js` 与 `public/` 的目录）；唯一命中则直接传入 `-StRoot` / `--st-root`，0 个或多个时停下来问用户路径。
- **选 `4` 或 `5`（TauriTavern）且未给路径**：先只读探测常见安装目录、快捷方式或 `command -v tauri-tavern` / `/usr/bin/tauri-tavern` / `~/Applications`；唯一命中则直接传入 `-TtExe` / `--tt-exe`，0 个或多个时问用户路径。
- **选 `6`（远端运行节点 `agy-tavern-node`）且未说明组网方式**：**务必追问组网模式**（可用 `ask_question` 单选），因为非交互默认 `auto` 在无 VPN 时 Linux 会回退 `proxy`（仅绑 `127.0.0.1` 外机连不上），Windows/Docker 会回退明文 `lan`（不适用公网 VPS）：
  - `vpn`（Tailscale / WireGuard / ZeroTier 私网直连）
  - `lan`（家庭局域网 / NAS / PVE 内网直连）
  - `public`（公网 VPS 自签 HTTPS 直连；探测不到公网 IP 时加 `-NodePublicIp` / `--node-public-ip`；注：内置自签证书仅原版 ST 开箱可用，TT 跨公网请改选 `vpn` 或 `proxy`）
  - `proxy`（已有反代 / SSH 隧道，仅绑 `127.0.0.1`）
  拿到后**必须显式传入** `-NodeNetMode` / `--node-net-mode`。

---

## 3. 按环境与形态执行安装

> **网络超时 / 代理兜底**：下载 `raw.githubusercontent.com` 失败或超时时，**严禁自行找未知第三方镜像或改写源**；停下来询问用户本机代理地址（如 `http://127.0.0.1:7890`），再通过该代理下载脚本并透传 `-Proxy` / `--proxy`。

### 3.1 Windows（PowerShell）

**Antigravity / Windows 必看注意事项**：
1. **长耗时勿提前中断**：脚本会克隆、编译并可能装独立酒馆或依赖，通常耗时 **1～5 分钟**；调用 `run_command` 时请将 `NotificationTimeoutSeconds` 设为 `300`，转入后台后耐心等待完成通知，**切勿误判卡死而 `kill`**。
2. **缺 Node.js / Git 时的 UAC 弹窗**：若 2.1 探测到缺少 Node.js 或 Git，运行安装脚本前先告知用户：**“接下来若任务栏或桌面弹出 Windows 权限确认（UAC），请点击‘是’放行。”**
3. **跨会话与策略**：执行本地 `.ps1` 统一加 `-ExecutionPolicy Bypass`；不要用临时变量跨命令传递路径，下载与执行统一用字面路径 `"$env:TEMP\agy-setup-windows.ps1"`（装完用 `Remove-Item "$env:TEMP\agy-setup-windows.ps1" -Force` 清理）。
4. **新装 `agy` 后的 `PATH` 继承陷阱**：已运行的 Antigravity 桌面端不会自动继承注册表新增的 `PATH`；若本次刚补装 `agy`，进入 4.1 自检时**不要裸跑 `agy`**，优先使用 `& "$env:LOCALAPPDATA\agy\bin\agy.exe"`。

先下载脚本，再按所选编号执行对应命令：

```powershell
Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1" -OutFile "$env:TEMP\agy-setup-windows.ps1"
```

| 选项 | 执行命令（均接在 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1"` 后） |
| :--- | :--- |
| **1.** 新装独立 ST + 本机 `agy` | `-Mode cli -NonInteractive` |
| **1b.** Antigravity 侧边栏内嵌插件 | `-Mode desktop -NonInteractive` |
| **2.** 接入现有 ST + 本机 `agy` | `-Mode external -StRoot "<酒馆路径>" -NonInteractive` |
| **3.** 仅装 ST 插件（免本机 `agy`） | 接现有：`-Mode external -StRoot "<酒馆路径>" -SkipAgy -NonInteractive`<br>新装纯 ST：`-Mode cli -SkipAgy -NonInteractive` |
| **4.** 接入现有 TT + 本机 `agy` | `-Mode tauritavern -TtExe "<TT路径>" -NonInteractive`（自动识别标准/便携目录并生成 `启动TauriTavern(含AGY).bat` 与 `查看AGY配对串.bat`；支持 `-TtDataDir`） |
| **5.** 仅装 TT 扩展（免本机 `agy`） | `-Mode tauritavern -TtExe "<TT路径>" -SkipAgy -NonInteractive`（或引导在 TT 扩展页直接填 `https://github.com/Stalker457/agy-tavern-bridge-tt`） |
| **6.** 纯远端运行节点 | `-NodeMode -NodeNetMode <vpn\|lan\|public\|proxy> -NonInteractive`（**必须显式传 `-NodeNetMode`**；可选 `-NodePort` / `-NodePublicIp`） |
| **更新 / 卸载** | **酒馆**：更新 `-Update -NonInteractive`（沿用 `-SkipAgy`，恢复加 `-WithAgy`）· 卸载 `-Uninstall -NonInteractive`<br>**节点**：更新 `-NodeUpdate -NonInteractive` · 卸载 `-NodeUninstall -NonInteractive` |

> 可选参数：`-Port <端口>`（省略则随机 `10001–59999`）、`-Proxy http://<host>:<port>`。
> 接入现有 ST（`-Mode external -NonInteractive`）不会擅改 `config.yaml`；若 `enableServerPlugins` 未为 `true`，须先征得用户同意，再备份 `config.yaml.agy-bak` 并开启，重启酒馆生效。

---

### 3.2 Linux / WSL2 / 服务器

> **跨会话提醒**：`mktemp` 下载、执行与清理须在同一条命令内完成：
> ```bash
> s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s" <下表参数>; rm -f "$s"
> ```
> 若工具禁止 `&&`/`;` 串联，改用固定路径 `"$HOME/.agy-setup-tmp.sh"` 分步下载、执行并删除。

| 选项 | 传给 `setup-linux.sh` 的参数 |
| :--- | :--- |
| **1.** 新装独立 ST + 本机 `agy` | `--mode systemd --non-interactive`（无 systemd 自动降级前台脚本；或显式 `--mode headless --non-interactive`） |
| **2.** 接入现有 ST + 本机 `agy` | `--mode external --st-root "<酒馆路径>" --non-interactive` |
| **3.** 仅装 ST 插件（免本机 `agy`） | 接现有：`--mode external --st-root "<酒馆路径>" --skip-agy --non-interactive`<br>新装纯 ST：`--mode systemd --skip-agy --non-interactive` |
| **4.** 接入现有 TT + 本机 `agy` | `--mode tauritavern --tt-exe "<TT路径>" --non-interactive`（生成 `start-tauritavern.sh`、`show-agy-pair.sh` 与菜单项 `TauriTavern (AGY)`；支持 `--tt-data-dir`） |
| **5.** 仅装 TT 扩展（免本机 `agy`） | `--mode tauritavern --tt-exe "<TT路径>" --skip-agy --non-interactive`（或直接在 TT 填 `https://github.com/Stalker457/agy-tavern-bridge-tt`） |
| **6.** 纯远端运行节点 | `--mode node --node-net-mode <vpn\|lan\|public\|proxy> --non-interactive`（**必须显式传 `--node-net-mode`**；可选 `--port` / `--node-public-ip`） |
| **启停 / 更新 / 卸载** | **酒馆**：`--toggle` · `--update --non-interactive`（沿用 `--skip-agy`，恢复加 `--with-agy`）· `--uninstall --non-interactive`<br>**节点**：`--mode node --update --non-interactive` · `--mode node --uninstall --non-interactive` |

**注意事项**：
- 新装 `agy` 后若当前 shell 找不到，在同一 shell 内 `export PATH="$HOME/.local/bin:$HOME/.agy/bin:$PATH"` 再自检，勿擅改 `.bashrc`/`.profile`；
- 仅在用户明确要求局域网/远程访问时才传 `--host 0.0.0.0`，并提醒设密码或防火墙；
- 接入现有 ST 后若未开 `enableServerPlugins: true`，按 M2 征得同意再备份开启并重启酒馆。

---

### 3.3 Docker / NAS

> **跨会话提醒**：同 Linux，单条执行或使用 `"$HOME/.agy-docker-tmp.sh"` 分步执行后删除：
> ```bash
> s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" <下表参数>; rm -f "$s"
> ```

| 选项 | 传给 `docker-setup.sh` 的参数 |
| :--- | :--- |
| **1.** 全新裸机拉起官方 ST 容器 + `agy` | `enable --init-st --non-interactive`（指定端口加 `--st-port <端口>`） |
| **2.** 已有 ST 容器叠加完整模式 | `enable --non-interactive` |
| **3.** 已有 ST 容器仅装插件（免 `agy`，不重建镜像） | `enable --remote-only --non-interactive`（离线包加 `--bundle-file <tar.gz>` 或 `--bundle-dir <目录>`） |
| **4 / 5.** TauriTavern（TT） | TT 不在 Docker 内运行；客户端走桌面 3.1/3.2 或 TT 内填 `https://github.com/Stalker457/agy-tavern-bridge-tt`，Docker 侧按下方 **6.** 部署节点 |
| **6.** 独立远端运行节点容器 | `node-enable --node-net-mode <vpn\|lan\|public\|proxy> --non-interactive`（**必须显式传 `--node-net-mode`**；可选 `--node-port` / `--node-public-ip`） |
| **更新 / 状态 / 卸载** | 酒馆：`bash agy-bridge/docker-setup.sh update\|status\|uninstall`<br>节点：`bash ~/.agy-tavern-node-docker/docker-setup.sh node-update\|node-pair\|node-uninstall` |

**说明**：不改用户既有 `docker-compose.yml`，默认不改 `config/config.yaml`（非交互模式绝不改写 `config.yaml`；交互模式仅在遇到 403 白名单拦截时询问是否备份后调整），新增文件统一在 `<ST目录>/agy-bridge/`；完整模式支持网页热更，`--remote-only` 为 `:ro` 只读挂载需宿主机 `update`；ST 1.19+ 默认 `whitelistMode: true`，遇 403 按 M5 指引用户调白名单或开密码认证。

---

### 3.4 macOS / Termux / 无 Git 环境（免编译 Release 纯插件包）

> **macOS 说明**：当前暂无 macOS 专用一键脚本。
> - **免本机 `agy`（连远端节点，最推荐）**：原版 ST 按下方步骤解压离线包；TT 直接在扩展页填 `https://github.com/Stalker457/agy-tavern-bridge-tt`。
> - **需在本机运行 `agy`**：先按官方方式安装 `agy` CLI（`curl -fsSL https://antigravity.google/cli/install.sh | bash`），再将下方 ST 离线包合并到本机 SillyTavern 根目录并开启 `enableServerPlugins: true` 重启即可。

离线安装步骤：
1. **TauriTavern 在线直装（全平台含手机最推荐）**：TT「扩展 → 安装扩展」粘贴 `https://github.com/Stalker457/agy-tavern-bridge-tt` 安装重启即可。
2. **下载最新版 Release 离线包**：先查 `https://api.github.com/repos/Stalker457/antigravity-tavern-plugin/releases/latest` 获取最新 `tag_name` 与资产 URL（勿硬编码旧版本）：
   - ST（Windows）：`agy-tavern-st-plugin-bundle-v<version>.zip` + `SHA256SUMS.txt`
   - ST（Linux / macOS / Termux）：`agy-tavern-st-plugin-bundle-v<version>.tar.gz` + `SHA256SUMS.txt`
   - TT（全平台离线包）：`agy-tavern-tt-extension-v<version>.zip` + `SHA256SUMS-tt.txt`（解压 `agy-tavern-bridge-tt/` 到 TT 的 `data/default-user/extensions/` 即可，无需 `config.yaml`）
3. 校验 SHA-256 通过后，解压合并到 SillyTavern 根目录，确认 `<ST根目录>/plugins/agy-tavern-bridge/index.mjs` 与 `<ST根目录>/public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js` 落位。
4. 检查 `<ST根目录>/config.yaml`（或 `config/config.yaml`）已开 `enableServerPlugins: true`（未开则按 M2 确认后备份并开启，Windows 可双击 `enable-agy-plugin.bat`），重启 ST；后续裸机可在网页端一键更新。

> 连续失败 2 次以上：停止重试，把完整报错原文交给用户并说明卡在哪一步。

---

## 4. 安装后必做自检清单（按模式验收）

> **Windows 特别提醒**：若本次刚补装 `agy`，自检命令中的 `agy` 请用 `& "$env:LOCALAPPDATA\agy\bin\agy.exe"`（若该文件存在），避免 Antigravity 继承旧 `PATH` 导致误报找不到命令。

### 4.1 完整安装模式（含本机 / 容器 `agy`）

- **Windows `-Mode desktop`**：`agy plugin validate "$HOME\.gemini\config\plugins\antigravity-tavern-plugin"` 退出码 `0` + `Test-Path "$HOME\antigravity-tavern-plugin\启动酒馆-浏览器模式.bat"` 为真 + 已打印访问地址。
- **Windows `-Mode cli`**：`agy --version` 正常 + `Test-Path "$HOME\antigravity-tavern-plugin\启动酒馆.bat"` 为真 + 已打印访问地址。
- **Windows `-Mode external`**：`agy --version` 正常 + `<ST根目录>\plugins\agy-tavern-bridge\index.mjs` 与 `<ST根目录>\public\scripts\extensions\third-party\agy-tavern-bridge-ui\index.js` 落位 + 核查 `enableServerPlugins: true`（未开按 M2 处理）；仅在酒馆已重启运行时探 `http://127.0.0.1:<st-port>/api/plugins/agy-tavern-bridge/health` 确认 `"ok": true`。
- **TauriTavern（Windows / Linux）**：确认目标 TT 扩展目录存在 `agy-tavern-bridge-tt/manifest.json`、`index.js` 与 `style.css`；完整模式核验伴生启动器与配对查看脚本已生成（Windows `<TT目录>` 或只读回退 `$HOME\antigravity-tavern-plugin\` 下的 `启动TauriTavern(含AGY).bat` 与 `查看AGY配对串.bat`；Linux `<插件目录>/start-tauritavern.sh`、`show-agy-pair.sh` 与 `~/.local/share/applications/agy-tauritavern.desktop`）。
- **Linux `systemd`**：`systemctl --user is-active agy-tavern.service` 输出 `active`，且 `curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:<st-port>/` 为 `200`、`/api/plugins/agy-tavern-bridge/health` 含 `"ok": true`（不打印任何密钥）。
- **Linux `headless`（或无 systemd 降级）**：`agy --version` 正常、`~/antigravity-tavern-plugin/start-tavern.sh` 可执行 + 已打印地址；**勿 `curl` 未启动端口**，勿擅自后台拉起进程。
- **Linux `external`**：核验 `agy --version`、前后端文件落位及 `enableServerPlugins: true`；仅在酒馆已重启运行时探 `/health`。
- **Docker 完整模式**：`docker exec <container> node -e "fetch('http://127.0.0.1:8000/api/plugins/agy-tavern-bridge/health').then(r=>r.text()).then(t=>console.log(t))"` 含 `"ok": true` 且 `docker exec <container> agy --version` 正常。

### 4.2 纯酒馆前后端 / TT 扩展模式（免本机 `agy`）

- **不要检查或强制安装 `agy`**。
- **原版 ST（接入现有 / Docker / 离线包）**：确认服务端 `plugins/agy-tavern-bridge/index.mjs` 与前端 `public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js` 落位（Docker 查 `docker-setup.sh status`）；已重启且 `enableServerPlugins: true` 时探 `/health` 确认 `"ok": true`，否则提醒重启生效。
- **原版 ST（新装纯 ST：`cli -SkipAgy` / `systemd --skip-agy`）**：托管 ST 位于 Windows `%USERPROFILE%\.gemini\antigravity\plugin_data\antigravity-tavern-plugin\sillytavern\` 或 Linux `~/.gemini/antigravity/plugin_data/antigravity-tavern-plugin/sillytavern/`，确认前后端落位与启动器就绪（`systemd` 为 `active` 时可探 `/health`，未启进程勿 `curl`）。
- **TauriTavern**：确认 `agy-tavern-bridge-tt/manifest.json`、`index.js`、`style.css` 落位（无需 `config.yaml`，重启 TT 生效）。
- 确认未在启用远端节点前改动用户原有自定义 API 配置。

### 4.3 远端运行节点模式（`node` / `-NodeMode` / `node-enable`）

- 确认节点服务/容器运行中（Linux `systemctl --user status agy-tavern-node.service`、Docker `docker ps`、Windows 进程/启动脚本就绪）。
- **严禁读取或打印完整 `agy-node://v1/...` 配对串或 `nodeSecret`**（M3）；引导用户自行查看终端输出或运行 `--pair` / `-Pair` / `node-pair`。

### 4.4 自检异常处置

| 现象 | 正确动作 | 禁止动作 |
| :--- | :--- | :--- |
| 完整模式缺少 `agy` | 优先检查绝对路径 / 刷新 PATH，仍缺则补装再验 | 伪造别名 |
| 健康探针 404 | 确认 `enableServerPlugins: true` 并重启酒馆 | 改 ST 源码或手改插件 |
| 健康探针 403 / 401 | 指引调整 `whitelist` 或密码认证 | 擅自关 `whitelistMode` / `basicAuthMode` |
| 端口不通 | 检查监听进程与端口占用 | 关闭防火墙 |

---

## 5. 交付汇报模板（完成后必附独立使用指南）

### A. 完整安装（含本机 `agy`）

```text
安装完成。

访问地址：<脚本打印的酒馆地址>

启动方式（仅保留实际对应的 1 行）：
- Windows 独立安装（-Mode cli）：先双击 %USERPROFILE%\antigravity-tavern-plugin\启动酒馆.bat 启动服务（保持黑框开启），再用浏览器打开上方地址；
- Windows 桌面内置插件（-Mode desktop）：在 Antigravity 桌面端开启 [Antigravity Tavern](customization://antigravity-tavern-plugin)（如未显示请刷新或重启桌面端）进入侧边栏，或双击 %USERPROFILE%\antigravity-tavern-plugin\启动酒馆-浏览器模式.bat 在浏览器打开；
- Linux 前台模式（--mode headless）：先运行 ~/antigravity-tavern-plugin/start-tavern.sh 启动服务，再访问上方地址；
- Linux 后台模式（--mode systemd） / Docker：服务已在后台常驻运行，可直接打开上方地址；
- 接入已有 SillyTavern（external）：按你原有方式启动或重启 SillyTavern 后访问上方地址。

首次使用步骤：
打开酒馆 → 点击底部状态栏「控制台」→「控制中心」→「网页登录」→ 用你本人的 Google 账号完成授权即可开始对话（接口会自动配置并连接）。
（可选 · 仅 Windows：插件目录已同步生成 启动本机节点.bat / 停止本机节点.bat；如需将本机节点共享给手机 TT 且关掉电脑酒馆后不断连，可先双击启动独立本机节点，重开酒馆会自动复用。）
```

### B. 纯酒馆前后端插件模式（免本机 `agy`）

```text
酒馆前后端插件已安装完成（未安装本机 agy，不影响你原本的酒馆 API 配置）。

访问地址：<酒馆地址>

启动方式（仅保留实际对应的 1 行）：
- Windows 新装纯 ST（-Mode cli -SkipAgy）：先双击 %USERPROFILE%\antigravity-tavern-plugin\启动酒馆.bat 启动服务（保持黑框开启），再用浏览器打开上方地址；
- Linux 前台 / 无 systemd 降级：先运行 ~/antigravity-tavern-plugin/start-tavern.sh 启动服务，再访问上方地址；
- Linux 后台（systemd） / Docker：服务已在后台常驻运行，可直接打开上方地址；
- 接入已有 SillyTavern：按你原有方式启动或重启 SillyTavern 后访问上方地址（如刚开启 enableServerPlugins，请先重启一次酒馆）。

配对远端节点步骤：
打开酒馆 → 底部状态栏「控制台 → 控制中心 → 高级设置 → 运行节点」→ 点击「+ 添加远端节点」，粘贴远端节点生成的 agy-node://v1/... 配对串并保存启用即可。
```

### C. 远端运行节点模式（`agy-tavern-node`）

```text
远端运行节点已部署并启动。

后续步骤：
1. 出于安全红线，自动安装阶段不向日志打印密钥；请在你本机获取并复制 agy-node://v1/... 配对串：
   - Windows：双击插件目录（默认 %USERPROFILE%\antigravity-tavern-plugin\）内的「查看AGY配对串.bat」（自动复制到剪贴板），或在 PowerShell 运行 powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1" -Pair
   - Linux / WSL2：bash ~/antigravity-tavern-plugin/scripts/setup-linux.sh --mode node --pair
   - Docker / NAS：bash ~/.agy-tavern-node-docker/docker-setup.sh node-pair
2. 在你的酒馆（原版 ST 或 TT）控制台打开「控制中心 → 高级设置 → 运行节点 → + 添加远端节点」，粘贴配对串并保存启用；
3. 启用后可在酒馆控制台点击「网页登录」完成该节点的 Google 账号授权；
4. （仅 Windows 提醒）非交互安装默认未自动放行防火墙；若局域网/公网连不上，请手动放行对应 TCP 端口（默认 18767）。
```

### D. TauriTavern（TT 酒馆）接入完成

- **完整模式（含本机 `agy` 伴生节点）**：
```text
TauriTavern 扩展与本机伴生节点已安装完成。

日常启动方式：
- Windows：双击 TT 目录（或插件目录）内的「启动TauriTavern(含AGY).bat」启动（并行拉起 TT 与后台本机节点，从系统托盘完全退出 TT 后自动清理节点）；
- Linux：点击系统应用菜单中的「TauriTavern (AGY)」或运行插件目录内的 start-tauritavern.sh。

首次使用步骤（仅首次配对一次，之后自动记住）：
1. 用上方伴生启动器打开 TauriTavern；
2. 获取本机节点配对串（安全红线不打印密钥）：Windows 双击「查看AGY配对串.bat」（自动复制），Linux 运行 ~/antigravity-tavern-plugin/show-agy-pair.sh；
3. 在 TT 点击底部状态栏「控制台 → 控制中心 → 高级设置 → 运行节点 → + 添加远端节点」，粘贴配对串并「保存并启用」；
4. 启用后在「控制中心」点击「网页登录」完成本人 Google 账号授权即可开聊。
```

- **纯远端模式（免本机 `agy`）**：
```text
TauriTavern 前端扩展已安装完成（未安装本机 agy，不影响你原本的 TT API 配置）。

后续步骤：
1. 照常重启 TauriTavern（无需伴生启动器）；
2. 点击底部状态栏「控制台 → 控制中心 → 高级设置 → 运行节点 → + 添加远端节点」，粘贴远端节点（`agy-tavern-node`）或电脑端原版 ST 控制台「本机节点 → 编辑」导出的局域网共享 `agy-node://v1/...` 配对串保存并启用即可对话。
```

### 附：必附《ACP 模式核心使用指南》（独立文档，零额外审批优先读本地）

> **强制要求**：完成上方 A / B / C / D 任一交付后，**必须**读取独立指南并将其中 6 条内容**完整输出**给用户（保留结构、路径与关键数值，切勿压缩省略），再结束对话：
> 1. **优先零命令读本地**（只要本机已克隆仓库）：直接用 `read_file` 读取 `<安装目录>/docs/ACP_QUICKSTART.md`（Windows 默认 `C:\Users\<用户名>\antigravity-tavern-plugin\docs\ACP_QUICKSTART.md`，Linux 默认 `<HOME>/antigravity-tavern-plugin/docs/ACP_QUICKSTART.md`）；
> 2. **无本地仓库兜底**（如 Docker `--remote-only` / §3.4 纯插件包 / 仅指引 TT URL 直装）：下载 `https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/docs/ACP_QUICKSTART.md` 到临时文件（打印绝对路径）并用 `read_file` 读取后完整输出。

> **Agent 到此必须停止**：不要替用户点「网页登录」、不要读登录 token、不要打印明文配对串或密钥。
> *(补充：若用户在交付后主动要求开启手机 / 局域网访问，经明确确认访问范围与密码保护后，可按当前安装形态协助配置并重启，切勿未设密码裸奔公网。)*
