# AGENT_INSTALL.md — AI Agent 自动安装标准剧本（SOP）

> **这份文件的读者是 AI Agent，不是人类。**
> 当用户把仓库链接发给你并说「帮我安装一下这个酒馆插件」时，严格按本剧本执行：
> **读红线 → 探测环境 → 询问用户安装形态 → 执行对应安装 → 按模式自检 → 汇报结果并停止**。
> 目标：尽量全自动，且**绝不**触碰配置、凭据与安全红线。
>
> **读取提醒**：本文件约 35 KB，若通过终端命令拉取时出现输出截断（`truncated`），**必须**使用 `read_file` 读取完整落盘文件（或先保存到临时文件再读取）后方可继续执行，严禁凭截断片段猜测后续步骤。

- **仓库**：`https://github.com/Stalker457/antigravity-tavern-plugin`（TauriTavern 独立前端扩展仓库：`https://github.com/Stalker457/agy-tavern-bridge-tt`）
- **插件构成**：原版 SillyTavern 为服务端插件 `plugins/agy-tavern-bridge/` + 前端扩展 `public/scripts/extensions/third-party/agy-tavern-bridge-ui/`（两者缺一不可，不能只用网页 Git URL 安装）；TauriTavern（TT 酒馆）仅需前端扩展 `data/default-user/extensions/agy-tavern-bridge-tt/`（搭配本机伴生节点或远端 `agy-tavern-node` 使用，也支持直接在 TT 内用独立扩展仓库 URL 安装）
- **默认引擎**：ACP 模式（`engineMode` 缺省即 `"acp"`），安装后无需额外改接口

> **给 Antigravity 等内置插件商店的 AI Agent 的特别消歧**：
> - 本仓库是**酒馆（SillyTavern / TauriTavern）插件**，**不是** Agent Marketplace 商店插件；**切勿**因为 `search_marketplace` 搜不到而拒绝安装或引导用户去商店搜索。
> - 虽然本仓库根目录包含可选的 `plugin.json`（仅用于 Windows `-Mode desktop` 侧边栏内嵌形态），但**严禁**跳过第 2 节直接把仓库安装到 `~/.gemini/config/plugins/`；务必先探测环境并按 2.2 节问清用户目标酒馆与安装形态。

---

## 0. 执行摘要

| 步骤 | 动作 | 判定 |
| :--- | :--- | :--- |
| 1 | 读取第 1 节安全红线 | **必须全部遵守，无例外** |
| 2 | 只读探测环境（OS / Node / Git / `agy` / Docker） | 仅做只读查询 |
| 3 | 若用户未明确说明，**先用 1 句话问清目标酒馆类型（原版 SillyTavern / TauriTavern / 纯远端节点）与安装形态** | 禁止擅自猜测 |
| 4 | 执行对应形态的唯一安装路径 | 成功后再进入自检 |
| 5 | 按第 4 节执行对应模式的自检清单 | 全部 `PASS` 才算完成 |
| 6 | 按第 5 节交付结果并**完整附上《ACP 模式核心使用指南》**，随后停止 | **不要替用户登录，不打印凭据，勿省略使用指南** |

> 禁止安装/自检之外的「顺手优化」（改无关配置、关安全开关、动其他插件目录、读凭据、替用户登录）。
> 遇到本剧本未覆盖的异常：**停下来问用户**，不要猜。

---

## 1. 安全红线（Agent Must Obey）

以下 8 条为硬性约束，任何一条都不得以「为了装成功」为理由绕过：

| 编号 | 红线 | 具体含义 |
| :--- | :--- | :--- |
| **M1** | **严禁修改** `~/.gemini/config/config.json` 或任何其他插件目录 | 只允许写入本插件自己的目录与 `bridge-config.json` |
| **M2** | **严禁修改**官方 SillyTavern 源码、用户既有 `docker-compose.yml` 与未授权的 `config.yaml` | Docker 场景只允许新增 `<ST目录>/agy-bridge/`；接入已有裸机酒馆如需开启 `enableServerPlugins: true`，**必须先征得用户确认**并保留 `config.yaml.agy-bak` 备份 |
| **M3** | **严禁读取、拷贝、打印**任何 OAuth 凭据、`ANTIGRAVITY_CSRF_TOKEN`、`bridgeSecret`、`nodeSecret` 或完整 `agy-node://v1/...` 配对串 | 不要 `cat` / `Get-Content` / 回显 / 写日志 / 贴进对话；自检只看 `ok: true` |
| **M4** | **禁止替用户登录 Google 账号** | 安装与自检完成后即停止，把酒馆访问地址交给用户本人点「网页登录」授权 |
| **M5** | **禁止擅自关闭安全开关** | `whitelistMode` / `basicAuthMode` / 防火墙等未经用户明确确认不得关闭；遇 403/401 只做指引 |
| **M6** | **禁止执行删除/覆盖类破坏操作** | 不 `rm -rf` 用户目录、不 `docker system prune`、不覆盖既有 compose / 存档 / 角色卡 |
| **M7** | **禁止把插件改造成对外模型代理** | 不改 `/v1/*` 回环限制、不把 `bridgeSecret` 置空 |
| **M8** | **禁止泄露用户隐私** | 公开场合汇报不要包含内网 IP、本机绝对路径、账号邮箱等个人信息 |

**冲突优先级**：用户当场明确指令 > 本剧本红线 > 强行装完。若用户要求做 M1~M7 禁止的事，先说明风险并由用户自行决定。

---

## 2. 环境探测与安装形态确认（必做）

### 2.1 只读环境探测

```powershell
# Windows（PowerShell）
node --version        # 缺失没关系，安装脚本会自动补装
git --version
agy --version         # 注意：Antigravity 桌面端安装包不包含独立 agy CLI
docker version --format '{{.Server.Version}}' 2>$null
```

```bash
# Linux / macOS / WSL2
uname -s
node --version
git --version
agy --version
docker version --format '{{.Server.Version}}' 2>/dev/null
```

### 2.2 动手前先用 1 句话问清目标酒馆与安装形态（除非用户消息里已经说明）

直接用简短清晰的问题让用户先确认**装在哪个酒馆**以及**是否安装本机 `agy`**：

> 请确认一下您要安装到哪个酒馆，以及希望哪种形态：
>
> **A. 原版 SillyTavern（ST 酒馆）**
> 1. **新装一套独立 SillyTavern + 本机 `agy`**（不影响原有酒馆；Windows 若需内嵌在 Antigravity 桌面端侧边栏请说明，对应 3.1 节 `1b`）
> 2. **接入您现有的 SillyTavern + 本机 `agy`**（如方便可附上酒馆路径）
> 3. **仅安装 ST 前后端插件（免本机 `agy`，用来连接已有远端节点）**（如接现有 ST 可附上路径）
>
> **B. TauriTavern（TT 酒馆，支持安装版与便携单文件版）**
> 4. **接入您现有的 TauriTavern + 本机 `agy`**（自动安装 TT 扩展并生成本机伴生启动器；如方便可附上 TT 程序或目录路径）
> 5. **仅安装 TauriTavern 前端扩展（免本机 `agy`，用来连接已有远端节点）**（可由我装进本地 TT，或您直接在电脑/手机 TT「扩展 → 安装扩展」粘贴 `https://github.com/Stalker457/agy-tavern-bridge-tt`）
>
> **C. 不装酒馆，只当后端节点**
> 6. **只部署为远端运行节点 `agy-tavern-node`**（在这台机器上跑 `agy`，生成 `agy-node://v1/...` 配对串给原版 ST 或 TauriTavern 连接）
>
> *(如果环境里同时有本机和 Docker，也请顺便告诉我装在本机还是 Docker；如果已有安装只需**更新**或**卸载**也可以直接说。)*

拿到用户回答后，按第 3 节**相同编号（`1 / 1b / 2 / 3 / 4 / 5 / 6`）**对应路径全自动执行。
- 若用户选择**接入现有 SillyTavern（选项 2 或 3）**但未给出路径，先做只读探测（Windows 检查常见安装目录及桌面/开始菜单快捷方式指向，Linux 检查 `~/SillyTavern`、`~/sillytavern`、`/opt/SillyTavern` 等含 `server.js` 与 `public/` 的目录）；虽然脚本非交互模式下也支持在**唯一命中**时自动选择（0 或多个时报错），提前探测并显式传入 `-StRoot` / `--st-root` 更稳妥；探测不到或多于一个时停下来让用户确认路径。
- 若用户选择 **TauriTavern（选项 4 或 5）**但未给出 TT 路径，先做只读探测（Windows 检查常见安装目录与快捷方式，Linux 检查 `command -v tauri-tavern` / `/usr/bin/tauri-tavern` / `~/Applications` 等）；探测到唯一路径则直接传入 `-TtExe` / `--tt-exe`，探测不到或多于一个时停下来让用户确认路径。
- **若用户选择「6. 远端运行节点 `agy-tavern-node`」且未说明网络环境，动手前务必追问一句组网方式**（因为非交互模式默认 `auto` 在无 VPN 时：Linux 会静默回退 `proxy` 仅绑 `127.0.0.1` 导致外机连不上，Windows/Docker 会回退明文 `lan` 不适用于公网 VPS）：
  - `vpn`（Tailscale / WireGuard / ZeroTier 等私网直连）
  - `lan`（家庭局域网 / NAS / PVE 内网直连）
  - `public`（公网 VPS 自签 HTTPS 直连；若自动探测不到公网 IP 可再传 `-NodePublicIp` / `--node-public-ip`）
  - `proxy`（已有反向代理 / SSH 隧道，仅绑定 `127.0.0.1`）
  拿到回答后务必**显式传入** `-NodeNetMode` / `--node-net-mode`，切勿依赖 `auto` 默认回退。

---

## 3. 按环境与形态执行安装

> **网络超时 / 代理兜底**：如果下载 `raw.githubusercontent.com` 失败或超时，**严禁自行寻找未知第三方镜像或改写下载源**；请直接停下来向用户询问本机代理地址（如 `http://127.0.0.1:7890`），再通过该代理下载脚本并透传给安装脚本的 `-Proxy` / `--proxy` 参数。

### 3.1 Windows（PowerShell）

**注意事项**：
- PowerShell 5.1 默认 `Restricted` 策略会拦 `.ps1` 文件，执行本地脚本统一加 `-ExecutionPolicy Bypass`；
- 裸机缺 Node.js / Git / `agy` 时不需要提前手工安装，脚本会自动补装（选择 `-SkipAgy` 时会跳过 `agy`）；
- **避免跨会话丢变量**：不要用临时变量 `$s` 跨多次命令调用，下载与执行统一使用字面路径 `"$env:TEMP\agy-setup-windows.ps1"`（执行完后可用 `Remove-Item "$env:TEMP\agy-setup-windows.ps1" -Force` 清理）。

先将脚本下载到临时文件，再按 **2.2 节用户所选编号**执行对应命令：

```powershell
Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1" -OutFile "$env:TEMP\agy-setup-windows.ps1"
```

| 对应 2.2 节选项 | 执行命令 |
| :--- | :--- |
| **1.** 新装独立 ST + 本机 `agy` | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -Mode cli -NonInteractive` |
| **1b.** 注册为 Antigravity 桌面端内置插件（对应 2.2 节选项 1 选择内嵌侧边栏） | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -Mode desktop -NonInteractive` |
| **2.** 接入现有 ST + 本机 `agy` | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -Mode external -StRoot "<酒馆路径>" -NonInteractive` |
| **3.** 仅安装 ST 前后端插件（免本机 `agy`） | 接现有 ST：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -Mode external -StRoot "<酒馆路径>" -SkipAgy -NonInteractive`<br>新装纯 ST：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -Mode cli -SkipAgy -NonInteractive` |
| **4.** 接入现有 TauriTavern + 本机 `agy` | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -Mode tauritavern -TtExe "<TT路径>" -NonInteractive`（自动识别标准/便携版扩展目录并在 TT 目录内生成 `启动TauriTavern(含AGY).bat` 与 `查看AGY配对串.bat`，可用 `-Mode tt`，支持 `-TtDataDir` 显式覆写） |
| **5.** 仅安装 TauriTavern 前端扩展（免本机 `agy`） | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -Mode tauritavern -TtExe "<TT路径>" -SkipAgy -NonInteractive`（若用户仅需扩展或无本地路径，也可直接引导在 TT「扩展 → 安装扩展」填 `https://github.com/Stalker457/agy-tavern-bridge-tt`） |
| **6.** 只部署为远端运行节点 `agy-tavern-node` | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:TEMP\agy-setup-windows.ps1" -NodeMode -NodeNetMode <vpn\|lan\|public\|proxy> -NonInteractive`（**必须显式传 `-NodeNetMode`**；可按需加 `-NodePort <端口>`、`public` 模式探测不到公网 IP 时加 `-NodePublicIp <IP>`） |
| **更新 / 卸载** | **酒馆插件**：更新 `-Update -NonInteractive`（自动继承 `-SkipAgy`，恢复本机 `agy` 加 `-WithAgy`）· 卸载 `-Uninstall -NonInteractive`<br>**远端节点**：更新 `-NodeUpdate -NonInteractive`（也兼容 `-NodeMode -Update`）· 卸载 `-NodeUninstall -NonInteractive`（也兼容 `-NodeMode -Uninstall`） |

> 可选参数：`-Port <端口>`（新装时指定端口，省略则随机分配 `10001–59999`）、`-Proxy http://<host>:<port>`。
> 接入现有 SillyTavern（`-Mode external -NonInteractive`）时，脚本**不会擅自改写 `config.yaml`**；如检查发现 `enableServerPlugins` 未设为 `true`，须先询问用户确认，再备份为 `config.yaml.agy-bak` 并开启，然后重启该酒馆生效（或提示用户双击酒馆目录中的 `enable-agy-plugin.bat`）。

---

### 3.2 Linux / WSL2 / 服务器

> **跨会话提醒**：以下 `mktemp` 下载、执行与 `rm -f` **必须放在同一条 shell 命令（同一会话）中**，否则 `$s` 变量会丢失：
> ```bash
> s=$(mktemp /tmp/agy-setup.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s" && bash "$s" <下表参数>; rm -f "$s"
> ```
> 若当前 Agent 工具禁止使用 `&&`/`;` 串联命令，改用用户家目录固定临时路径 `"$HOME/.agy-setup-tmp.sh"`（避免在共享 `/tmp` 写死固定文件名）分步 `curl -fsSL ... -o "$HOME/.agy-setup-tmp.sh"` → `bash "$HOME/.agy-setup-tmp.sh" <下表参数>` → `rm -f "$HOME/.agy-setup-tmp.sh"`。

| 对应 2.2 节选项 | 传给 `setup-linux.sh` 的参数 |
| :--- | :--- |
| **1.** 新装独立 ST + 本机 `agy`（systemd 后台，推荐） | `--mode systemd --non-interactive`（无 systemd 自动降级前台脚本；或显式用 `--mode headless --non-interactive`） |
| **2.** 接入现有 ST + 本机 `agy` | `--mode external --st-root "<酒馆路径>" --non-interactive` |
| **3.** 仅安装 ST 前后端插件（免本机 `agy`） | 接现有 ST：`--mode external --st-root "<酒馆路径>" --skip-agy --non-interactive`<br>新装纯 ST：`--mode systemd --skip-agy --non-interactive` |
| **4.** 接入现有 TauriTavern + 本机 `agy` | `--mode tauritavern --tt-exe "<TT路径>" --non-interactive`（自动识别标准/便携版扩展目录并生成 `start-tauritavern.sh`、`show-agy-pair.sh` 与应用菜单项 `TauriTavern (AGY)`，可用 `--mode tt`，支持 `--tt-data-dir`） |
| **5.** 仅安装 TauriTavern 前端扩展（免本机 `agy`） | `--mode tauritavern --tt-exe "<TT路径>" --skip-agy --non-interactive`（或直接引导在 TT「扩展 → 安装扩展」填 `https://github.com/Stalker457/agy-tavern-bridge-tt`） |
| **6.** 只部署为远端运行节点 `agy-tavern-node` | `--mode node --node-net-mode <vpn\|lan\|public\|proxy> --non-interactive`（**必须显式传 `--node-net-mode`**，否则无 VPN 时会静默回退 `proxy` 仅绑 `127.0.0.1`；可按需加 `--port <端口>`、`--node-public-ip <IP>`） |
| **启停 / 更新 / 卸载** | **酒馆插件**：启停 `--toggle` · 更新 `--update --non-interactive`（自动继承 `--skip-agy`，恢复加 `--with-agy`）· 卸载 `--uninstall --non-interactive`<br>**远端节点**：更新 `--mode node --update --non-interactive` · 卸载 `--mode node --uninstall --non-interactive` |

**注意事项**：
- 装完 `agy` 后若当前 shell 找不到命令，在同一 shell 内执行 `export PATH="$HOME/.local/bin:$HOME/.agy/bin:$PATH"` 再自检，不要擅自改用户的 `.bashrc` / `.profile`；
- 仅在用户明确要求局域网/远程访问时才传 `--host 0.0.0.0`，并提醒用户设置访问密码或防火墙；
- 接入现有 SillyTavern（`--mode external --non-interactive`）后，若 `config.yaml` 未开启 `enableServerPlugins: true`，需征得用户同意后再备份并开启，并重启现有酒馆。

---

### 3.3 Docker / NAS

> **跨会话提醒**：与 Linux 一致，下载、执行与清理**必须在同一条命令（同一会话）中完成**，否则 `$s` 会丢失：
> ```bash
> s=$(mktemp /tmp/agy-docker.XXXXXX.sh) && curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s" && bash "$s" <下表参数>; rm -f "$s"
> ```
> 若工具禁止 `&&`/`;` 串联，改用 `"$HOME/.agy-docker-tmp.sh"` 分步下载、执行后再 `rm -f "$HOME/.agy-docker-tmp.sh"`。

| 对应 2.2 节选项 | 传给 `docker-setup.sh` 的参数 |
| :--- | :--- |
| **1.** 全新裸机从零拉起官方 ST 容器 + 本机（容器内）`agy` | `enable --init-st --non-interactive`（指定端口加 `--st-port <端口>`） |
| **2.** 已有 ST 容器叠加完整模式（含容器内 `agy`） | `enable --non-interactive` |
| **3.** 已有 ST 容器仅装前后端插件（免 `agy`，不重建镜像） | `enable --remote-only --non-interactive`（离线包可加 `--bundle-file <tar.gz>` 或 `--bundle-dir <目录>`） |
| **4 / 5.** TauriTavern（TT 酒馆） | TT 为本地桌面/移动端原生客户端，不在 Docker 容器内运行；请在桌面端改走 **3.1 Windows / 3.2 Linux**，或直接在 TT 内粘贴 `https://github.com/Stalker457/agy-tavern-bridge-tt` 安装扩展，并在 Docker 中执行下方 **6.** 部署远端节点供 TT 连接 |
| **6.** 独立部署远端运行节点容器（不碰酒馆容器） | `node-enable --node-net-mode <vpn\|lan\|public\|proxy> --non-interactive`（**必须显式传 `--node-net-mode`**；可按需加 `--node-port <端口>`、`--node-public-ip <IP>`） |
| **更新 / 状态 / 卸载** | 酒馆容器：`bash agy-bridge/docker-setup.sh update\|status\|uninstall`<br>节点容器：`bash ~/.agy-tavern-node-docker/docker-setup.sh node-update\|node-pair\|node-uninstall` |

**关键说明**：
- 脚本不修改用户既有 `docker-compose.yml` 与 `config/config.yaml`，新增文件统一在 `<ST目录>/agy-bridge/`；
- **完整模式**对两个插件目录开放写权限以支持网页端免 `docker.sock` 热更；**纯远端插件模式（`--remote-only`）**为只读挂载（`:ro`），后续在宿主机执行 `bash agy-bridge/docker-setup.sh update` 更新；
- SillyTavern 1.19+ 默认开启 `whitelistMode: true`，如宿主机浏览器遇 `403`，按 M5 只指引用户调整 `whitelist` 或开启 `basicAuthMode`，不要擅自关闭白名单。

---

### 3.4 免编译 Release 纯插件包（仅装酒馆前后端、免本机 `agy` / 适合 macOS、Termux 或无 Git 环境）

当用户明确只要**手动放入前后端插件包**，或环境为 macOS / Termux / 无 Git 编译条件时：

1. 对应获取方式：
   - **TauriTavern 在线直装（最推荐，全平台含手机）**：直接在 TT「扩展 → 安装扩展」粘贴 `https://github.com/Stalker457/agy-tavern-bridge-tt` 安装并重启即可，无需手工解压或改 `config.yaml`。
   - 从 GitHub Releases 最新版下载离线压缩包及校验文件（先查 `https://api.github.com/repos/Stalker457/antigravity-tavern-plugin/releases/latest` 获取最新 `tag_name` 与各资产的 `browser_download_url`，不要硬编码旧版本号）：
     - SillyTavern（Windows）：`agy-tavern-st-plugin-bundle-v<version>.zip` + `SHA256SUMS.txt`
     - SillyTavern（Linux / macOS / Termux）：`agy-tavern-st-plugin-bundle-v<version>.tar.gz` + `SHA256SUMS.txt`
     - TauriTavern（全平台离线包）：`agy-tavern-tt-extension-v<version>.zip` + `SHA256SUMS-tt.txt`（解压 `agy-tavern-bridge-tt/` 到 TT 的 `data/default-user/extensions/` 目录即可，无需 `config.yaml` 开关）
2. 校验 SHA-256 通过后，**解压合并到用户的 SillyTavern 根目录**，确认以下两个目录落位：
   - 服务端插件：`<ST根目录>/plugins/agy-tavern-bridge/index.mjs`
   - 前端扩展：`<ST根目录>/public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js`
3. 检查 `<ST根目录>/config.yaml`（或 `<ST根目录>/config/config.yaml`）是否开启 `enableServerPlugins: true`（未开启时须征得用户确认后备份为 `config.yaml.agy-bak` 并开启，或让 Windows 用户双击根目录的 `enable-agy-plugin.bat`），然后重启 SillyTavern。
4. 后续升级无需重新解压，裸机安装可直接让用户在酒馆网页「控制中心 → 高级设置 → 运行节点」一键更新。

> 连续失败 2 次以上：停止重试，把完整报错原文交给用户并说明卡在哪一步。

---

## 4. 安装后必做自检清单（按模式验收）

### 4.1 完整安装模式（含本机 / 容器 `agy`）

- **Windows `-Mode desktop`**：`agy plugin validate "$HOME\.gemini\config\plugins\antigravity-tavern-plugin"` 退出码 `0` + `Test-Path "$HOME\antigravity-tavern-plugin\启动酒馆-浏览器模式.bat"` 为真（注意 `.bat` 位于仓库目录 `$HOME\antigravity-tavern-plugin\`，不在 `.gemini\config\plugins\` 内）+ 已打印访问地址。
- **Windows `-Mode cli`**：`agy --version` 正常输出 + `Test-Path "$HOME\antigravity-tavern-plugin\启动酒馆.bat"` 为真 + 已打印访问地址。
- **Windows `-Mode external`（含本机 `agy`）**：`agy --version` 正常输出 + 确认 `<ST根目录>\plugins\agy-tavern-bridge\index.mjs` 与 `<ST根目录>\public\scripts\extensions\third-party\agy-tavern-bridge-ui\index.js` 已落位 + 检查 `<ST根目录>\config.yaml`（或 `<ST根目录>\config\config.yaml`）中 `enableServerPlugins: true` 状态（未开启则按 M2 征得用户同意后再改）；仅在酒馆已重启且运行时再探 `http://127.0.0.1:<st-port>/api/plugins/agy-tavern-bridge/health` 确认 `"ok": true`。
- **TauriTavern（Windows / Linux）**：确认目标 TT 扩展目录内已存在 `agy-tavern-bridge-tt/manifest.json` 与 `index.js`；完整模式同时确认伴生启动器与配对查看脚本已生成（Windows `<TT目录>\启动TauriTavern(含AGY).bat` 与 `查看AGY配对串.bat`——若 `<TT目录>` 只读，如 `C:\Program Files\` 下无管理员权限，脚本会自动回退仅保存在 `$HOME\antigravity-tavern-plugin\`，此时核验该目录即可；Linux `<插件目录>/start-tauritavern.sh`、`show-agy-pair.sh` 及默认路径 `~/.local/share/applications/agy-tauritavern.desktop`）。
- **Linux `systemd`（服务成功启用）**：确认 `systemctl --user is-active agy-tavern.service` 输出 `active`，并执行：
  ```bash
  curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:<st-port>/
  curl -fsS http://127.0.0.1:<st-port>/api/plugins/agy-tavern-bridge/health
  ```
  确认首页返回 `200`、健康接口 JSON 含 `"ok": true`（绝不打印任何密钥字段）。
- **Linux `headless`（或无 systemd 自动降级）**：确认 `agy --version` 正常、`~/antigravity-tavern-plugin/start-tavern.sh` 已生成且可执行 + 已打印访问地址；**不要去 `curl` 未启动的端口**，也不要代用户在后台拉起常驻进程。
- **Linux `external`（接入现有 ST）**：确认 `agy --version`、`<ST根目录>/plugins/agy-tavern-bridge/index.mjs`、`<ST根目录>/public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js` 落位及 `<ST根目录>/config.yaml`（或 `config/config.yaml`）中 `enableServerPlugins: true` 状态；**仅在现有酒馆已重启且运行时**再探 `/api/plugins/agy-tavern-bridge/health`。
- **Docker 完整模式**：
  ```bash
  docker exec <container> node -e "fetch('http://127.0.0.1:8000/api/plugins/agy-tavern-bridge/health').then(r=>r.text()).then(t=>console.log(t))"
  docker exec <container> agy --version
  ```
  确认健康接口 `"ok": true` 且 `agy --version` 正常。

### 4.2 纯酒馆前后端 / TT 扩展模式（免本机 `agy`：`--skip-agy` / `-SkipAgy` / `--remote-only` / 纯插件包）

- **不要检查或强制安装 `agy`**。
- [ ] **原版 SillyTavern（接入现有 ST / Docker / 离线包）**：确认服务端插件（`plugins/agy-tavern-bridge/index.mjs`）与前端扩展（`public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js`）均已就位（Docker 则验证 `docker-setup.sh status` 为运行中）；若酒馆已重启且 `enableServerPlugins: true`，调用 `/api/plugins/agy-tavern-bridge/health` 确认 `"ok": true`；若尚未重启或未开开关，明确告知用户重启后生效。
- [ ] **原版 SillyTavern（选项 3 新装纯 ST：`cli -SkipAgy` / `systemd --skip-agy`）**：托管 ST 根目录位于 Windows `%USERPROFILE%\.gemini\antigravity\plugin_data\antigravity-tavern-plugin\sillytavern\` 或 Linux `~/.gemini/antigravity/plugin_data/antigravity-tavern-plugin/sillytavern/`，确认该目录下上述前后端插件就位，并核验启动器已生成（Windows `$HOME\antigravity-tavern-plugin\启动酒馆.bat`；Linux `~/antigravity-tavern-plugin/start-tavern.sh`，若 `systemd` 成功启用则确认 `systemctl --user is-active agy-tavern.service` 为 `active` 并可探 `/health`；未启进程时勿 `curl` 端口）。
- [ ] **TauriTavern（TT 酒馆）**：确认目标 TT 扩展目录内 `agy-tavern-bridge-tt/manifest.json`、`index.js`、`style.css` 均已就位（TT 无需 `config.yaml` 开关，重启 TT 即可生效）。
- [ ] 确认未在用户启用远端节点前篡改用户原有的酒馆自定义 API 配置。

### 4.3 远端运行节点模式（`node` / `-NodeMode` / `node-enable`）

- [ ] 确认节点服务/容器处于运行状态（Linux `systemctl --user status agy-tavern-node.service`、Docker `docker ps`、Windows 进程/启动脚本已生成）。
- [ ] **严禁读取或把完整 `agy-node://v1/...` 配对串 / `nodeSecret` 写入日志或公开汇报**（M3）；引导用户自行查看终端输出，或运行对应 `--pair` / `-Pair` / `node-pair` 命令获取。

### 4.4 自检异常处置

| 现象 | 正确动作 | 禁止动作 |
| :--- | :--- | :--- |
| 完整模式缺少 `agy` | 按场景补装 CLI 并刷新 PATH 再验 | 伪造别名 |
| 健康探针 404 | 确认 `enableServerPlugins: true` 已开并重启酒馆 | 改 ST 源码或手改插件代码 |
| 健康探针 403 / 401 | 指引用户调整 `whitelist` 或密码认证 | 擅自关闭 `whitelistMode` / `basicAuthMode` |
| 端口不通 | 检查监听进程与端口占用 | 关闭防火墙 |

---

## 5. 交付汇报模板

### A. 完整安装（含本机 `agy`）

```text
安装完成。

访问地址：<脚本打印的酒馆地址>

启动方式（按实际安装形态仅保留对应一行）：
- Windows 独立安装（-Mode cli）：先双击 %USERPROFILE%\antigravity-tavern-plugin\启动酒馆.bat 启动服务（保持黑框开启），再用浏览器打开上方地址；
- Windows 桌面内置插件（-Mode desktop）：在 Antigravity 桌面端开启 [Antigravity Tavern](customization://antigravity-tavern-plugin)（如未显示请刷新或重启桌面端）进入侧边栏，或双击 %USERPROFILE%\antigravity-tavern-plugin\启动酒馆-浏览器模式.bat 在浏览器打开；
- Linux 前台模式（--mode headless）：先运行 ~/antigravity-tavern-plugin/start-tavern.sh 启动服务，再访问上方地址；
- Linux 后台模式（--mode systemd） / Docker：服务已在后台常驻运行，可直接打开上方地址；
- 接入已有 SillyTavern（external）：按你原有方式启动或重启 SillyTavern 后访问上方地址。

首次使用步骤：
打开酒馆 → 点击右上角「控制中心」→ 点击「网页登录」→ 用你本人的 Google 账号完成授权即可开始对话（接口会自动配置并连接）。
```

### B. 纯酒馆前后端插件模式（免本机 `agy`）

```text
酒馆前后端插件已安装完成（未安装本机 agy，不影响你原本的酒馆 API 配置）。

访问地址：<酒馆地址>

启动方式（按实际安装形态仅保留对应一行）：
- Windows 新装纯 ST（-Mode cli -SkipAgy）：先双击 %USERPROFILE%\antigravity-tavern-plugin\启动酒馆.bat 启动服务（保持黑框开启），再用浏览器打开上方地址；
- Linux 前台 / 无 systemd 降级：先运行 ~/antigravity-tavern-plugin/start-tavern.sh 启动服务，再访问上方地址；
- Linux 后台（systemd） / Docker：服务已在后台常驻运行，可直接打开上方地址；
- 接入已有 SillyTavern：按你原有方式启动或重启 SillyTavern 后访问上方地址（如刚开启 enableServerPlugins，请先重启一次酒馆）。

配对远端节点步骤：
打开酒馆 → 右上角「控制中心」→「账号登录」→「高级设置」→「运行节点」→ 点击「+ 添加远端节点」，粘贴远端节点生成的 agy-node://v1/... 配对串并保存启用即可。
```

### C. 远端运行节点模式（`agy-tavern-node`）

```text
远端运行节点已部署并启动。

后续步骤：
1. 出于安全红线，自动安装阶段不向日志打印密钥；请在你本机获取并复制 agy-node://v1/... 配对串：
   - Windows：直接双击插件目录（默认 %USERPROFILE%\antigravity-tavern-plugin\）内的「查看AGY配对串.bat」（自动复制到剪贴板），或在 PowerShell 运行 powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME\antigravity-tavern-plugin\scripts\setup-windows.ps1" -Pair
   - Linux / WSL2：bash ~/antigravity-tavern-plugin/scripts/setup-linux.sh --mode node --pair
   - Docker / NAS：bash ~/.agy-tavern-node-docker/docker-setup.sh node-pair
2. 在你的酒馆（原版 SillyTavern 或 TauriTavern）控制台中打开「控制中心 → 账号登录 → 高级设置 → 运行节点 → + 添加远端节点」，粘贴配对串并保存启用；
3. 启用后可在酒馆控制台直接点击「网页登录」完成该节点的 Google 账号授权；
4. （仅 Windows 提醒）非交互安装默认未自动放行 Windows 防火墙；若走局域网/公网组网且其他设备连不上，请手动放行对应 TCP 端口（默认 18767）。
```

### D. TauriTavern（TT 酒馆）接入完成

- **完整模式（含本机 `agy` 伴生节点）**：

```text
TauriTavern 扩展与本机伴生节点已安装完成。

日常启动方式：
- Windows：双击 TT 目录内的「启动TauriTavern(含AGY).bat」启动（并行拉起 TT 与后台本机节点，不再往桌面生成快捷方式；从系统托盘完全退出 TT 后自动清理节点）；
- Linux：点击系统应用菜单中的「TauriTavern (AGY)」或运行插件目录内的 start-tauritavern.sh。

首次使用步骤（仅首次需要粘贴一次配对串，之后自动记住）：
1. 用上面的伴生启动器打开 TauriTavern（让本机节点在后台跑起来）；
2. 获取本机节点配对串（出于安全红线，自动安装阶段不向日志打印密钥）：
   - Windows：双击 TT 目录（或插件目录）内的「查看AGY配对串.bat」（会自动复制到剪贴板）；
   - Linux：在终端运行 ~/antigravity-tavern-plugin/show-agy-pair.sh 复制配对串；
3. 在 TT 中点击底部状态栏「控制台 → 控制中心 → 高级设置 → 运行节点 → + 添加远端节点」，粘贴配对串并「保存并启用」；
4. 启用后在「控制中心」点击「网页登录」，用你本人的 Google 账号完成授权即可开始对话。
```

- **纯远端模式（`-SkipAgy` / `--skip-agy` / 独立扩展包，免本机 `agy`）**：

```text
TauriTavern 前端扩展已安装完成（未安装本机 agy，不影响你原本的 TT API 配置）。

后续步骤：
1. 照常重启 TauriTavern（无需伴生启动器）；
2. 点击底部状态栏「控制台 → 控制中心 → 高级设置 → 运行节点 → + 添加远端节点」，粘贴远端节点生成的 agy-node://v1/... 配对串保存并启用即可开始对话。
```

### 附：必发给用户的《ACP 模式核心使用指南》（请完整输出，勿省略压缩）

> **给 AI Agent 的强制要求**：本插件基于 **ACP 有状态增量会话** 运行，使用习惯与传统直连 API 酒馆差异较大。完成上述 A / B / C / D 任一交付步骤后，**请务必将下方 6 条使用指南完整输出给用户阅读**（保留结构、路径与关键数值，不要浓缩成一两句敷衍带过），再结束本次安装对话。

```markdown
---
### 📖 首次使用必读：ACP 模式核心使用指南（与传统 API 酒馆不同）

本插件采用 **ACP 有状态增量会话**（首轮同步完整上下文，后续只发增量 Diff），和传统每轮全量重发的直连 API 酒馆玩法不同。花 1 分钟看完下面 6 点，能帮你省下大量额度、稳住 85%～95% 前缀缓存，并避免长剧情后期掉智商或连不上：

1. **模型、推理强度与额度倍率参考**
   - **主力模型推荐**（现阶段推荐 **`neon`** 与 **`hydrogen`**，**不推荐 `helium`**）：
     - **`neon`（主力首选 · 推荐）**：文风均衡，前缀缓存保活时间长（实测静置 **30 分钟以上，最长可达 60 分钟**仍常命中）；
     - **`hydrogen`（轻量省额 · 推荐）**：单次耗额最低，且前缀缓存保活稳定（实测可达 **25～30 分钟**），适合日常省额长对话；
     - **`carbon`（高配进阶）**：额度充裕时可选，上限更高（预计缓存保活也偏长）；
     - **`helium`（现阶段不推荐）**：虽然速度快、文风尚可、账面价格便宜，但前缀缓存保活过短（实测仅约 **2～5 分钟**，最短 **2 分钟**即可能失效，超过 2 分钟便不再安全），正常阅读节奏下极易反复冷启动重算，反而消耗大量额度——**除非阅读与回复非常快，否则不建议在 ACP 酒馆中使用**。
   - **日常推理强度选 `medium`**：面对酒馆的大预设与长上下文更稳。**不推荐默认用 `low`**——酒馆大预设一次性输入后，跑 **2～3 轮**容易失去注意力或漏设定（仅在预设很精简、追求极限吐字速度时考虑 `low`）。`high` 仅在关键复杂推理节点按需临时切换。
   - **倍率与额度参考**：以 Pro 订阅为例（周额度约 **120 美元**，5 小时窗口约 **30 美元**），相对倍率约为 **`hydrogen` / `helium` = 1x，`neon` = 2x，`carbon` = 8x**（注意：`helium` 因缓存过短易反复失效，实际长对话耗额往往明显高于账面倍率）。

2. **如何保住前缀缓存（哪些操作会导致缓存归零）**
   - 以下情况会让当轮缓存归零（下一轮起自动恢复高命中，不会丢剧情）：
     - 超过模型缓存保活时间未发消息（`neon` 30 分钟以上、最长可达 60 分钟，`hydrogen` 约 25～30 分钟，`helium` 仅约 2～5 分钟且最短 2 分钟就可能过期）；
     - 中途切换模型或推理强度；
     - 在提示词最靠前位置每轮注入变动内容（如顶部时间戳/动态状态栏——尽量放到提示词靠后位置）；
     - 大改早期楼层、频繁连续划卡（Swipe）或整套切换预设；
     - 手动/自动换新会话、开关只读工具、重启后端，或误开启「每轮无状态（实验）」策略。

3. **强烈建议开启「定期自动换新」（300K / 400K / 500K 节奏）**
   - 虽然模型窗口显示 **1M**，但 Antigravity 上游内置**自动上下文压缩**，超过 **512K** 后可能先被上游自动折成摘要——既易丢设定细节，也会直接打断缓存。
   - 常规 4000 字长回复每轮上下文约增加 **10K～20K（均值 ~14.5K）**，20～30 轮左右就会到 400K：**300K 可考虑换，400K 是黄金换新点，500K 必须换**。
   - 建议立刻去 **控制中心 → 会话保鲜策略** 开启 **「定期自动换新」**：轮数设 **20～30 轮**（默认 `25`）、上下文设 **300K～400K**（默认 `350K`，不建议超 `450K`），并可同步勾选 **「大改自动洗白」**。

4. **换新会话会不会失忆？长期记忆怎么控制？**
   - **不会失忆**：换新会话只是关掉积满过程冗余的旧会话，下一轮会自动把酒馆当前输出的预设、角色卡、世界书和聊天楼层全量同步到新会话（超 188 KB 自动无损分片）。
   - 但换新洗不掉酒馆自己单轮发出的纯聊天体量。长剧情控上下文优先级：
     - **最优先推荐**：搭配酒馆的 **数据库 / 记忆总结插件**（如表格记忆、外置数据库等），聊天窗只留近期楼层，换新后上下文立刻回归清爽；
     - **不用数据库插件的替代做法**：在酒馆设合理的 **最大上下文长度**（如 250K～300K）自动滑窗截断老楼层，或每隔一段剧情用 Summarize / 手动总结写入作者注释或世界书后隐藏（`/hide`）早期楼层再换新。

5. **什么情况下建议主动点状态栏「✨ 换新会话」**
   - 剧情告一段落、大跨度切场景/换章节，或刚做完阶段总结并隐藏旧楼层；
   - 上下文接近 **400K**，或明显感觉模型开始复读、忘设定、不遵守格式规范；
   - 刚修改控制台系统提示词/只读工具开关需立刻生效，或刚大改/删除早期楼层、整套换预设（未开「大改自动洗白」时）；
   - 状态栏「✨ 换新会话」出现保鲜提醒，或久放缓存已归零且旧会话已经臃肿时。

6. **手机 / 非本机设备如何访问酒馆（默认仅本机可访问）**
   - 出于安全考虑，一键脚本独立安装的酒馆默认**仅监听本机 `127.0.0.1`**，默认只能在这台设备本机打开：
     - **Windows / Linux 桌面 / WSL2 独立安装**：在**本机浏览器**打开酒馆 → **控制中心 → 高级设置 → 引擎与服务 → 服务管理 → 局域网访问**，按向导设密码（推荐）一键开启并自动重启，开启后会列出手机可打开的局域网地址（`/v1` 模型接口仍严格锁定本机）；
     - **无界面 Linux 服务器 / VPS 独立安装**：网页开关仅限本机回环修改，请在终端重配时传 `--host 0.0.0.0`（并设访问密码或白名单），或通过 **SSH 隧道 / Tailscale / 反向代理**访问；
     - **Docker / NAS 部署**：如外机访问遇 403（ST 1.19+ 默认 `whitelistMode: true`），请在 `config/config.yaml` 开启 `basicAuthMode: true` 或将可信 IP 加入 `whitelist`；
     - **接入已有酒馆 / 手动插件包**：完全沿用你原酒馆自己的网络配置（如需开放请改原酒馆 `config.yaml` 中的 `listen: true` 及密码/白名单）。
   - **不想自己折腾？** 直接对我说 **「帮我开启手机 / 局域网访问」**，我可以直接按你当前的安装方式帮你配置并设好访问密码（公网服务器务必保留密码或走 Tailscale / SSH 隧道）。
---
```

> **Agent 到此必须停止**：不要替用户点「网页登录」、不要读登录 token、不要打印明文配对串或密钥。
> *(补充：若用户在交付后主动要求你帮忙开启手机 / 局域网访问，经用户明确确认访问范围与密码保护后，可按当前安装形态协助配置并重启，切勿在未设密码时直接裸奔公网。)*
