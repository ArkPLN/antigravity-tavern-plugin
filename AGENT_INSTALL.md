# AGENT_INSTALL.md — AI Agent 自动安装标准剧本（SOP）

> **这份文件的读者是 AI Agent，不是人类。**
> 当用户把仓库链接发给你并说「帮我安装一下这个酒馆插件」时，严格按本剧本执行：
> **读红线 → 探测环境 → 询问用户安装形态 → 执行对应安装 → 按模式自检 → 汇报结果并停止**。
> 目标：尽量全自动，且**绝不**触碰配置、凭据与安全红线。

- **仓库**：`https://github.com/Stalker457/antigravity-tavern-plugin`
- **插件构成**：服务端插件 `plugins/agy-tavern-bridge/` + 前端扩展 `public/scripts/extensions/third-party/agy-tavern-bridge-ui/`（两者缺一不可，不能只用酒馆网页的 Git URL 安装）
- **默认引擎**：ACP 模式（`engineMode` 缺省即 `"acp"`），安装后无需额外改接口

---

## 0. 执行摘要

| 步骤 | 动作 | 判定 |
| :--- | :--- | :--- |
| 1 | 读取第 1 节安全红线 | **必须全部遵守，无例外** |
| 2 | 只读探测环境（OS / Node / Git / `agy` / Docker） | 仅做只读查询 |
| 3 | 若用户未明确说明，**先用 1 句话问清安装形态（4 选 1）** | 禁止擅自猜测 |
| 4 | 执行对应形态的唯一安装路径 | 成功后再进入自检 |
| 5 | 按第 4 节执行对应模式的自检清单 | 全部 `PASS` 才算完成 |
| 6 | 按第 5 节交付结果并停止 | **不要替用户登录，不打印凭据** |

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
```

```bash
# Linux / macOS / WSL2
uname -s
node --version
git --version
agy --version
docker version --format '{{.Server.Version}}' 2>/dev/null
```

### 2.2 动手前先用 1 句话问清用户需求（除非用户消息里已经说明）

直接用简短清晰的问题让用户选一个：

> 请确认一下您想怎么安装：
> 1. **新装一套独立酒馆 + 本机 `agy`**（不影响原有酒馆；Windows 若需内嵌在 Antigravity 桌面端侧边栏请说明）
> 2. **接入您现有的 SillyTavern + 本机 `agy`**（如方便可附上酒馆路径）
> 3. **只安装酒馆前后端插件（免本机 `agy`，用来连接已有远端节点）**（如接现有酒馆可附上路径）
> 4. **只部署为远端运行节点 `agy-tavern-node`（不装酒馆）**（仅在这台机器上跑 `agy` 给其他酒馆连）
>
> *(如果环境里同时有本机和 Docker，也请顺便告诉我装在本机还是 Docker；如果已有安装只需**更新**或**卸载**也可以直接说。)*

拿到用户回答后，按第 3 节对应路径全自动执行。

---

## 3. 按环境与形态执行安装

### 3.1 Windows（PowerShell）

**注意事项**：
- PowerShell 5.1 默认 `Restricted` 策略会拦 `.ps1` 文件，执行本地脚本统一加 `-ExecutionPolicy Bypass`；
- 裸机缺 Node.js / Git / `agy` 时不需要提前手工安装，脚本会自动补装（选择 `-SkipAgy` 时会跳过 `agy`）。

先将脚本下载到临时文件，再按用户所选形态执行**对应的一条命令**：

```powershell
$s = "$env:TEMP\agy-setup-windows.ps1"
Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-windows.ps1" -OutFile $s
```

| 用户选择的形态 | 执行命令 |
| :--- | :--- |
| 1. 新装独立酒馆 + 本机 `agy` | `powershell -ExecutionPolicy Bypass -File $s -Mode cli -NonInteractive` |
| 1b. 注册为 Antigravity 桌面端内置插件 | `powershell -ExecutionPolicy Bypass -File $s -Mode desktop -NonInteractive` |
| 2. 接入现有酒馆 + 本机 `agy` | `powershell -ExecutionPolicy Bypass -File $s -Mode external -StRoot "<酒馆路径>" -NonInteractive` |
| 3. 只装酒馆前后端插件（免本机 `agy`） | 接现有酒馆：`powershell -ExecutionPolicy Bypass -File $s -Mode external -StRoot "<酒馆路径>" -SkipAgy -NonInteractive`<br>新装纯酒馆：`powershell -ExecutionPolicy Bypass -File $s -Mode cli -SkipAgy -NonInteractive` |
| 4. 只部署为远端运行节点（不装酒馆） | `powershell -ExecutionPolicy Bypass -File $s -NodeMode -NonInteractive`（可按需加 `-NodeNetMode vpn\|lan\|public\|proxy`、`-NodePort <端口>`） |
| 更新 / 卸载 | 更新：`-Update -NonInteractive`（自动继承 `-SkipAgy` 偏好，恢复本机 `agy` 加 `-WithAgy`）<br>卸载：`-Uninstall -NonInteractive` |

> 可选参数：`-Port <端口>`（新装时指定端口，省略则随机分配 `10001–59999`）、`-Proxy http://<host>:<port>`。
> 接入现有酒馆（`-Mode external -NonInteractive`）时，脚本**不会擅自改写 `config.yaml`**；如检查发现 `enableServerPlugins` 未设为 `true`，须先询问用户确认，再备份为 `config.yaml.agy-bak` 并开启，然后重启该酒馆生效（或提示用户双击酒馆目录中的 `enable-agy-plugin.bat`）。

---

### 3.2 Linux / WSL2 / 服务器

先用 `mktemp` 下载临时脚本（避免写死 `/tmp/` 撞权限），再执行**对应的一条命令**：

```bash
s=$(mktemp /tmp/agy-setup.XXXXXX.sh)
curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh -o "$s"
```

| 用户选择的形态 | 执行命令（跑完后 `rm -f "$s"`） |
| :--- | :--- |
| 1. 新装独立酒馆 + 本机 `agy`（systemd 后台，推荐） | `bash "$s" --mode systemd --non-interactive`（无 systemd 自动降级前台脚本；或用 `--mode headless`） |
| 2. 接入现有酒馆 + 本机 `agy` | `bash "$s" --mode external --st-root "<酒馆路径>" --non-interactive` |
| 3. 只装酒馆前后端插件（免本机 `agy`） | 接现有酒馆：`bash "$s" --mode external --st-root "<酒馆路径>" --skip-agy --non-interactive`<br>新装纯酒馆：`bash "$s" --mode systemd --skip-agy --non-interactive` |
| 4. 只部署为远端运行节点（不装酒馆） | `bash "$s" --mode node --non-interactive`（可按需加 `--node-net-mode vpn\|lan\|public\|proxy`、`--port <端口>`） |
| 启停 / 更新 / 卸载 | 启停：`--toggle` · 更新：`--update --non-interactive`（自动继承 `--skip-agy`，恢复加 `--with-agy`）· 卸载：`--uninstall --non-interactive` |

**注意事项**：
- 装完 `agy` 后若当前 shell 找不到命令，在同一 shell 内执行 `export PATH="$HOME/.local/bin:$HOME/.agy/bin:$PATH"` 再自检，不要擅自改用户的 `.bashrc` / `.profile`；
- 仅在用户明确要求局域网/远程访问时才传 `--host 0.0.0.0`，并提醒用户设置访问密码或防火墙；
- 接入现有酒馆（`--mode external --non-interactive`）后，若 `config.yaml` 未开启 `enableServerPlugins: true`，需征得用户同意后再备份并开启，并重启现有酒馆。

---

### 3.3 Docker / NAS

先用 `mktemp` 下载脚本：

```bash
s=$(mktemp /tmp/agy-docker.XXXXXX.sh)
curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/docker-setup.sh -o "$s"
```

| 用户选择的形态 | 执行命令（跑完后 `rm -f "$s"`） |
| :--- | :--- |
| 1. 已有酒馆容器叠加完整模式（含容器内 `agy`） | `bash "$s" enable --non-interactive` |
| 1b. 全新裸机从零拉起官方酒馆 + 完整模式 | `bash "$s" enable --init-st --non-interactive`（指定端口加 `--st-port <端口>`） |
| 3. 已有酒馆容器只装前后端插件（免 `agy`，不重建镜像） | `bash "$s" enable --remote-only --non-interactive`（离线包可加 `--bundle-file <tar.gz>` 或 `--bundle-dir <目录>`） |
| 4. 独立部署远端运行节点容器（不碰酒馆容器） | `bash "$s" node-enable --non-interactive`（可加 `--node-port <端口>`、`--node-net-mode ...`） |
| 更新 / 状态 / 卸载 | 更新：`bash agy-bridge/docker-setup.sh update` · 状态：`status` · 卸载：`uninstall`（节点运维用 `~/.agy-tavern-node-docker/docker-setup.sh node-update\|node-pair\|node-uninstall`） |

**关键说明**：
- 脚本不修改用户既有 `docker-compose.yml` 与 `config/config.yaml`，新增文件统一在 `<ST目录>/agy-bridge/`；
- **完整模式**对两个插件目录开放写权限以支持网页端免 `docker.sock` 热更；**纯远端插件模式（`--remote-only`）**为只读挂载（`:ro`），后续在宿主机执行 `bash agy-bridge/docker-setup.sh update` 更新；
- SillyTavern 1.19+ 默认开启 `whitelistMode: true`，如宿主机浏览器遇 `403`，按 M5 只指引用户调整 `whitelist` 或开启 `basicAuthMode`，不要擅自关闭白名单。

---

### 3.4 免编译 Release 纯插件包（仅装酒馆前后端、免本机 `agy` / 适合 macOS、Termux 或无 Git 环境）

当用户明确只要**手动放入前后端插件包**，或环境为 macOS / Termux / 无 Git 编译条件时：

1. 从 GitHub Releases 最新版下载对应包及校验文件：
   - Windows：`agy-tavern-st-plugin-bundle-vX.Y.Z.zip` + `SHA256SUMS.txt`
   - Linux / macOS / Termux：`agy-tavern-st-plugin-bundle-vX.Y.Z.tar.gz` + `SHA256SUMS.txt`
2. 校验 SHA-256 通过后，**解压合并到用户的 SillyTavern 根目录**，确认以下两个目录落位：
   - 服务端插件：`<ST根目录>/plugins/agy-tavern-bridge/index.mjs`
   - 前端扩展：`<ST根目录>/public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js`
3. 检查 `<ST根目录>/config.yaml` 是否开启 `enableServerPlugins: true`（未开启时须征得用户确认后备份为 `config.yaml.agy-bak` 并开启，或让 Windows 用户双击根目录的 `enable-agy-plugin.bat`），然后重启 SillyTavern。
4. 后续升级无需重新解压，裸机安装可直接让用户在酒馆网页「控制中心 → 高级设置 → 运行节点」一键更新。

> 连续失败 2 次以上：停止重试，把完整报错原文交给用户并说明卡在哪一步。

---

## 4. 安装后必做自检清单（按模式验收）

### 4.1 完整安装模式（含本机 / 容器 `agy`）

- **Windows `-Mode desktop`**：`agy plugin validate "$HOME\.gemini\config\plugins\antigravity-tavern-plugin"` 退出码 `0` + 确认生成快捷方式与访问地址。
- **Windows `-Mode cli`**：`agy --version` 正常输出 + `Test-Path "$HOME\Desktop\启动酒馆.bat"` 为真 + 已打印访问地址。
- **Linux（`systemd` / `headless` / `external`）**：
  ```bash
  curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:<st-port>/
  curl -fsS http://127.0.0.1:<st-port>/api/plugins/agy-tavern-bridge/health
  ```
  确认首页返回 `200`、健康接口 JSON 含 `"ok": true`（绝不打印任何密钥字段）。
- **Docker 完整模式**：
  ```bash
  docker exec <container> node -e "fetch('http://127.0.0.1:8000/api/plugins/agy-tavern-bridge/health').then(r=>r.text()).then(t=>console.log(t))"
  docker exec <container> agy --version
  ```
  确认健康接口 `"ok": true` 且 `agy --version` 正常。

### 4.2 纯酒馆前后端模式（免本机 `agy`：`--skip-agy` / `-SkipAgy` / `--remote-only` / 纯插件包）

- **不要检查或强制安装 `agy`**。
- [ ] 确认服务端插件（`plugins/agy-tavern-bridge/index.mjs`）与前端扩展（`public/scripts/extensions/third-party/agy-tavern-bridge-ui/index.js`）均已就位（Docker 则验证 `docker-setup.sh status` 为运行中）。
- [ ] 若酒馆已重启且 `enableServerPlugins: true`，调用 `/api/plugins/agy-tavern-bridge/health` 确认 `"ok": true`；若酒馆尚未重启或未开开关，明确告知用户重启后生效。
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

首次使用步骤：
打开酒馆 → 点击右上角「控制中心」→ 点击「网页登录」→ 用你本人的 Google 账号完成授权即可开始对话（接口会自动配置并连接）。
```

### B. 纯酒馆前后端插件模式（免本机 `agy`）

```text
酒馆前后端插件已安装完成（未安装本机 agy，不影响你原本的酒馆 API 配置）。

访问地址：<酒馆地址>（如刚开启 enableServerPlugins，请先重启一次酒馆）

配对远端节点步骤：
打开酒馆 → 右上角「控制中心」→「账号登录」→「高级设置」→「运行节点」→ 点击「+ 添加远端节点」，粘贴远端节点生成的 agy-node://v1/... 配对串并保存启用即可。
```

### C. 远端运行节点模式（`agy-tavern-node`）

```text
远端运行节点已部署并启动。

后续步骤：
1. 在本机终端查看刚才输出的 agy-node://v1/... 配对串（或随时运行对应 --pair / -Pair / node-pair 命令重新显示）；
2. 在你的酒馆控制台中打开「控制中心 → 账号登录 → 高级设置 → 运行节点 → + 添加远端节点」，粘贴配对串并保存启用；
3. 启用后可在酒馆控制台直接点击「网页登录」完成该节点的 Google 账号授权。
```

### 附：给用户的首日使用建议（完成交付时一并附上）

在交付上述 A / B / C 任一模板时，顺手附上以下 4 条简明使用建议，帮助用户少走弯路、保住缓存与额度：

```text
日常使用小建议（保缓存 / 省额度 / 保持模型在线）：
1. 推理强度：日常对话与长篇剧情推荐用 low（最快最省）或 medium（设定/格式更稳）；high 仅在关键转折或复杂推理时按需切换，避免同会话频繁切档。
2. 保住前缀缓存：尽量趁热连续对话（小上下文/轻模型缓存常在 ~5 分钟失效，大上下文主力模型一般可保活 15~20 分钟）；中途切模型、改较早楼层或频繁开关只读工具都会导致重算一次缓存。
3. 推荐开启「定期自动换新」：在「控制中心 → 会话保鲜策略」切换到「定期自动换新」，建议设 20~35 轮（默认 25 轮）或上下文 150K~300K（建议 200K 左右，尽量不超过 350K~500K），防注意力稀释且不删酒馆记录；常改设定/删旧楼可顺手打开「大改自动洗白」。
4. 什么时候主动点状态栏「换新会话」：改完控制台系统提示词/工具开关需立即生效时、大幅删改旧楼层或换分支时、进入新章节或感觉模型开始复读/忘设定时，以及久放缓存已过期且上下文偏大时。
```

> **Agent 到此必须停止**：不要替用户点「网页登录」、不要读登录 token、不要打印明文配对串或密钥。
