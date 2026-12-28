#!/usr/bin/env bash
# Antigravity Tavern Linux 一键安装脚本（安全红线：不改官方 CLI 配置、不碰凭据、不改外部酒馆源码、卸载不删系统依赖）。
set -euo pipefail

DEFAULT_REPO_URL="https://github.com/Stalker457/antigravity-tavern-plugin.git"
DEFAULT_INSTALL_DIR="$HOME/antigravity-tavern-plugin"
PLUGIN_ID="antigravity-tavern-plugin"
GLOBAL_PLUGIN_DIR="$HOME/.gemini/config/plugins/$PLUGIN_ID"
MANAGED_PLUGIN_DATA="$HOME/.gemini/antigravity/plugin_data/$PLUGIN_ID"
CLI_PLUGIN_DATA="$HOME/.gemini/antigravity-cli/plugin_data/$PLUGIN_ID"
EXTERNAL_REGISTRY_FILE="$MANAGED_PLUGIN_DATA/external-st-roots.txt"
INSTALL_PROFILE="$MANAGED_PLUGIN_DATA/install-profile.json"
CLIENT_MODE=""

REPO_URL="${AGY_TAVERN_REPO_URL:-$DEFAULT_REPO_URL}"
INSTALL_DIR="${AGY_TAVERN_INSTALL_DIR:-$DEFAULT_INSTALL_DIR}"
INSTALL_DIR_EXPLICIT=0
if [ -n "${AGY_TAVERN_INSTALL_DIR:-}" ]; then
  INSTALL_DIR_EXPLICIT=1
fi
MODE="${AGY_TAVERN_MODE:-}"
NODE_SUBACTION=""
ACTION_UPDATE=0
ACTION_UNINSTALL=0
ACTION_PAIR=0
EXPLICIT_NODE_MODE=0
HOST="127.0.0.1"
HOST_EXPLICIT=0
PORT=""
NODE_NET_MODE="${AGY_REMOTE_NODE_NET_MODE:-auto}"
NODE_PUBLIC_IP="${AGY_REMOTE_NODE_PUBLIC_IP:-}"
NODE_NAME="${AGY_REMOTE_NODE_NAME:-}"
NODE_PUBLIC_ENDPOINT="${AGY_REMOTE_NODE_PUBLIC_ENDPOINT:-}"
NODE_USE_TLS=0
NODE_TLS_CERT=""
NODE_TLS_KEY=""
NODE_PAIR_ENDPOINT=""
NODE_LAN_IP_SELECTED=""
LAST_APPLIED_FIREWALL_RULE=""
ST_ROOT="${AGY_TAVERN_ST_ROOT:-}"
TT_EXE="${AGY_TAVERN_TT_EXE:-}"
TT_DATA_DIR="${AGY_TAVERN_TT_DATA_DIR:-}"
TT_EXT_DIR=""
TT_NODE_PORT=""
PROXY_URL=""
START_NOW=0
NON_INTERACTIVE=0

info() { printf '[信息] %s\n' "$*"; }
ok() { printf '[完成] %s\n' "$*"; }
warn() { printf '[提示] %s\n' "$*" >&2; }
step() { printf '\n==> %s\n' "$*"; }
die() { printf '[错误] %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Antigravity Tavern Linux 一键安装脚本

用法:
  bash scripts/setup-linux.sh [选项]

模式:
  --mode <systemd|headless|external|toggle|update|uninstall|node|tauritavern>
                              执行模式。交互终端未指定时显示 1/2/3/4/5/6 菜单；
                              非交互环境（curl | bash）默认 headless。
                              node 模式仅在 VPS 上部署独立远端运行端 agy-tavern-node
                              （不安装、不启动 SillyTavern）；
                              tauritavern（简写 tt）接入 TauriTavern。完整模式生成伴随启动脚本，--skip-agy 仅安装前端扩展。
  --toggle                    切换服务启停（运行中关闭，已关闭则打开）。
  --update                    等价于 --mode update（拉取最新代码、重新构建并原地同步已部署目标，不改动端口与存档）；
                              与 --mode node 组合时仅更新并重启 agy-tavern-node（保留密钥与工作区）。
  --uninstall                 等价于 --mode uninstall（仅卸载本插件，绝不删 Node.js/Git/酒馆数据）；
                              与 --mode node 组合时仅卸载 agy-tavern-node 服务与仓库。
  --pair                      配合 --mode node 使用：在当前终端打印一次性配对串 agy-node://v1/...（绝不写入日志）。
  --start                     headless 模式安装完成后立即前台启动。
  --skip-agy                  仅安装酒馆客户端，跳过本机 agy 安装与验证，更新沿用此选择。
  --with-agy                  恢复完整客户端安装，安装或复用本机 agy。
  --non-interactive, -y       不进行任何交互，模式默认 headless。
  -h, --help                  显示本帮助并退出。

路径与网络:
  --repo <url>                仓库地址（默认官方仓库，也可用 AGY_TAVERN_REPO_URL）。
  --dir <path>                安装目录（默认 $HOME/antigravity-tavern-plugin，
                              也可用 AGY_TAVERN_INSTALL_DIR）。
  --proxy <url>               为本次安装设置 HTTP(S)_PROXY，并设置本地 NO_PROXY。

监听、远端节点组网与外部酒馆:
  --host <ip>                 监听地址（默认 127.0.0.1；0.0.0.0 有局域网/公网风险）。
  --port <n>                  端口 1..65535（普通模式缺省由 Launcher 从 18765 自动避让；
                              node 模式缺省 18767）。
  --node-net-mode <mode>      node 模式组网方式：auto|vpn|lan|public|proxy（默认 auto）。
  --node-public-ip <ip>       node 模式 public 组网使用的公网 IP（用于自签 HTTPS 证书 SAN）。
  --node-name <name>          node 模式生成的配对串节点名称（默认主机名）。
  --public-endpoint <url>     node 模式配对串中的自定义访问地址。
  --st-root <dir>             external / uninstall 模式可选：已有 SillyTavern 根目录
                              （省略时自动探测本机常见酒馆目录）。
  --tt-exe <path>             tauritavern 模式可选：TauriTavern 可执行文件（或 .AppImage / 所在目录）。
  --tt-data-dir <dir>         tauritavern 模式可选：自定义 TT 扩展安装目录（默认 ~/.local/share/com.tauritavern.client/...）。

示例:
  curl -fsSL https://raw.githubusercontent.com/Stalker457/antigravity-tavern-plugin/main/scripts/setup-linux.sh | bash
  bash scripts/setup-linux.sh --mode systemd --non-interactive
  bash scripts/setup-linux.sh --mode headless --start
  bash scripts/setup-linux.sh --mode external --st-root "$HOME/SillyTavern"
  bash scripts/setup-linux.sh --mode node
  bash scripts/setup-linux.sh --mode node --pair
  bash scripts/setup-linux.sh --mode node --update
  bash scripts/setup-linux.sh --mode node --uninstall
  bash scripts/setup-linux.sh --uninstall
EOF
}

parse_args() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --mode|--repo|--dir|--host|--port|--st-root|--tt-exe|--tt-data-dir|--proxy|--node-net-mode|--node-public-ip|--node-name|--public-endpoint)
        [ "$#" -ge 2 ] || die "参数 $1 缺少取值"
        case "$1" in
          --mode)
            MODE="$2"
            if [ "$MODE" = "tt" ]; then
              MODE="tauritavern"
            fi
            if [ "$MODE" = "node" ]; then
              EXPLICIT_NODE_MODE=1
            fi
            ;;
          --repo) REPO_URL="$2" ;;
          --dir) INSTALL_DIR="$2"; INSTALL_DIR_EXPLICIT=1 ;;
          --host) HOST="$2"; HOST_EXPLICIT=1 ;;
          --port) validate_port "$2"; PORT="$2" ;;
          --st-root) ST_ROOT="$2" ;;
          --tt-exe) TT_EXE="$2" ;;
          --tt-data-dir) TT_DATA_DIR="$2" ;;
          --proxy) PROXY_URL="$2" ;;
          --node-net-mode) NODE_NET_MODE="$2" ;;
          --node-public-ip) NODE_PUBLIC_IP="$2" ;;
          --node-name) NODE_NAME="$2" ;;
          --public-endpoint) NODE_PUBLIC_ENDPOINT="$2" ;;
        esac
        shift 2 ;;
      --toggle) MODE="toggle"; shift ;;
      --pair)
        ACTION_PAIR=1
        MODE="node"
        EXPLICIT_NODE_MODE=1
        shift ;;
      --update)
        ACTION_UPDATE=1
        if [ "$MODE" != "node" ]; then
          MODE="update"
        fi
        shift ;;
      --uninstall)
        ACTION_UNINSTALL=1
        if [ "$MODE" != "node" ]; then
          MODE="uninstall"
        fi
        shift ;;
      --start) START_NOW=1; shift ;;
      --skip-agy|--with-agy)
        local requested="full"
        if [ "$1" = "--skip-agy" ]; then requested="remote-only"; fi
        [ -z "$CLIENT_MODE" ] || [ "$CLIENT_MODE" = "$requested" ] || die "不能同时指定 --skip-agy 和 --with-agy"
        CLIENT_MODE="$requested"
        shift ;;
      --non-interactive|-y) NON_INTERACTIVE=1; shift ;;
      -h|--help) usage; exit 0 ;;
      --) shift; break ;;
      -*) die "未知参数：$1（使用 --help 查看帮助）" ;;
      *) die "不支持的位置参数：$1（使用 --help 查看帮助）" ;;
    esac
  done

  if [ "$ACTION_UPDATE" -eq 1 ] && [ "$ACTION_UNINSTALL" -eq 1 ]; then
    die "不能同时指定 --update 和 --uninstall"
  fi
  if [ "$MODE" = "node" ] || [ "$EXPLICIT_NODE_MODE" -eq 1 ]; then
    if [ "$ACTION_UPDATE" -eq 1 ]; then
      MODE="node"
      NODE_SUBACTION="update"
    elif [ "$ACTION_UNINSTALL" -eq 1 ]; then
      MODE="node"
      NODE_SUBACTION="uninstall"
    elif [ "$ACTION_PAIR" -eq 1 ]; then
      MODE="node"
      NODE_SUBACTION="pair"
    fi
  fi
}

validate_port() {
  case "$1" in
    ''|*[!0-9]*) die "非法 --port：$1（必须是 1..65535 的整数）" ;;
  esac
  [ "${#1}" -le 5 ] || die "非法 --port：$1（必须是 1..65535 的整数）"
  if [ "$1" -lt 1 ] || [ "$1" -gt 65535 ]; then
    die "非法 --port：$1（必须是 1..65535 的整数）"
  fi
}

validate_common() {
  if [ "$MODE" = "tt" ]; then
    MODE="tauritavern"
  fi
  if [ -n "$MODE" ]; then
    case "$MODE" in
      headless|systemd|external|tauritavern|toggle|update|uninstall|node) ;;
      *) die "非法 --mode：$MODE（可选 systemd|headless|external|tauritavern|toggle|update|uninstall|node）" ;;
    esac
  fi
  [ -n "$REPO_URL" ] || die "--repo 不能为空"
  [ -n "$INSTALL_DIR" ] || die "--dir 不能为空"
  [ -n "$HOST" ] || die "--host 不能为空"
  case "$NODE_NET_MODE" in
    auto|local|vpn|lan|public|proxy) ;;
    *) die "非法 --node-net-mode：$NODE_NET_MODE（可选 auto|local|vpn|lan|public|proxy）" ;;
  esac
  case "$INSTALL_DIR" in
    /*) ;;
    *) INSTALL_DIR="$PWD/$INSTALL_DIR" ;;
  esac
}

is_port_in_use() {
  local p="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tln 2>/dev/null | awk 'NR>1 {print $4}' | grep -Eq ":${p}$" && return 0
  elif command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$p" -sTCP:LISTEN -Pn >/dev/null 2>&1 && return 0
  elif command -v netstat >/dev/null 2>&1; then
    netstat -tln 2>/dev/null | awk '{print $4}' | grep -Eq "(:|\\.)${p}$" && return 0
  fi
  # 精简镜像可能没有 ss、lsof 或 netstat。
  if [ -r /proc/net/tcp ]; then
    awk -v port="$(printf ':%04X' "$p")" '$4 == "0A" && substr($2,length($2)-4)==port {found=1} END {exit !found}' /proc/net/tcp* 2>/dev/null && return 0
  fi
  return 1
}

is_color_tty() {
  [ -t 1 ] && [ -z "${NO_COLOR:-}" ]
}

get_port_listener_pids() {
  local p="$1"
  local pids=""
  if command -v ss >/dev/null 2>&1; then
    pids="$(ss -tlnp 2>/dev/null | awk -v port=":$p" '$4 ~ (port "$") { print $0 }' | grep -Eo 'pid=[0-9]+' | cut -d= -f2 | sort -u || true)"
  fi
  if [ -z "$pids" ] && command -v lsof >/dev/null 2>&1; then
    pids="$(lsof -iTCP:"$p" -sTCP:LISTEN -Pn -t 2>/dev/null | sort -u || true)"
  fi
  printf '%s' "$pids"
}

is_port_owned_solely_by_own_node() {
  local p="$1"
  local pids=""
  pids="$(get_port_listener_pids "$p")"
  [ -n "$pids" ] || return 1
  local pid="" cmdline=""
  for pid in $pids; do
    cmdline=""
    if [ -r "/proc/$pid/cmdline" ]; then
      cmdline="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)"
    elif command -v ps >/dev/null 2>&1; then
      cmdline="$(ps -o args= -p "$pid" 2>/dev/null || true)"
    fi
    case "$cmdline" in
      *dist/remote-node/index.mjs*) ;;
      *) return 1 ;;
    esac
  done
  return 0
}

get_port_owner_name() {
  local p="$1"
  local name=""
  if command -v ss >/dev/null 2>&1; then
    name="$(ss -tlnp 2>/dev/null | awk -v port=":$p" '$4 ~ (port "$") { print $0 }' | sed -n 's/.*users:(("\([^"]*\)".*/\1/p' | head -n 1 || true)"
  fi
  if [ -z "$name" ] && command -v lsof >/dev/null 2>&1; then
    name="$(lsof -iTCP:"$p" -sTCP:LISTEN -Pn -F c 2>/dev/null | sed -n 's/^c//p' | head -n 1 || true)"
  fi
  if [ -z "$name" ]; then
    local pid=""
    pid="$(get_port_listener_pids "$p" | head -n 1 || true)"
    if [ -n "$pid" ] && command -v ps >/dev/null 2>&1; then
      name="$(ps -o comm= -p "$pid" 2>/dev/null | tr -d '[:space:]' || true)"
    fi
  fi
  printf '%s' "$name"
}

pick_random_high_port() {
  local attempt=0
  local p=0
  while [ "$attempt" -lt 50 ]; do
    p=$(( 10001 + ( (RANDOM * 32768 + RANDOM) % 49999 ) ))
    if ! is_port_in_use "$p"; then
      printf '%s' "$p"
      return 0
    fi
    attempt=$((attempt + 1))
  done
  printf '%s' "18765"
}

resolve_standalone_port() {
  if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
    if [ -z "$PORT" ]; then
      PORT="$(pick_random_high_port)"
    fi
    return 0
  fi

  if [ -n "$PORT" ]; then
    if ! is_port_in_use "$PORT"; then
      return 0
    fi
    warn "端口 $PORT 已被占用，请更换其他端口号。"
    PORT=""
  fi

  local input=""
  while true; do
    printf '请输入酒馆端口号 [1024-65535，直接回车随机分配高位端口]: '
    read -r input || input=""
    input="${input#"${input%%[![:space:]]*}"}"
    input="${input%"${input##*[![:space:]]}"}"
    if [ -z "$input" ]; then
      PORT="$(pick_random_high_port)"
      return 0
    fi
    if ! printf '%s' "$input" | grep -Eq '^[0-9]+$' || [ "$input" -lt 1 ] || [ "$input" -gt 65535 ]; then
      warn "端口号无效：$input（请输入 1..65535 之间的整数）。"
      continue
    fi
    if is_port_in_use "$input"; then
      warn "端口 $input 已被占用，请更换其他端口号。"
      continue
    fi
    PORT="$input"
    return 0
  done
}

validate_mode() {
  if [ "$START_NOW" -eq 1 ] && [ "$MODE" != "headless" ]; then
    warn "--start 仅对 headless 模式生效，当前模式为 $MODE，已忽略。"
    START_NOW=0
  fi
}

has_systemd_service() {
  command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ] && [ -f "$HOME/.config/systemd/user/agy-tavern.service" ]
}

find_bg_launcher_pid() {
  local pid_file="$MANAGED_PLUGIN_DATA/headless.pid"
  if [ -f "$pid_file" ]; then
    local saved=""
    saved="$(tr -dc '0-9' < "$pid_file" 2>/dev/null || true)"
    if [ -n "$saved" ] && kill -0 "$saved" 2>/dev/null; then
      printf '%s' "$saved"
      return 0
    fi
  fi
  if command -v pgrep >/dev/null 2>&1; then
    pgrep -f "dist/launcher/index.mjs" 2>/dev/null | head -n 1 || true
  fi
}

is_service_running() {
  if has_systemd_service; then
    systemctl --user is-active --quiet agy-tavern.service 2>/dev/null
    return $?
  fi
  [ -n "$(find_bg_launcher_pid)" ]
}

# 未指定 --mode 时：TTY 走数字菜单；管道 / -y / --non-interactive 默认 headless。
resolve_mode() {
  if [ -n "$MODE" ]; then return 0; fi
  if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
    MODE="headless"
    info "未检测到交互式终端，默认使用 headless 模式（可用 --mode 指定其他模式）。"
    return 0
  fi
  local toggle_label="打开服务"
  if is_service_running; then toggle_label="关闭服务"; fi
  printf '\n请选择操作：\n'
  printf '  1) Antigravity CLI+SillyTavern独立安装（推荐）\n'
  printf '  2) 接入现有酒馆（SillyTavern / TauriTavern）\n'
  printf '  3) 关闭服务 / 打开服务（当前可%s）\n' "$toggle_label"
  printf '  4) 作为远端运行节点部署（仅跑 agy 节点，不装酒馆）\n'
  printf '  5) 更新本插件\n'
  printf '  6) 卸载本插件\n'
  printf '请输入 1/2/3/4/5/6 [默认 1]: '
  local choice=""
  read -r choice || choice=""
  case "$choice" in
    1|"") MODE="systemd"; prompt_client_mode ;;
    2)
      printf '\n请选择要接入的现有酒馆类型：\n'
      printf '  1) SillyTavern（原版酒馆）\n'
      printf '  2) TauriTavern（TT 酒馆）\n'
      printf '请输入编号 [1/2，默认 1]: '
      local ext_type=""
      read -r ext_type || ext_type=""
      case "$ext_type" in
        1|"") MODE="external"; prompt_client_mode ;;
        2) MODE="tauritavern"; prompt_client_mode ;;
        *) die "无效的酒馆类型选项：$ext_type（请输入 1 或 2）" ;;
      esac
      ;;
    3) MODE="toggle" ;;
    4)
      MODE="node"
      EXPLICIT_NODE_MODE=1
      INSTALL_DIR_EXPLICIT=1
      if has_existing_remote_node && is_plugin_repo_dir "$INSTALL_DIR"; then
        printf '\n检测到本机已部署远端运行节点（agy-tavern-node），请选择操作：\n'
        printf '  1) 更新现有远端节点（保留密钥、证书与端口，极速编译重启，推荐）\n'
        printf '  2) 重新配置并覆盖部署（修改端口 / 组网方式 / 开机自启）\n'
        printf '  3) 重新查看一键配对串\n'
        printf '  4) 卸载远端节点\n'
        printf '请输入 1/2/3/4 [默认 1]: '
        local node_sub=""
        read -r node_sub || node_sub=""
        case "$node_sub" in
          1|"") NODE_SUBACTION="update" ;;
          2) NODE_SUBACTION="install" ;;
          3) NODE_SUBACTION="pair" ;;
          4) NODE_SUBACTION="uninstall" ;;
          *) die "非法选择：$node_sub（请输入 1、2、3 或 4）" ;;
        esac
      fi
      ;;
    5) MODE="update" ;;
    6) MODE="uninstall" ;;
    *) die "非法选择：$choice（请输入 1、2、3、4、5 或 6）" ;;
  esac
}

setup_proxy() {
  if [ -z "$PROXY_URL" ]; then return 0; fi
  export HTTP_PROXY="$PROXY_URL"
  export HTTPS_PROXY="$PROXY_URL"
  export http_proxy="$PROXY_URL"
  export https_proxy="$PROXY_URL"
  export NO_PROXY="localhost,127.0.0.1,::1"
  export no_proxy="localhost,127.0.0.1,::1"
  info "已启用安装代理：$PROXY_URL（NO_PROXY=localhost,127.0.0.1,::1）"
}

warn_public_host() {
  if [ "$HOST" = "0.0.0.0" ]; then
    warn "安全提醒：--host 0.0.0.0 会把服务暴露到所有网络接口（含局域网）。"
    warn "请开启酒馆 basicAuthMode（账号密码），或用防火墙限制来源 IP；切勿直接暴露到公网。"
  fi
}

run_sudo() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    die "需要 root 权限执行：$*；请安装 sudo 或以 root 运行。"
  fi
}

is_debian_like() {
  [ -r /etc/os-release ] || return 1
  grep -Eqi '^(ID|ID_LIKE)=.*(debian|ubuntu)' /etc/os-release
}

apt_install() {
  is_debian_like || die "当前发行版不是 Debian/Ubuntu，请手动安装：$*"
  step "更新 APT 索引并安装：$*"
  run_sudo apt-get update
  run_sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y "$@"
}

has_ca_certificates() {
  if command -v dpkg >/dev/null 2>&1; then
    dpkg -s ca-certificates >/dev/null 2>&1 && return 0
  fi
  [ -f /etc/ssl/certs/ca-certificates.crt ] || [ -f /etc/pki/tls/certs/ca-bundle.crt ]
}

ensure_basic_tools() {
  local missing=()
  command -v curl >/dev/null 2>&1 || missing+=("curl")
  command -v git >/dev/null 2>&1 || missing+=("git")
  has_ca_certificates || missing+=("ca-certificates")
  if [ "${#missing[@]}" -gt 0 ]; then apt_install "${missing[@]}"; fi
  command -v curl >/dev/null 2>&1 || die "curl 仍不可用，无法继续。"
  command -v git >/dev/null 2>&1 || die "git 仍不可用，无法继续。"
}

node_major() {
  command -v node >/dev/null 2>&1 || return 0
  local raw=""
  raw="$(node --version 2>/dev/null || true)"
  raw="${raw#v}"
  printf '%s' "${raw%%.*}"
}

ensure_node() {
  local major=""
  major="$(node_major)"
  case "$major" in ''|*[!0-9]*) major=0 ;; esac
  if [ "$major" -ge 20 ]; then
    ok "Node.js 已就绪：$(node --version)"
    return 0
  fi
  if command -v node >/dev/null 2>&1; then
    warn "检测到 Node.js $(node --version)，主版本低于 20。"
  else
    warn "未检测到 Node.js。"
  fi
  is_debian_like || die "需要 Node.js >= 20；请通过发行版包管理器或 https://nodejs.org 安装 Node 22 LTS 后重试。"
  step "通过 NodeSource 安装 Node.js 22 LTS"
  if ! curl -fsSL https://deb.nodesource.com/setup_22.x | run_sudo bash -; then
    die "NodeSource 安装脚本执行失败，请检查网络或 --proxy 设置。"
  fi
  run_sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs
  major="$(node_major)"
  case "$major" in ''|*[!0-9]*) major=0 ;; esac
  [ "$major" -ge 20 ] || die "Node.js 安装后版本仍低于 20，请手动升级后重试。"
  command -v npm >/dev/null 2>&1 || die "未找到 npm，请检查 Node.js 安装是否完整。"
  ok "Node.js 已就绪：$(node --version)"
}

find_agy() {
  if command -v agy >/dev/null 2>&1; then command -v agy; return 0; fi
  if [ -x "$HOME/.local/bin/agy" ]; then printf '%s\n' "$HOME/.local/bin/agy"; return 0; fi
  if [ -x "$HOME/.agy/bin/agy" ]; then printf '%s\n' "$HOME/.agy/bin/agy"; return 0; fi
  return 1
}

resolve_client_mode() {
  [ -z "$CLIENT_MODE" ] || return 0
  CLIENT_MODE="full"
  if [ -f "$INSTALL_PROFILE" ]; then
    if ! command -v node >/dev/null 2>&1; then
      setup_proxy
      ensure_basic_tools
      ensure_node
    fi
    CLIENT_MODE="$(node -e '
      const profile = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
      if (profile.schemaVersion === 1 && typeof profile.clientMode === "string") console.log(profile.clientMode);
    ' "$INSTALL_PROFILE" 2>/dev/null)" || CLIENT_MODE=""
    case "$CLIENT_MODE" in
      full|remote-only) ;;
      *) die "无法读取安装偏好 $INSTALL_PROFILE，请检查文件或指定 --skip-agy / --with-agy。" ;;
    esac
  fi
}

prompt_client_mode() {
  [ -z "$CLIENT_MODE" ] || return 0
  resolve_client_mode
  local choice="" default=1
  if [ "$CLIENT_MODE" = "remote-only" ]; then
    default=2
    printf '\n  1) 本机安装/复用 agy CLI（恢复完整安装）\n'
  else
    printf '\n  1) 本机安装/复用 agy CLI（完整安装，默认）\n'
  fi
  printf '  2) 仅装酒馆控制台插件（跳过本机 agy，用于连接已部署的远端运行节点）\n'
  printf '请选择安装方式 [回车使用 %s]: ' "$default"
  read -r choice || die "已取消安装。"
  case "$choice" in
    "") ;;
    1) CLIENT_MODE="full" ;;
    2) CLIENT_MODE="remote-only" ;;
    *) die "请输入 1 或 2。" ;;
  esac
}

save_install_profile() {
  local tmp
  mkdir -p "$MANAGED_PLUGIN_DATA"
  tmp="$(mktemp "$INSTALL_PROFILE.XXXXXX")"
  if ! printf '{"schemaVersion":1,"clientMode":"%s"}\n' "$CLIENT_MODE" > "$tmp" ||
     ! mv -fT "$tmp" "$INSTALL_PROFILE"; then
    rm -f "$tmp"
    die "无法保存安装偏好：$INSTALL_PROFILE"
  fi
}

try_ensure_agy() {
  # 官方安装器默认写入 ~/.local/bin 或 ~/.agy/bin；立刻补进当前进程 PATH。
  export PATH="$HOME/.local/bin:$HOME/.agy/bin:$PATH"
  local agy_bin=""
  agy_bin="$(find_agy || true)"
  if [ -z "$agy_bin" ]; then
    step "安装 Antigravity CLI (agy)"
    if ! curl -fsSL https://antigravity.google/cli/install.sh | bash; then
      warn "Antigravity CLI 安装失败，请检查网络或 --proxy 设置。"
      return 1
    fi
    export PATH="$HOME/.local/bin:$HOME/.agy/bin:$PATH"
    agy_bin="$(find_agy || true)"
  fi
  if [ -z "$agy_bin" ]; then
    warn "安装完成后仍未找到 agy（已检查 PATH、~/.local/bin、~/.agy/bin）。"
    return 1
  fi
  case ":$PATH:" in
    *":$(dirname "$agy_bin"):"*) ;;
    *) export PATH="$(dirname "$agy_bin"):$PATH" ;;
  esac
  # 当前 Shell 内立即验证，用户无需重开终端。
  local version=""
  if ! version="$(agy --version 2>/dev/null)"; then
    warn "agy 已找到（$agy_bin），但 agy --version 执行失败，请检查安装完整性。"
    return 1
  fi
  version="${version%%$'\n'*}"
  ok "Antigravity CLI 已就绪：${version:-$agy_bin}"
}

ensure_agy() {
  try_ensure_agy || die "远端运行节点需要可用的本机 agy。"
}

ensure_client_agy() {
  resolve_client_mode
  if [ "$CLIENT_MODE" = "remote-only" ]; then return 0; fi
  if try_ensure_agy; then return 0; fi
  if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
    local answer=""
    printf '是否跳过本机 agy，改为纯远端客户端模式继续安装？[y/N] '
    read -r answer || answer=""
    case "$answer" in
      y|Y|yes|YES) CLIENT_MODE="remote-only"; return 0 ;;
    esac
  fi
  die "本机 agy 安装或验证失败。仅连接远端节点可追加 --skip-agy。"
}

strip_path_quotes() {
  local raw="$1"
  raw="${raw#"${raw%%[![:space:]]*}"}"
  raw="${raw%"${raw##*[![:space:]]}"}"
  if [ "${#raw}" -ge 2 ]; then
    case "$raw" in
      \"*\") raw="${raw#\"}"; raw="${raw%\"}" ;;
      \'*\') raw="${raw#\'}"; raw="${raw%\'}" ;;
    esac
  fi
  if [ "$raw" = "~" ]; then
    raw="$HOME"
  elif [ "${raw#\~/}" != "$raw" ]; then
    raw="$HOME/${raw#\~/}"
  fi
  printf '%s' "$raw"
}

is_sillytavern_root() {
  local dir="$1"
  # Check the package name before Node is installed. Ignore nested objects
  # and quoted braces when tracking the top-level JSON keys.
  if [[ -f "$dir/package.json" ]] && awk '
    {
      while (match($0, /"([^"\\]|\\.)*"|[][{}:,]/)) {
        token = substr($0, RSTART, RLENGTH)
        $0 = substr($0, RSTART + RLENGTH)
        if (token == "{" || token == "[") depth++
        else if (token == "}" || token == "]") depth--
        else if (depth == 1 && prev == ":" && key == "\"name\"") {
          found = (tolower(token) == "\"sillytavern\"")
          exit
        }
        key = prev
        prev = token
      }
    }
    END { exit !found }
  ' "$dir/package.json" 2>/dev/null; then
    return 0
  fi
  [[ -f "$dir/server.js" && -d "$dir/public" && ( -d "$dir/data" || -d "$dir/default" ) &&
     ( -d "$dir/public/scripts" || -f "$dir/default/config.yaml" || -f "$dir/config.yaml" ||
       -f "$dir/start.sh" || -d "$dir/src/endpoints" ) ]]
}

DISCOVERED_ST_DIRS=()
ST_SCRIPT_DIR=""
st_source="${BASH_SOURCE[0]:-}"
if [[ -n "$st_source" && "$st_source" != /dev/* && "$st_source" != '<stdin>' && -f "$st_source" ]]; then
  [[ "$st_source" = /* ]] || st_source="$PWD/$st_source"
  ST_SCRIPT_DIR="$(CDPATH= cd -- "${st_source%/*}/" 2>/dev/null && pwd -P || true)"
fi
unset st_source

add_st_candidate() {
  local candidate="$1" abs existing managed_st="$MANAGED_PLUGIN_DATA/sillytavern"
  [[ -n "$candidate" ]] && is_sillytavern_root "$candidate" || return 0
  abs="$(CDPATH= cd -- "$candidate" 2>/dev/null && pwd -P)" || return 0
  [[ "$abs" != "$managed_st" && ! "$abs" -ef "$managed_st" ]] || return 0
  for existing in "${DISCOVERED_ST_DIRS[@]}"; do
    [[ "$existing" != "$abs" && ! "$existing" -ef "$abs" ]] || return 0
  done
  DISCOVERED_ST_DIRS+=("$abs")
}

scan_st_children() {
  local parent="$1" wrappers="${2:-0}" child base count=0
  [[ -d "$parent" && ! -L "$parent" ]] || return 0
  case "${parent##*/}" in .*|node_modules|System32|Windows) return 0 ;; esac
  for child in "$parent"/*; do
    base="${child##*/}"
    [[ "$base" != .* && "$base" != node_modules && -d "$child" ]] || continue
    (( ++count <= 80 )) || break
    add_st_candidate "$child"
    if [[ "$wrappers" == 1 && "${base,,}" =~ silly|tavern|launcher ]]; then
      scan_st_children "$child"
    fi
  done
}

scan_st_anchor() {
  local anchor="$1" dir="$1" level
  [[ -n "$anchor" ]] || return 0
  for ((level=0; level<=4; level++)); do
    add_st_candidate "$dir"
    [[ "$dir" != / ]] || break
    dir="${dir%/*}"
    dir="${dir:-/}"
  done
  scan_st_children "$anchor"
}

scan_st_processes() {
  local proc comm arg proc_root="${1:-/proc}"
  [[ -r "$proc_root" ]] || return 0
  for proc in "$proc_root"/[0-9]*; do
    [[ -O "$proc" && -r "$proc/cmdline" ]] || continue
    IFS= read -r comm 2>/dev/null < "$proc/comm" || continue
    [[ "$comm" == node || "$comm" == nodejs ]] || continue
    while IFS= read -r -d '' arg; do
      [[ "${arg##*/}" == server.js ]] || continue
      if [[ "$arg" == /* ]]; then add_st_candidate "${arg%/*}/"; fi
      add_st_candidate "$proc/cwd"
    done 2>/dev/null < "$proc/cmdline" || true
  done
}

discover_sillytavern_dirs() {
  DISCOVERED_ST_DIRS=()
  local dir enhanced=0
  if [[ "$NON_INTERACTIVE" == 0 && -t 0 && "${AGY_TAVERN_ST_DISCOVERY:-}" != isolated ]]; then
    enhanced=1
  fi
  scan_st_anchor "$PWD"
  if (( enhanced )); then scan_st_processes; fi
  if [[ -f "$EXTERNAL_REGISTRY_FILE" && -r "$EXTERNAL_REGISTRY_FILE" ]]; then
    while IFS= read -r dir || [[ -n "$dir" ]]; do
      dir="${dir%$'\r'}"
      if [[ "$dir" == /* ]]; then add_st_candidate "$dir"; fi
    done < "$EXTERNAL_REGISTRY_FILE"
  fi
  scan_st_anchor "$ST_SCRIPT_DIR"
  scan_st_children "$HOME" 1
  if (( enhanced )); then
    for dir in "$HOME"/{apps,AI,tools,Downloads,projects,services} /opt /srv /var/www; do
      scan_st_children "$dir" 1
    done
  fi
}

resolve_external_st_root() {
  if [ -n "$ST_ROOT" ]; then
    ST_ROOT="$(strip_path_quotes "$ST_ROOT")"
  else
    step "正在扫描本机已有的 SillyTavern 目录..."
    discover_sillytavern_dirs
    local count="${#DISCOVERED_ST_DIRS[@]}"
    if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
      if [ "$count" -eq 1 ]; then
        ST_ROOT="${DISCOVERED_ST_DIRS[0]}"
        ok "已自动定位到唯一现有酒馆：$ST_ROOT"
      else
        die "external 模式必须提供 --st-root <dir>（未自动定位到唯一酒馆目录）"
      fi
    elif [ "$count" -gt 0 ]; then
      printf '\n检测到以下已有 SillyTavern 目录：\n'
      local idx=0
      while [ "$idx" -lt "$count" ]; do
        printf '  %d) %s\n' "$((idx + 1))" "${DISCOVERED_ST_DIRS[$idx]}"
        idx=$((idx + 1))
      done
      printf '  0) 手动输入其他酒馆根目录\n'
      printf '请选择要接入的酒馆编号 [默认 1]: '
      local pick=""
      read -r pick || pick=""
      if [ -z "$pick" ]; then pick="1"; fi
      if [ "$pick" = "0" ]; then
        printf '请输入现有 SillyTavern 根目录路径: '
        local manual=""
        read -r manual || manual=""
        ST_ROOT="$(strip_path_quotes "$manual")"
      else
        case "$pick" in
          ''|*[!0-9]*) die "非法编号：$pick" ;;
        esac
        if [ "$pick" -lt 1 ] || [ "$pick" -gt "$count" ]; then
          die "非法编号：$pick"
        fi
        ST_ROOT="${DISCOVERED_ST_DIRS[$((pick - 1))]}"
      fi
    else
      warn "未自动探测到现有 SillyTavern 目录，请手动输入路径。"
      printf '请输入现有 SillyTavern 根目录路径: '
      local manual=""
      read -r manual || manual=""
      ST_ROOT="$(strip_path_quotes "$manual")"
    fi
  fi

  [ -n "$ST_ROOT" ] || die "external 模式必须提供 --st-root <dir>"
  [ -d "$ST_ROOT" ] || die "外部酒馆目录不存在：$ST_ROOT"
  ST_ROOT="$(CDPATH= cd -- "$ST_ROOT" && pwd -P)"
  [[ ! "$ST_ROOT" -ef "$MANAGED_PLUGIN_DATA/sillytavern" ]] || die "不能将托管酒馆作为外部酒馆接入。"
  if ! is_sillytavern_root "$ST_ROOT"; then
    warn "该目录未检测到典型 SillyTavern 标识（package.json / server.js），将继续尝试按标准目录结构注入插件：$ST_ROOT"
  fi
}

record_external_st_root() {
  local target="$1"
  [ -n "$target" ] || return 0
  mkdir -p "$MANAGED_PLUGIN_DATA"
  if [ -f "$EXTERNAL_REGISTRY_FILE" ] && grep -Fxq "$target" "$EXTERNAL_REGISTRY_FILE" 2>/dev/null; then
    return 0
  fi
  printf '%s\n' "$target" >> "$EXTERNAL_REGISTRY_FILE"
}

EXTERNAL_ENABLE_PLUGINS_CONSENT=""

confirm_external_enable_server_plugins() {
  local st_root="$1"
  local cfg=""
  EXTERNAL_ENABLE_PLUGINS_CONSENT=""
  if [ -f "$st_root/config.yaml" ]; then
    cfg="$st_root/config.yaml"
  elif [ -f "$st_root/config/config.yaml" ]; then
    cfg="$st_root/config/config.yaml"
  else
    EXTERNAL_ENABLE_PLUGINS_CONSENT="missing"
    return 0
  fi

  if grep -Eq '^[[:space:]]*enableServerPlugins[[:space:]]*:[[:space:]]*true([[:space:]]|$|#)' "$cfg"; then
    EXTERNAL_ENABLE_PLUGINS_CONSENT="already"
    ok "已检测到现有酒馆 config.yaml 已开启 enableServerPlugins: true。"
    return 0
  fi

  if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
    EXTERNAL_ENABLE_PLUGINS_CONSENT="noninteractive"
    return 0
  fi

  printf '检测到现有酒馆 config.yaml 未开启 enableServerPlugins: true，是否自动备份为 config.yaml.agy-bak 并开启？[Y/n]: '
  local ans=""
  read -r ans || ans=""
  case "$ans" in
    ""|y|Y|yes|YES)
      EXTERNAL_ENABLE_PLUGINS_CONSENT="yes"
      info "已确认：部署完成后将自动备份 config.yaml 并开启 enableServerPlugins: true。"
      ;;
    *)
      EXTERNAL_ENABLE_PLUGINS_CONSENT="no"
      warn "已保持 config.yaml 原样不变；请手动开启 enableServerPlugins: true 后重启酒馆。"
      ;;
  esac
}

ensure_external_enable_server_plugins() {
  local st_root="$1"
  local consent="${2:-${EXTERNAL_ENABLE_PLUGINS_CONSENT:-}}"
  local cfg=""
  if [ -f "$st_root/config.yaml" ]; then
    cfg="$st_root/config.yaml"
  elif [ -f "$st_root/config/config.yaml" ]; then
    cfg="$st_root/config/config.yaml"
  else
    warn "未在现有酒馆目录找到 config.yaml，请开启 enableServerPlugins: true 后重启酒馆。"
    return 0
  fi

  if [ "$consent" = "already" ]; then
    return 0
  fi
  if [ "$consent" = "no" ]; then
    return 0
  fi

  if grep -Eq '^[[:space:]]*enableServerPlugins[[:space:]]*:[[:space:]]*true([[:space:]]|$|#)' "$cfg"; then
    ok "已检测到现有酒馆 config.yaml 已开启 enableServerPlugins: true。"
    return 0
  fi

  if [ "$consent" != "yes" ]; then
    if [ "$consent" = "noninteractive" ] || [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
      warn "检测到 config.yaml 未开启 enableServerPlugins: true，请手动改为 true 后重启酒馆。"
      return 0
    fi
    printf '检测到现有酒馆 config.yaml 未开启 enableServerPlugins: true，是否自动备份为 config.yaml.agy-bak 并开启？[Y/n]: '
    local ans=""
    read -r ans || ans=""
    case "$ans" in
      ""|y|Y|yes|YES) ;;
      *)
        warn "已保持 config.yaml 原样不变；请手动开启 enableServerPlugins: true 后重启酒馆。"
        return 0
        ;;
    esac
  fi

  local bak="${cfg}.agy-bak"
  cp -f "$cfg" "$bak"
  local tmp="${cfg}.agy-tmp.$$"
  if grep -Eq '^[[:space:]]*enableServerPlugins[[:space:]]*:' "$cfg"; then
    awk '
      /^[[:space:]]*enableServerPlugins[[:space:]]*:/ {
        match($0, /^[[:space:]]*/)
        print substr($0, 1, RLENGTH) "enableServerPlugins: true"
        next
      }
      { print }
    ' "$cfg" > "$tmp"
  else
    cat "$cfg" > "$tmp"
    printf '\nenableServerPlugins: true\n' >> "$tmp"
  fi
  mv -f "$tmp" "$cfg"
  ok "已备份原配置至 $bak，并开启 enableServerPlugins: true。"
}

# 仅接受已验证的 HEAD 与工作区 blob 对（根包仅新增 Apache-2.0 license）。
repair_known_lockfile_drift() {
  local dir="$1" head_blob work_blob summary
  [ -f "$dir/package-lock.json" ] && [ ! -L "$dir/package-lock.json" ] || return 0
  git -C "$dir" diff --cached --quiet -- package-lock.json || return 0
  git -C "$dir" diff --quiet -- package-lock.json && return 0
  [ "$?" -eq 1 ] || return 0
  summary="$(git -C "$dir" diff --summary -- package-lock.json)" || return 0
  [ -z "$summary" ] || return 0
  head_blob="$(git -C "$dir" rev-parse --verify HEAD:package-lock.json)" || return 0
  work_blob="$(git -C "$dir" hash-object -- package-lock.json)" || return 0
  case "$head_blob:$work_blob" in
    0ae69b68286e0d29ddc69c4b8dedeba505b7872a:c1c33e6973c183503c5a22231fae0b3c8ebb97b4|\
    2f264e73fcdc56141a0caf1b40a16e462acb957e:26847309cda2a01b9cbac5999ee92fa353f009ab|\
    199553045b65c4cd7cfb2a6bb7ebbe54e0199ab1:5802d088a2b7f0224ed5f5f2ef2d1e01ae43e266)
      git -C "$dir" checkout -- package-lock.json || die "无法还原 package-lock.json，已中止。"
      info "已还原 npm 自动补入的根包 license 字段（package-lock.json）。"
      ;;
  esac
}

ensure_repo() {
  if [ -d "$INSTALL_DIR/.git" ]; then
    step "更新已有仓库：$INSTALL_DIR"
    repair_known_lockfile_drift "$INSTALL_DIR"
    if ! git -C "$INSTALL_DIR" pull --ff-only; then
      warn "git pull --ff-only 失败（本地修改或网络问题），继续使用当前代码；如需更新请先手动处理。"
    fi
    return 0
  fi
  if [ -e "$INSTALL_DIR" ] && [ -n "$(ls -A "$INSTALL_DIR" 2>/dev/null || true)" ]; then
    die "目标目录已存在且不是 Git 仓库：$INSTALL_DIR；请更换 --dir 或清理后重试。"
  fi
  step "克隆仓库：$REPO_URL"
  mkdir -p "$(dirname "$INSTALL_DIR")"
  git clone "$REPO_URL" "$INSTALL_DIR"
}

build_repo() {
  step "安装 npm 依赖"
  if [ -f "$INSTALL_DIR/package-lock.json" ]; then
    ( cd "$INSTALL_DIR" && npm ci --include=dev --no-audit --no-fund ) || die "npm ci 失败，请检查上方日志。"
  else
    ( cd "$INSTALL_DIR" && npm install --no-audit --no-fund ) || die "npm install 失败，请检查上方日志。"
  fi
  if [ "$MODE" = "node" ]; then
    step "仅编译远端节点"
    ( cd "$INSTALL_DIR" && node scripts/build.mjs --only-remote-node --skip-typecheck ) || die "远端节点编译失败"
    return 0
  fi
  step "编译项目（npm run build）"
  if ! ( cd "$INSTALL_DIR" && npm run build ); then
    die "npm run build 失败，请检查上方日志。"
  fi
  ok "项目编译完成"
}

run_install_only() {
  step "执行 Launcher 安装：node dist/launcher/index.mjs --install-only"
  if ! ( cd "$INSTALL_DIR" && node dist/launcher/index.mjs --install-only ); then
    die "Launcher 安装失败，请检查上方日志。"
  fi
}

is_managed_launcher_file() {
  local file="$1"
  [ -n "$file" ] || return 1
  if [ -L "$file" ]; then return 1; fi
  if [ ! -e "$file" ]; then return 0; fi
  [ -f "$file" ] || return 1
  tt_path_has_no_links "$file" || return 1
  grep -Fxq '# AGY-TAVERN-MANAGED-LAUNCHER' -- "$file" && return 0
  # 无托管标记时严格核验完整旧版模板（行数 + 逐行结构 + 关键行），拒绝覆盖或误删用户自建/改写脚本。
  local base="" line="" non_empty=0 has_exec=0 has_name=0 has_comment=0 has_header=0
  base="$(basename "$file")"
  case "$base" in
    start-tavern.sh|start-sillytavern.sh|start-tauritavern.sh|show-agy-pair.sh)
      while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        [ -z "$line" ] && continue
        non_empty=$((non_empty + 1))
        [ "$non_empty" -le 12 ] || return 1
        if [ "$non_empty" -eq 1 ]; then
          [ "$line" = '#!/usr/bin/env bash' ] || return 1
          continue
        fi
        case "$line" in
          'set -euo pipefail'|'#'*|'export PATH='*|'export AGY_REMOTE_NODE_DATA_DIR='*|'cd '*) continue ;;
        esac
        case "$base" in
          start-tavern.sh)
            [[ "$line" =~ ^exec\ node\ dist/launcher/index\.mjs\ --headless-acp(\ |$) ]] || return 1 ;;
          start-sillytavern.sh)
            [[ "$line" =~ ^exec\ node\ server\.js\ .*--dataRoot\ .*tavern-data\ --port\ [0-9]+ ]] || return 1 ;;
          start-tauritavern.sh)
            [[ "$line" = 'exec node "./scripts/launch-tt.mjs"' ]] || return 1 ;;
          show-agy-pair.sh)
            [[ "$line" =~ ^exec\ bash\ .*setup-linux\.sh\ --mode\ node\ --pair\ --dir\  ]] || return 1 ;;
        esac
        has_exec=$((has_exec + 1))
      done < "$file"
      [ "$has_exec" -eq 1 ] && return 0
      return 1
      ;;
    agy-tauritavern.desktop)
      while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        [ -z "$line" ] && continue
        non_empty=$((non_empty + 1))
        [ "$non_empty" -le 16 ] || return 1
        if [ "$non_empty" -eq 1 ]; then
          [ "$line" = '[Desktop Entry]' ] || return 1
          has_header=1
          continue
        fi
        case "$line" in
          'Name=TauriTavern (AGY)') has_name=1 ;;
          'Comment=Launch TauriTavern with AGY ACP companion node') has_comment=1 ;;
          Exec=*start-tauritavern.sh|Exec=*start-tauritavern.sh\") has_exec=1 ;;
          Exec=*) return 1 ;;
          [A-Za-z0-9]*=*) ;;
          *) return 1 ;;
        esac
      done < "$file"
      [ "$has_header" -eq 1 ] && [ "$has_name" -eq 1 ] && [ "$has_comment" -eq 1 ] && [ "$has_exec" -eq 1 ] && return 0
      return 1
      ;;
  esac
  return 1
}

# 保留安装时使用的 Node，桌面和 systemd 会话通常没有加载版本管理器。
resolve_node_bin() {
  local node_bin
  node_bin="$(command -v node || true)"
  # fnm 的 multishell 链接只在当前登录会话内有效。
  if [[ "$node_bin" == */fnm_multishells/* ]]; then
    node_bin="$(readlink -f "$node_bin" || printf '%s' "$node_bin")"
  fi
  printf '%s' "$node_bin"
}

node_runtime_path() {
  local node_bin node_dir default_path="$HOME/.local/bin:$HOME/.agy/bin:/usr/local/bin:/usr/bin:/bin"
  node_bin="$(resolve_node_bin)"
  if [[ "$node_bin" == /* ]]; then
    node_dir="$(dirname "$node_bin")"
    if [[ ":$default_path:" != *":$node_dir:"* ]]; then
      default_path="$node_dir:$default_path"
    fi
  fi
  printf '%s' "$default_path"
}

systemd_quote() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  printf '"%s"' "${value//%/%%}"
}

write_start_script() {
  local start_script="$INSTALL_DIR/start-tavern.sh"
  local install_dir_q="" host_q="" port_arg=""
  printf -v install_dir_q '%q' "$INSTALL_DIR"
  printf -v host_q '%q' "$HOST"
  if [ -n "$PORT" ]; then port_arg=" --port $PORT"; fi
  [[ ! -L "$start_script" ]] || die "启动脚本不能是符号链接。"
  if ! is_managed_launcher_file "$start_script"; then
    warn "已跳过非本脚本托管的同名启动器：$start_script"
    return 0
  fi
  cat > "$start_script" <<EOF
#!/usr/bin/env bash
# AGY-TAVERN-MANAGED-LAUNCHER
set -euo pipefail

export PATH=$(printf '%q' "$(node_runtime_path)"):"\$PATH"

cd $install_dir_q
exec node dist/launcher/index.mjs --headless-acp --host $host_q$port_arg "\$@"
EOF
  chmod +x "$start_script"
  ok "已生成启动脚本：$start_script"
}

detect_lan_ip() {
  local ip=""
  if command -v hostname >/dev/null 2>&1; then
    ip="$(hostname -I 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i !~ /^127\./ && $i !~ /:/) {print $i; exit}}' || true)"
  fi
  if [ -z "$ip" ] && command -v ip >/dev/null 2>&1; then
    ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}' || true)"
  fi
  printf '%s' "$ip"
}

read_external_st_port() {
  local st_root="$1"
  local cfg=""
  if [ -f "$st_root/config.yaml" ]; then
    cfg="$st_root/config.yaml"
  elif [ -f "$st_root/config/config.yaml" ]; then
    cfg="$st_root/config/config.yaml"
  fi
  local p=""
  if [ -n "$cfg" ]; then
    p="$(awk '/^[[:space:]]*port[[:space:]]*:/ { sub(/^[^:]*:[[:space:]]*/, ""); sub(/[[:space:]#].*$/, ""); if ($0 ~ /^[0-9]+$/) { print $0; exit } }' "$cfg" 2>/dev/null || true)"
  fi
  printf '%s' "${p:-8000}"
}

read_live_st_port() {
  local max_tries="${1:-0}"
  local i=0
  local p=""
  local rt=""
  while :; do
    for rt in "$MANAGED_PLUGIN_DATA/runtime.json" "$CLI_PLUGIN_DATA/runtime.json"; do
      if [ -f "$rt" ]; then
        p="$(grep -Eo '"stPort"[[:space:]]*:[[:space:]]*[0-9]+' "$rt" 2>/dev/null | grep -Eo '[0-9]+' | head -n 1 || true)"
        if [ -n "$p" ]; then
          printf '%s' "$p"
          return 0
        fi
      fi
    done
    if [ "$i" -ge "$max_tries" ]; then
      break
    fi
    i=$((i + 1))
    sleep 0.5
  done
  printf '%s' "${PORT:-18765}"
}

print_client_guide() {
  if [ "$CLIENT_MODE" = "remote-only" ]; then
    info "打开酒馆 → 控制台 → 控制中心，点击「+ 添加远端节点」，粘贴远端节点提供的 agy-node://v1/... 配对串。"
  else
    info "首次登录：浏览器打开上方地址 -> 进入插件控制中心点击「网页登录」完成 Google 账号授权即可开聊。"
  fi
}

print_access_info() {
  local actual_port="${1:-${PORT:-18765}}"
  local show_host="$HOST"
  local lan_ip=""
  if [ "$show_host" = "0.0.0.0" ]; then
    show_host="127.0.0.1"
    lan_ip="$(detect_lan_ip)"
  fi
  printf '\n'
  ok "酒馆访问地址：http://${show_host}:${actual_port}/"
  if [ -n "$lan_ip" ]; then
    info "局域网访问地址：http://${lan_ip}:${actual_port}/"
  elif [ "$HOST" = "0.0.0.0" ]; then
    info "远程/局域网访问地址：http://<服务器IP>:${actual_port}/"
  fi
  if [ "$MODE" != "toggle" ]; then print_client_guide; fi
}

print_managed_paths() {
  cat <<EOF

安装位置汇总：
  插件目录：      $INSTALL_DIR
  独立酒馆程序：  $MANAGED_PLUGIN_DATA/sillytavern
  独立酒馆数据：  $MANAGED_PLUGIN_DATA/tavern-data（角色卡 / 聊天记录在此目录）
EOF
}

print_headless_guide() {
  local guide_host="$HOST"
  local guide_port="${PORT:-18765}"
  if [ "$guide_host" = "0.0.0.0" ]; then guide_host="127.0.0.1"; fi
  cat <<EOF

启动方式（前台）：
  $INSTALL_DIR/start-tavern.sh

浏览器打开 http://$guide_host:$guide_port/
EOF
  print_client_guide
  print_managed_paths
}

mode_headless() {
  run_install_only
  write_start_script
  print_headless_guide
  ok "headless 模式安装完成"
}

write_systemd_unit() {
  local unit_file="$HOME/.config/systemd/user/agy-tavern.service"
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$unit_file" <<EOF
[Unit]
Description=Antigravity Tavern (headless ACP launcher)
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=120
StartLimitBurst=5

[Service]
Type=simple
# WorkingDirectory 按整行解析，双引号会成为路径的一部分。
WorkingDirectory=${INSTALL_DIR//%/%%}
Environment=$(systemd_quote "PATH=$(node_runtime_path)")
ExecStart=$(systemd_quote "$INSTALL_DIR/start-tavern.sh")
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
EOF
  chmod 644 "$unit_file"
  ok "已写入 systemd 用户服务：$unit_file"
}

degrade_systemd() {
  warn "$1"
  warn "已跳过 systemd 注册，安装本身已完成。"
  warn "请改用前台启动：$INSTALL_DIR/start-tavern.sh"
}

write_standalone_st_script() {
  local st_port="${1:-18765}"
  local st_dir="$MANAGED_PLUGIN_DATA/sillytavern"
  local data_dir="$MANAGED_PLUGIN_DATA/tavern-data"
  local cfg_file="$MANAGED_PLUGIN_DATA/config.yaml"
  local out_script="$MANAGED_PLUGIN_DATA/start-sillytavern.sh"
  local st_dir_q="" data_dir_q="" cfg_arg=""
  printf -v st_dir_q '%q' "$st_dir"
  printf -v data_dir_q '%q' "$data_dir"
  if [ -f "$cfg_file" ]; then
    local cfg_q=""
    printf -v cfg_q '%q' "$cfg_file"
    cfg_arg=" --configPath $cfg_q"
  fi
  [[ ! -L "$out_script" ]] || die "纯官方酒馆启动脚本不能是符号链接。"
  if ! is_managed_launcher_file "$out_script"; then
    warn "已跳过非本脚本托管的同名启动器：$out_script"
    return 0
  fi
  cat > "$out_script" <<EOF
#!/usr/bin/env bash
# AGY-TAVERN-MANAGED-LAUNCHER
set -euo pipefail

cd $st_dir_q
exec node server.js$cfg_arg --dataRoot $data_dir_q --port $st_port "\$@"
EOF
  chmod +x "$out_script"
  ok "已生成纯官方酒馆启动脚本：$out_script"
}

start_standalone_st_systemd() {
  local out_script="$MANAGED_PLUGIN_DATA/start-sillytavern.sh"
  local standalone_unit="$HOME/.config/systemd/user/sillytavern-standalone.service"
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$standalone_unit" <<EOF
[Unit]
Description=SillyTavern Standalone (without Antigravity plugin)
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=120
StartLimitBurst=5

[Service]
Type=simple
ExecStart=$out_script
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
EOF
  chmod 644 "$standalone_unit"
  if systemctl --user daemon-reload && systemctl --user enable --now sillytavern-standalone.service; then
    ok "已无缝切换为纯官方 SillyTavern 服务：sillytavern-standalone.service（不含本插件）"
    return 0
  fi
  return 1
}

stop_standalone_st_systemd() {
  local standalone_unit="$HOME/.config/systemd/user/sillytavern-standalone.service"
  if [ -f "$standalone_unit" ]; then
    if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
      systemctl --user disable --now sillytavern-standalone.service >/dev/null 2>&1 || true
      rm -f "$standalone_unit"
      systemctl --user daemon-reload >/dev/null 2>&1 || true
    else
      rm -f "$standalone_unit"
    fi
    ok "已移除纯酒馆服务：$standalone_unit"
  fi
}

mode_systemd() {
  run_install_only
  write_start_script
  stop_standalone_st_systemd
  write_systemd_unit
  if ! command -v systemctl >/dev/null 2>&1 || [ ! -d /run/systemd/system ]; then
    degrade_systemd "当前环境未启用 systemd（WSL2 / 容器中较常见）。"
    print_access_info "${PORT:-18765}"
    print_managed_paths
    return 0
  fi
  step "注册并启动用户级 systemd 服务"
  local live_port="${PORT:-18765}"
  if systemctl --user daemon-reload && systemctl --user enable --now agy-tavern.service; then
    ok "systemd 用户服务已启动：agy-tavern.service"
    enable_node_linger
    systemctl --user --no-pager status agy-tavern.service || true
    live_port="$(read_live_st_port "${AGY_TAVERN_PORT_WAIT_TRIES:-6}")"
    print_access_info "$live_port"
    info "查看运行日志：journalctl --user -u agy-tavern.service -f"
    info "启停服务：再次运行本脚本选择 3（关闭服务 / 打开服务）"
  else
    degrade_systemd "systemctl --user 启用服务失败。"
    print_access_info "$live_port"
  fi
  print_managed_paths
  ok "systemd 模式安装完成"
}

mode_external() {
  step "导出插件到现有酒馆：$ST_ROOT"
  if ! ( cd "$INSTALL_DIR" && node scripts/export-st-bundle.mjs --st-root "$ST_ROOT" --quiet ); then
    die "导出插件失败，请检查上方日志。"
  fi
  record_external_st_root "$ST_ROOT"
  ensure_external_enable_server_plugins "$ST_ROOT" "$EXTERNAL_ENABLE_PLUGINS_CONSENT"
  local ext_port=""
  ext_port="$(read_external_st_port "$ST_ROOT")"
  cat <<EOF

导出完成。请重启外部 SillyTavern 使插件生效：
  - 服务端插件：$ST_ROOT/plugins/agy-tavern-bridge/index.mjs
  - 酒馆访问地址：http://127.0.0.1:${ext_port}/（重启现有酒馆后打开）
EOF
  print_client_guide
  ok "external 模式导出完成"
}

get_tt_launcher_profile_path() {
  local xdg_cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
  printf '%s/agy-tavern-plugin/tt-launcher.json' "$xdg_cfg"
}

get_tt_desktop_entry_path() {
  local xdg_data="${XDG_DATA_HOME:-$HOME/.local/share}"
  printf '%s/applications/agy-tauritavern.desktop' "$xdg_data"
}

get_tt_default_extension_dir() {
  local explicit="${1:-}"
  local tt_exe="${2:-}"
  if [ -n "$explicit" ]; then
    local clean=""
    clean="$(strip_path_quotes "$explicit")"
    clean="${clean%/}"
    case "$clean" in
      */agy-tavern-bridge-tt) printf '%s' "$clean" ;;
      */extensions) printf '%s/agy-tavern-bridge-tt' "$clean" ;;
      *)
        if [ -d "$clean/default-user/extensions" ]; then
          printf '%s/default-user/extensions/agy-tavern-bridge-tt' "$clean"
        else
          printf '%s/data/default-user/extensions/agy-tavern-bridge-tt' "$clean"
        fi
        ;;
    esac
    return 0
  fi
  if [ -n "$tt_exe" ]; then
    local exe_dir="" exe_name=""
    exe_dir="$(dirname "$tt_exe")"
    exe_name="$(printf '%s' "$(basename "$tt_exe")" | tr '[:upper:]' '[:lower:]')"
    if [ -d "$exe_dir/data/default-user" ] || [ -d "$exe_dir/data/_tauritavern" ] || [[ "$exe_name" == *portable* ]]; then
      printf '%s/data/default-user/extensions/agy-tavern-bridge-tt' "$exe_dir"
      return 0
    fi
  fi
  local xdg_data="${XDG_DATA_HOME:-$HOME/.local/share}"
  printf '%s/com.tauritavern.client/data/default-user/extensions/agy-tavern-bridge-tt' "$xdg_data"
}

is_valid_tt_extension_dir_path() {
  local raw="${1:-}"
  [ -n "$raw" ] || return 1
  local clean="${raw%/}"
  [ -n "$clean" ] || return 1
  [ "$(basename "$clean")" = "agy-tavern-bridge-tt" ]
}

get_tt_launcher_profile_status() {
  local profile=""
  profile="$(get_tt_launcher_profile_path)"
  if [ ! -f "$profile" ]; then
    printf 'missing'
    return 0
  fi
  if command -v node >/dev/null 2>&1; then
    if node -e '
const fs = require("fs");
try {
  const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  if (d && typeof d === "object" && !Array.isArray(d)) process.exit(0);
} catch {}
process.exit(1);
' "$profile" 2>/dev/null; then
      printf 'valid'
    else
      printf 'invalid'
    fi
    return 0
  fi
  if grep -Eq '"(ttExtDir|ttExe)"' "$profile" 2>/dev/null; then
    printf 'valid'
  else
    printf 'invalid'
  fi
}

has_existing_tt_install() {
  [ "$(get_tt_launcher_profile_status)" = "valid" ] || return 1
  local ext="" exe=""
  ext="$(read_tt_launcher_field ttExtDir 2>/dev/null || true)"
  exe="$(read_tt_launcher_field ttExe 2>/dev/null || true)"
  [ -n "$ext" ] || [ -n "$exe" ]
}

read_tt_launcher_field() {
  local field="$1"
  local profile=""
  profile="$(get_tt_launcher_profile_path)"
  [ -f "$profile" ] || return 1
  if command -v node >/dev/null 2>&1; then
    local value
    value="$(node -e 'const fs=require("fs"); try{ const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const v=d[process.argv[2]]; if(v!==undefined&&v!==null) process.stdout.write(String(v)); }catch{}' "$profile" "$field" 2>/dev/null || true)"
    # Git Bash 调用原生 Node 后保留盘符形式，避免同一路径被映射成 /tmp 别名。
    if [[ "$value" = [A-Za-z]:/* && ( "$OSTYPE" = msys* || "$OSTYPE" = cygwin* ) ]]; then
      local drive="${value:0:1}"
      value="/${drive,,}${value:2}"
    fi
    printf '%s' "$value"
  fi
}

save_tt_launcher_profile() {
  local tt_exe="$1" tt_ext="$2" repo_dir="$3" bind_host="${4:-}" node_port="${5:-}" node_data="${6:-}" endpoint="${7:-}" net_mode="${8:-}" fw_rule="${9:-}"
  local profile=""
  profile="$(get_tt_launcher_profile_path)"
  mkdir -p "$(dirname "$profile")"
  [ ! -L "$profile" ] || die "TT 安装记录不能是符号链接。"
  node -e '
const fs = require("fs");
const path = require("path");
const [file, ttExe, ttExtDir, repoDir, bindHost, portStr, nodeDataDir, endpoint, netMode, firewallRule] = process.argv.slice(1);
let existing = {};
try {
  if (fs.existsSync(file)) existing = JSON.parse(fs.readFileSync(file, "utf8")) || {};
} catch {}
const collectProtected = (obj) => {
  const out = [];
  if (Array.isArray(obj.protectedTtPaths)) out.push(...obj.protectedTtPaths);
  if (obj.ttExe) {
    const app = path.dirname(path.resolve(String(obj.ttExe)));
    out.push(app, path.join(app, "data"));
  }
  if (obj.ttExtDir) {
    const ext = path.resolve(String(obj.ttExtDir));
    const parent = path.dirname(ext);
    out.push(parent);
    if (path.basename(parent) === "extensions" && path.basename(path.dirname(parent)) === "default-user") {
      out.push(path.dirname(path.dirname(parent)));
    }
  }
  return out;
};
const old = !portStr ? existing : {};
const effExe = ttExe || old.ttExe || "";
const data = { ...old, ttExe: effExe, ttExtDir, repoDir };
if (portStr) Object.assign(data, { bindHost, nodePort: Number(portStr), nodeDataDir, endpoint, netMode });
if (firewallRule) data.firewallRule = firewallRule;
const mergedProtected = [...new Set([...collectProtected(existing), ...collectProtected({ ttExe: effExe, ttExtDir })].filter(Boolean))];
if (mergedProtected.length > 0) data.protectedTtPaths = mergedProtected;
fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
if (repoDir && fs.existsSync(repoDir)) {
  let repoReal = path.resolve(repoDir);
  try { repoReal = fs.realpathSync(repoReal); } catch {}
  const repoPrefix = repoReal.endsWith(path.sep) ? repoReal : repoReal + path.sep;
  const insideRepo = mergedProtected.some((p) => {
    let pr = path.resolve(p);
    try { pr = fs.realpathSync(pr); } catch {}
    return pr === repoReal || pr.startsWith(repoPrefix);
  });
  if (insideRepo) {
    const marker = path.join(repoReal, ".agy-preserve-tt");
    try {
      if (!fs.existsSync(marker)) fs.writeFileSync(marker, "preserve-portable-tt\n", { flag: "wx" });
    } catch {}
  }
}
' "$profile" "$tt_exe" "$tt_ext" "$repo_dir" "$bind_host" "$node_port" "$node_data" "$endpoint" "$net_mode" "$fw_rule"
}

is_tt_bin_name() {
  local base_lc=""
  base_lc="$(printf '%s' "$(basename "${1:-}")" | tr '[:upper:]' '[:lower:]')"
  case "$base_lc" in
    *.deb|*.rpm|*.tar|*.tar.*|*.tgz|*.zip|*.7z|*.txt|*.md|*.log|*.json|*.desktop|*.sh|*.sha256*) return 1 ;;
    tauritavern|tauri-tavern|tauri_tavern|*tauri*tavern*.appimage|*tauri*tavern*portable*) return 0 ;;
    *) return 1 ;;
  esac
}

resolve_tt_exe_from_path() {
  local raw="" mode="${2:-explicit}"
  raw="$(strip_path_quotes "${1:-}")"
  [ -n "$raw" ] || return 1
  if [ -f "$raw" ] && [ -x "$raw" ]; then
    if [ "$mode" = "auto" ] && ! is_tt_bin_name "$raw"; then
      return 1
    fi
    canonicalize_path "$raw" 2>/dev/null || printf '%s' "$raw"
    return 0
  fi
  if [ -d "$raw" ]; then
    local cand="" base_lc=""
    for cand in "$raw"/{tauritavern,TauriTavern,tauri-tavern,tauri_tavern}; do
      if [ -f "$cand" ] && [ -x "$cand" ]; then
        canonicalize_path "$cand" 2>/dev/null || printf '%s' "$cand"
        return 0
      fi
    done
    for cand in "$raw"/*; do
      [ -f "$cand" ] && [ -x "$cand" ] || continue
      base_lc="${cand##*/}"
      base_lc="${base_lc,,}"
      case "$base_lc" in
        *.deb|*.rpm|*.tar|*.tar.*|*.tgz|*.zip|*.7z|*.txt|*.md|*.log|*.json|*.desktop|*.sh|*.sha256*) continue ;;
        *tauri*tavern*.appimage|*tauri*tavern*portable*)
          canonicalize_path "$cand" 2>/dev/null || printf '%s' "$cand"
          return 0
          ;;
      esac
    done
  fi
  return 1
}

desktop_field() {
  local line
  line="$(grep -m1 "^$2=" -- "$1" 2>/dev/null || true)"
  printf '%s' "${line#*=}"
}

discover_tauritavern_bins() {
  local seen=""
  add_tt() {
    local resolved=""
    resolved="$(resolve_tt_exe_from_path "$1" "auto" 2>/dev/null || true)"
    [ -n "$resolved" ] || return 0
    case "$seen" in
      *"|$resolved|"*) return 0 ;;
    esac
    seen="${seen}|${resolved}|"
    printf '%s\n' "$resolved"
  }

  scan_tt_children() {
    local parent="$1" wrappers="${2:-0}" child base count=0
    [[ -d "$parent" && ! -L "$parent" ]] || return 0
    case "${parent##*/}" in .*|node_modules|System32|Windows) return 0 ;; esac
    add_tt "$parent"
    for child in "$parent"/*; do
      base="${child##*/}"
      [[ "$base" != .* && "$base" != node_modules && -d "$child" ]] || continue
      (( ++count <= 80 )) || break
      add_tt "$child"
      if [[ "$wrappers" == 1 && "${base,,}" =~ tauri|tavern|silly|launcher ]]; then
        scan_tt_children "$child" 0
      fi
    done
  }

  scan_tt_anchor() {
    local anchor="$1" dir="$1" level
    [[ -n "$anchor" ]] || return 0
    for ((level=0; level<=4; level++)); do
      add_tt "$dir"
      [[ "$dir" != / ]] || break
      dir="${dir%/*}"
      dir="${dir:-/}"
    done
    scan_tt_children "$anchor" 0
  }

  scan_tt_processes() {
    local proc exe comm arg0 appimg=""
    [[ -r /proc ]] || return 0
    for proc in /proc/[0-9]*; do
      [[ -O "$proc" ]] || continue
      comm="" arg0=""
      IFS= read -r comm 2>/dev/null < "$proc/comm" || true
      exe="$(readlink "$proc/exe" 2>/dev/null || true)"
      case "${comm,,} ${exe,,}" in
        *tauri*tavern*|*/.mount_*) ;;
        *) continue ;;
      esac
      if [[ "$exe" == *"/.mount_"* && "${comm,,}" != *tauri*tavern* ]]; then
        IFS= read -r -n 4096 -d '' arg0 2>/dev/null < "$proc/cmdline" || true
        case "${arg0,,}" in
          *tauri*tavern*) ;;
          *) continue ;;
        esac
      fi
      if [[ "$exe" == *"/.mount_"* || "${exe,,}" == *appimage* ]] && [ -r "$proc/environ" ]; then
        appimg="$(tr '\0' '\n' < "$proc/environ" 2>/dev/null | sed -n 's/^APPIMAGE=//p' | head -n 1 || true)"
        if [ -n "$appimg" ]; then
          case "$(printf '%s' "$(basename "$appimg")" | tr '[:upper:]' '[:lower:]')" in
            *tauri*tavern*) add_tt "$appimg" ;;
          esac
        fi
      fi
      if [ -n "$exe" ]; then
        case "$(printf '%s' "$(basename "$exe")" | tr '[:upper:]' '[:lower:]')" in
          *tauri*tavern*) add_tt "$exe" ;;
        esac
      fi
    done
  }

  scan_tt_desktop_entries() {
    local d f exec_line bin_tok
    for d in "$HOME/.local/share/applications" /usr/share/applications /usr/local/share/applications; do
      [ -d "$d" ] || continue
      for f in "$d"/*.desktop; do
        [ -f "$f" ] || continue
        [ "$(basename "$f")" = "agy-tauritavern.desktop" ] && continue
        if grep -Eiq 'tauri.*tavern' "$f" 2>/dev/null; then
          exec_line="$(desktop_field "$f" Exec)"
          if [[ "$exec_line" =~ ^[[:space:]]*\"([^\"]+)\"([[:space:]]|$) ]]; then
            bin_tok="${BASH_REMATCH[1]}"
          elif [[ "$exec_line" =~ ^[[:space:]]*([^\"[:space:]]+) ]]; then
            bin_tok="${BASH_REMATCH[1]}"
          else
            continue
          fi
          [ -n "$bin_tok" ] && add_tt "$bin_tok"
        fi
      done
    done
  }

  local saved_exe=""
  saved_exe="$(read_tt_launcher_field ttExe 2>/dev/null || true)"
  [ -n "$saved_exe" ] && add_tt "$saved_exe"

  if [ "${AGY_TAVERN_ST_DISCOVERY:-}" != "isolated" ]; then
    scan_tt_anchor "$PWD"
    scan_tt_processes
    local found_cmd=""
    for found_cmd in tauritavern TauriTavern tauri-tavern tauri_tavern; do
      if command -v "$found_cmd" >/dev/null 2>&1; then
        add_tt "$(command -v "$found_cmd")"
      fi
    done
    local p=""
    for p in {/usr/bin,/usr/local/bin,"$HOME/.local/bin"}/{tauritavern,tauri-tavern,tauri_tavern} "$HOME/Applications" "$HOME/Downloads" "$HOME/TauriTavern"; do
      [ -e "$p" ] && add_tt "$p"
    done
    scan_tt_desktop_entries
    scan_tt_anchor "$ST_SCRIPT_DIR"
    scan_tt_children "$HOME" 1
    if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
      local dir=""
      for dir in "$HOME"/{Applications,Desktop,Downloads,apps,AI,tools,projects,services} /opt /srv; do
        scan_tt_children "$dir" 1
      done
    fi
  fi
}

resolve_tauritavern_exe() {
  local chosen=""
  if [ -n "$TT_EXE" ]; then
    chosen="$(resolve_tt_exe_from_path "$TT_EXE" 2>/dev/null || true)"
    [ -n "$chosen" ] || die "未找到有效的 TauriTavern 可执行文件：$TT_EXE（请传入 tauritavern、.AppImage 或其所在目录）。"
    TT_EXE="$chosen"
    return 0
  fi

  step "正在探测本机已安装的 TauriTavern..."
  local candidates=()
  local line=""
  while IFS= read -r line; do
    [ -n "$line" ] && candidates+=("$line")
  done < <(discover_tauritavern_bins)

  if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
    if [ "${#candidates[@]}" -eq 1 ]; then
      TT_EXE="${candidates[0]}"
      ok "已自动定位到唯一的 TauriTavern：$TT_EXE"
      return 0
    fi
    die "非交互 tauritavern 模式需要通过 --tt-exe <path> 指定程序路径（未自动定位到唯一 TT 程序）。"
  fi

  if [ "${#candidates[@]}" -gt 0 ]; then
    printf '\n检测到以下本机 TauriTavern 程序：\n'
    local idx=0
    for idx in "${!candidates[@]}"; do
      printf '  %d) %s\n' "$((idx + 1))" "${candidates[$idx]}"
    done
    printf '  0) 手动输入 tauritavern / .AppImage 路径（或所在目录）\n'
    printf '请选择编号 [默认 1]: '
    local pick=""
    read -r pick || pick=""
    if [ -z "$pick" ]; then pick="1"; fi
    if [ "$pick" = "0" ]; then
      printf '请输入 tauritavern 或 .AppImage 完整路径（或所在目录）: '
      local manual=""
      read -r manual || manual=""
      chosen="$(resolve_tt_exe_from_path "$manual" 2>/dev/null || true)"
    elif [[ "$pick" =~ ^[0-9]+$ ]] && [ "$pick" -ge 1 ] && [ "$pick" -le "${#candidates[@]}" ]; then
      chosen="${candidates[$((pick - 1))]}"
    else
      die "无效选择：$pick"
    fi
  else
    warn "未自动探测到本机 TauriTavern。"
    printf '请输入 tauritavern 或 .AppImage 完整路径（或所在目录）: '
    local manual=""
    read -r manual || manual=""
    chosen="$(resolve_tt_exe_from_path "$manual" 2>/dev/null || true)"
  fi

  [ -n "$chosen" ] || die "未找到有效的 TauriTavern 可执行文件（请确认文件存在且可执行）。"
  TT_EXE="$chosen"
}

find_default_free_node_port() {
  local start="${1:-18767}"
  local p="$start"
  local end=$((start + 100))
  if [ "$end" -gt 65535 ]; then end=65535; fi
  while [ "$p" -le "$end" ]; do
    if ! is_port_in_use "$p" || is_port_owned_solely_by_own_node "$p"; then
      printf '%s' "$p"
      return 0
    fi
    p=$((p + 1))
  done
  pick_random_high_port
}

resolve_tt_node_port() {
  if [ -n "$PORT" ]; then
    validate_port "$PORT"
    if [ "$PORT" -lt 1024 ] || [ "$PORT" -gt 65535 ]; then
      die "本机节点端口非法：$PORT（请输入 1024..65535 整数）。"
    fi
    if is_port_in_use "$PORT" && ! is_port_owned_solely_by_own_node "$PORT"; then
      local owner=""
      owner="$(get_port_owner_name "$PORT")"
      if [ -n "$owner" ]; then
        die "端口 $PORT 已被其他进程占用（$owner），请通过 --port 指定其他端口。"
      fi
      die "端口 $PORT 已被占用，请通过 --port 指定其他端口。"
    fi
    TT_NODE_PORT="$PORT"
    return 0
  fi

  local default_port=""
  default_port="$(find_default_free_node_port 18767)"
  if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
    TT_NODE_PORT="$default_port"
    return 0
  fi

  if [ "$default_port" != "18767" ]; then
    warn "默认端口 18767 已被占用，已自动顺延推荐空闲端口：$default_port"
  fi
  while true; do
    printf '请输入本机节点监听端口 [1024-65535，回车默认 %s]: ' "$default_port"
    local input=""
    read -r input || input=""
    if [ -z "$input" ]; then
      TT_NODE_PORT="$default_port"
      return 0
    fi
    case "$input" in
      ''|*[!0-9]*) warn "非法端口：$input（请输入 1024..65535 整数）"; continue ;;
    esac
    if [ "${#input}" -gt 5 ] || [ "$input" -lt 1024 ] || [ "$input" -gt 65535 ]; then
      warn "非法端口：$input（请输入 1024..65535 整数）"
      continue
    fi
    if is_port_in_use "$input"; then
      if is_port_owned_solely_by_own_node "$input"; then
        info "端口 $input 当前由本机已有 AGY 节点占用，将直接复用。"
        TT_NODE_PORT="$input"
        return 0
      fi
      local owner=""
      owner="$(get_port_owner_name "$input")"
      if [ -n "$owner" ]; then
        warn "端口 $input 已被 $owner 占用，请换一个端口。"
      else
        warn "端口 $input 已被占用，请换一个端口。"
      fi
      continue
    fi
    TT_NODE_PORT="$input"
    return 0
  done
}

resolve_tt_network_access() {
  local node_port="$1"
  local chosen="$NODE_NET_MODE"
  case "$chosen" in
    auto|local|lan) ;;
    *) die "TauriTavern 伴随模式仅支持 local 或 lan（不支持 ${chosen}）。如需公网 HTTPS 或独立部署，请改用 --mode node。" ;;
  esac
  if [ "$chosen" = "auto" ]; then
    if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
      chosen="local"
    else
      printf '\n请选择本机节点访问范围：\n'
      printf '  1) 仅本机 TauriTavern 使用（监听 127.0.0.1，推荐，无需配置防火墙）\n'
      printf '  2) 本机 + 局域网手机 TT 共用（监听 0.0.0.0，自动检测局域网 IP）\n'
      printf '请选择访问范围 [1/2，默认 1]: '
      local pick=""
      read -r pick || pick=""
      case "$pick" in
        1|"") chosen="local" ;;
        2) chosen="lan" ;;
        *) die "无效的访问范围选项：$pick（请输入 1 或 2）" ;;
      esac
    fi
  fi
  NODE_NET_MODE="$chosen"
  if [ "$chosen" = "local" ]; then
    HOST="127.0.0.1"
    NODE_PAIR_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-http://127.0.0.1:${node_port}}"
    NODE_USE_TLS=0
    NODE_TLS_CERT=""
    NODE_TLS_KEY=""
    return 0
  fi
  resolve_node_network_topology "$node_port"
}

tt_path_has_no_links() {
  local path="$1"
  [[ "$path" != *$'\r'* && "$path" != *$'\n'* ]] || return 1
  while [[ -n "$path" && "$path" != / ]]; do
    [[ ! -L "$path" ]] || return 1
    [[ "$path" == */* ]] || break
    path="${path%/*}"
  done
  return 0
}

tt_extension_safe() {
  local dir="${1%/}" f
  tt_path_has_no_links "$dir" || return 1
  for f in manifest.json index.js style.css .agy-installer-managed; do
    [[ ! -L "$dir/$f" && ( ! -e "$dir/$f" || -f "$dir/$f" ) ]] || return 1
  done
}

install_tt_extension_assets() (
  local target_dir="$1"
  if ! is_valid_tt_extension_dir_path "$target_dir"; then
    die "无效的 TauriTavern 扩展目标目录（末级目录名必须为 agy-tavern-bridge-tt）：$target_dir"
  fi
  local dist_dir="$INSTALL_DIR/dist/tt-ui-extension"
  local f=""
  for f in manifest.json index.js style.css; do
    if [ ! -s "$dist_dir/$f" ]; then
      die "构建产物缺失或为空：$dist_dir/$f，请重新构建后重试。"
    fi
  done
  step "安装 TT 前端扩展到：$target_dir"
  target_dir="${target_dir%/}"
  tt_extension_safe "$target_dir" || die "拒绝向符号链接或非普通文件写入 TT 扩展：$target_dir"
  local root tmp=""
  root="$(realpath -ms -- "$(dirname -- "$target_dir")")" || die "无法确认 TT 扩展根目录。"
  mkdir -p -- "$target_dir" || die "无法创建 TT 扩展目录。"
  cd -P -- "$target_dir" || die "无法进入 TT 扩展目录。"
  [[ "$(pwd -P)" = "${root%/}/agy-tavern-bridge-tt" ]] && tt_extension_safe . ||
    die "TT 扩展路径越界或含符号链接，已拒绝写入。"
  trap 'if [ -n "$tmp" ]; then rm -f -- "$tmp"; fi' EXIT
  for f in manifest.json index.js style.css .agy-installer-managed; do
    tmp="$(mktemp "./.$f.XXXXXX")" || die "无法创建 TT 临时文件。"
    if [ "$f" = .agy-installer-managed ]; then
      printf '{"managedBy":"antigravity-tavern-plugin","extension":"agy-tavern-bridge-tt","files":["manifest.json","index.js","style.css",".agy-installer-managed"]}\n' > "$tmp" || die "无法写入 TT 托管标记。"
    else
      cp -- "$dist_dir/$f" "$tmp" || die "无法复制 TT 扩展文件：$f"
    fi
    [[ ! -L "$f" ]] && chmod 644 "$tmp" && mv -fT -- "$tmp" "$f" || die "无法安全替换 TT 扩展文件：$f"
    tmp=""
  done
  ok "TT 前端扩展已就位：$target_dir"
)

remove_tt_extension_if_managed() {
  local target="${1:-}"
  [ -n "$target" ] || return 1
  if ! is_valid_tt_extension_dir_path "$target" || ! tt_extension_safe "$target"; then
    warn "跳过清理 TauriTavern 扩展目录（路径未通过归属校验）：$target"
    return 1
  fi
  local norm=""
  norm="$(canonicalize_path "$target" 2>/dev/null || printf '%s' "${target%/}")"
  if ! is_valid_tt_extension_dir_path "$norm"; then
    warn "跳过清理 TauriTavern 扩展目录（规范化路径未通过归属校验）：$target"
    return 1
  fi
  [ -d "$norm" ] || return 1
  if contains_preserved_data "$norm"; then
    warn "已保留包含用户数据的目录：$norm"
    return 1
  fi
  if [ ! -s "$norm/manifest.json" ] || [ ! -f "$norm/.agy-installer-managed" ] || ! grep -Fq '"antigravity-tavern-plugin"' "$norm/.agy-installer-managed" 2>/dev/null; then
    warn "跳过清理 TauriTavern 扩展目录（缺少本安装器托管标记或有效 manifest.json）：$norm"
    return 1
  fi
  local removed_file=0 f=""
  for f in manifest.json index.js style.css .agy-installer-managed; do
    if [ -f "$norm/$f" ]; then
      rm -f "$norm/$f"
      removed_file=1
    fi
  done
  if rmdir "$norm" 2>/dev/null; then
    ok "已移除：$norm"
    return 0
  fi
  if [ "$removed_file" -eq 1 ]; then
    warn "已移除本安装器托管文件，但目录中仍有其他文件因此保留目录：$norm"
    return 0
  fi
  return 1
}

escape_desktop_exec_arg() {
  local val="$1"
  val="${val//\\/\\\\}"
  val="${val//\"/\\\"}"
  val="${val//\`/\\\`}"
  val="${val//\$/\\\$}"
  val="${val//%/%%}"
  printf '"%s"' "$val"
}

try_copy_to_clipboard() {
  local text="$1"
  [ -n "$text" ] || return 1
  if [ -n "${WAYLAND_DISPLAY:-}" ] && command -v wl-copy >/dev/null 2>&1; then
    printf '%s' "$text" | wl-copy 2>/dev/null && return 0
  fi
  if [ -n "${DISPLAY:-}" ]; then
    if command -v xclip >/dev/null 2>&1; then
      printf '%s' "$text" | xclip -selection clipboard 2>/dev/null && return 0
    elif command -v xsel >/dev/null 2>&1; then
      printf '%s' "$text" | xsel --clipboard --input 2>/dev/null && return 0
    fi
  fi
  return 1
}

is_system_bin_dir() {
  case "${1:-}" in
    /|/bin|/sbin|/usr/bin|/usr/sbin|/usr/local/bin|/usr/local/sbin) return 0 ;;
    *) return 1 ;;
  esac
}

write_tt_companion_launchers() {
  local node_data_dir="${1:-}"
  local tt_exe_path="${2:-}"
  if [ -z "$node_data_dir" ]; then
    node_data_dir="$(read_tt_launcher_field nodeDataDir 2>/dev/null || true)"
  fi
  if [ -z "$node_data_dir" ]; then
    node_data_dir="$(resolve_node_data_dir)"
  fi
  if [ -z "$tt_exe_path" ]; then
    tt_exe_path="${TT_EXE:-}"
  fi
  if [ -z "$tt_exe_path" ]; then
    tt_exe_path="$(read_tt_launcher_field ttExe 2>/dev/null || true)"
  fi
  local launch_sh="$INSTALL_DIR/start-tauritavern.sh"
  local pair_sh="$INSTALL_DIR/show-agy-pair.sh"
  local repo_q="" setup_script_q="" data_dir_q=""
  repo_q="$(printf '%q' "$INSTALL_DIR")"
  setup_script_q="$(printf '%q' "$INSTALL_DIR/scripts/setup-linux.sh")"
  data_dir_q="$(printf '%q' "$node_data_dir")"

  [[ ! -L "$launch_sh" && ! -L "$pair_sh" ]] || die "TT 启动脚本不能是符号链接。"
  local launch_written=0 pair_written=0
  if is_managed_launcher_file "$launch_sh"; then
    cat > "$launch_sh" <<EOF
#!/usr/bin/env bash
# AGY-TAVERN-MANAGED-LAUNCHER
set -euo pipefail
export PATH=$(printf '%q' "$(node_runtime_path)"):"\$PATH"
cd $repo_q
exec node "./scripts/launch-tt.mjs"
EOF
    chmod +x "$launch_sh"
    launch_written=1
    ok "已生成伴随启动脚本（后台静默拉起节点，关闭 TT 时自动退出）：$launch_sh"
  else
    warn "已跳过非本脚本托管的同名启动器：$launch_sh"
  fi

  if is_managed_launcher_file "$pair_sh"; then
    cat > "$pair_sh" <<EOF
#!/usr/bin/env bash
# AGY-TAVERN-MANAGED-LAUNCHER
set -euo pipefail
export PATH=$(printf '%q' "$(node_runtime_path)"):"\$PATH"
export AGY_REMOTE_NODE_DATA_DIR=$data_dir_q
exec bash $setup_script_q --mode node --pair --dir $repo_q
EOF
    chmod +x "$pair_sh"
    pair_written=1
    ok "已生成配对串快捷查看脚本（忘了复制随时运行）：$pair_sh"
  else
    warn "已跳过非本脚本托管的同名启动器：$pair_sh"
  fi

  if [ -n "$tt_exe_path" ]; then
    local tt_app_dir="" repo_canon="" tt_dir_canon=""
    tt_app_dir="$(dirname "$tt_exe_path")"
    repo_canon="$(canonicalize_path "$INSTALL_DIR" 2>/dev/null || printf '%s' "${INSTALL_DIR%/}")"
    tt_dir_canon="$(canonicalize_path "$tt_app_dir" 2>/dev/null || printf '%s' "${tt_app_dir%/}")"
    if [ -d "$tt_app_dir" ] && [ "$tt_dir_canon" != "$repo_canon" ] && ! is_system_bin_dir "$tt_dir_canon"; then
      if [[ -w "$tt_app_dir" ]]; then
        local synced_any=0
        if [ "$launch_written" = 1 ]; then
          if is_managed_launcher_file "$tt_app_dir/start-tauritavern.sh" && cp -fT "$launch_sh" "$tt_app_dir/start-tauritavern.sh" 2>/dev/null; then
            chmod +x "$tt_app_dir/start-tauritavern.sh" 2>/dev/null || true
            synced_any=1
          elif [ -e "$tt_app_dir/start-tauritavern.sh" ]; then
            warn "已跳过非本脚本托管的同名启动器：$tt_app_dir/start-tauritavern.sh"
          fi
        fi
        if [ "$pair_written" = 1 ]; then
          if is_managed_launcher_file "$tt_app_dir/show-agy-pair.sh" && cp -fT "$pair_sh" "$tt_app_dir/show-agy-pair.sh" 2>/dev/null; then
            chmod +x "$tt_app_dir/show-agy-pair.sh" 2>/dev/null || true
            synced_any=1
          elif [ -e "$tt_app_dir/show-agy-pair.sh" ]; then
            warn "已跳过非本脚本托管的同名启动器：$tt_app_dir/show-agy-pair.sh"
          fi
        fi
        if [ "$synced_any" = 1 ]; then
          ok "已在 TauriTavern 目录同步生成启动与配对脚本：$tt_app_dir"
        fi
      else
        info "TauriTavern 程序目录不可写（$tt_app_dir），启动与配对脚本已保存在插件目录：$INSTALL_DIR"
      fi
    fi
  fi

  local desktop_entry="" desktop_dir="" exec_escaped=""
  desktop_entry="$(get_tt_desktop_entry_path)"
  desktop_dir="$(dirname "$desktop_entry")"
  if mkdir -p "$desktop_dir" 2>/dev/null; then
    local tt_categories="Network;Chat;" tt_icon="tauritavern" tt_wmclass="tauritavern"
    local orig_d="" orig_f="" val=""
    for orig_d in "$HOME/.local/share/applications" /usr/local/share/applications /usr/share/applications; do
      [ -d "$orig_d" ] || continue
      for orig_f in "$orig_d"/TauriTavern*.desktop "$orig_d"/tauritavern*.desktop "$orig_d"/*tauritavern*.desktop; do
        [ -f "$orig_f" ] || continue
        [ "$(basename "$orig_f")" = "agy-tauritavern.desktop" ] && continue
        val="$(desktop_field "$orig_f" Categories)"
        [ -n "$val" ] && tt_categories="$val"
        val="$(desktop_field "$orig_f" Icon)"
        [ -n "$val" ] && tt_icon="$val"
        val="$(desktop_field "$orig_f" StartupWMClass)"
        [ -n "$val" ] && tt_wmclass="$val"
        break 2
      done
    done
    for val in "$launch_sh" "$tt_icon" "$tt_categories" "$tt_wmclass"; do
      [[ "$val" != *$'\r'* && "$val" != *$'\n'* ]] || die "拒绝写入含换行符的 .desktop 字段。"
    done
    exec_escaped="$(escape_desktop_exec_arg "$launch_sh")"
    [[ ! -L "$desktop_entry" ]] || die "应用菜单入口不能是符号链接。"
    if ! is_managed_launcher_file "$desktop_entry"; then
      warn "已跳过非本脚本托管的同名应用菜单入口：$desktop_entry"
    else
      cat > "$desktop_entry" <<EOF
[Desktop Entry]
# AGY-TAVERN-MANAGED-LAUNCHER
Type=Application
Name=TauriTavern (AGY)
Comment=Launch TauriTavern with AGY ACP companion node
Exec=$exec_escaped
Icon=$tt_icon
Terminal=false
Categories=$tt_categories
Keywords=AI;Chat;LLM;SillyTavern;Tavern;TauriTavern;AGY;
StartupNotify=true
StartupWMClass=$tt_wmclass
EOF
      if command -v update-desktop-database >/dev/null 2>&1; then
        update-desktop-database "$desktop_dir" >/dev/null 2>&1 || true
      fi
      ok "已注册系统应用菜单入口：$desktop_entry"
    fi
  else
    warn "未能创建系统应用菜单目录（$desktop_dir），已跳过 .desktop 入口，请直接运行：$launch_sh"
  fi
}

mode_tauritavern() {
  TT_EXT_DIR="$(get_tt_default_extension_dir "$TT_DATA_DIR" "$TT_EXE")"
  [[ "$TT_EXT_DIR" = /* ]] || TT_EXT_DIR="$PWD/$TT_EXT_DIR"
  install_tt_extension_assets "$TT_EXT_DIR"
  if [ "$CLIENT_MODE" = remote-only ]; then
    save_tt_launcher_profile "$TT_EXE" "$TT_EXT_DIR" "$INSTALL_DIR"
    ok "已安装 TT 前端扩展。请正常启动 TT 并连接远端节点。"
    return 0
  fi
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"
  local data_marker="$INSTALL_DIR/.agy-node-data-path"
  [ ! -L "$data_marker" ] || die "节点数据路径记录不能是符号链接。"
  printf '%s\n' "$node_data_dir" > "$data_marker"
  save_node_pair_meta "$TT_NODE_PORT"
  LAST_APPLIED_FIREWALL_RULE=""
  if [ "$NODE_NET_MODE" = "lan" ]; then
    configure_node_firewall "$TT_NODE_PORT" || true
  fi
  save_tt_launcher_profile "$TT_EXE" "$TT_EXT_DIR" "$INSTALL_DIR" "$HOST" "$TT_NODE_PORT" "$node_data_dir" "$NODE_PAIR_ENDPOINT" "$NODE_NET_MODE" "$LAST_APPLIED_FIREWALL_RULE"
  write_tt_companion_launchers "$node_data_dir" "$TT_EXE"

  printf '\n'
  ok "================ TauriTavern 接入完成 ================"
  ok "本机节点监听地址：${NODE_PAIR_ENDPOINT}（端口：${TT_NODE_PORT}）"
  info "1. 运行 $INSTALL_DIR/start-tauritavern.sh（或桌面应用菜单中的「TauriTavern (AGY)」）即可后台拉起节点并打开 TT，关闭 TT 时节点自动退出。"
  info "2. 首次进入 TT 后，打开 AGY 控制台粘贴配对串「保存并启用」，再点「网页登录」授权一次 Google 账号即可开聊。"
  info "3. 忘了复制配对串可随时运行：$INSTALL_DIR/show-agy-pair.sh"
  if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ] && [ -t 1 ]; then
    print_node_pairing_uri "$TT_NODE_PORT" "tauritavern"
  else
    info "非交互模式不输出配对串到日志；请在交互终端运行：$INSTALL_DIR/show-agy-pair.sh 查看并复制。"
  fi
}

# Both uninstall routes must snapshot the unit before it disappears.
capture_preserved_data() {
  local unit="$HOME/.config/systemd/user/agy-tavern-node.service"
  if [ -f "$unit" ] && [ ! -r "$unit" ]; then return 1; fi
  preserved_node_data="$(read_node_unit_data_dir 2>/dev/null || true)"
  if [ -n "$preserved_node_data" ] && [[ "$preserved_node_data" != /* ]]; then
    preserved_node_data="$INSTALL_DIR/$preserved_node_data"
  fi
  local exe ext app root idx hist_path
  local prof_file=""
  prof_file="$(get_tt_launcher_profile_path)"
  if [ -f "$prof_file" ]; then
    while IFS= read -r hist_path; do
      [ -n "$hist_path" ] && tt_protected+=("$hist_path")
    done < <(node -e '
const fs = require("fs");
try {
  const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  for (const p of (Array.isArray(d.protectedTtPaths) ? d.protectedTtPaths : [])) {
    if (typeof p === "string" && p.trim()) console.log(p.trim());
  }
} catch {}
' "$prof_file" 2>/dev/null || true)
  fi
  exe="$(read_tt_launcher_field ttExe 2>/dev/null || true)"
  ext="$(read_tt_launcher_field ttExtDir 2>/dev/null || true)"
  if [ -n "$exe" ]; then
    app="$(dirname -- "$exe")" || return 1
    tt_protected+=("$app" "$app/data")
  fi
  if [ -n "$ext" ]; then
    ext="${ext%/}"
    root="${ext%/default-user/extensions/agy-tavern-bridge-tt}"
    if [ "$root" = "$ext" ]; then root="$(dirname -- "$ext")" || return 1; fi
    tt_protected+=("${root:-/}" "$(dirname -- "$ext")")
  fi
  for idx in "${!tt_protected[@]}"; do
    tt_protected[idx]="$(canonicalize_path "${tt_protected[idx]}")" || return 1
  done
  if [[ -f "$(get_tt_launcher_profile_path)" && -z "$exe" && -z "$ext" ]]; then
    warn "无法核实 TT 路径，保留安装目录。"
    tt_protected+=("$INSTALL_DIR")
  fi
  tt_preserved_node_data="$(read_tt_launcher_field nodeDataDir 2>/dev/null || true)"
  if [ -n "$tt_preserved_node_data" ] && [[ "$tt_preserved_node_data" != /* ]]; then
    tt_preserved_node_data="$INSTALL_DIR/$tt_preserved_node_data"
  fi
  installed_node_data=""
  if [ -f "$INSTALL_DIR/.agy-node-data-path" ]; then
    installed_node_data="$(cat "$INSTALL_DIR/.agy-node-data-path")" || return 1
  fi
  if [ -n "$preserved_node_data" ] && [ -d "$INSTALL_DIR" ] && [ ! -e "$INSTALL_DIR/.agy-node-data-path" ]; then
    (set -C; printf '%s\n' "$preserved_node_data" > "$INSTALL_DIR/.agy-node-data-path") || return 1
  fi
}

contains_preserved_data() {
  local target="$1" data=""
  if [[ "$target" = "$INSTALL_DIR" ]]; then
    for data in .agy-preserve-tt start-tavern.sh start-tauritavern.sh show-agy-pair.sh; do
      [[ ! -e "$target/$data" && ! -L "$target/$data" ]] || return 0
    done
  fi
  for data in "${tt_protected[@]}" "${preserved_node_data:-}" "${tt_preserved_node_data:-}" "${installed_node_data:-}" "${AGY_REMOTE_NODE_DATA_DIR:-}" "$HOME/.agy-tavern-node" \
              "${preserved_managed_data:-}" "${preserved_cli_data:-}"; do
    if [ -n "$data" ] && is_same_or_subpath "$target" "$data"; then return 0; fi
  done
  return 1
}

remove_path_if_present() {
  local target="$1"
  [ -n "$target" ] || return 1
  if [ -e "$target" ] || [ -L "$target" ]; then
    if contains_preserved_data "$target"; then
      warn "已保留包含用户数据的目录：$target"
      return 1
    fi
    rm -rf "$target"
    ok "已移除：$target"
    return 0
  fi
  return 1
}

remove_managed_launcher() {
  local file="$1"
  [[ -f "$file" && ! -L "$file" ]] || return 1
  tt_path_has_no_links "$file" || return 1
  if ! is_managed_launcher_file "$file"; then
    warn "已保留无托管标记的启动器：$file"
    return 1
  fi
  rm -f -- "$file" || return 1
  ok "已移除：$file"
}

mode_uninstall() {
  local -a tt_protected=()
  local preserved_node_data="" tt_preserved_node_data="" installed_node_data=""
  local preserved_managed_data="$MANAGED_PLUGIN_DATA" preserved_cli_data="$CLI_PLUGIN_DATA"
  capture_preserved_data || die "无法读取或保存节点数据路径，已取消卸载。"
  # 删除 TT 配置后再次卸载也不能误删已经识别的便携目录。
  local protected
  for protected in "${tt_protected[@]}"; do
    if [ -d "$INSTALL_DIR" ] && is_same_or_subpath "$INSTALL_DIR" "$protected"; then
      if [[ ! -e "$INSTALL_DIR/.agy-preserve-tt" ]]; then
        (set -C; printf '%s\n' '保留 TauriTavern 程序和数据' > "$INSTALL_DIR/.agy-preserve-tt") ||
          die "无法记录 TT 保护标记，已取消卸载。"
      fi
      break
    fi
  done
  step "卸载 Antigravity Tavern Plugin"
  local removed_any=0
  local was_running=0
  local prev_port=""
  if is_service_running; then
    was_running=1
  fi
  prev_port="$(read_live_st_port 0)"

  # 1. 停用并删除用户级 systemd 服务与后台进程（如有）。
  local unit_file="$HOME/.config/systemd/user/agy-tavern.service"
  if [ -f "$unit_file" ]; then
    if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
      systemctl --user disable --now agy-tavern.service >/dev/null 2>&1 || true
      rm -f "$unit_file"
      systemctl --user daemon-reload >/dev/null 2>&1 || true
    else
      rm -f "$unit_file"
    fi
    ok "已移除：$unit_file"
    removed_any=1
  fi
  if remove_node_systemd_unit; then
    removed_any=1
  fi
  local bg_pid=""
  bg_pid="$(find_bg_launcher_pid)"
  if [ -n "$bg_pid" ]; then
    kill "$bg_pid" 2>/dev/null || true
    rm -f "$MANAGED_PLUGIN_DATA/headless.pid"
    ok "已停止后台启动器进程（PID $bg_pid）"
    removed_any=1
  fi

  # 2. 移除 Antigravity 全局插件目录（仅本插件自身子目录，绝不碰其他配置）。
  if remove_path_if_present "$GLOBAL_PLUGIN_DIR"; then removed_any=1; fi

  # 3. 仅移除已接入外部酒馆里的两个本插件目录。
  local ext_roots=()
  if [ -f "$EXTERNAL_REGISTRY_FILE" ]; then
    local line=""
    while IFS= read -r line || [ -n "$line" ]; do
      line="$(strip_path_quotes "$line")"
      [ -n "$line" ] && ext_roots+=("$line")
    done < "$EXTERNAL_REGISTRY_FILE"
  fi
  if [ -n "$ST_ROOT" ]; then
    ext_roots+=("$(strip_path_quotes "$ST_ROOT")")
  fi
  local st_dir=""
  for st_dir in "${ext_roots[@]}"; do
    if remove_path_if_present "$st_dir/plugins/agy-tavern-bridge"; then removed_any=1; fi
    local user_ui="$st_dir/data/default-user/extensions/agy-tavern-bridge-ui"
    local global_ui="$st_dir/public/scripts/extensions/third-party/agy-tavern-bridge-ui"
    if [ -d "$user_ui" ] && [ -d "$global_ui" ]; then
      warn "检测到重复 UI 副本，无法确认安装位置，请手动清理：$user_ui 和 $global_ui"
    elif remove_path_if_present "$user_ui" || remove_path_if_present "$global_ui"; then
      removed_any=1
    fi
  done
  if remove_path_if_present "$EXTERNAL_REGISTRY_FILE"; then removed_any=1; fi

  # 3b. 仅在存在有效 tt-launcher.json 时清理本安装器托管的 TauriTavern 扩展与启动器（绝不盲删默认扩展目录）。
  local tt_profile_status=""
  tt_profile_status="$(get_tt_launcher_profile_status)"
  if [ "$tt_profile_status" = "invalid" ]; then
    warn "检测到损坏或无效的 tt-launcher.json，已跳过自动清理 TauriTavern 扩展目录，请手工核查。"
  elif [ "$tt_profile_status" = "valid" ]; then
    local tt_ext_saved="" tt_exe_saved="" tt_fw_rule=""
    tt_ext_saved="$(read_tt_launcher_field ttExtDir 2>/dev/null || true)"
    tt_exe_saved="$(read_tt_launcher_field ttExe 2>/dev/null || true)"
    tt_fw_rule="$(read_tt_launcher_field firewallRule 2>/dev/null || true)"
    if [ -n "$tt_ext_saved" ] && remove_tt_extension_if_managed "$tt_ext_saved"; then removed_any=1; fi
    if [ -n "$tt_exe_saved" ]; then
      local tt_app_dir="" tt_dir_canon=""
      tt_app_dir="$(dirname "$tt_exe_saved")"
      tt_dir_canon="$(canonicalize_path "$tt_app_dir" 2>/dev/null || printf '%s' "${tt_app_dir%/}")"
      if [ -d "$tt_app_dir" ] && ! is_system_bin_dir "$tt_dir_canon"; then
        if remove_managed_launcher "$tt_app_dir/start-tauritavern.sh"; then removed_any=1; fi
        if remove_managed_launcher "$tt_app_dir/show-agy-pair.sh"; then removed_any=1; fi
      fi
    fi
    if [ -n "$tt_fw_rule" ]; then
      cleanup_recorded_node_firewall_rule "$tt_fw_rule" || true
    fi
    if remove_path_if_present "$(get_tt_launcher_profile_path)"; then removed_any=1; fi
  fi
  if remove_managed_launcher "$(get_tt_desktop_entry_path)"; then removed_any=1; fi
  if [ -n "$INSTALL_DIR" ]; then
    if remove_managed_launcher "$INSTALL_DIR/start-tavern.sh"; then removed_any=1; fi
    if remove_managed_launcher "$INSTALL_DIR/start-tauritavern.sh"; then removed_any=1; fi
    if remove_managed_launcher "$INSTALL_DIR/show-agy-pair.sh"; then removed_any=1; fi
  fi

  # 4. 检测是否通过方式 1 独立安装了托管酒馆（默认保留；交互模式询问是否连同独立酒馆一起卸载）。
  local has_managed_st=0
  if [ -d "$MANAGED_PLUGIN_DATA/sillytavern" ] || [ -d "$MANAGED_PLUGIN_DATA/tavern-data" ]; then
    has_managed_st=1
  fi
  local keep_managed_st=1
  if [ "${AGY_TAVERN_REMOVE_MANAGED_ST:-0}" = "1" ]; then
    keep_managed_st=0
  elif [ "$has_managed_st" -eq 1 ] && [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
    printf '\n检测到通过方式 1 独立安装的 SillyTavern（含角色卡与聊天记录：%s）。\n' "$MANAGED_PLUGIN_DATA"
    printf '是否保留该独立酒馆？[Y/n，默认保留]: '
    local keep_ans=""
    read -r keep_ans || keep_ans=""
    case "$keep_ans" in
      n|N|no|NO) keep_managed_st=0 ;;
      *) keep_managed_st=1 ;;
    esac
  fi

  if [ "$has_managed_st" -eq 1 ] && [ "$keep_managed_st" -eq 0 ]; then
    stop_standalone_st_systemd
    preserved_managed_data=""
    preserved_cli_data=""
    if remove_path_if_present "$MANAGED_PLUGIN_DATA"; then removed_any=1; fi
    if remove_path_if_present "$CLI_PLUGIN_DATA"; then removed_any=1; fi
  else
    local data_dir=""
    for data_dir in "$MANAGED_PLUGIN_DATA" "$CLI_PLUGIN_DATA"; do
      if remove_path_if_present "$data_dir/sillytavern/plugins/agy-tavern-bridge"; then removed_any=1; fi
      if remove_path_if_present "$data_dir/tavern-data/default-user/extensions/agy-tavern-bridge-ui"; then removed_any=1; fi
    done
    rm -f "$MANAGED_PLUGIN_DATA/runtime.json" "$MANAGED_PLUGIN_DATA/headless.pid" 2>/dev/null || true
  fi

  # 5. 移除插件仓库安装目录（仅确认含 plugin.json 或 setup-linux.sh 时才删）。
  if [ -d "$INSTALL_DIR" ]; then
    if [ -f "$INSTALL_DIR/plugin.json" ] || [ -f "$INSTALL_DIR/scripts/setup-linux.sh" ]; then
      case "$PWD" in
        "$INSTALL_DIR"|"$INSTALL_DIR"/*) cd "$HOME" || true ;;
      esac
      if contains_preserved_data "$INSTALL_DIR"; then
        warn "安装目录包含 TT 程序、用户数据或未托管启动器，仅清理已确认托管的文件，已保留：$INSTALL_DIR"
      elif remove_path_if_present "$INSTALL_DIR"; then
        removed_any=1
      fi
    else
      warn "跳过删除目录（未识别为本插件仓库目录）：$INSTALL_DIR"
    fi
  fi

  if [ "$removed_any" -eq 0 ]; then
    info "未检测到可移除的插件残留文件。"
  fi

  if [ "$has_managed_st" -eq 1 ] && [ "$keep_managed_st" -eq 0 ]; then
    ok "卸载完成！已连同独立安装的 SillyTavern 一并移除。"
  else
    ok "卸载完成！"
    if [ "$has_managed_st" -eq 1 ] && [ -f "$MANAGED_PLUGIN_DATA/sillytavern/server.js" ]; then
      write_standalone_st_script "$prev_port"
      if [ "$was_running" -eq 1 ] && command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
        if start_standalone_st_systemd; then
          ok "纯官方酒馆访问地址：http://127.0.0.1:${prev_port}/（刷新页面即可继续使用，插件已彻底移除）"
          info "如需停用该纯酒馆服务：systemctl --user disable --now sillytavern-standalone.service"
        else
          info "如需脱离插件继续使用保留的独立酒馆，请运行：$MANAGED_PLUGIN_DATA/start-sillytavern.sh"
        fi
      else
        info "如需脱离插件继续使用保留的独立酒馆，请运行：$MANAGED_PLUGIN_DATA/start-sillytavern.sh（地址：http://127.0.0.1:${prev_port}/）"
      fi
    fi
    if [ -d "$MANAGED_PLUGIN_DATA/tavern-data" ]; then
      info "独立酒馆数据目录已原样保留：$MANAGED_PLUGIN_DATA/tavern-data"
    fi
  fi
}

mode_toggle() {
  if has_systemd_service; then
    if systemctl --user is-active --quiet agy-tavern.service 2>/dev/null; then
      step "正在关闭服务（agy-tavern.service）"
      systemctl --user stop agy-tavern.service
      ok "服务已关闭（agy-tavern.service）"
    else
      step "正在打开服务（agy-tavern.service）"
      systemctl --user start agy-tavern.service
      ok "服务已打开（agy-tavern.service）"
      local live_port=""
      live_port="$(read_live_st_port "${AGY_TAVERN_PORT_WAIT_TRIES:-6}")"
      print_access_info "$live_port"
    fi
    return 0
  fi

  local pid=""
  pid="$(find_bg_launcher_pid)"
  if [ -n "$pid" ]; then
    step "正在关闭后台服务（PID $pid）"
    kill "$pid" 2>/dev/null || true
    rm -f "$MANAGED_PLUGIN_DATA/headless.pid"
    ok "服务已关闭（PID $pid）"
    return 0
  fi

  if [ -x "$INSTALL_DIR/start-tavern.sh" ]; then
    step "正在后台打开服务：$INSTALL_DIR/start-tavern.sh"
    mkdir -p "$MANAGED_PLUGIN_DATA"
    nohup "$INSTALL_DIR/start-tavern.sh" >"$MANAGED_PLUGIN_DATA/launcher-bg.log" 2>&1 </dev/null &
    local new_pid="$!"
    printf '%s\n' "$new_pid" > "$MANAGED_PLUGIN_DATA/headless.pid"
    ok "服务已打开（PID $new_pid，日志：$MANAGED_PLUGIN_DATA/launcher-bg.log）"
    local bg_port=""
    bg_port="$(read_live_st_port "${AGY_TAVERN_PORT_WAIT_TRIES:-6}")"
    print_access_info "$bg_port"
    return 0
  fi

  die "未检测到已安装的服务，请先选择 1 完成安装。"
}

is_plugin_repo_dir() {
  local dir="$1"
  [ -n "$dir" ] && [ -d "$dir" ] && [ -f "$dir/package.json" ] && [ -f "$dir/plugin.json" ]
}

resolve_update_repo_dir() {
  if [ "$INSTALL_DIR_EXPLICIT" -eq 1 ]; then
    if is_plugin_repo_dir "$INSTALL_DIR"; then
      printf '%s' "$INSTALL_DIR"
      return 0
    fi
    return 1
  fi
  local script_src="${BASH_SOURCE[0]:-}"
  if [ -n "$script_src" ] && [ -f "$script_src" ]; then
    local script_dir=""
    script_dir="$(cd "$(dirname "$script_src")" 2>/dev/null && pwd -P || true)"
    if [ -n "$script_dir" ]; then
      local script_parent=""
      script_parent="$(cd "$script_dir/.." 2>/dev/null && pwd -P || true)"
      if is_plugin_repo_dir "$script_parent"; then
        printf '%s' "$script_parent"
        return 0
      fi
    fi
  fi
  if is_plugin_repo_dir "$PWD"; then
    printf '%s' "$PWD"
    return 0
  fi
  if is_plugin_repo_dir "$INSTALL_DIR"; then
    printf '%s' "$INSTALL_DIR"
    return 0
  fi
  return 1
}

read_json_version_from_text() {
  printf '%s' "${1:-}" | grep -Eo '"version"[[:space:]]*:[[:space:]]*"[^"]+"' | head -n 1 | sed -E 's/^"version"[[:space:]]*:[[:space:]]*"([^"]+)"$/\1/' || true
}

read_json_version_from_file() {
  local file="$1"
  [ -f "$file" ] || return 0
  read_json_version_from_text "$(cat "$file" 2>/dev/null || true)"
}

git_short_commit() {
  local repo="$1"
  local ref="${2:-HEAD}"
  git -C "$repo" rev-parse --short "$ref" 2>/dev/null || true
}

format_version_label() {
  local ver="${1:-}"
  local sha="${2:-}"
  if [ -n "$ver" ] && [ -n "$sha" ]; then
    printf 'v%s (%s)' "$ver" "$sha"
  elif [ -n "$ver" ]; then
    printf 'v%s' "$ver"
  elif [ -n "$sha" ]; then
    printf '(%s)' "$sha"
  else
    printf '%s' '未知'
  fi
}

wait_for_exit_confirm() {
  if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
    printf '\n按回车键退出...'
    local _dummy=""
    read -r _dummy || true
  fi
}

has_existing_remote_node() {
  if [ -f "$HOME/.config/systemd/user/agy-tavern-node.service" ]; then
    return 0
  fi
  local cfg_stem="node-config"
  local node_data_dir="${AGY_REMOTE_NODE_DATA_DIR:-$HOME/.agy-tavern-node}"
  if [ -f "${node_data_dir}/${cfg_stem}.json" ]; then
    return 0
  fi
  if command -v pgrep >/dev/null 2>&1 && pgrep -f "dist/remote-node/index.mjs" >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

has_existing_st_bridge() {
  if [ -d "$GLOBAL_PLUGIN_DIR" ] || [ -f "$HOME/.config/systemd/user/agy-tavern.service" ] ||
     [ -d "$MANAGED_PLUGIN_DATA/sillytavern" ] || [ -d "$CLI_PLUGIN_DATA/sillytavern" ]; then
    return 0
  fi
  if [ -s "$EXTERNAL_REGISTRY_FILE" ]; then
    return 0
  fi
  return 1
}

read_st_ui_version() {
  local root="$1" data="${2:-$1/data}" dir version
  for dir in "$data/default-user/extensions" "$root/public/scripts/extensions/third-party"; do
    version="$(read_json_version_from_file "$dir/agy-tavern-bridge-ui/manifest.json")"
    if [ -n "$version" ]; then printf '%s' "$version"; return 0; fi
  done
  return 0
}

mode_update() {
  resolve_client_mode
  if [ -z "$ST_ROOT" ] && [ "$CLIENT_MODE" != "remote-only" ] && ! has_existing_st_bridge && ! has_existing_tt_install && has_existing_remote_node; then
    info "检测到当前主机仅部署了远端运行节点（未安装 SillyTavern 桥接插件），自动切换为远端节点极速更新..."
    MODE="node"
    mode_node_update
    return 0
  fi
  setup_proxy
  step "更新 Antigravity Tavern Plugin"
  local resolved_repo=""
  if ! resolved_repo="$(resolve_update_repo_dir)"; then
    die "未检测到已安装的插件仓库目录：$INSTALL_DIR。请先选择 1 或 2 完成安装，或通过 --dir 指定已有仓库路径。"
  fi
  INSTALL_DIR="$resolved_repo"
  info "插件仓库：$INSTALL_DIR"

  ensure_basic_tools
  ensure_node

  step "正在检查本地版本与远程仓库最新版本..."
  local local_ver="" local_sha="" local_label="" deployed_ver="" deployed_tt_ver=""
  local_ver="$(read_json_version_from_file "$INSTALL_DIR/package.json")"
  if [ -z "$local_ver" ]; then
    local_ver="$(read_json_version_from_file "$INSTALL_DIR/plugin.json")"
  fi
  local_sha="$(git_short_commit "$INSTALL_DIR" "HEAD")"
  local_label="$(format_version_label "$local_ver" "$local_sha")"
  local managed_root
  if [ -n "$ST_ROOT" ]; then deployed_ver="$(read_st_ui_version "$ST_ROOT")"; fi
  for managed_root in "$MANAGED_PLUGIN_DATA" "$CLI_PLUGIN_DATA"; do
    [ -z "$deployed_ver" ] || break
    deployed_ver="$(read_st_ui_version "$managed_root/sillytavern" "$managed_root/tavern-data")"
  done
  if [ -z "$deployed_ver" ] && [ -f "$GLOBAL_PLUGIN_DIR/plugin.json" ]; then
    deployed_ver="$(read_json_version_from_file "$GLOBAL_PLUGIN_DIR/plugin.json")"
  fi
  if [ -z "$deployed_ver" ] && [ -f "$EXTERNAL_REGISTRY_FILE" ]; then
    local st_line=""
    while IFS= read -r st_line || [ -n "$st_line" ]; do
      st_line="${st_line%$'\r'}"
      [ -n "$st_line" ] || continue
      deployed_ver="$(read_st_ui_version "$st_line")"
      [ -n "$deployed_ver" ] && break
    done < "$EXTERNAL_REGISTRY_FILE"
  fi
  local tt_ext_cand=""
  tt_ext_cand="$(read_tt_launcher_field ttExtDir 2>/dev/null || true)"
  [ -n "$tt_ext_cand" ] || tt_ext_cand="$(get_tt_default_extension_dir)"
  if [ -n "$tt_ext_cand" ] && [ -f "$tt_ext_cand/manifest.json" ]; then
    deployed_tt_ver="$(read_json_version_from_file "$tt_ext_cand/manifest.json")"
  fi

  local fetch_ok=0 upstream_ref="" remote_ver="" remote_sha="" remote_label="未知" behind_count=0
  if [ -d "$INSTALL_DIR/.git" ]; then
    if git -C "$INSTALL_DIR" fetch --quiet 2>/dev/null; then
      fetch_ok=1
    fi
    upstream_ref="$(git -C "$INSTALL_DIR" rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null || true)"
    if [ -z "$upstream_ref" ] && git -C "$INSTALL_DIR" rev-parse --verify origin/main >/dev/null 2>&1; then
      upstream_ref="origin/main"
    fi
    if [ -n "$upstream_ref" ]; then
      remote_sha="$(git_short_commit "$INSTALL_DIR" "$upstream_ref")"
      local remote_pkg=""
      remote_pkg="$(git -C "$INSTALL_DIR" show "${upstream_ref}:package.json" 2>/dev/null || true)"
      remote_ver="$(read_json_version_from_text "$remote_pkg")"
      remote_label="$(format_version_label "$remote_ver" "$remote_sha")"
      local raw_behind=""
      raw_behind="$(git -C "$INSTALL_DIR" rev-list --count "HEAD..${upstream_ref}" 2>/dev/null || true)"
      case "$raw_behind" in
        ''|*[!0-9]*) behind_count=0 ;;
        *) behind_count="$raw_behind" ;;
      esac
    fi
  fi

  printf '\n'
  info "本地仓库版本：${local_label}"
  if [ -n "$deployed_ver" ]; then
    info "当前已部署版本（ST / 桌面内置）：v${deployed_ver}"
  fi
  if [ -n "$deployed_tt_ver" ]; then
    info "当前已部署版本（TauriTavern）：v${deployed_tt_ver}"
  fi
  if [ "$remote_label" != "未知" ]; then
    if [ "$behind_count" -gt 0 ]; then
      info "仓库最新版本：${remote_label}（落后 ${behind_count} 个提交）"
    else
      info "仓库最新版本：${remote_label}"
    fi
  else
    warn "未能获取远程版本。Git 仓库必须拉取成功后才会构建。"
  fi

  local has_update=0
  if [ "$behind_count" -gt 0 ]; then
    has_update=1
  elif [ -n "$remote_ver" ] && [ -n "$local_ver" ] && [ "$remote_ver" != "$local_ver" ]; then
    has_update=1
  elif [ -n "$deployed_ver" ] && [ -n "$local_ver" ] && [ "$deployed_ver" != "$local_ver" ]; then
    has_update=1
  elif [ -n "$deployed_tt_ver" ] && [ -n "$local_ver" ] && [ "$deployed_tt_ver" != "$local_ver" ]; then
    has_update=1
  fi

  if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
    local confirm_ans=""
    printf '\n'
    if [ "$has_update" -eq 1 ]; then
      printf '检测到新版本或待同步变更，是否立即更新？[Y/n]: '
      read -r confirm_ans || confirm_ans=""
      case "$confirm_ans" in
        n|N|no|NO)
          info "已取消更新，未做任何改动。"
          wait_for_exit_confirm
          return 0
          ;;
      esac
    elif [ "$fetch_ok" -eq 1 ]; then
      ok "当前已是最新版本：${local_label}"
      printf '当前已是最新版本，是否仍要强制重新构建并同步？[y/N]: '
      read -r confirm_ans || confirm_ans=""
      case "$confirm_ans" in
        y|Y|yes|YES) ;;
        *)
          info "已取消更新，未做任何改动。"
          wait_for_exit_confirm
          return 0
          ;;
      esac
    else
      printf '是否继续尝试更新？[Y/n]: '
      read -r confirm_ans || confirm_ans=""
      case "$confirm_ans" in
        n|N|no|NO)
          info "已取消更新，未做任何改动。"
          wait_for_exit_confirm
          return 0
          ;;
      esac
    fi
  fi

  ensure_client_agy
  if [ -d "$INSTALL_DIR/.git" ]; then
    step "拉取最新代码：$INSTALL_DIR"
    repair_known_lockfile_drift "$INSTALL_DIR"
    if ! git -C "$INSTALL_DIR" pull --ff-only; then
      die "git pull --ff-only 失败，更新已中止。请检查本地修改、分支状态或网络连接。"
    fi
  fi

  build_repo

  local updated_any=0
  local updated_global=0

  # 1. Antigravity 全局插件目录（如有）
  if [ -d "$GLOBAL_PLUGIN_DIR" ] && [ "$CLIENT_MODE" = "remote-only" ]; then
    info "纯远端更新模式已跳过桌面插件部署，仅更新酒馆插件。"
  elif [ -d "$GLOBAL_PLUGIN_DIR" ]; then
    step "同步 Antigravity 全局插件目录：$GLOBAL_PLUGIN_DIR"
    if ! ( cd "$INSTALL_DIR" && npm run deploy ); then
      die "npm run deploy 失败，请检查上方日志。"
    fi
    ok "已完成 Antigravity 全局插件更新。"
    updated_global=1
    updated_any=1
  fi

  # 2. 独立托管 SillyTavern（保留原端口、start-tavern.sh 与存档）
  if [ -d "$MANAGED_PLUGIN_DATA/sillytavern" ] || [ -d "$CLI_PLUGIN_DATA/sillytavern" ]; then
    if [ "$updated_global" -eq 0 ]; then
      step "同步独立托管 SillyTavern 插件产物（不改动端口与存档）"
      run_install_only
    fi
    updated_any=1

    if has_systemd_service && systemctl --user is-active --quiet agy-tavern.service 2>/dev/null; then
      step "重启运行中的 systemd 服务：agy-tavern.service"
      systemctl --user restart agy-tavern.service
      ok "已完成独立托管 SillyTavern 插件更新并重启服务。"
      local live_port=""
      live_port="$(read_live_st_port "${AGY_TAVERN_PORT_WAIT_TRIES:-6}")"
      print_access_info "$live_port"
    else
      local bg_pid=""
      bg_pid="$(find_bg_launcher_pid)"
      if [ -n "$bg_pid" ]; then
        step "重启运行中的后台服务（旧 PID $bg_pid）"
        kill "$bg_pid" 2>/dev/null || true
        rm -f "$MANAGED_PLUGIN_DATA/headless.pid"
        if [ -x "$INSTALL_DIR/start-tavern.sh" ]; then
          mkdir -p "$MANAGED_PLUGIN_DATA"
          nohup "$INSTALL_DIR/start-tavern.sh" >"$MANAGED_PLUGIN_DATA/launcher-bg.log" 2>&1 </dev/null &
          local new_pid="$!"
          printf '%s\n' "$new_pid" > "$MANAGED_PLUGIN_DATA/headless.pid"
          ok "已完成独立托管 SillyTavern 插件更新并重启后台服务（PID $new_pid）。"
          local bg_port=""
          bg_port="$(read_live_st_port "${AGY_TAVERN_PORT_WAIT_TRIES:-6}")"
          print_access_info "$bg_port"
        else
          ok "已完成独立托管 SillyTavern 插件更新，请重新启动服务。"
        fi
      else
        ok "已完成独立托管 SillyTavern 插件更新（服务当前未运行，随时可选择 3 或运行 $INSTALL_DIR/start-tavern.sh 启动）。"
      fi
    fi
  fi

  # 3. 已接入的外部 SillyTavern（逐个同步最新产物）
  local ext_roots=()
  local ext_seen=""
  if [ -f "$EXTERNAL_REGISTRY_FILE" ]; then
    local line=""
    while IFS= read -r line || [ -n "$line" ]; do
      line="$(strip_path_quotes "$line")"
      if [ -n "$line" ]; then
        case "$ext_seen" in
          *"|$line|"*) ;;
          *) ext_seen="${ext_seen}|$line|"; ext_roots+=("$line") ;;
        esac
      fi
    done < "$EXTERNAL_REGISTRY_FILE"
  fi
  if [ -n "$ST_ROOT" ]; then
    local explicit_st=""
    explicit_st="$(strip_path_quotes "$ST_ROOT")"
    if [ -n "$explicit_st" ]; then
      case "$ext_seen" in
        *"|$explicit_st|"*) ;;
        *) ext_seen="${ext_seen}|$explicit_st|"; ext_roots+=("$explicit_st") ;;
      esac
    fi
  fi

  local st_dir=""
  for st_dir in "${ext_roots[@]}"; do
    if [ ! -d "$st_dir" ]; then
      warn "跳过已不存在的外部酒馆路径：$st_dir"
      continue
    fi
    step "同步已接入的外部酒馆：$st_dir"
    if ! ( cd "$INSTALL_DIR" && node scripts/export-st-bundle.mjs --st-root "$st_dir" --quiet ); then
      die "导出插件到外部酒馆失败：$st_dir"
    fi
    ok "已完成外部酒馆插件更新：$st_dir（请重启该酒馆使其生效）。"
    updated_any=1
  done

  # 4. 已接入的本机 TauriTavern（同步最新前端扩展与启动脚本，保留自定义端口与路径）
  local tt_ext_saved="" tt_node_data_saved="" tt_exe_saved=""
  tt_ext_saved="$(read_tt_launcher_field ttExtDir 2>/dev/null || true)"
  tt_node_data_saved="$(read_tt_launcher_field nodeDataDir 2>/dev/null || true)"
  tt_exe_saved="$(read_tt_launcher_field ttExe 2>/dev/null || true)"
  if [ -n "$tt_ext_saved" ]; then
    step "正在同步 TauriTavern 前端扩展：$tt_ext_saved"
    if [ "$CLIENT_MODE" = remote-only ]; then
      install_tt_extension_assets "$tt_ext_saved"
    elif [ -z "$(read_tt_launcher_field nodePort)" ] || [ -z "$tt_exe_saved" ]; then
      # 首次从纯前端恢复完整模式时需要初始化本机节点。
      TT_EXE="${TT_EXE:-$tt_exe_saved}"
      TT_DATA_DIR="$tt_ext_saved"
      resolve_tauritavern_exe
      resolve_tt_node_port
      resolve_tt_network_access "$TT_NODE_PORT"
      mode_tauritavern
    else
      install_tt_extension_assets "$tt_ext_saved"
      write_tt_companion_launchers "$tt_node_data_saved" "$tt_exe_saved"
      if command -v pgrep >/dev/null 2>&1 && (pgrep -f "$INSTALL_DIR/dist/remote-node/index.mjs" >/dev/null 2>&1 || pgrep -f "scripts/launch-tt.mjs" >/dev/null 2>&1); then
        warn "请关闭 TT 后重新运行 $INSTALL_DIR/start-tauritavern.sh 以加载新版节点与扩展。"
      fi
    fi
    ok "已完成 TauriTavern 更新（请重启 TT 生效）。"
    updated_any=1
  fi

  if has_node_systemd_service && systemctl --user is-active --quiet agy-tavern-node.service 2>/dev/null; then
    restart_node_systemd_service
    updated_any=1
  fi

  local after_ver="" after_sha="" after_label=""
  after_ver="$(read_json_version_from_file "$INSTALL_DIR/package.json")"
  if [ -z "$after_ver" ]; then
    after_ver="$(read_json_version_from_file "$INSTALL_DIR/plugin.json")"
  fi
  after_sha="$(git_short_commit "$INSTALL_DIR" "HEAD")"
  after_label="$(format_version_label "$after_ver" "$after_sha")"

  if [ "$updated_any" -eq 0 ]; then
    warn "插件仓库已完成拉取与编译，但未检测到已部署目标；如需部署请重新运行脚本选择 1 或 2。"
  else
    save_install_profile
  fi
  printf '\n'
  ok "================ 插件更新成功 ================"
  if [ "$local_label" != "$after_label" ]; then
    ok "更新成功！版本：${local_label} -> ${after_label}（当前运行版本：${after_label}）"
  else
    ok "同步完成！当前版本：${after_label}"
  fi
  wait_for_exit_confirm
}

has_node_systemd_service() {
  command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ] && [ -f "$HOME/.config/systemd/user/agy-tavern-node.service" ]
}

remove_node_systemd_unit() {
  local node_unit="$HOME/.config/systemd/user/agy-tavern-node.service"
  if [ -f "$node_unit" ]; then
    if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
      systemctl --user disable --now agy-tavern-node.service >/dev/null 2>&1 || true
      rm -f "$node_unit"
      systemctl --user daemon-reload >/dev/null 2>&1 || true
    else
      rm -f "$node_unit"
    fi
    ok "已移除：$node_unit"
    return 0
  fi
  return 1
}

warn_node_public_host() {
  local node_port="${1:-18767}"
  if [ "$HOST" = "0.0.0.0" ]; then
    warn "安全提醒：--host 0.0.0.0 会将 agy-tavern-node 暴露到所有网络接口。"
    warn "强烈建议保持默认 127.0.0.1，并通过 Tailscale / WireGuard 私网、SSH 隧道（ssh -L ${node_port}:127.0.0.1:${node_port} user@vps）或 HTTPS 反向代理访问，切勿明文裸奔公网。"
  fi
}

canonicalize_path() {
  local raw="${1:-}"
  if [ -z "$raw" ]; then
    return 1
  fi
  if command -v realpath >/dev/null 2>&1; then
    local rp=""
    if rp="$(realpath -m -- "$raw" 2>/dev/null)" && [ -n "$rp" ]; then
      printf '%s' "$rp"
      return 0
    fi
  fi
  if command -v readlink >/dev/null 2>&1; then
    local rl=""
    if rl="$(readlink -f -- "$raw" 2>/dev/null)" && [ -n "$rl" ]; then
      printf '%s' "$rl"
      return 0
    fi
  fi
  local target="$raw"
  local suffix=""
  while [ ! -d "$target" ]; do
    local base="" parent=""
    base="$(basename "$target")"
    parent="$(dirname "$target")"
    if [ "$parent" = "$target" ]; then
      break
    fi
    if [ -n "$suffix" ]; then
      suffix="${base}/${suffix}"
    else
      suffix="$base"
    fi
    target="$parent"
  done
  local resolved=""
  if [ -d "$target" ]; then
    resolved="$(cd "$target" 2>/dev/null && pwd -P)" || resolved="$target"
  else
    resolved="$target"
  fi
  if [ -n "$suffix" ]; then
    if [ "$resolved" = "/" ]; then
      printf '/%s' "$suffix"
    else
      printf '%s/%s' "$resolved" "$suffix"
    fi
  else
    printf '%s' "$resolved"
  fi
}

is_same_or_subpath() {
  local parent="${1:-}"
  local child="${2:-}"
  [ -n "$parent" ] && [ -n "$child" ] || return 1
  local cp="" cc=""
  cp="$(canonicalize_path "$parent")" || return 1
  cc="$(canonicalize_path "$child")" || return 1
  cp="${cp%/}"
  cc="${cc%/}"
  [ -n "$cp" ] || cp="/"
  [ -n "$cc" ] || cc="/"
  if [ "$cp" = "/" ]; then
    return 0
  fi
  if [ "$cc" = "$cp" ]; then
    return 0
  fi
  case "$cc" in
    "$cp"/*) return 0 ;;
    *) return 1 ;;
  esac
}

read_node_unit_data_dir() {
  local unit_file="$HOME/.config/systemd/user/agy-tavern-node.service"
  [ -f "$unit_file" ] || return 1
  # 新版 unit 的环境变量独占一行，可无损还原带引号和反斜杠的路径。
  local quoted_dir
  quoted_dir="$(sed -n 's/^Environment="AGY_REMOTE_NODE_DATA_DIR=\(.*\)"$/\1/p' "$unit_file" | head -n 1 || true)"
  if [ -n "$quoted_dir" ]; then
    quoted_dir="${quoted_dir//\\\"/\"}"
    quoted_dir="${quoted_dir//\\\\/\\}"
    printf '%s' "${quoted_dir//%%/%}"
    return 0
  fi
  local exec_line=""
  exec_line="$(sed -n 's/^ExecStart=//p' "$unit_file" | head -n 1 || true)"
  if [ -n "$exec_line" ]; then
    local val=""
    val="$(printf '%s' "$exec_line" | sed -n 's/.*--data-dir[= ]\("[^"]*"\|[^ ]*\).*/\1/p' | head -n 1 || true)"
    val="${val#\"}"
    val="${val%\"}"
    if [ -n "$val" ]; then
      printf '%s' "$val"
      return 0
    fi
  fi
  local env_val=""
  env_val="$(sed -n 's/^Environment="\{0,1\}AGY_REMOTE_NODE_DATA_DIR=//p' "$unit_file" | head -n 1 || true)"
  env_val="${env_val#\"}"
  env_val="${env_val%\"}"
  if [ -n "$env_val" ]; then
    printf '%s' "$env_val"
    return 0
  fi
  return 1
}

resolve_node_config_path() {
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"
  local cfg_stem="node-config"
  local fallback="${node_data_dir}/${cfg_stem}.json"
  local detected=""
  if [ -f "$INSTALL_DIR/dist/remote-node/index.mjs" ]; then
    detected="$(node "$INSTALL_DIR/dist/remote-node/index.mjs" --print-config-path --data-dir "$node_data_dir" 2>&1 | sed -n 's/.*configPath=//p' | head -n 1 || true)"
  fi
  if [ -n "$detected" ]; then
    printf '%s' "$detected"
  else
    printf '%s' "$fallback"
  fi
}

detect_vpn_ip() {
  local vpn_ip=""
  if command -v tailscale >/dev/null 2>&1; then
    vpn_ip="$(tailscale ip -4 2>/dev/null | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | head -n 1 || true)"
    if [ -n "$vpn_ip" ]; then
      printf '%s' "$vpn_ip"
      return 0
    fi
  fi
  if command -v ip >/dev/null 2>&1; then
    vpn_ip="$(ip -4 -o addr show 2>/dev/null | awk '
      $2 ~ /^tailscale/ {
        split($4, a, "/");
        split(a[1], o, ".");
        if (o[1]==100 && o[2]>=64 && o[2]<=127) { print a[1]; exit }
      }
    ' || true)"
    if [ -n "$vpn_ip" ]; then
      printf '%s' "$vpn_ip"
      return 0
    fi
    vpn_ip="$(ip -4 -o addr show 2>/dev/null | awk '
      $2 ~ /^(tailscale|wg|zt|easytier|nebula)[a-zA-Z0-9._-]*$/ {
        split($4, a, "/");
        if (a[1] !~ /^127\./) { print a[1]; exit }
      }
    ' || true)"
    if [ -n "$vpn_ip" ]; then
      printf '%s' "$vpn_ip"
      return 0
    fi
  fi
  return 0
}

detect_public_ip() {
  if [ -n "$NODE_PUBLIC_IP" ]; then
    printf '%s' "$NODE_PUBLIC_IP"
    return 0
  fi
  local pub=""
  if command -v curl >/dev/null 2>&1; then
    pub="$(curl -fsS --max-time 3 https://api.ipify.org 2>/dev/null | tr -d '[:space:]' || true)"
    if ! printf '%s' "$pub" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$'; then
      pub="$(curl -fsS --max-time 3 https://ifconfig.me/ip 2>/dev/null | tr -d '[:space:]' || true)"
    fi
  fi
  if printf '%s' "$pub" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$'; then
    printf '%s' "$pub"
  fi
}

resolve_node_data_dir() {
  local raw=""
  if [ -n "${AGY_REMOTE_NODE_DATA_DIR:-}" ]; then
    raw="$AGY_REMOTE_NODE_DATA_DIR"
  elif raw="$(read_node_unit_data_dir 2>/dev/null)" && [ -n "$raw" ]; then
    :
  elif raw="$(read_tt_launcher_field nodeDataDir 2>/dev/null)" && [ -n "$raw" ]; then
    :
  else
    raw="$HOME/.agy-tavern-node"
  fi
  canonicalize_path "$raw" 2>/dev/null || printf '%s' "$raw"
}

ensure_node_tls_cert() {
  local san_ip="$1"
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"
  local tls_dir="${node_data_dir}/tls"
  local cert_path="${tls_dir}/cert.pem"
  local key_path="${tls_dir}/key.pem"

  mkdir -p "$tls_dir"
  chmod 700 "$tls_dir" 2>/dev/null || true

  if command -v openssl >/dev/null 2>&1; then
    step "生成 ECDSA P-256 自签 HTTPS 证书（SAN=IP:${san_ip}）"
    openssl ecparam -name prime256v1 -genkey -noout -out "$key_path" 2>/dev/null
    openssl req -new -x509 -sha256 -key "$key_path" -out "$cert_path" -days 3650 \
      -subj "/CN=agy-tavern-node" \
      -addext "subjectAltName=IP:${san_ip}" \
      -addext "basicConstraints=critical,CA:TRUE" \
      -addext "keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign" 2>/dev/null
    chmod 600 "$key_path"
    chmod 644 "$cert_path" 2>/dev/null || true
    NODE_TLS_CERT="$cert_path"
    NODE_TLS_KEY="$key_path"
    ok "已生成内置 HTTPS 证书：$cert_path"
    return 0
  fi

  die "生成公网自签 HTTPS 证书需要 openssl，请先安装 openssl（如 apt install -y openssl）后重试。"
}

choose_node_port() {
  local input=""
  while true; do
    printf '请输入远端节点监听端口（1024-65535，回车默认：18767）: '
    read -r input || die "未读取到端口，已取消部署。"
    input="${input:-18767}"
    if [[ ! "$input" =~ ^[0-9]{1,5}$ ]] || (( 10#$input < 1 || 10#$input > 65535 )); then
      warn "请输入 1..65535 的整数。"
      continue
    fi
    input=$((10#$input))
    if is_port_in_use "$input"; then
      if is_port_owned_solely_by_own_node "$input"; then
        info "检测到本机已有远端节点正在使用端口 $input，继续将自动重启接管该端口"
        PORT="$input"
        return 0
      fi
      local owner=""
      owner="$(get_port_owner_name "$input" || true)"
      if [ -n "$owner" ]; then
        warn "TCP $input 已被占用（占用进程：$owner），请重新输入。"
      else
        warn "TCP $input 已被占用，请重新输入。"
      fi
      continue
    fi
    PORT="$input"
    return 0
  done
}

node_is_cloud_host() {
  if grep -Eiq 'Google Compute Engine|Amazon EC2|Alibaba Cloud|Tencent Cloud|Oracle ?Cloud|DigitalOcean|Vultr|Hetzner|Linode' \
      /sys/class/dmi/id/{sys_vendor,product_name,board_vendor} 2>/dev/null; then
    return 0
  fi
  local addresses="" pub=""
  addresses="$(hostname -I 2>/dev/null || true)"
  [ -n "$addresses" ] || addresses="$1"
  # 仅有 10.x 私网地址时再探测公网出口，避免误判家庭多网卡主机。
  awk '{for(i=1;i<=NF;i++) if ($i ~ /^[0-9]+\./ && $i !~ /^127\./) {
    if ($i !~ /^10\./) exit 1
    found=1
  }} END {if (!found) exit 1}' <<< "$addresses" || return 1
  pub="$(detect_public_ip)"
  awk -F. 'NF != 4 {exit 1}
    {for(i=1;i<=4;i++) if ($i !~ /^[0-9]+$/ || $i>255) exit 1}
    $1==0 || $1==10 || $1==127 || $1>=224 || ($1==169 && $2==254) ||
    ($1==192 && $2==168) || ($1==172 && $2>=16 && $2<=31) ||
    ($1==100 && $2>=64 && $2<=127) {exit 1}' <<< "$pub" || return 1
  NODE_PUBLIC_IP="$pub"
}

confirm_node_autostart() {
  [ "$NON_INTERACTIVE" -eq 1 ] && return 0
  [ -t 0 ] || return 1
  local answer=""
  printf '是否设置远端节点开机自启？（回车默认：是，输入 n 仅本次启动不设开机自启）: '
  read -r answer || return 1
  case "$answer" in
    ""|y|Y|yes|YES) return 0 ;;
    *) return 1 ;;
  esac
}

read_node_lan_ip() {
  local detected="${1:-}"
  local prompt=""
  if [ -n "$detected" ]; then
    prompt="本机局域网 IP：${detected}（直接回车确认；若 WSL2 / 多网卡 / PVE 检测不准，可改填本机其他局域网 IPv4）: "
  else
    prompt="请输入本机局域网 IPv4 地址: "
  fi
  while true; do
    printf '%s' "$prompt" >&2
    local val=""
    read -r val || val=""
    val="$(printf '%s' "$val" | tr -d '[:space:]')"
    if [ -z "$val" ] && [ -n "$detected" ]; then
      printf '%s' "$detected"
      return 0
    fi
    if awk -F. 'NF != 4 {exit 1} {for(i=1;i<=4;i++) if ($i !~ /^[0-9]+$/ || $i>255) exit 1}' <<< "$val"; then
      printf '%s' "$val"
      return 0
    fi
    warn "请输入有效的 IPv4 地址（例如 192.168.1.100）。"
  done
}

detect_lan_cidr_for_ip() {
  local target="${1:-}"
  [ -n "$target" ] || return 1
  # 仅信任与所选地址精确匹配、且整个网段都属于 RFC1918 的网卡前缀。
  ip -o -4 addr show 2>/dev/null | awk -v target="$target" '
    $3 == "inet" && split($4, addr, "/") == 2 && addr[1] == target {
      if (split(target, oct, "[.]") != 4 || addr[2] !~ /^[0-9]+$/) exit 1
      prefix = addr[2] + 0
      minPrefix = 33
      if (oct[1] == 10) minPrefix = 8
      if (oct[1] == 172 && oct[2] >= 16 && oct[2] <= 31) minPrefix = 12
      if (oct[1] == 192 && oct[2] == 168) minPrefix = 16
      if (prefix < minPrefix || prefix > 32) exit 1
      for (i = 1; i <= 4; i++) {
        if (oct[i] !~ /^[0-9]+$/ || oct[i] > 255) exit 1
        bits = i * 8 - prefix
        block = 2 ^ (bits < 0 ? 0 : bits > 8 ? 8 : bits)
        oct[i] = int(oct[i] / block) * block
      }
      network = oct[1] "." oct[2] "." oct[3] "." oct[4] "/" prefix
      matches++
    }
    END { if (matches != 1) exit 1; print network }
  '
}

lan_rich_rule() {
  printf "rule family='ipv4' source address='%s' port port='%s' protocol='tcp' accept" "$1" "$2"
}

resolve_node_network_topology() {
  local node_port="${1:-18767}"
  local vpn_ip="" lan_ip=""
  vpn_ip="$(detect_vpn_ip)"
  lan_ip="$(detect_lan_ip)"

  local chosen_mode="$NODE_NET_MODE"
  if [ "$chosen_mode" = "auto" ]; then
    local recommended="lan"
    if [ -n "$vpn_ip" ]; then
      recommended="vpn"
    fi
    if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
      if [ "$HOST_EXPLICIT" -eq 1 ]; then
        if [ "$HOST" = "127.0.0.1" ]; then
          chosen_mode="proxy"
        elif [ -n "$vpn_ip" ] && [ "$HOST" = "$vpn_ip" ]; then
          chosen_mode="vpn"
        else
          chosen_mode="lan"
        fi
      elif [ -n "$vpn_ip" ]; then
        chosen_mode="vpn"
      else
        chosen_mode="proxy"
      fi
    else
      if [ -z "$vpn_ip" ] && node_is_cloud_host "$lan_ip"; then recommended="public"; fi
      printf '\n== 智能网络检测（Remote ACP Node 组网方式） ==\n'
      if [ -n "$vpn_ip" ]; then info "检测到 Mesh VPN / Tailscale IP：$vpn_ip"; fi
      if [ -n "$lan_ip" ]; then info "检测到局域网 IP：$lan_ip"; fi
      printf '  1) Mesh VPN / Tailscale 私网直连%s\n' "$([ "$recommended" = "vpn" ] && printf '（推荐，零公网暴露）' || printf '')"
      printf '  2) 局域网直连（家用 NAS / 局域网电脑 / PVE 虚拟机选此项）%s\n' "$([ "$recommended" = "lan" ] && printf '（推荐）' || printf '')"
      printf '  3) 公网 VPS 自签 HTTPS 直连（公网云服务器 / GCP / 阿里云 / 搬瓦工等选此项，零域名自动生成证书）%s\n' "$([ "$recommended" = "public" ] && printf '（推荐）' || printf '')"
      printf '  4) 已有反向代理 / SSH 隧道（仅监听 127.0.0.1）\n'
      local def_idx="2"
      if [ "$recommended" = "vpn" ]; then def_idx="1"; fi
      if [ "$recommended" = "public" ]; then def_idx="3"; fi
      printf '请选择组网方式 [1/2/3/4，默认 %s]: ' "$def_idx"
      local net_pick=""
      read -r net_pick || net_pick=""
      if [ -z "$net_pick" ]; then net_pick="$def_idx"; fi
      case "$net_pick" in
        1) chosen_mode="vpn" ;;
        2) chosen_mode="lan" ;;
        3) chosen_mode="public" ;;
        4) chosen_mode="proxy" ;;
        *) die "非法组网选择：$net_pick" ;;
      esac
    fi
  fi

  NODE_NET_MODE="$chosen_mode"
  NODE_USE_TLS=0
  NODE_TLS_CERT=""
  NODE_TLS_KEY=""

  case "$NODE_NET_MODE" in
    vpn)
      if [ -z "$vpn_ip" ]; then
        if [ "$HOST_EXPLICIT" -eq 1 ] && [ "$HOST" != "127.0.0.1" ]; then
          vpn_ip="$HOST"
        else
          die "未检测到 Tailscale / WireGuard / ZeroTier / tun 虚拟网卡 IP，请改用 --node-net-mode lan/public/proxy 或手动指定 --host。"
        fi
      fi
      if [ "$HOST_EXPLICIT" -eq 0 ]; then
        HOST="$vpn_ip"
      fi
      NODE_PAIR_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-http://${HOST}:${node_port}}"
      info "已选择 VPN 私网模式：监听 ${HOST}:${node_port}（零公网暴露）"
      ;;
    lan)
      if [ "$HOST_EXPLICIT" -eq 0 ]; then
        HOST="0.0.0.0"
      fi
      local target_lan="${lan_ip:-127.0.0.1}"
      if [ -z "$NODE_PUBLIC_ENDPOINT" ] && [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
        target_lan="$(read_node_lan_ip "$lan_ip")"
      fi
      NODE_LAN_IP_SELECTED="$target_lan"
      NODE_PAIR_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-http://${target_lan}:${node_port}}"
      info "已选择局域网直连模式：监听 ${HOST}:${node_port}（配对地址：${NODE_PAIR_ENDPOINT}）"
      ;;
    public)
      if [ "$HOST_EXPLICIT" -eq 0 ]; then
        HOST="0.0.0.0"
      fi
      local pub_ip="${NODE_PUBLIC_IP:-}"
      if [ -z "$pub_ip" ]; then
        pub_ip="$(detect_public_ip || true)"
      fi
      if [ -z "$pub_ip" ] && [ -t 0 ] && [ "$NON_INTERACTIVE" -eq 0 ]; then
        printf '请输入当前 VPS 的公网 IP（用于写入自签 HTTPS 证书 SAN）: '
        read -r pub_ip || pub_ip=""
      fi
      if [ -z "$pub_ip" ]; then
        pub_ip="${lan_ip:-127.0.0.1}"
        warn "未能自动探测公网 IP，暂使用 ${pub_ip} 作为证书 SAN（可通过 --node-public-ip 指定）。"
      fi
      NODE_PUBLIC_IP="$pub_ip"
      ensure_node_tls_cert "$pub_ip"
      NODE_USE_TLS=1
      NODE_PAIR_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-https://${pub_ip}:${node_port}}"
      info "已选择公网自签 HTTPS 模式：监听 ${HOST}:${node_port}（TLS SAN=IP:${pub_ip}）"
      ;;
    proxy)
      if [ "$HOST_EXPLICIT" -eq 0 ]; then
        HOST="127.0.0.1"
      fi
      NODE_PAIR_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-http://127.0.0.1:${node_port}}"
      info "已选择反向代理 / SSH 隧道模式：仅监听 ${HOST}:${node_port}"
      ;;
  esac
}

guide_node_agy_login() {
  if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
    return 0
  fi
  printf '\n在 SSH 终端登录时，请用鼠标拖动选中 / 右键 / Ctrl+Shift+C 复制授权链接，切勿按 Ctrl+C，否则会中断登录。\n'
  printf '是否现在在本机终端执行 agy acp --login 登录 Google 账号？（回车默认：否，配对后在酒馆控制台点「网页登录」更方便；如有安全顾虑想在终端登录请输入 y）: '
  local ans=""
  read -r ans || ans=n
  case "$ans" in
    y|Y|yes|YES)
      agy acp --login || warn "agy acp --login 未完成，您可稍后在本机终端重新执行 agy acp --login。"
      ;;
    *)
      info "已跳过终端登录；配对后可在酒馆控制台直接点击「网页登录」，或稍后在本机终端执行：agy acp --login"
      ;;
  esac
}

save_node_pair_meta() {
  local node_port="${1:-18767}"
  if [ ! -f "$INSTALL_DIR/dist/remote-node/index.mjs" ]; then
    return 0
  fi
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"
  local cmd=(node "$INSTALL_DIR/dist/remote-node/index.mjs" --save-pair-meta --data-dir "$node_data_dir" --host "$HOST" --port "$node_port")
  if [ -n "$NODE_PAIR_ENDPOINT" ]; then
    cmd+=(--public-endpoint "$NODE_PAIR_ENDPOINT")
  elif [ -n "$NODE_PUBLIC_ENDPOINT" ]; then
    cmd+=(--public-endpoint "$NODE_PUBLIC_ENDPOINT")
  fi
  if [ -n "$NODE_NAME" ]; then
    cmd+=(--node-name "$NODE_NAME")
  fi
  if [ "$NODE_USE_TLS" -eq 1 ] && [ -n "$NODE_TLS_CERT" ] && [ -f "$NODE_TLS_CERT" ]; then
    cmd+=(--tls-cert "$NODE_TLS_CERT")
  fi
  if ! "${cmd[@]}" >/dev/null 2>&1; then
    die "保存节点配对元数据失败，请检查节点构建产物与数据目录权限。"
  fi
}

print_node_pairing_uri() {
  local node_port="${1:-18767}"
  local target_client="${2:-sillytavern}"
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"
  local cmd=(node "$INSTALL_DIR/dist/remote-node/index.mjs" --print-pairing --data-dir "$node_data_dir" --host "$HOST" --port "$node_port")
  if [ -n "$NODE_PAIR_ENDPOINT" ]; then
    cmd+=(--public-endpoint "$NODE_PAIR_ENDPOINT")
  elif [ -n "$NODE_PUBLIC_ENDPOINT" ]; then
    cmd+=(--public-endpoint "$NODE_PUBLIC_ENDPOINT")
  fi
  if [ -n "$NODE_NAME" ]; then
    cmd+=(--node-name "$NODE_NAME")
  fi
  if [ "$NODE_USE_TLS" -eq 1 ] && [ -n "$NODE_TLS_CERT" ] && [ -f "$NODE_TLS_CERT" ]; then
    cmd+=(--tls-cert "$NODE_TLS_CERT")
  fi

  local pairing_uri=""
  if pairing_uri="$("${cmd[@]}" 2>/dev/null)"; then
    if is_color_tty; then
      printf '\n\033[1;30;46m  重要信息：一键配对串与常用管理命令  \033[0m\n'
    else
      printf '\n=== 重要信息：一键配对串与常用管理命令 ===\n'
    fi
    ok "一键配对串（仅在当前终端显示，不会写入任何日志文件）："
    printf '\n%s\n\n' "$pairing_uri"
    if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 1 ] && try_copy_to_clipboard "$pairing_uri"; then
      ok "已自动将配对串复制到系统剪贴板。"
    fi
    if [ "$target_client" = "tauritavern" ]; then
      info "请复制上方整行 agy-node://v1/...，粘贴到 TauriTavern「AGY 控制台 -> 粘贴一键配对串 -> 保存并启用」。"
    elif [ "$NODE_NET_MODE" = "proxy" ]; then
      info "反代 / SSH 隧道提示：在 SillyTavern「添加节点」粘贴此配对串后，将访问地址改为您的 https://<域名> 或本地转发端口即可。"
    else
      info "请复制上方整行 agy-node://v1/...，粘贴到 SillyTavern「高级设置 -> 添加节点 -> 粘贴一键配对串」。"
    fi
  else
    warn "未能生成配对串（请确认节点已构建后执行：bash \"$INSTALL_DIR/scripts/setup-linux.sh\" --mode node --pair）。"
  fi
}

mode_node_pair() {
  local resolved_repo="$INSTALL_DIR"
  if [ ! -f "$resolved_repo/dist/remote-node/index.mjs" ]; then
    local alt_repo=""
    if alt_repo="$(resolve_update_repo_dir 2>/dev/null)" && [ -f "$alt_repo/dist/remote-node/index.mjs" ]; then
      resolved_repo="$alt_repo"
    fi
  fi
  [ -f "$resolved_repo/dist/remote-node/index.mjs" ] || die "未找到已编译的远端节点入口：$resolved_repo/dist/remote-node/index.mjs，请先运行 --mode node 完成部署。"
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"
  local cmd=(node "$resolved_repo/dist/remote-node/index.mjs" --print-pairing --data-dir "$node_data_dir")
  if [ "$HOST_EXPLICIT" -eq 1 ]; then
    cmd+=(--host "$HOST")
  fi
  if [ -n "$PORT" ]; then
    cmd+=(--port "$PORT")
  fi
  if [ -n "$NODE_PUBLIC_ENDPOINT" ]; then
    cmd+=(--public-endpoint "$NODE_PUBLIC_ENDPOINT")
  fi
  if [ -n "$NODE_NAME" ]; then
    cmd+=(--node-name "$NODE_NAME")
  fi
  [ -t 1 ] || die "请在交互终端查看配对串，禁止重定向到日志。"
  local uri=""
  uri="$("${cmd[@]}")" || die "无法生成配对串"
  printf '\n%s\n\n' "$uri"
  if try_copy_to_clipboard "$uri"; then
    ok "已自动将配对串复制到系统剪贴板。"
  fi
}

write_node_systemd_unit() {
  local node_port="${1:-18767}"
  local unit_file="$HOME/.config/systemd/user/agy-tavern-node.service"
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"
  local exec_cmd
  exec_cmd="$(systemd_quote "$(resolve_node_bin)") $(systemd_quote "$INSTALL_DIR/dist/remote-node/index.mjs") --host $HOST --port $node_port --data-dir $(systemd_quote "$node_data_dir")"
  if [ "$NODE_USE_TLS" -eq 1 ] && [ -n "$NODE_TLS_CERT" ] && [ -n "$NODE_TLS_KEY" ]; then
    exec_cmd="$exec_cmd --tls-cert $(systemd_quote "$NODE_TLS_CERT") --tls-key $(systemd_quote "$NODE_TLS_KEY")"
  fi
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$unit_file" <<EOF
[Unit]
Description=Antigravity Tavern Remote ACP Node
After=network-online.target tailscaled.service
Wants=network-online.target
StartLimitIntervalSec=120
StartLimitBurst=5

[Service]
Type=simple
WorkingDirectory=${INSTALL_DIR//%/%%}
Environment=$(systemd_quote "PATH=$(node_runtime_path)")
Environment=$(systemd_quote "AGY_REMOTE_NODE_DATA_DIR=$node_data_dir")
ExecStart=$exec_cmd
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
EOF
  chmod 644 "$unit_file"
  ok "已写入远端节点 systemd 用户服务：$unit_file"
}

configure_node_firewall() {
  local port="$1" status="" answer="" manual="" rule_spec=""
  local elevate=() rule=() lan_cidr=""
  LAST_APPLIED_FIREWALL_RULE=""
  case "$NODE_NET_MODE" in
    public) warn "若使用 GCP / 阿里云 / 腾讯云 / AWS，请在云平台安全组/VPC 防火墙放行 TCP $port" ;;
    lan)
      if ! lan_cidr="$(detect_lan_cidr_for_ip "$NODE_LAN_IP_SELECTED")" || [ -z "$lan_cidr" ]; then
        warn "无法确认可信局域网 CIDR，已跳过自动放行。请按实际来源网段手动放行 TCP $port。"
        return 0
      fi
      ;;
    *) return 0 ;;
  esac
  if [ "$EUID" -ne 0 ]; then elevate=(sudo -n); fi
  if command -v ufw >/dev/null 2>&1; then
    if status="$(LC_ALL=C "${elevate[@]}" ufw status 2>/dev/null)"; then
      if [[ "$status" == "Status: active"* ]]; then
        if [ -n "$lan_cidr" ]; then
          rule=(ufw allow from "$lan_cidr" to any port "$port" proto tcp)
          rule_spec="ufw:from:${lan_cidr}:${port}"
        else
          rule=(ufw allow "$port/tcp")
          rule_spec="ufw:port:${port}"
        fi
      fi
    else
      warn "无法检查 ufw，请手动确认 TCP $port 的来源限制。"
    fi
  fi
  if [ "${#rule[@]}" -eq 0 ] && command -v firewall-cmd >/dev/null 2>&1; then
    if firewall-cmd --state 2>/dev/null | grep -qx running || systemctl is-active --quiet firewalld 2>/dev/null; then
      if [ -n "$lan_cidr" ]; then
        rule=(firewall-cmd "--add-rich-rule=$(lan_rich_rule "$lan_cidr" "$port")")
        rule_spec="firewalld:from:${lan_cidr}:${port}"
      else
        rule=(firewall-cmd "--add-port=$port/tcp")
        rule_spec="firewalld:port:${port}"
      fi
    fi
  fi
  [ "${#rule[@]}" -gt 0 ] || return 0
  printf -v manual ' %q' "${rule[@]}"
  manual="sudo$manual"
  if [ "${rule[0]}" = firewall-cmd ]; then manual+=" && $manual --permanent"; fi
  if [ "$NON_INTERACTIVE" -eq 1 ] || [ ! -t 0 ]; then
    warn "如需放行，请手动执行：$manual"
    return 0
  fi
  printf '是否通过 %s 自动放行 TCP %s？（回车默认：是，输入 n 跳过）: ' "${rule[0]}" "$port"
  read -r answer || return 0
  case "$answer" in
    ""|y|Y|yes|YES) ;;
    *) return 0 ;;
  esac
  if "${elevate[@]}" "${rule[@]}" &&
      { [ "${rule[0]}" != firewall-cmd ] || "${elevate[@]}" "${rule[@]}" --permanent; }; then
    LAST_APPLIED_FIREWALL_RULE="$rule_spec"
    ok "已放行 TCP $port"
  else
    warn "自动放行失败，请手动执行：$manual"
  fi
}

cleanup_recorded_node_firewall_rule() {
  local spec="${1:-}"
  [ -n "$spec" ] || return 0
  local elevate=()
  if [ "$EUID" -ne 0 ]; then elevate=(sudo -n); fi
  case "$spec" in
    ufw:from:*:*)
      local rest="${spec#ufw:from:}"
      local cidr="${rest%:*}"
      local port="${rest##*:}"
      if command -v ufw >/dev/null 2>&1 && [[ "$port" =~ ^[0-9]+$ ]]; then
        "${elevate[@]}" ufw delete allow from "$cidr" to any port "$port" proto tcp >/dev/null 2>&1 || true
      fi
      ;;
    ufw:port:*)
      local port="${spec#ufw:port:}"
      if command -v ufw >/dev/null 2>&1 && [[ "$port" =~ ^[0-9]+$ ]]; then
        "${elevate[@]}" ufw delete allow "$port/tcp" >/dev/null 2>&1 || true
      fi
      ;;
    firewalld:from:*:*)
      local rest="${spec#firewalld:from:}"
      local cidr="${rest%:*}" port="${rest##*:}"
      if command -v firewall-cmd >/dev/null 2>&1 && [[ "$cidr" =~ ^[0-9.]+/[0-9]+$ && "$port" =~ ^[0-9]+$ ]]; then
        local remove="--remove-rich-rule=$(lan_rich_rule "$cidr" "$port")"
        "${elevate[@]}" firewall-cmd "$remove" >/dev/null 2>&1 || true
        "${elevate[@]}" firewall-cmd "$remove" --permanent >/dev/null 2>&1 || true
      fi
      ;;
    firewalld:port:*)
      local port="${spec#firewalld:port:}"
      if command -v firewall-cmd >/dev/null 2>&1 && [[ "$port" =~ ^[0-9]+$ ]]; then
        "${elevate[@]}" firewall-cmd "--remove-port=$port/tcp" >/dev/null 2>&1 || true
        "${elevate[@]}" firewall-cmd "--remove-port=$port/tcp" --permanent >/dev/null 2>&1 || true
      fi
      ;;
  esac
}

enable_node_linger() {
  local target_user="${1:-${USER:-$(id -un)}}"
  if [ -f "/var/lib/systemd/linger/$target_user" ]; then
    return 0
  fi
  if command -v loginctl >/dev/null 2>&1; then
    if loginctl show-user "$target_user" -p Linger 2>/dev/null | grep -qi '=yes'; then
      return 0
    fi
    if loginctl --no-ask-password enable-linger "$target_user" >/dev/null 2>&1; then
      return 0
    fi
    if command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1; then
      if sudo -n loginctl enable-linger "$target_user" >/dev/null 2>&1; then
        return 0
      fi
    fi
  fi
  if is_color_tty; then
    printf '\033[33m[提示] 当前账号（%s）缺少 root/sudo 权限，未能自动开启“重启后免登录后台自启”（loginctl enable-linger）。\033[0m\n' "$target_user" >&2
    printf '\033[33m       如需机器重启后不登录 SSH 也自动拉起节点，请手动执行：sudo loginctl enable-linger %s\033[0m\n' "$target_user" >&2
  else
    warn "当前账号（${target_user}）缺少 root/sudo 权限，未能自动开启“重启后免登录后台自启”（loginctl enable-linger）。"
    printf '       如需机器重启后不登录 SSH 也自动拉起节点，请手动执行：sudo loginctl enable-linger %s\n' "$target_user" >&2
  fi
  return 0
}

stop_existing_manual_node() {
  local data_dir=""
  data_dir="$(resolve_node_data_dir)"
  if [ -f "$data_dir/node.pid" ]; then
    local old_pid=""
    old_pid="$(tr -dc '0-9' < "$data_dir/node.pid" 2>/dev/null || true)"
    if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then
      kill "$old_pid" 2>/dev/null || true
      sleep 1
    fi
    rm -f "$data_dir/node.pid" 2>/dev/null || true
  fi
  if command -v pgrep >/dev/null 2>&1; then
    local npid=""
    for npid in $(pgrep -f "dist/remote-node/index.mjs" 2>/dev/null || true); do
      kill "$npid" 2>/dev/null || true
    done
  fi
}

start_node_service() {
  local node_port="$1" data_dir=""
  if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ] && systemctl --user daemon-reload; then
    if systemctl --user is-active --quiet agy-tavern-node.service 2>/dev/null; then
      systemctl --user stop agy-tavern-node.service >/dev/null 2>&1 || true
    fi
    stop_existing_manual_node
    if confirm_node_autostart; then
      systemctl --user enable --now agy-tavern-node.service
      USER="${USER:-$(id -un)}"
      enable_node_linger "$USER"
    else
      systemctl --user disable agy-tavern-node.service >/dev/null 2>&1 || true
      systemctl --user start agy-tavern-node.service
      info "仅本次启动，未设置开机自启。"
    fi
    cat <<EOF
  停止服务：systemctl --user stop agy-tavern-node.service
  重启服务：systemctl --user restart agy-tavern-node.service
  查看日志：journalctl --user -u agy-tavern-node.service -f
  取消开机自启：systemctl --user disable agy-tavern-node.service
EOF
    return 0
  fi

  warn "systemd 用户服务不可用，改用 nohup 仅本次启动，不设置开机自启。"
  stop_existing_manual_node
  data_dir="$(resolve_node_data_dir)"
  mkdir -p "$data_dir"
  local cmd=(node "$INSTALL_DIR/dist/remote-node/index.mjs" --host "$HOST" --port "$node_port" --data-dir "$data_dir")
  if [ "$NODE_USE_TLS" -eq 1 ]; then cmd+=(--tls-cert "$NODE_TLS_CERT" --tls-key "$NODE_TLS_KEY"); fi
  nohup "${cmd[@]}" >>"$data_dir/node.log" 2>&1 </dev/null &
  local pid=$!
  printf '%s\n' "$pid" > "$data_dir/node.pid"
  printf '  停止服务：kill %s（PID 文件：%s/node.pid）\n' "$pid" "$data_dir"
  printf '  重启服务：停止后执行 nohup'
  printf ' %q' "${cmd[@]}"
  printf ' >>%q 2>&1 </dev/null & echo $! >%q\n' "$data_dir/node.log" "$data_dir/node.pid"
  printf '  查看日志：tail -f %q\n' "$data_dir/node.log"
}

print_node_next_steps() {
  if is_color_tty; then
    printf '\n  \033[1;36m账号登录：\033[0m配对后在酒馆控制台点击「网页登录」，或在本机终端执行 agy acp --login\n'
    printf '  \033[1;36m节点配置文件（权限 chmod 600）：\033[0m%s\n' "$1"
    printf '  \033[1;36m重看配对串：\033[0mbash "%s/scripts/setup-linux.sh" --dir "%s" --mode node --pair\n' "$INSTALL_DIR" "$INSTALL_DIR"
    printf '  \033[1;36m卸载命令（移除安装目录，保留节点数据）：\033[0mbash "%s/scripts/setup-linux.sh" --dir "%s" --mode node --uninstall\n' "$INSTALL_DIR" "$INSTALL_DIR"
  else
    cat <<EOF

  账号登录：配对后在酒馆控制台点击「网页登录」，或在本机终端执行 agy acp --login
  节点配置文件（权限 chmod 600）：$1
  重看配对串：bash "$INSTALL_DIR/scripts/setup-linux.sh" --dir "$INSTALL_DIR" --mode node --pair
  卸载命令（移除安装目录，保留节点数据）：bash "$INSTALL_DIR/scripts/setup-linux.sh" --dir "$INSTALL_DIR" --mode node --uninstall
EOF
  fi
}

mode_node_install() {
  if [ -z "$PORT" ] && [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then choose_node_port; fi
  local node_port="${PORT:-18767}"
  setup_proxy
  printf '\n== Antigravity Tavern Remote ACP Node (一键部署) ==\n'
  info "模式：node（仅部署 agy-tavern-node，不安装也不启动 SillyTavern）"
  info "仓库：$REPO_URL"
  info "目录：$INSTALL_DIR"

  ensure_basic_tools
  ensure_node
  ensure_agy
  ensure_repo
  build_repo

  guide_node_agy_login
  resolve_node_network_topology "$node_port"
  if [ "$NODE_NET_MODE" = "lan" ]; then
    warn_node_public_host "$node_port"
  fi

  local cfg_path=""
  cfg_path="$(resolve_node_config_path)"
  save_node_pair_meta "$node_port"
  write_node_systemd_unit "$node_port"
  local data_marker="$INSTALL_DIR/.agy-node-data-path"
  [ ! -L "$data_marker" ] || die "节点数据路径记录不能是符号链接。"
  resolve_node_data_dir > "$data_marker"

  configure_node_firewall "$node_port"
  start_node_service "$node_port"

  if [ -t 0 ] && [ -t 1 ] && [ "$NON_INTERACTIVE" -eq 0 ]; then
    print_node_pairing_uri "$node_port"
  else
    info "非交互模式不输出配对串到日志；请在交互终端运行：bash scripts/setup-linux.sh --mode node --pair"
  fi

  print_node_next_steps "$cfg_path"
  ok "node 模式部署完成"
}

restart_node_systemd_service() {
  step "重启 systemd 服务：agy-tavern-node.service"
  if systemctl --user restart agy-tavern-node.service; then
    ok "已重启 agy-tavern-node.service"
  else
    die "重启 agy-tavern-node.service 失败，更新未完成，请手动检查：systemctl --user status agy-tavern-node.service"
  fi
}

mode_node_update() {
  setup_proxy
  step "更新 Remote ACP Node（agy-tavern-node）"
  local resolved_repo=""
  if ! resolved_repo="$(resolve_update_repo_dir)"; then
    die "未检测到已安装的插件仓库目录：$INSTALL_DIR。请先运行 --mode node 完成部署，或通过 --dir 指定已有仓库路径。"
  fi
  INSTALL_DIR="$resolved_repo"
  info "插件仓库：$INSTALL_DIR"

  ensure_basic_tools
  ensure_node
  ensure_agy

  if [ -d "$INSTALL_DIR/.git" ]; then
    step "拉取最新代码：$INSTALL_DIR"
    repair_known_lockfile_drift "$INSTALL_DIR"
    if ! git -C "$INSTALL_DIR" pull --ff-only; then
      die "git pull --ff-only 失败，更新已中止。请检查本地修改、分支状态或网络连接。"
    fi
  fi

  build_repo

  if has_node_systemd_service; then
    restart_node_systemd_service
  else
    if command -v pgrep >/dev/null 2>&1 && pgrep -f "scripts/launch-tt.mjs" >/dev/null 2>&1; then
      warn "检测到 TauriTavern 伴随远端节点正在运行，请关闭 TauriTavern 后重新运行 start-tauritavern.sh 以加载新版本。"
    else
      info "未检测到已启用的 systemd 服务（agy-tavern-node.service）；如使用手动进程运行，请自行重启以加载新版本。"
    fi
  fi

  local cfg_path=""
  cfg_path="$(resolve_node_config_path)"
  info "已完整保留节点配置与客户端工作区（配置文件：$cfg_path，不打印明文密钥）。"
  ok "Remote ACP Node 更新完成"
}

is_install_dir_shared_with_tt() {
  local target_dir="${1:-}"
  [ -n "$target_dir" ] || return 1
  if [ -f "$target_dir/start-tauritavern.sh" ]; then
    return 0
  fi
  local tt_repo="" canonical_target="" canonical_tt=""
  tt_repo="$(read_tt_launcher_field repoDir 2>/dev/null || true)"
  if [ -n "$tt_repo" ]; then
    canonical_target="$(canonicalize_path "$target_dir" 2>/dev/null || printf '%s' "${target_dir%/}")"
    canonical_tt="$(canonicalize_path "$tt_repo" 2>/dev/null || printf '%s' "${tt_repo%/}")"
    if [ "$canonical_target" = "$canonical_tt" ] || [ "${target_dir%/}" = "${tt_repo%/}" ]; then
      return 0
    fi
  fi
  return 1
}

is_install_dir_shared_with_tavern() {
  local target_dir="${1:-}"
  [ -n "$target_dir" ] || return 1
  if [ -f "$target_dir/start-tavern.sh" ]; then
    return 0
  fi
  if is_install_dir_shared_with_tt "$target_dir"; then
    return 0
  fi
  local canonical_target=""
  canonical_target="$(canonicalize_path "$target_dir" 2>/dev/null || printf '%s' "$target_dir")"
  local unit_name=""
  for unit_name in agy-tavern.service sillytavern-standalone.service; do
    local unit_path="$HOME/.config/systemd/user/$unit_name"
    if [ -f "$unit_path" ]; then
      if grep -Fq "$target_dir" "$unit_path" 2>/dev/null || grep -Fq "$canonical_target" "$unit_path" 2>/dev/null; then
        return 0
      fi
    fi
  done
  return 1
}

mode_node_uninstall() {
  local -a tt_protected=()
  local preserved_node_data="" tt_preserved_node_data="" installed_node_data=""
  local preserved_managed_data="$MANAGED_PLUGIN_DATA" preserved_cli_data="$CLI_PLUGIN_DATA"
  capture_preserved_data || die "无法读取或保存节点数据路径，已取消卸载。"
  step "卸载 Remote ACP Node（agy-tavern-node）"
  local removed_any=0
  local node_data_dir=""
  node_data_dir="$(resolve_node_data_dir)"

  if remove_node_systemd_unit; then
    removed_any=1
  fi

  if command -v pgrep >/dev/null 2>&1; then
    local node_pids=""
    node_pids="$(pgrep -f "$INSTALL_DIR/dist/remote-node/index.mjs" 2>/dev/null || true)"
    if [ -n "$node_pids" ]; then
      local npid=""
      for npid in $node_pids; do
        kill "$npid" 2>/dev/null || true
      done
      ok "已停止运行中的 agy-tavern-node 进程"
      removed_any=1
    fi
  fi

  if [ -d "$INSTALL_DIR" ]; then
    if [ -f "$INSTALL_DIR/plugin.json" ] || [ -f "$INSTALL_DIR/scripts/setup-linux.sh" ]; then
      local preserve_reason=""
      local shared_with_tt=0
      if is_install_dir_shared_with_tt "$INSTALL_DIR"; then
        shared_with_tt=1
      fi
      if contains_preserved_data "$INSTALL_DIR"; then
        preserve_reason="安装目录包含节点或酒馆数据"
      elif [ "$shared_with_tt" -eq 1 ]; then
        preserve_reason="当前安装目录与 TauriTavern 伴随启动器共用（检测到 start-tauritavern.sh 或 tt-launcher.json）"
      elif is_install_dir_shared_with_tavern "$INSTALL_DIR"; then
        preserve_reason="当前安装目录与 SillyTavern 服务共用（检测到 start-tavern.sh 或酒馆 systemd 服务）"
      fi

      if [ -n "$preserve_reason" ]; then
        if [ "$shared_with_tt" -eq 0 ] && ! contains_preserved_data "$INSTALL_DIR/dist/remote-node" && remove_path_if_present "$INSTALL_DIR/dist/remote-node"; then
          removed_any=1
        fi
        warn "已保留安装目录 $INSTALL_DIR（原因：${preserve_reason}）。"
      else
        case "$PWD" in
          "$INSTALL_DIR"|"$INSTALL_DIR"/*) cd "$HOME" || true ;;
        esac
        if remove_path_if_present "$INSTALL_DIR"; then removed_any=1; fi
      fi
    else
      warn "跳过删除目录（未识别为本插件仓库目录）：$INSTALL_DIR"
    fi
  fi

  if [ "$removed_any" -eq 0 ]; then
    info "未检测到可移除的 Remote ACP Node 残留文件。"
  fi
  info "已保留 Node.js、Git、官方 agy 凭据、SillyTavern 数据以及节点配置目录（$node_data_dir）。"
  ok "Remote ACP Node 卸载完成！"
}

main() {
  parse_args "$@"
  validate_common
  resolve_mode
  validate_mode

  if [ "$MODE" = "node" ]; then
    case "$NODE_SUBACTION" in
      pair) mode_node_pair ;;
      update) mode_node_update ;;
      uninstall) mode_node_uninstall ;;
      *) mode_node_install ;;
    esac
    return 0
  fi

  if [ "$MODE" = "toggle" ]; then
    mode_toggle
    return 0
  fi

  if [ "$MODE" = "update" ]; then
    mode_update
    return 0
  fi

  if [ "$MODE" = "uninstall" ]; then
    mode_uninstall
    return 0
  fi

  if [ "$MODE" = "external" ]; then
    resolve_external_st_root
    confirm_external_enable_server_plugins "$ST_ROOT"
  elif [ "$MODE" = "tauritavern" ]; then
    resolve_client_mode
    if [ "$CLIENT_MODE" != "remote-only" ] || [ -n "$TT_EXE" ] || [ -z "$TT_DATA_DIR" ]; then
      resolve_tauritavern_exe
    fi
    if [ "$CLIENT_MODE" = full ]; then
      resolve_tt_node_port
      resolve_tt_network_access "$TT_NODE_PORT"
    fi
  else
    resolve_standalone_port
  fi

  setup_proxy
  warn_public_host
  printf '\n== Antigravity Tavern Linux 一键安装 ==\n'
  info "模式：$MODE"
  info "仓库：$REPO_URL"
  info "目录：$INSTALL_DIR"
  if [ "$MODE" = "tauritavern" ]; then
    if [ "$CLIENT_MODE" = full ]; then info "节点监听：$HOST:$TT_NODE_PORT"; fi
  elif [ -n "$PORT" ]; then
    info "监听：$HOST:$PORT"
  else
    info "监听：$HOST（端口由 Launcher 自动选择）"
  fi
  ensure_basic_tools
  ensure_node
  ensure_client_agy
  ensure_repo
  build_repo
  case "$MODE" in
    headless) mode_headless ;;
    systemd) mode_systemd ;;
    external) mode_external ;;
    tauritavern) mode_tauritavern ;;
    *) die "未知模式：$MODE" ;;
  esac
  save_install_profile
  if [ "$MODE" = "headless" ] && [ "$START_NOW" -eq 1 ]; then
    step "前台启动 agy-tavern（Ctrl+C 停止）"
    exec "$INSTALL_DIR/start-tavern.sh"
  fi
}

main "$@"
