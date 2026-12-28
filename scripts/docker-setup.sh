#!/usr/bin/env bash
# Antigravity Tavern Bridge — NAS Docker 全挂载零污染一键运维脚本
#
# 核心原则：
# - 保留原 docker-compose.yml，仅在明确同意关闭白名单时备份并修改 config.yaml；
# - 酒馆桥接文件收口在 <ST目录>/agy-bridge/，前后端插件目录可写以支持热更新；
# - 支持 enable（安装/开启）、disable（暂停并保留登录态）、update（同步升级）、
#   uninstall（彻底无痛卸载零残留）、status（状态巡检）；
# - 零 Node 裸机：宿主机没有 Node.js / 没有预编译 dist/ 时，自动用一次性构建容器
#   编译出插件产物，宿主机不需要安装任何 Node.js；
# - 全新 Docker 宿主机：--init-st 一键初始化官方 SillyTavern 后再无缝叠加桥接。

# bash <(curl ...) 的脚本流只能读取一次。先保存剩余正文，确保离线安装也能复制维护脚本。
if [[ -p "${BASH_SOURCE[0]:-}" ]]; then
  bootstrap="$(mktemp)" || exit 1
  trap 'rm -f "$bootstrap"' EXIT
  { printf '#!/usr/bin/env bash\n'; cat "${BASH_SOURCE[0]}"; } > "$bootstrap" || exit 1
  bash "$bootstrap" "$@"
  exit $?
fi

set -euo pipefail

SCRIPT_NAME="docker-setup.sh"
LOCAL_IMAGE="sillytavern-agy:local"
DEFAULT_BASE_IMAGE="ghcr.io/sillytavern/sillytavern:latest"
DEFAULT_REPO_URL="https://github.com/Stalker457/antigravity-tavern-plugin.git"
DEFAULT_ST_PORT="8000"
# 零 Node 宿主机的一次性构建镜像（与包装镜像底座保持同一 Node 大版本）
BUILD_IMAGE="node:24-bookworm-slim"

ACTION="enable"
ACTION_EXPLICIT=0
FORCE_MENU=0
CONTAINER_NAME=""
ST_DIR=""
ORIG_COMPOSE=""
COMPOSE_FILES=()
COMPOSE_PROJECT=""
REQUESTED_MODE=""
DOCKER_BRIDGE_MODE="full"
BRIDGE_ENABLED=""
BUNDLE_VERSION=""
BUNDLE_COMMIT=""
BUNDLE_FILE=""
BUNDLE_SHA256=""
RELEASE_BASE="https://github.com/Stalker457/antigravity-tavern-plugin/releases/latest/download"
SERVICE_NAME=""
BASE_IMAGE=""
BUNDLE_DIR=""
BUNDLE_URL="${AGY_TAVERN_BUNDLE_URL:-}"
REPO_URL=""
AGY_BIN_SRC=""
PROXY_URL=""
DO_PULL=0
DO_PURGE=0
NON_INTERACTIVE=0
INIT_ST=0
INIT_ST_PORT=""
NEW_ST_INITIALIZED=0
PENDING_TMP_DIRS=()
BUILD_OUT_DIR=""
LAST_CLONED_REPO_DIR=""

NODE_CONTAINER_NAME="${AGY_REMOTE_NODE_CONTAINER:-agy-tavern-node}"
NODE_IMAGE="agy-tavern-node:local"
NODE_DATA_DIR_EXPLICIT=0
if [ -n "${AGY_REMOTE_NODE_DOCKER_DIR:-}" ]; then
  NODE_DATA_DIR_EXPLICIT=1
fi
NODE_DATA_DIR="${AGY_REMOTE_NODE_DOCKER_DIR:-${HOME:-/tmp}/.agy-tavern-node-docker}"
NODE_PORT_EXPLICIT=0
NODE_EXPLICIT=" "
NODE_BIND_HOST=""
NODE_LISTEN_HOST=0.0.0.0
NODE_USE_TLS=0
NODE_TLS_CERT=""
NODE_TLS_KEY=""
NODE_AUTOSTART=""
NODE_PORT="${AGY_REMOTE_NODE_PORT:-18767}"
NODE_NET_MODE="${AGY_REMOTE_NODE_NET_MODE:-auto}"
NODE_PUBLIC_IP="${AGY_REMOTE_NODE_PUBLIC_IP:-}"
NODE_NAME="${AGY_REMOTE_NODE_NAME:-}"
NODE_PUBLIC_ENDPOINT="${AGY_REMOTE_NODE_PUBLIC_ENDPOINT:-}"

log() {
  printf '[agy-docker] %s\n' "$*"
}

warn() {
  printf '[agy-docker] [警告] %s\n' "$*" >&2
}

hint() {
  printf '[agy-docker] [提示] %s\n' "$*"
}

die() {
  printf '[agy-docker] [错误] %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Antigravity Tavern Bridge — NAS Docker 全挂载一键运维脚本

用法:
  bash docker-setup.sh [命令] [选项]

命令（终端直接运行无参数时自动进入数字交互菜单；非交互默认 enable）:
  menu          打开交互式数字菜单（1~6 一键操作，0 退出）
  enable        安装或开启全挂载 ACP 桥接（构建 Debian+agy 底座并叠加启动，保留原配置）
  disable       按需暂停并切回原官方 SillyTavern 镜像（保留 agy-bridge/home 登录态与账本）
  update        更新插件文件或重建底座镜像并重启（可配 --pull 拉取最新官方酒馆镜像）
  uninstall     彻底无痛卸载：切回原官方镜像、清理空挂载点、删除包装镜像并可选删除 agy-bridge/
  status        查看当前容器底座、插件健康状态、agy 版本与挂载状态
  node-enable   部署为独立远端运行节点容器（agy-tavern-node，绝不触碰 sillytavern 容器）
  node-pair     在当前终端输出 agy-tavern-node 的一键配对串（agy-node://v1/...）
  node-update   更新并重启 agy-tavern-node 节点容器（保留密钥、证书与登录态）
  node-uninstall 卸载 agy-tavern-node 节点容器（绝不触碰 sillytavern 容器）

选项:
  --menu                  强制打开交互式数字菜单
  --container <name>      指定酒馆容器名（默认自动探测 sillytavern）
  --st-dir <dir>          指定酒馆宿主机根目录（默认由 docker inspect 自动探测）
  --compose-file <path>   指定原 Compose 文件，可按加载顺序重复传入
  --service <name>        指定 compose 服务名（默认自动探测，缺省 sillytavern）
  --base-image <image>    指定官方 ST 基础镜像（默认沿用原容器镜像）
  --remote-only, --skip-agy  纯远端插件模式，无需安装 agy 或构建镜像
  --full                  显式切回完整模式（enable 默认沿用已有模式）
  --bundle-dir <dir>      指定 dist 或解压后的 SillyTavern 根目录
  --bundle-file <file>    本地 .tar.gz / .tgz / .zip，自动检查同目录 SHA256SUMS.txt
  --bundle-sha256 <hex>   校验压缩包 SHA-256
  --bundle-url <url>      从 URL 下载预构建插件包（纯远端默认使用最新 Release）
  --repo <url>            指定源码仓库地址：既无 dist/ 又不在源码仓内时，克隆到临时目录并自动编译
  --init-st               未检测到已有酒馆容器且无 docker-compose.yml 时，一键初始化官方 SillyTavern
  --st-port <n>           全新初始化酒馆时映射的宿主机端口（默认 8000，仅初始化时使用）
  --agy-bin <path>        可选：使用本地 Linux agy 二进制文件（离线/内网免下载）
  --proxy <url>           可选：配置无凭据 HTTP/HTTPS 代理访问 Google（自动追加 NO_PROXY）
  --pull                  在 enable/update 时先拉取最新基础镜像
  --purge                 配合 uninstall / node-uninstall 清空隔离数据目录
  --node-port <n>         远端节点容器端口（默认 18767）
  --node-net-mode <mode>  远端节点组网方式：auto|vpn|lan|public|proxy（默认 auto）
  --node-public-ip <ip>   远端节点 public 模式公网 IP（写入自签 HTTPS 证书 SAN）
  --node-bind-host <ip>   Docker 发布地址
  --tls-cert <file>       宿主机 HTTPS 证书路径（与 --tls-key 配合）
  --tls-key <file>        宿主机 HTTPS 私钥路径
  --node-restart <policy> Docker 重启策略：no|always|unless-stopped|on-failure[:次数]
  --node-name <name>      远端节点配对名称
  --public-endpoint <url> 远端节点配对串自定义访问地址
  --node-dir <dir>        远端节点容器隔离数据目录（默认 ~/.agy-tavern-node-docker）
  --non-interactive, -y   非交互模式（不等待终端确认）
  -h, --help              显示本帮助

零基础一键上车示例:
  # 场景 A：全新 Docker 宿主机，连官方酒馆都没有（自动生成官方 compose 并叠加桥接）
  bash docker-setup.sh enable --init-st --st-port 8000 --non-interactive

  # 场景 B：NAS 宿主机完全没有 Node.js，直接 git clone 源码后一键编译 + 安装
  git clone https://github.com/Stalker457/antigravity-tavern-plugin.git
  cd antigravity-tavern-plugin
  bash scripts/docker-setup.sh enable --non-interactive

  # 场景 C：只下载了 docker-setup.sh 单文件（无源码、无 dist/），用远程预构建包安装
  bash docker-setup.sh enable --bundle-url https://example.com/agy-tavern-bundle.tar.gz

  # 场景 D：已有酒馆容器，仅升级插件
  bash scripts/docker-setup.sh update --pull

常用示例:
  bash scripts/docker-setup.sh enable
  bash scripts/docker-setup.sh enable --remote-only --bundle-file ./agy-tavern-st-plugin-bundle-v0.0.4.tar.gz
  bash scripts/docker-setup.sh enable --proxy http://192.168.1.2:7890
  bash agy-bridge/docker-setup.sh disable
  bash agy-bridge/docker-setup.sh uninstall --purge
EOF
}

# 记录退出时仍需要清理的临时目录（trap 兜底，保证中途失败也不留垃圾）
register_tmp_dir() {
  local dir="$1"
  [ -n "$dir" ] || return 0
  PENDING_TMP_DIRS+=("$dir")
}

# 注意：EXIT trap 的最后一条命令若返回非 0 会改写脚本退出码，因此这里恒定 return 0
cleanup_build_workspace() {
  local index=0
  local dir=""
  local count="${#PENDING_TMP_DIRS[@]}"
  while [ "$index" -lt "$count" ]; do
    dir="${PENDING_TMP_DIRS[$index]:-}"
    if [ -n "$dir" ] && [ -d "$dir" ]; then
      rm -rf "$dir" || true
    fi
    index=$((index + 1))
  done
  return 0
}

parse_args() {
  if [ "$#" -gt 0 ]; then
    case "$1" in
      enable|disable|update|uninstall|status|node-enable|node-pair|node-update|node-uninstall)
        ACTION="$1"
        ACTION_EXPLICIT=1
        shift
        ;;
      menu)
        FORCE_MENU=1
        ACTION_EXPLICIT=1
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
    esac
  fi

  while [ "$#" -gt 0 ]; do
    case "$1" in
      --menu)
        FORCE_MENU=1
        ACTION_EXPLICIT=1
        shift
        ;;
      --container)
        [ "$#" -ge 2 ] || die "--container 缺少参数值"
        CONTAINER_NAME="$2"
        shift 2
        ;;
      --st-dir)
        [ "$#" -ge 2 ] || die "--st-dir 缺少参数值"
        ST_DIR="$2"
        shift 2
        ;;
      --compose-file)
        [ "$#" -ge 2 ] || die "--compose-file 缺少参数值"
        [ -n "$2" ] || die "--compose-file 不能为空"
        ORIG_COMPOSE="${ORIG_COMPOSE:+$ORIG_COMPOSE,}$2"
        shift 2
        ;;
      --service)
        [ "$#" -ge 2 ] || die "--service 缺少参数值"
        SERVICE_NAME="$2"
        shift 2
        ;;
      --base-image)
        [ "$#" -ge 2 ] || die "--base-image 缺少参数值"
        BASE_IMAGE="$2"
        shift 2
        ;;
      --remote-only|--skip-agy|--full)
        local mode="remote-only"
        [ "$1" != "--full" ] || mode="full"
        [ -z "$REQUESTED_MODE" ] || [ "$REQUESTED_MODE" = "$mode" ] || die "安装模式冲突"
        REQUESTED_MODE="$mode"
        shift
        ;;
      --bundle-file)
        [ "$#" -ge 2 ] && [ -n "$2" ] || die "--bundle-file 缺少参数值"
        BUNDLE_FILE="$2"
        shift 2
        ;;
      --bundle-sha256)
        [ "$#" -ge 2 ] && [[ "$2" =~ ^[0-9a-fA-F]{64}$ ]] || die "--bundle-sha256 需要 64 位十六进制摘要"
        BUNDLE_SHA256="$2"
        shift 2
        ;;
      --bundle-dir)
        [ "$#" -ge 2 ] && [ -n "$2" ] || die "--bundle-dir 缺少参数值"
        BUNDLE_DIR="$2"
        shift 2
        ;;
      --bundle-url)
        [ "$#" -ge 2 ] && [ -n "$2" ] || die "--bundle-url 缺少参数值"
        BUNDLE_URL="$2"
        shift 2
        ;;
      --repo)
        [ "$#" -ge 2 ] || die "--repo 缺少参数值"
        REPO_URL="$2"
        shift 2
        ;;
      --init-st)
        INIT_ST=1
        shift
        ;;
      --st-port)
        [ "$#" -ge 2 ] || die "--st-port 缺少参数值"
        INIT_ST_PORT="$2"
        shift 2
        ;;
      --agy-bin)
        [ "$#" -ge 2 ] || die "--agy-bin 缺少参数值"
        AGY_BIN_SRC="$2"
        shift 2
        ;;
      --proxy)
        [ "$#" -ge 2 ] || die "--proxy 缺少参数值"
        PROXY_URL="$2"
        shift 2
        ;;
      --pull)
        DO_PULL=1
        shift
        ;;
      --purge)
        DO_PURGE=1
        shift
        ;;
      --node-port)
        [ "$#" -ge 2 ] || die "--node-port 缺少参数值"
        NODE_PORT="$2"
        NODE_EXPLICIT+="NODE_PORT "
        NODE_PORT_EXPLICIT=1
        shift 2
        ;;
      --node-net-mode)
        [ "$#" -ge 2 ] || die "--node-net-mode 缺少参数值"
        NODE_NET_MODE="$2"
        NODE_EXPLICIT+="NODE_NET_MODE "
        shift 2
        ;;
      --node-public-ip)
        [ "$#" -ge 2 ] || die "--node-public-ip 缺少参数值"
        NODE_PUBLIC_IP="$2"
        NODE_EXPLICIT+="NODE_PUBLIC_IP "
        shift 2
        ;;
      --node-bind-host)
        [ -n "${2:-}" ] || die "--node-bind-host 缺少参数值"
        NODE_BIND_HOST="$2"
        NODE_EXPLICIT+="NODE_BIND_HOST "
        shift 2
        ;;
      --tls-cert)
        [ -n "${2:-}" ] || die "--tls-cert 缺少参数值"
        NODE_TLS_CERT="$2"
        NODE_EXPLICIT+="NODE_TLS_CERT "
        shift 2
        ;;
      --tls-key)
        [ -n "${2:-}" ] || die "--tls-key 缺少参数值"
        NODE_TLS_KEY="$2"
        NODE_EXPLICIT+="NODE_TLS_KEY "
        shift 2
        ;;
      --node-restart)
        [ -n "${2:-}" ] || die "--node-restart 缺少参数值"
        NODE_AUTOSTART="$2"
        NODE_EXPLICIT+="NODE_AUTOSTART "
        shift 2
        ;;
      --node-name)
        [ "$#" -ge 2 ] || die "--node-name 缺少参数值"
        NODE_NAME="$2"
        NODE_EXPLICIT+="NODE_NAME "
        shift 2
        ;;
      --public-endpoint)
        [ "$#" -ge 2 ] || die "--public-endpoint 缺少参数值"
        NODE_PUBLIC_ENDPOINT="$2"
        NODE_EXPLICIT+="NODE_PUBLIC_ENDPOINT "
        shift 2
        ;;
      --node-dir)
        [ "$#" -ge 2 ] || die "--node-dir 缺少参数值"
        NODE_DATA_DIR="$2"
        NODE_DATA_DIR_EXPLICIT=1
        shift 2
        ;;
      --non-interactive|-y)
        NON_INTERACTIVE=1
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        die "未知参数：$1（使用 --help 查看用法）"
        ;;
    esac
  done

  if [ -n "$BUNDLE_DIR" ] && [ -n "$BUNDLE_FILE$BUNDLE_SHA256" ]; then
    die "--bundle-dir 不能与 --bundle-file 或 --bundle-sha256 同用"
  fi
  if [ -n "$INIT_ST_PORT" ] && ! printf '%s' "$INIT_ST_PORT" | grep -Eq '^[0-9]+$'; then
    die "--st-port 必须是数字端口（当前：$INIT_ST_PORT）"
  fi
}

COMPOSE_CMD=()
UNWRITABLE_HOME_TMP=""
# 飞牛 FnOS / 部分 NAS 的普通 SSH 账号（如 admin）存在 $HOME 目录不存在或无写权限的问题，
# 导致 docker compose --build / buildx 创建 $HOME/.docker 时报 mkdir /home/admin: permission denied。
# 当默认 Docker 配置目录不可写时，自动切到受退出清理保护的临时目录，不污染宿主机也不改写原配置。
ensure_writable_docker_config() {
  local need_fallback=0
  local orig_cfg=""
  if [ -n "${DOCKER_CONFIG:-}" ]; then
    orig_cfg="$DOCKER_CONFIG"
    if ! { [ -d "$orig_cfg" ] && [ -w "$orig_cfg" ]; } && ! mkdir -p "$orig_cfg" 2>/dev/null; then
      need_fallback=1
    fi
  else
    orig_cfg="${HOME:-}/.docker"
    if [ -z "${HOME:-}" ] || { ! { [ -d "$orig_cfg" ] && [ -w "$orig_cfg" ]; } && ! mkdir -p "$orig_cfg" 2>/dev/null; }; then
      need_fallback=1
    fi
  fi

  if [ "$need_fallback" -eq 0 ]; then
    return 0
  fi

  local tmp_docker_cfg=""
  tmp_docker_cfg="$(mktemp -d 2>/dev/null || true)"
  [ -n "$tmp_docker_cfg" ] || return 0
  register_tmp_dir "$tmp_docker_cfg"
  mkdir -p "${tmp_docker_cfg}/buildx" "${tmp_docker_cfg}/xdg-config" "${tmp_docker_cfg}/xdg-cache"
  if [ -n "$orig_cfg" ] && [ -r "${orig_cfg}/config.json" ]; then
    cp -f "${orig_cfg}/config.json" "${tmp_docker_cfg}/config.json" 2>/dev/null || true
  fi
  export DOCKER_CONFIG="$tmp_docker_cfg"
  export BUILDX_CONFIG="${tmp_docker_cfg}/buildx"
  export XDG_CONFIG_HOME="${tmp_docker_cfg}/xdg-config"
  export XDG_CACHE_HOME="${tmp_docker_cfg}/xdg-cache"
  if [ -z "${HOME:-}" ] || [ ! -d "${HOME}" ] || [ ! -w "${HOME}" ]; then
    UNWRITABLE_HOME_TMP="$tmp_docker_cfg"
  fi
  hint "检测到当前账号默认 Docker 配置目录不可写（HOME=${HOME:-未设置}），已临时改用 ${DOCKER_CONFIG} 进行构建。"
}

detect_docker_tools() {
  command -v docker >/dev/null 2>&1 || die "未检测到 docker 命令，请在运行 Docker 的 NAS 宿主机执行本脚本。"
  ensure_writable_docker_config
  if docker compose version >/dev/null 2>&1; then
    COMPOSE_CMD=(docker compose)
  elif command -v docker-compose >/dev/null 2>&1; then
    COMPOSE_CMD=(docker-compose)
  else
    die "未检测到 docker compose（v2）或 docker-compose（v1）。"
  fi
}

check_host_arch() {
  local arch
  arch="$(uname -m 2>/dev/null || echo unknown)"
  case "$arch" in
    x86_64|amd64)
      ;;
    aarch64|arm64)
      warn "检测到当前主机架构为 ${arch}：若官方 agy 安装脚本未提供对应架构二进制，构建可能失败。"
      ;;
    *)
      die "当前架构 (${arch}) 暂不受支持。"
      ;;
  esac
}

list_st_candidates() {
  docker ps -a --format '{{.Names}} {{.Image}}' | awk 'tolower($0) ~ /sillytavern/ {print $1}'
}

CONTAINER_FOUND=0
# 探测宿主机已有的 SillyTavern 容器；找不到时**不直接退出**，交由
# ensure_st_environment 判断是「零污染沿用」还是「--init-st 一键初始化」。
detect_container() {
  CONTAINER_FOUND=0

  if [ -n "${CONTAINER_NAME}" ]; then
    docker inspect "${CONTAINER_NAME}" >/dev/null 2>&1 || die "找不到指定容器：${CONTAINER_NAME}"
    CONTAINER_FOUND=1
    return 0
  fi

  local name candidates=()
  while IFS= read -r name; do
    [ -z "$name" ] || candidates+=("$name")
  done < <(list_st_candidates)
  if [ "${#candidates[@]}" -gt 1 ]; then
    for name in "${candidates[@]}"; do
      docker inspect "$name" --format '{{.Name}} {{index .Config.Labels "com.docker.compose.project.working_dir"}} {{json .NetworkSettings.Ports}}' >&2
    done
    die "检测到多个酒馆容器，请通过 --container <容器名> 明确选择。"
  elif [ "${#candidates[@]}" -eq 1 ]; then
    CONTAINER_NAME="${candidates[0]}"
    CONTAINER_FOUND=1
  fi
}

# 判断目录下是否已存在任何形式的 compose 文件
compose_file_exists_in_dir() {
  local dir="${1:-}"
  [ -n "$dir" ] || return 1
  [ -d "$dir" ] || return 1
  if [ -f "${dir}/docker-compose.yml" ] || [ -f "${dir}/compose.yml" ] || [ -f "${dir}/docker-compose.yaml" ] || [ -f "${dir}/compose.yaml" ]; then
    return 0
  fi
  return 1
}

# 探测「是否已存在官方 SillyTavern Compose 目录」：容器与 compose 文件任一命中即视为既有环境
detect_existing_st_environment() {
  [ "$CONTAINER_FOUND" -eq 1 ] && return 0
  if [ -n "$ORIG_COMPOSE" ]; then
    return 0
  fi
  if [ -n "$ST_DIR" ] && compose_file_exists_in_dir "$ST_DIR"; then
    return 0
  fi
  compose_file_exists_in_dir "$(pwd)" && return 0
  compose_file_exists_in_dir "$(dirname "${BASH_SOURCE[0]}")" && return 0
  compose_file_exists_in_dir "$(dirname "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)")" && return 0
  return 1
}

# 交互询问：是否一键初始化全新官方 SillyTavern（默认 [Y/n]，回车即同意）
ask_init_st_consent() {
  if [ "$NON_INTERACTIVE" -eq 1 ]; then
    return 1
  fi
  if [ ! -t 0 ] && [ "$FORCE_MENU" -eq 0 ]; then
    return 1
  fi
  printf '[agy-docker] 未检测到已有 SillyTavern 容器，是否一键初始化全新官方 SillyTavern 并自动挂载 Antigravity 桥接？[Y/n]: '
  local ans=""
  read -r ans || true
  case "$ans" in
    ''|y|Y|yes|YES) return 0 ;;
    *) return 1 ;;
  esac
}

# 交互询问初始化目录（默认 ./sillytavern 或 --st-dir）
ask_init_st_dir() {
  local default_dir="${ST_DIR}"
  [ -n "$default_dir" ] || default_dir="./sillytavern"
  if [ "$NON_INTERACTIVE" -eq 1 ] || { [ ! -t 0 ] && [ "$FORCE_MENU" -eq 0 ]; }; then
    printf '%s' "$default_dir"
    return 0
  fi
  printf '[agy-docker] 请确认全新 SillyTavern 目录（回车使用默认 %s）: ' "$default_dir" >&2
  local input=""
  read -r input || true
  if [ -n "$input" ]; then
    printf '%s' "$input"
  else
    printf '%s' "$default_dir"
  fi
}

# 交互询问初始化端口（留空自动静默分配 10000+ 随机空闲端口；手动输入冲突时提示重输）
ask_init_st_port() {
  local preset="${INIT_ST_PORT}"
  if [ "$NON_INTERACTIVE" -eq 1 ] || { [ ! -t 0 ] && [ "$FORCE_MENU" -eq 0 ]; }; then
    if [ -n "$preset" ]; then
      printf '%s' "$preset"
    else
      pick_random_high_port
    fi
    return 0
  fi

  if [ -n "$preset" ]; then
    if ! is_port_in_use "$preset"; then
      printf '%s' "$preset"
      return 0
    fi
    warn "端口 ${preset} 已被占用，请更换其他端口号。"
  fi

  local input=""
  while true; do
    printf '[agy-docker] 请输入酒馆端口号 [1024-65535，直接回车随机分配高位端口]: ' >&2
    read -r input || input=""
    input="${input#"${input%%[![:space:]]*}"}"
    input="${input%"${input##*[![:space:]]}"}"
    if [ -z "$input" ]; then
      pick_random_high_port
      return 0
    fi
    if ! printf '%s' "$input" | grep -Eq '^[0-9]+$' || [ "$input" -lt 1 ] || [ "$input" -gt 65535 ]; then
      warn "端口号无效：${input}（请输入 1..65535 之间的整数）。"
      continue
    fi
    if is_port_in_use "$input"; then
      warn "端口 ${input} 已被占用，请更换其他端口号。"
      continue
    fi
    printf '%s' "$input"
    return 0
  done
}

# 生成标准极简官方 SillyTavern Compose 目录（仅用于**全新初始化**，绝不覆盖既有文件）
init_official_sillytavern() {
  local target_dir="$1"
  local port="$2"
  local compose_file="${target_dir}/docker-compose.yml"

  [ -n "$target_dir" ] || die "未能确定全新 SillyTavern 目录，请通过 --st-dir <路径> 指定。"
  if [ -f "$compose_file" ]; then
    # 红线：已存在 compose 文件时一个字节都不改，直接沿用既有零污染叠加流程。
    log "已存在 ${compose_file}，跳过初始化。"
    return 0
  fi

  mkdir -p "$target_dir"
  mkdir -p "${target_dir}/config" "${target_dir}/data" "${target_dir}/plugins" "${target_dir}/extensions"

  cat > "$compose_file" <<EOF
services:
  sillytavern:
    image: ${DEFAULT_BASE_IMAGE}
    container_name: sillytavern
    ports:
      - "${port}:8000"
    volumes:
      - ./config:/home/node/app/config
      - ./data:/home/node/app/data
      - ./plugins:/home/node/app/plugins
      - ./extensions:/home/node/app/public/scripts/extensions/third-party
    restart: unless-stopped
EOF

  log "已生成标准官方 SillyTavern 配置：${compose_file}（宿主机端口 ${port} -> 容器 8000）"
  log "正在拉起官方基础容器（首次拉取镜像可能需要几分钟）..."
  if [ "$REQUESTED_MODE" = remote-only ]; then
    "${COMPOSE_CMD[@]}" -f "$compose_file" up -d --no-build --no-deps sillytavern
  else
    "${COMPOSE_CMD[@]}" -f "$compose_file" up -d
  fi

  NEW_ST_INITIALIZED=1
  ST_DIR="$target_dir"
  ORIG_COMPOSE="$compose_file"
  CONTAINER_NAME="sillytavern"
  SERVICE_NAME="sillytavern"
  BASE_IMAGE="$DEFAULT_BASE_IMAGE"
  INIT_ST_PORT="$port"
  CONTAINER_FOUND=1
}

detect_host_lan_ip() {
  local ip=""
  if command -v hostname >/dev/null 2>&1; then
    ip="$(hostname -I 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i !~ /^127\./ && $i !~ /:/) {print $i; exit}}' || true)"
  fi
  if [ -z "$ip" ] && command -v ip >/dev/null 2>&1; then
    ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}' || true)"
  fi
  printf '%s' "$ip"
}

print_docker_access_urls() {
  local lan_ip=""
  lan_ip="$(detect_host_lan_ip)"
  log "  酒馆访问地址（本机）：  http://127.0.0.1:${ST_PORT}/"
  if [ -n "$lan_ip" ]; then
    log "  酒馆访问地址（局域网）：http://${lan_ip}:${ST_PORT}/"
  else
    log "  酒馆访问地址（局域网）：http://<你的NAS_IP>:${ST_PORT}/"
  fi
}

# 初始化收尾提示
print_init_st_summary() {
  [ "$NEW_ST_INITIALIZED" -eq 1 ] || return 0
  local lan_ip=""
  lan_ip="$(detect_host_lan_ip)"
  local lan_host="${lan_ip:-<你的NAS_IP>}"
  hint "============= 全新官方 SillyTavern 初始化完成 ============="
  hint "酒馆目录：${ST_DIR}"
  hint "本机访问：http://127.0.0.1:${ST_PORT}/"
  hint "局域网访问：http://${lan_host}:${ST_PORT}/"
  if [ "$WHITELIST_FIXED" -eq 0 ] && [ "$HOST_PROBE_CODE" != "403" ]; then
    hint "若访问被拒（403，whitelistMode: true），请在 ${ST_DIR}/config/config.yaml 的 whitelist 中加入可信 IP，可启用 basicAuthMode: true，或使用带认证的反向代理或 VPN。"
  fi
}

# 既有容器 / compose 均未探测到时的决策入口：
# - --init-st（含 --non-interactive）：直接初始化官方 SillyTavern；
# - 交互模式：询问用户是否一键初始化；
# - 非交互且未传 --init-st：保持原有报错退出契约，绝不擅自创建任何文件。
ensure_st_environment() {
  if detect_existing_st_environment; then
    return 0
  fi

  if [ "$INIT_ST" -eq 1 ]; then
    local target_dir=""
    local port=""
    target_dir="$(ask_init_st_dir)"
    port="$(ask_init_st_port)"
    init_official_sillytavern "$target_dir" "$port"
    return 0
  fi

  if ask_init_st_consent; then
    local dir_choice=""
    local port_choice=""
    dir_choice="$(ask_init_st_dir)"
    port_choice="$(ask_init_st_port)"
    init_official_sillytavern "$dir_choice" "$port_choice"
    return 0
  fi

  die "未能自动探测到 SillyTavern 容器与 docker-compose.yml。可任选一种方式继续：① 全新安装官方酒馆：追加 --init-st（可配 --st-port 8000 / --st-dir ./sillytavern）；② 已有酒馆：通过 --container <容器名> 或 --st-dir <酒馆目录> 显式指定；③ 已有 compose：通过 --compose-file <路径> 指定。"
}

PLUGINS_HOST_DIR=""
EXTENSIONS_HOST_DIR=""
DATA_HOST_DIR=""
ST_PORT="${DEFAULT_ST_PORT}"
AGY_DIR=""
META_FILE=""
# 健康自检走容器内回环：容器内酒馆固定监听 8000，仍可能受 ST 访问控制保护。
# 允许用环境变量覆写（默认 8000），便于非标准底座优雅兜底。
CONTAINER_ST_PORT="${AGY_TAVERN_CONTAINER_PORT:-8000}"
HEALTH_PATH="/api/plugins/agy-tavern-bridge/health"
# 健康自检轮询参数：60 次 × 0.75 秒 ≈ 45 秒等待窗口；弱机型 NAS 或自动化用例可覆写
HEALTH_MAX_TRIES="${AGY_TAVERN_HEALTH_MAX_TRIES:-60}"
HEALTH_POLL_INTERVAL="${AGY_TAVERN_HEALTH_POLL_INTERVAL:-0.75}"
# 宿主机侧探测结果（503 等非致命状态 / 403 白名单 / 401 密码保护）由 verify_stack 记录
HOST_PROBE_CODE=""
WHITELIST_FIXED=0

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
  if command -v docker >/dev/null 2>&1; then
    docker ps --format '{{.Ports}}' 2>/dev/null | grep -Eq ":${p}->" && return 0
  fi
  return 1
}

is_color_tty() {
  [ -t 1 ] && [ -z "${NO_COLOR:-}" ]
}

get_port_owner_name() {
  local p="$1"
  local name=""
  if command -v docker >/dev/null 2>&1; then
    name="$(docker ps --format '{{.Names}}\t{{.Ports}}' 2>/dev/null | awk -F'\t' -v pat=":$p->" '$2 ~ pat {print $1; exit}' || true)"
  fi
  if [ -z "$name" ] && command -v ss >/dev/null 2>&1; then
    name="$(ss -tlnp 2>/dev/null | awk -v port=":$p" '$4 ~ (port "$") { print $0 }' | sed -n 's/.*users:(("\([^"]*\)".*/\1/p' | head -n 1 || true)"
  fi
  if [ -z "$name" ] && command -v lsof >/dev/null 2>&1; then
    name="$(lsof -iTCP:"$p" -sTCP:LISTEN -Pn -F c 2>/dev/null | sed -n 's/^c//p' | head -n 1 || true)"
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

load_meta_if_exists() {
  if [ -n "$META_FILE" ] && [ -f "$META_FILE" ]; then
    # 仅解析固定键名，避免 source 任意代码
    while IFS='=' read -r k v; do
      [ -n "$k" ] || continue
      if [ "${1:-}" = menu ] && [ "$k" != DOCKER_BRIDGE_MODE ] && [ "$k" != BRIDGE_ENABLED ]; then continue; fi
      case "$k" in
        DOCKER_BRIDGE_MODE) case "$v" in full|remote-only) DOCKER_BRIDGE_MODE="$v" ;; *) die "无效的桥接模式" ;; esac ;;
        BRIDGE_ENABLED) case "$v" in 0|1) BRIDGE_ENABLED="$v" ;; *) die "无效的桥接状态" ;; esac ;;
        BUNDLE_VERSION) BUNDLE_VERSION="$v" ;;
        BUNDLE_COMMIT) BUNDLE_COMMIT="$v" ;;
        COMPOSE_PROJECT) [ -n "$COMPOSE_PROJECT" ] || COMPOSE_PROJECT="$v" ;;
        CONTAINER_NAME) [ -n "$CONTAINER_NAME" ] || CONTAINER_NAME="$v" ;;
        ORIG_BASE_IMAGE) [ -n "$BASE_IMAGE" ] || BASE_IMAGE="$v" ;;
        SERVICE_NAME) [ -n "$SERVICE_NAME" ] || SERVICE_NAME="$v" ;;
        ORIG_COMPOSE) [ -n "$ORIG_COMPOSE" ] || ORIG_COMPOSE="$v" ;;
        ST_PORT) [ -n "$v" ] && ST_PORT="$v" ;;
        PROXY_URL) [ -n "$PROXY_URL" ] || PROXY_URL="$v" ;;
      esac
    done < "$META_FILE"
  fi
}

save_meta() {
  mkdir -p "$AGY_DIR"
  local tmp
  tmp="$(mktemp "$AGY_DIR/.meta.XXXXXX")"
  cat > "$tmp" <<EOF
META_VERSION=2
DOCKER_BRIDGE_MODE=${DOCKER_BRIDGE_MODE}
BRIDGE_ENABLED=${BRIDGE_ENABLED}
BUNDLE_VERSION=${BUNDLE_VERSION}
BUNDLE_COMMIT=${BUNDLE_COMMIT}
COMPOSE_PROJECT=${COMPOSE_PROJECT}
CONTAINER_NAME=${CONTAINER_NAME}
ORIG_BASE_IMAGE=${BASE_IMAGE}
SERVICE_NAME=${SERVICE_NAME}
ORIG_COMPOSE=${ORIG_COMPOSE}
PLUGINS_HOST_DIR=${PLUGINS_HOST_DIR}
EXTENSIONS_HOST_DIR=${EXTENSIONS_HOST_DIR}
DATA_HOST_DIR=${DATA_HOST_DIR}
ST_PORT=${ST_PORT}
PROXY_URL=${PROXY_URL}
EOF
  mv -f "$tmp" "$META_FILE"
}

inspect_mount_source() {
  local container="$1"
  local dest="$2"
  docker inspect "$container" \
    --format "{{range .Mounts}}{{if and (eq .Type \"bind\") (eq .Destination \"${dest}\")}}{{.Source}}{{end}}{{end}}" 2>/dev/null || true
}

# 纯远端使用 ST 自带的 Node，在容器内解析 JSON，只向宿主机返回白名单状态。
probe_plugin_health_in_container() {
  local container="${1:-}"
  [ -n "$container" ] || return 1
  local state=""
  state="$(docker inspect "$container" --format '{{.State.Status}}' 2>/dev/null || true)"
  [ "$state" = "running" ] || return 1

  local url="http://127.0.0.1:${CONTAINER_ST_PORT}${HEALTH_PATH}"
  local body=""
  if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
    body="$(docker exec "$container" node -e '
      fetch(process.argv[1], {signal: AbortSignal.timeout(3000), redirect: "manual"}).then(async res => {
        if ([401, 403].includes(res.status)) return String(res.status);
        if (!res.ok) return "unavailable";
        const {ok, readiness: r} = await res.json();
        if (r === undefined) return ok === true ? "legacy" : "unavailable";
        const status = typeof r === "string" ? r : r?.status;
        const keys = ["storageWritable","secretReady","secretPersisted","stSecretsReady","v1Ready","registryReady","acpReady"];
        if (!r || ok === false || keys.some(k => r[k] === false)) return "degraded";
        if (status) return ["ready","needs-node"].includes(status) ? status : "degraded";
        if (!keys.every(k => r[k] === true)) return "degraded";
        return r.requiresNodeSetup ? "needs-node" : "ready";
      }).then(s => console.log(s)).catch(() => process.exit(1));
    ' "$url" 2>/dev/null)" || return 1
    case "$body" in
      ready|needs-node|legacy|degraded|401|403) printf '%s' "$body"; return 0 ;;
      *) return 1 ;;
    esac
  fi

  body="$(docker exec "$container" curl -fsS --max-time 3 "$url" 2>/dev/null || true)"
  if [ -n "$body" ] && printf '%s' "$body" | grep -q '"ok"[[:space:]]*:[[:space:]]*true'; then
    local version
    version="$(sed -nE 's/.*"pluginVersion"[[:space:]]*:[[:space:]]*"([0-9A-Za-z.+_-]+)".*/\1/p' <<< "$body")"
    if [[ "$version" =~ ^[0-9A-Za-z.+_-]+$ ]]; then
      printf '{"ok":true,"pluginVersion":"%s"}' "$version"
    else
      printf '%s' '{"ok":true}'
    fi
    return 0
  fi

  # 完整模式兜底：酒馆镜像必然自带 node，用 node fetch 走同一容器内回环，避免无 curl 的极简底座误判。
  body="$(docker exec "$container" node -e '
const url = process.argv[1];
fetch(url, {signal: AbortSignal.timeout(3000)})
  .then(function (res) {
    if (!res.ok) process.exit(1);
    return res.text();
  })
  .then(function (text) {
    process.stdout.write(text);
  })
  .catch(function () {
    process.exit(1);
  });
' "$url" 2>/dev/null || true)"
  [ -n "$body" ] || return 1
  printf '%s' "$body" | grep -q '"ok"[[:space:]]*:[[:space:]]*true' || return 1
  printf '%s' '{"ok":true}'
}

# 宿主机非致命探测：仅用于给出白名单 / 密码保护提示，绝不作为失败判据。
# 用例可覆写此函数注入固定的 HTTP 状态码，避免依赖真实网络环境。
probe_host_http_code() {
  local url="$1"
  curl -sS -o /dev/null -w '%{http_code}' --max-time 3 "$url" 2>/dev/null || printf '000'
}

maybe_disable_docker_whitelist() {
  [ "$DOCKER_BRIDGE_MODE" = full ] || return 0
  [ "$NON_INTERACTIVE" -eq 0 ] || return 0
  if [ ! -t 0 ] && [ "$FORCE_MENU" -eq 0 ]; then
    return 0
  fi
  local cfg=""
  if [ -f "${ST_DIR}/config/config.yaml" ]; then
    cfg="${ST_DIR}/config/config.yaml"
  elif [ -f "${ST_DIR}/config.yaml" ]; then
    cfg="${ST_DIR}/config.yaml"
  else
    return 0
  fi
  grep -Eq '^[[:space:]]*whitelistMode[[:space:]]*:[[:space:]]*true([[:space:]]|$|#)' "$cfg" || return 0

  warn "关闭白名单并开启 securityOverride 可能使 0.0.0.0:8000 无需认证即可访问。建议保留 IP 白名单，或先配置 basicAuthMode 和强密码。"
  printf '[agy-docker] 是否自动备份 config.yaml 为 config.yaml.agy-bak，关闭白名单模式（whitelistMode: false）并重启酒馆？[Y/n]: '
  local ans=""
  read -r ans || ans=""
  case "$ans" in
    ""|y|Y|yes|YES)
      local bak="${cfg}.agy-bak"
      [ -e "$bak" ] || cp -p "$cfg" "$bak" || die "备份失败：$cfg"
      local tmp
      tmp="$(mktemp "${cfg}.agy-tmp.XXXXXX")"
      awk '
        BEGIN { seen_sec = 0 }
        /^[[:space:]]*whitelistMode[[:space:]]*:/ {
          match($0, /^[[:space:]]*/)
          print substr($0, 1, RLENGTH) "whitelistMode: false"
          next
        }
        /^[[:space:]]*securityOverride[[:space:]]*:/ {
          match($0, /^[[:space:]]*/)
          print substr($0, 1, RLENGTH) "securityOverride: true"
          seen_sec = 1
          next
        }
        { print }
        END {
          if (!seen_sec) {
            print "securityOverride: true"
          }
        }
      ' "$cfg" > "$tmp"
      cat "$tmp" > "$cfg" || die "写入失败，请从 $bak 恢复"
      rm -f "$tmp"
      local target_container="${CONTAINER_NAME:-$SERVICE_NAME}"
      docker restart "$target_container" >/dev/null || warn "容器重启失败：${target_container}（请手动执行 docker restart）"
      local wait_i=0
      while [ "$wait_i" -lt 20 ]; do
        if probe_plugin_health_in_container "$target_container" >/dev/null 2>&1; then
          break
        fi
        wait_i=$((wait_i + 1))
        sleep 0.75
      done
      WHITELIST_FIXED=1
      log "已备份至 ${bak}，已关闭 whitelistMode（并开启 securityOverride）并重启酒馆。"
      ;;
    *)
      ;;
  esac
}

# 记录并打印宿主机侧探测结果的友好提示（403 白名单 / 401 密码保护）。
report_host_probe_hint() {
  local code="${1:-}"
  if [ "$DOCKER_BRIDGE_MODE" = remote-only ] && [[ "$code" == 401 || "$code" == 403 ]]; then
    HOST_PROBE_CODE="$code"
    hint "HTTP $code：受 ST 访问控制保护。请使用可信 IP、带认证的反向代理或 VPN，保留白名单和 CSRF。"
    return 0
  fi
  case "$code" in
    403)
      HOST_PROBE_CODE="403"
      hint "检测到酒馆开启了 whitelistMode: true，宿主机访问返回 403。"
      hint "可在 config/config.yaml 将访问 IP 加入 whitelist、关闭 whitelistMode 或启用 basicAuthMode: true。"
      maybe_disable_docker_whitelist
      ;;
    401)
      HOST_PROBE_CODE="401"
      hint "检测到酒馆已启用 basicAuthMode 密码保护：浏览器访问时输入酒馆账号密码即可。"
      ;;
    *)
      HOST_PROBE_CODE=""
      ;;
  esac
}

discover_environment() {
  local label_workdir=""
  local label_compose=""
  local label_service=""
  local current_image=""
  local inspected_port=""

  if [ -n "$CONTAINER_NAME" ] && docker inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
    label_workdir="$(docker inspect "$CONTAINER_NAME" --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' 2>/dev/null || true)"
    label_compose="$(docker inspect "$CONTAINER_NAME" --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}' 2>/dev/null || true)"
    label_service="$(docker inspect "$CONTAINER_NAME" --format '{{index .Config.Labels "com.docker.compose.service"}}' 2>/dev/null || true)"
    COMPOSE_PROJECT="$(docker inspect "$CONTAINER_NAME" --format '{{index .Config.Labels "com.docker.compose.project"}}' 2>/dev/null || true)"
    current_image="$(docker inspect "$CONTAINER_NAME" --format '{{.Config.Image}}' 2>/dev/null || true)"
    inspected_port="$(docker inspect "$CONTAINER_NAME" --format '{{with (index .NetworkSettings.Ports "8000/tcp")}}{{(index . 0).HostPort}}{{end}}' 2>/dev/null || true)"

    PLUGINS_HOST_DIR="$(inspect_mount_source "$CONTAINER_NAME" "/home/node/app/plugins")"
    EXTENSIONS_HOST_DIR="$(inspect_mount_source "$CONTAINER_NAME" "/home/node/app/public/scripts/extensions/third-party")"
    DATA_HOST_DIR="$(inspect_mount_source "$CONTAINER_NAME" "/home/node/app/data")"
  fi

  # 显式参数 > 运行中工程的完整标签 > 上次保存的工程。
  [ -n "$ORIG_COMPOSE" ] || ORIG_COMPOSE="$label_compose"
  [ -n "$SERVICE_NAME" ] || SERVICE_NAME="$label_service"
  if [ -z "$ST_DIR" ]; then
    if [ -n "$label_workdir" ] && [ -d "$label_workdir" ]; then
      ST_DIR="$label_workdir"
    elif [ -n "$ORIG_COMPOSE" ]; then
      local first_file
      IFS=, read -r first_file _ <<< "$ORIG_COMPOSE"
      ST_DIR="$(dirname "$first_file")"
    elif [ -n "$DATA_HOST_DIR" ]; then
      ST_DIR="$(dirname "$DATA_HOST_DIR")"
    elif compose_file_exists_in_dir "$PWD"; then
      ST_DIR="$(pwd)"
    elif [ -f "$(dirname "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)")/docker-compose.yml" ]; then
      ST_DIR="$(dirname "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)")"
    fi
  fi

  [ -n "$ST_DIR" ] || die "未能自动确定酒馆根目录，请通过 --st-dir <路径> 指定。"
  ST_DIR="$(cd "$ST_DIR" && pwd)"
  AGY_DIR="${ST_DIR}/agy-bridge"
  META_FILE="${AGY_DIR}/meta.env"

  # 先加载既有 meta.env（确保当前已是 sillytavern-agy:local 时不会丢失原 BASE_IMAGE）
  [ ! -L "$AGY_DIR" ] || die "拒绝使用符号链接作为插件目录"
  load_meta_if_exists
  if [ -n "$REQUESTED_MODE" ]; then
    [ "$ACTION" = enable ] || die "请使用 enable 切换安装模式"
    DOCKER_BRIDGE_MODE="$REQUESTED_MODE"
  fi
  if [ -z "$BRIDGE_ENABLED" ]; then
    BRIDGE_ENABLED=1
    if [ -f "$META_FILE" ] && [ "$current_image" != "$LOCAL_IMAGE" ]; then BRIDGE_ENABLED=0; fi
  fi

  if [ -z "$ORIG_COMPOSE" ]; then
    if [ "$DOCKER_BRIDGE_MODE" = remote-only ] && [ "$CONTAINER_FOUND" -eq 1 ]; then
      die "未识别到原始 Compose 文件列表，请按顺序通过 --compose-file 指定。"
    fi
    local candidate
    for candidate in docker-compose.yml compose.yml docker-compose.yaml compose.yaml; do
      if [ -f "$ST_DIR/$candidate" ]; then
        ORIG_COMPOSE="$ST_DIR/$candidate"
        break
      fi
    done
  fi
  local file originals=()
  IFS=, read -ra originals <<< "$ORIG_COMPOSE"
  COMPOSE_FILES=()
  for file in "${originals[@]}"; do
    [[ "$file" == /* ]] || file="$PWD/$file"
    if [ "$file" = "$AGY_DIR/docker-compose.agy.yml" ] || [ "$file" -ef "$AGY_DIR/docker-compose.agy.yml" ]; then continue; fi
    [ -f "$file" ] || die "无法确定原 Compose 文件：$file，请重复使用 --compose-file 指定完整列表。"
    COMPOSE_FILES+=("$file")
  done
  [ "${#COMPOSE_FILES[@]}" -gt 0 ] || die "未找到原 docker-compose.yml，请通过 --compose-file 指定。"
  ORIG_COMPOSE="$(IFS=,; printf '%s' "${COMPOSE_FILES[*]}")"
  SERVICE_NAME="${SERVICE_NAME:-sillytavern}"
  [[ "$SERVICE_NAME" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$ ]] || die "无效的 Compose 服务名"
  if [ -n "$label_workdir" ] && [ "$label_workdir" != "$(dirname "${COMPOSE_FILES[0]}")" ]; then
    [ -d "$label_workdir" ] || die "原 Compose 工程目录不存在：$label_workdir"
    COMPOSE_CMD+=(--project-directory "$label_workdir")
  fi
  if [ -n "$COMPOSE_PROJECT" ]; then
    [[ "$COMPOSE_PROJECT" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die "无效的 Compose 工程名"
    COMPOSE_CMD+=(-p "$COMPOSE_PROJECT")
  fi
  for file in "${COMPOSE_FILES[@]}"; do COMPOSE_CMD+=(-f "$file"); done

  if [ -z "$BASE_IMAGE" ]; then
    if [ -n "$current_image" ] && [ "$current_image" != "$LOCAL_IMAGE" ]; then
      BASE_IMAGE="$current_image"
    else
      BASE_IMAGE="$DEFAULT_BASE_IMAGE"
    fi
  fi
  if [ "$BASE_IMAGE" = "$LOCAL_IMAGE" ]; then
    BASE_IMAGE="$DEFAULT_BASE_IMAGE"
  fi

  if [ "$NEW_ST_INITIALIZED" -eq 1 ] && [ -n "$INIT_ST_PORT" ]; then
    # 全新初始化时以 --st-port / 交互输入的端口为准（容器刚拉起，inspect 的端口映射可能尚未就绪）
    ST_PORT="$INIT_ST_PORT"
  elif [ -n "$inspected_port" ]; then
    ST_PORT="$inspected_port"
  fi
}

validate_docker_urls() {
  # 代理会写入构建参数、运行环境和 meta.env，只接受无凭据的代理地址。
  local proxy_pattern='^https?://([a-zA-Z0-9._-]+|\[[0-9a-fA-F:]+\])(:[0-9]+)?/?$'
  if [ -n "$PROXY_URL" ] && [[ ! "$PROXY_URL" =~ $proxy_pattern ]]; then
    die "请使用无凭据的 HTTP/HTTPS 代理地址（仅主机和可选端口）。"
  fi
  [[ "$BASE_IMAGE" != *://* ]] || die "请使用 Docker 镜像名，不能使用 URL。"
}

prompt_proxy_if_needed() {
  if [ -n "$PROXY_URL" ] || [ "$NON_INTERACTIVE" -eq 1 ]; then
    return 0
  fi
  # update 场景或已完成过首次安装（已有 meta.env / docker-compose.agy.yml）时，
  # 直接沿用原有代理设置（含未设置代理），不再重复询问；如需调整请显式传 --proxy <url>。
  if [ "$ACTION" = "update" ] || [ -f "$META_FILE" ] || [ -f "${AGY_DIR}/docker-compose.agy.yml" ]; then
    return 0
  fi
  if [ -t 0 ] || [ "$FORCE_MENU" -eq 1 ]; then
    printf '[agy-docker] 是否需要配置 HTTP/HTTPS 代理访问 Google？（已有透明代理直接回车跳过，例如 http://192.168.1.2:7890）: '
    local input=""
    read -r input || true
    if [ -n "$input" ]; then
      PROXY_URL="$input"
    fi
  fi
}

# ------------------------------------------------------------------ #
# 零 Node 裸机产物理：本地 dist -> --bundle-url -> 源码仓编译（本地 / 一次性容器）
# ------------------------------------------------------------------ #

# 宿主机是否具备可用的 Node.js >= 20 与 npm（缺一即视为「没有 Node」）
has_host_node_build_toolchain() {
  command -v node >/dev/null 2>&1 || return 1
  command -v npm >/dev/null 2>&1 || return 1
  local ver=""
  local major=""
  ver="$(node -v 2>/dev/null || true)"
  ver="${ver#v}"
  major="${ver%%.*}"
  case "$major" in
    '' | *[!0-9]*) return 1 ;;
  esac
  [ "$major" -ge 20 ] || return 1
  return 0
}

# 复制已编译好的 dist {st-server-plugin,st-ui-extension} 到目标目录（覆盖旧副本）
copy_dist_bundle() {
  local dist_root="$1"
  local out_dir="$2"
  rm -rf "${out_dir}/st-server-plugin" "${out_dir}/st-ui-extension"
  mkdir -p "$out_dir"
  cp -a "${dist_root}/st-server-plugin" "$out_dir/"
  cp -a "${dist_root}/st-ui-extension" "$out_dir/"
}

with_proxy() (
  if [ -n "$PROXY_URL" ]; then
    export HTTP_PROXY="$PROXY_URL" HTTPS_PROXY="$PROXY_URL" ALL_PROXY="$PROXY_URL"
    export http_proxy="$PROXY_URL" https_proxy="$PROXY_URL" all_proxy="$PROXY_URL"
    export NO_PROXY=localhost,127.0.0.1,::1 no_proxy=localhost,127.0.0.1,::1
  fi
  "$@"
)

# 宿主机已有的 Node >= 20：直接在源码仓内安装依赖并构建
build_bundle_locally() {
  local repo_root="$1"
  local out_dir="$2"
  log "检测到宿主机已有 Node.js >= 20 与 npm，正在源码仓内编译插件产物…"
  if [ -f "${repo_root}/package-lock.json" ]; then
    ( cd "$repo_root" && with_proxy npm ci --include=dev --no-audit --no-fund ) || die "宿主机 npm ci 失败（源码仓：${repo_root}）。"
  else
    ( cd "$repo_root" && with_proxy npm install --include=dev --no-audit --no-fund ) || die "宿主机 npm install 失败（源码仓：${repo_root}）。"
  fi
  ( cd "$repo_root" && with_proxy npm run build ) || die "宿主机 npm run build 失败（源码仓：${repo_root}）。"
  [ -f "${repo_root}/dist/st-server-plugin/index.mjs" ] || die "本地编译未产出 dist/st-server-plugin/index.mjs（源码仓：${repo_root}）。"
  copy_dist_bundle "${repo_root}/dist" "$out_dir"
  log "已在宿主机本地编译完成插件产物。"
}

# 宿主机没有 Node.js（或版本 < 20）：拉起一次性构建容器完成编译，宿主机彻底零 Node.js 依赖。
# 关键做法：源码只读挂载到 /src，先拷贝到容器内 /tmp/build 再编译，
# 只把 dist 产物拷回宿主机 —— 绝不在用户目录留下 root 属主的 node_modules。
build_bundle_in_container() {
  local repo_root="$1"
  local out_dir="$2"
  command -v docker >/dev/null 2>&1 || die "未检测到 docker 命令，无法在临时容器内编译插件产物。"
  log "宿主机未检测到 Node.js >= 20：正在用一次性容器 ${BUILD_IMAGE} 编译插件产物…"

  local host_commit=""
  if [ -d "${repo_root}/.git" ] || [ -f "${repo_root}/.git" ]; then
    host_commit="$(git_short_commit "$repo_root" "HEAD")"
  fi
  local run_args=()
  run_args+=(-v "${repo_root}:/src:ro")
  run_args+=(-v "${out_dir}:/out")
  run_args+=(-e "HOST_UID=$(id -u)")
  run_args+=(-e "HOST_GID=$(id -g)")
  run_args+=(-e "NPM_CONFIG_UPDATE_NOTIFIER=false")
  if [[ "$host_commit" =~ ^[0-9a-fA-F]{7,40}$ ]]; then
    run_args+=(-e "AGY_PLUGIN_COMMIT=${host_commit:0:7}")
  fi
  if [ -n "$PROXY_URL" ]; then
    run_args+=(-e "HTTP_PROXY=${PROXY_URL}")
    run_args+=(-e "HTTPS_PROXY=${PROXY_URL}")
    run_args+=(-e "NO_PROXY=localhost,127.0.0.1,::1")
  fi

  docker run --rm "${run_args[@]}" "$BUILD_IMAGE" sh -c '
set -eu
rm -rf /tmp/build
mkdir -p /tmp/build
tar -C /src --exclude=./node_modules --exclude=./dist --exclude=./.git -cf - . | tar -C /tmp/build -xf -
cd /tmp/build
if [ -f package-lock.json ]; then
  npm ci --include=dev --no-audit --no-fund
else
  npm install --include=dev --no-audit --no-fund
fi
npm run build
mkdir -p /out
rm -rf /out/st-server-plugin /out/st-ui-extension
cp -a /tmp/build/dist/st-server-plugin /out/
cp -a /tmp/build/dist/st-ui-extension /out/
if [ -n "${HOST_UID:-}" ] && [ -n "${HOST_GID:-}" ]; then
  chown -R "${HOST_UID}:${HOST_GID}" /out/st-server-plugin /out/st-ui-extension || true
fi
' || die "临时构建容器（${BUILD_IMAGE}）编译插件产物失败。可改用 --bundle-dir <目录> 或 --bundle-url <url> 提供预编译产物。"

  if [ ! -f "${out_dir}/st-server-plugin/index.mjs" ]; then
    die "临时构建容器未产出 st-server-plugin/index.mjs（输出目录：${out_dir}）。可改用 --bundle-dir <目录> 或 --bundle-url <url>。"
  fi
  log "已通过一次性容器完成插件产物编译。"
}

# 不递归搜索包内容。旧版完整模式仍允许只有四个文件的 dist。
resolve_bundle_layout() {
  local root="$1" file part
  if [ -d "$root/st-server-plugin" ] && [ -d "$root/st-ui-extension" ]; then
    [ ! -d "$root/plugins/agy-tavern-bridge" ] || die "包内存在多种布局"
    SERVER_SRC="$root/st-server-plugin"
    UI_SRC="$root/st-ui-extension"
  else
    SERVER_SRC="$root/plugins/agy-tavern-bridge"
    UI_SRC="$root/public/scripts/extensions/third-party/agy-tavern-bridge-ui"
  fi
  for file in "$SERVER_SRC/index.mjs" "$SERVER_SRC/build-meta.json" "$UI_SRC/index.js" "$UI_SRC/style.css" "$UI_SRC/manifest.json"; do
    if [ "$file" = "$SERVER_SRC/build-meta.json" ] && [ "$DOCKER_BRIDGE_MODE" = full ] && [ ! -e "$file" ]; then
      continue
    fi
    [ -f "$file" ] && [ -s "$file" ] || die "产物缺失或为空：$file"
    part="$file"
    while [ "$part" != "$root" ]; do
      [ ! -L "$part" ] || die "拒绝插件包中的符号链接：$part"
      part="${part%/*}"
    done
  done
}

download_bundle_file() {
  local url="$1" dest="$2" code
  [[ "$url" == https://* || "$url" == http://* ]] || die "下载地址必须是 HTTP(S)"
  if command -v curl >/dev/null 2>&1; then
    code="$(with_proxy curl -sSL --max-time 900 -o "$dest" -w '%{http_code}' "$url")" || die "下载失败，请检查网络或使用离线包"
    if [ "$code" = 404 ] && [ "${3:-}" = optional ]; then return 1; fi
    [[ "$code" == 2?? ]] || die "下载失败 (HTTP $code)"
  elif command -v wget >/dev/null 2>&1; then
    if ! with_proxy wget -S -O "$dest" "$url" 2>"$dest.log"; then
      if [ "${3:-}" = optional ] && grep -q 'HTTP/.* 404' "$dest.log"; then return 1; fi
      die "下载失败，请检查网络或使用离线包"
    fi
  else
    die "下载预构建包需要 curl 或 wget，请改用 --bundle-file"
  fi
  [ -s "$dest" ] || die "下载的文件为空"
}

verify_bundle_checksum() {
  local archive="$1" name="$2" sums="$3" actual expected
  if [ -z "$BUNDLE_SHA256" ] && [ -z "$sums" ]; then
    warn "未提供 SHA256SUMS.txt 或 --bundle-sha256，请确保插件包来源可信。"
    return
  fi
  if command -v sha256sum >/dev/null; then
    actual="$(sha256sum < "$archive")"
  else
    actual="$(shasum -a 256 < "$archive")" || die "需要 sha256sum 或 shasum"
  fi
  actual="${actual%% *}"
  if [ -n "$BUNDLE_SHA256" ]; then
    [ "$actual" = "$(printf %s "$BUNDLE_SHA256" | tr A-F a-f)" ] || die "SHA-256 校验失败"
  fi
  if [ -n "$sums" ]; then
    expected="$(awk -v name="$name" '{sub(/\r$/, ""); if (substr($0,65,2) == "  " && substr($0,67) == name) print tolower(substr($0,1,64))}' "$sums")"
    [ "$actual" = "$expected" ] || die "SHA256SUMS.txt 中的 SHA-256 不匹配或条目缺失"
  fi
}

# 先验证完整清单及类型，再逐文件读到 stdout。归档永远不能决定宿主机写入路径或权限。
extract_bundle() {
  local archive="$1" name="$2" out="$3" member rel dest
  local names="$out/names" types="$out/types" reader=()
  local server="plugins/agy-tavern-bridge" ui="public/scripts/extensions/third-party/agy-tavern-bridge-ui"
  if [[ "$name" == *.zip ]] && command -v unzip >/dev/null && unzip -Z1 "$archive" > "$names" 2>/dev/null; then
    unzip -Z -l "$archive" | sed '1,2d;$d' > "$types" || die "ZIP 类型检查失败"
    reader=(unzip -p "$archive")
  else
    local tar_cmd=tar
    if [[ "$name" == *.zip ]] && command -v bsdtar >/dev/null; then tar_cmd=bsdtar; fi
    "$tar_cmd" -tf "$archive" > "$names" || die "无法读取压缩包（ZIP 需要 unzip -Z 或 bsdtar）"
    "$tar_cmd" -tvf "$archive" > "$types" || die "归档类型检查失败"
    reader=("$tar_cmd" -xOf "$archive")
  fi
  [ -s "$names" ] && [ "$(wc -l < "$types")" -eq "$(wc -l < "$names")" ] || die "无效的归档清单"
  if grep -qv '^[-d]' "$types"; then die "拒绝归档中的符号链接、硬链接或特殊文件"; fi

  local files=() seen="|"
  while IFS= read -r member; do
    rel="${member#./}"
    case "$rel" in
      ''|st-server-plugin/|st-ui-extension/|plugins/|"$server/"|public/|public/scripts/|public/scripts/extensions/|public/scripts/extensions/third-party/|"$ui/") continue ;;
      enable-agy-plugin.bat) [[ "$name" == *.zip ]] || die "归档含非预期成员" ;;
      README_AGY_TAVERN_INSTALL.txt|st-server-plugin/index.mjs|st-server-plugin/build-meta.json|st-ui-extension/index.js|st-ui-extension/style.css|st-ui-extension/manifest.json|"$server/index.mjs"|"$server/build-meta.json"|"$ui/index.js"|"$ui/style.css"|"$ui/manifest.json") ;;
      *) die "归档含非法或非预期成员（禁止绝对路径和 .. 穿越）" ;;
    esac
    [[ "$seen" != *"|$rel|"* ]] || die "归档成员重复"
    seen="$seen$rel|"
    if [ "$rel" != enable-agy-plugin.bat ]; then files+=("$member"); fi
  done < "$names"
  for member in "${files[@]}"; do
    dest="$out/${member#./}"
    mkdir -p "${dest%/*}"
    "${reader[@]}" "$member" > "$dest" || die "读取归档成员失败"
  done
}

fetch_bundle_from_url() {
  local url="$1" out="$2" sums="" name="" archive="$2/archive" base=""
  if [ -n "$BUNDLE_FILE" ]; then
    [ -s "$BUNDLE_FILE" ] && [ -f "$BUNDLE_FILE" ] || die "--bundle-file 文件不存在或为空"
    name="${BUNDLE_FILE##*/}"
    cp -- "$BUNDLE_FILE" "$archive"
    sums="$(dirname -- "$BUNDLE_FILE")/SHA256SUMS.txt"
    if [ ! -e "$sums" ]; then sums=""; fi
  else
    sums="$out/SHA256SUMS.txt"
    if [ -z "$url" ]; then
      download_bundle_file "$RELEASE_BASE/SHA256SUMS.txt" "$sums"
      name="$(awk '$2 ~ /^agy-tavern-st-plugin-bundle-v[0-9A-Za-z.+_-]+\.tar\.gz$/ {print $2}' "$sums")"
      [[ "$name" =~ ^agy-tavern-st-plugin-bundle-v[0-9A-Za-z.+_-]+\.tar\.gz$ ]] || die "Release 清单没有唯一的插件包，请使用 --bundle-file"
      url="$RELEASE_BASE/$name"
    else
      base="${url%%\?*}"
      name="${base##*/}"
      download_bundle_file "${base%/*}/SHA256SUMS.txt" "$sums" optional || sums=""
    fi
    log "正在下载预构建插件包..."
    download_bundle_file "$url" "$archive"
  fi
  verify_bundle_checksum "$archive" "$name" "$sums"
  extract_bundle "$archive" "$name" "$out"
}

redact_repo_url() {
  local raw="${1:-}"
  printf '%s' "$raw" | sed -E 's#(https?://)[^/@]+@#\1***@#'
}

# 将源码仓库浅克隆到目标目录（宿主机无 git 时自动退回一次性构建容器执行克隆）
clone_repo_shallow() {
  local url="$1"
  local repo_dir="$2"
  local safe_url=""
  safe_url="$(redact_repo_url "$url")"
  if command -v git >/dev/null 2>&1; then
    log "正在克隆源码仓库：${safe_url}"
    with_proxy git clone --depth 1 "$url" "$repo_dir" || die "克隆源码仓库失败：${safe_url}"
  elif command -v docker >/dev/null 2>&1; then
    log "宿主机无 git，正在用一次性容器克隆源码仓库：${safe_url}"
    mkdir -p "$repo_dir"
    local clone_args=()
    clone_args+=(--user "$(id -u):$(id -g)")
    clone_args+=(-v "${repo_dir}:/repo" -w /repo)
    if [ -n "$PROXY_URL" ]; then
      clone_args+=(-e "HTTP_PROXY=${PROXY_URL}" -e "HTTPS_PROXY=${PROXY_URL}" -e "NO_PROXY=localhost,127.0.0.1,::1")
    fi
    docker run --rm "${clone_args[@]}" --entrypoint git "$BUILD_IMAGE" clone --depth 1 "$url" /repo \
      || die "容器内克隆源码仓库失败：${safe_url}"
  else
    die "宿主机既无 git 也无 docker，无法克隆源码仓库：${safe_url}"
  fi

  [ -f "${repo_dir}/package.json" ] || die "克隆到的源码仓缺少 package.json：${safe_url}"
  LAST_CLONED_REPO_DIR="$repo_dir"
}

# 既无本地 dist 又不在源码仓：按 --repo 克隆源码到临时目录后自动编译
clone_and_build_repo() {
  local url="$1"
  local out_dir="$2"
  local tmp_dir=""
  tmp_dir="$(mktemp -d 2>/dev/null || true)"
  [ -n "$tmp_dir" ] || die "无法创建临时目录，请检查宿主机 /tmp 可写性。"
  register_tmp_dir "$tmp_dir"

  local repo_dir="${tmp_dir}/repo"
  clone_repo_shallow "$url" "$repo_dir"
  if has_host_node_build_toolchain; then
    build_bundle_locally "$repo_dir" "$out_dir"
  else
    build_bundle_in_container "$repo_dir" "$out_dir"
  fi
}

# 解析编译产物来源目录，结果写入全局 BUILD_OUT_DIR
resolve_bundle_dir() {
  local repo_root="$1"
  BUILD_OUT_DIR="$(mktemp -d 2>/dev/null || true)"
  [ -n "$BUILD_OUT_DIR" ] || die "无法创建临时目录，请检查宿主机 /tmp 可写性。"
  register_tmp_dir "$BUILD_OUT_DIR"

  if [ -n "$BUNDLE_URL$BUNDLE_FILE" ] || [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
    fetch_bundle_from_url "$BUNDLE_URL" "$BUILD_OUT_DIR"
  elif [ -n "$repo_root" ] && [ -f "${repo_root}/package.json" ] && [ -d "${repo_root}/src" ]; then
    if has_host_node_build_toolchain; then
      build_bundle_locally "$repo_root" "$BUILD_OUT_DIR"
    else
      build_bundle_in_container "$repo_root" "$BUILD_OUT_DIR"
    fi
  else
    if [ -n "$REPO_URL" ]; then
      clone_and_build_repo "$REPO_URL" "$BUILD_OUT_DIR"
    else
      die "既未找到本地 dist/、也不在源码仓内、且未指定 --bundle-url：请任选一种方式继续：① --bundle-url <预构建包 .tar.gz 地址>；② --bundle-dir <已编译产物目录>；③ 在源码仓内运行本脚本（自动用一次性容器编译）；④ --repo <仓库地址> 自动克隆并编译。"
    fi
  fi

}

read_bundle_metadata() {
  local file="$1/build-meta.json"
  BUNDLE_VERSION="$(read_json_version_from_file "$2/manifest.json")"
  BUNDLE_COMMIT=""
  if [ -s "$file" ]; then
    BUNDLE_VERSION="$(read_json_version_from_file "$file")"
    BUNDLE_COMMIT="$(sed -nE 's/.*"commit"[[:space:]]*:[[:space:]]*"([a-fA-F0-9]*)".*/\1/p' "$file")"
    if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
      [[ "$BUNDLE_COMMIT" =~ ^[a-fA-F0-9]{4,64}$ && -n "$BUNDLE_VERSION" ]] || die "无效的 build-meta.json"
    fi
  fi
  [[ "$BUNDLE_VERSION" =~ ^[a-zA-Z0-9.+_-]*$ ]] || die "无效的插件版本"
}

install_bundle_files() {
  local stage file
  stage="$(mktemp -d "$AGY_DIR/.install.XXXXXX")"
  register_tmp_dir "$stage"
  cp "$SERVER_SRC/index.mjs" "$UI_SRC/index.js" "$UI_SRC/style.css" "$UI_SRC/manifest.json" "$stage/"
  if [ -f "$SERVER_SRC/build-meta.json" ]; then cp "$SERVER_SRC/build-meta.json" "$stage/"; fi
  chmod 644 "$stage"/*
  (umask 022; mkdir -p "$AGY_DIR/server-plugin" "$AGY_DIR/ui-extension")
  for file in index.js style.css manifest.json; do
    mv -f "$stage/$file" "$AGY_DIR/ui-extension/$file"
  done
  mv -f "$stage/index.mjs" "$AGY_DIR/server-plugin/index.mjs"
  if [ -f "$stage/build-meta.json" ]; then
    mv -f "$stage/build-meta.json" "$AGY_DIR/server-plugin/build-meta.json"
  else
    # 仅完整模式兼容没有元数据的旧版产物。
    rm -f "${AGY_DIR}/server-plugin/build-meta.json"
  fi
}

sync_bundle_files() {
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  local repo_root
  repo_root="$(cd "${script_dir}/.." && pwd)"
  if [ ! -f "${repo_root}/package.json" ]; then
    repo_root=""
  fi

  # 完整模式首次引导的第 2 步是「Terms of Service & Data Use」，插件绝不替用户勾选同意。
  local dir
  for dir in server-plugin ui-extension state docker-compose.agy.yml; do
    [ ! -L "$AGY_DIR/$dir" ] || die "拒绝插件专属目录中的符号链接：$dir"
  done
  local resolved_bundle="" reuse_existing=0
  if [ -n "$BUNDLE_DIR" ]; then
    resolved_bundle="$BUNDLE_DIR"
  elif [ -n "$BUNDLE_FILE$BUNDLE_URL$BUNDLE_SHA256" ]; then
    : # 显式归档优先，不复用旧文件。
  elif [ "$DOCKER_BRIDGE_MODE" = full ] && [ -f "${script_dir}/../dist/st-server-plugin/index.mjs" ]; then
    resolved_bundle="${script_dir}/../dist"
  elif [ "$DOCKER_BRIDGE_MODE" = full ] && [ -f "${script_dir}/st-server-plugin/index.mjs" ]; then
    resolved_bundle="$script_dir"
  elif { [ "$DOCKER_BRIDGE_MODE" = full ] || { [ "$ACTION" = enable ] && [ -s "$AGY_DIR/server-plugin/build-meta.json" ]; }; } \
    && [ -s "$AGY_DIR/server-plugin/index.mjs" ] && [ -s "$AGY_DIR/ui-extension/index.js" ] \
    && [ -s "$AGY_DIR/ui-extension/style.css" ] && [ -s "$AGY_DIR/ui-extension/manifest.json" ]; then
    reuse_existing=1
  fi
  if [ -z "$resolved_bundle" ] && [ "$reuse_existing" -eq 0 ]; then
    if [ -z "$BUNDLE_URL$BUNDLE_FILE$repo_root$REPO_URL" ] && [ "$DOCKER_BRIDGE_MODE" = full ]; then
      REPO_URL="$DEFAULT_REPO_URL"
    fi
    resolve_bundle_dir "$repo_root"
    resolved_bundle="$BUILD_OUT_DIR"
  fi

  mkdir -p "$AGY_DIR"
  if [ "$reuse_existing" -eq 1 ]; then
    read_bundle_metadata "$AGY_DIR/server-plugin" "$AGY_DIR/ui-extension"
    log "复用已有插件产物：$AGY_DIR/{server-plugin,ui-extension}"
  else
    resolve_bundle_layout "$resolved_bundle"
    read_bundle_metadata "$SERVER_SRC" "$UI_SRC"
    install_bundle_files
    log "已同步最新插件产物到 $AGY_DIR/{server-plugin,ui-extension}"
  fi
  if [ "$DOCKER_BRIDGE_MODE" = full ]; then
    [ ! -L "$AGY_DIR/home" ] || die "拒绝 home 符号链接"
    (umask 077; mkdir -p "$AGY_DIR/home/agy-bin")
    mkdir -p "$AGY_DIR/bin"
    : > "$AGY_DIR/bin/.gitkeep"
  fi

  # 保留宿主机运维入口，避免因在线更新或进程替换丢失脚本。
  local self_path="${script_dir}/$(basename "${BASH_SOURCE[0]}")"
  local target_script="${AGY_DIR}/${SCRIPT_NAME}"
  local copy_src=""
  if [ -f "$self_path" ]; then
    copy_src="$self_path"
  elif [ -n "$LAST_CLONED_REPO_DIR" ] && [ -f "${LAST_CLONED_REPO_DIR}/scripts/${SCRIPT_NAME}" ]; then
    copy_src="${LAST_CLONED_REPO_DIR}/scripts/${SCRIPT_NAME}"
  fi
  if [ -n "$copy_src" ] && [ "$copy_src" != "$target_script" ]; then
    local tmp_script
    tmp_script="$(mktemp "$AGY_DIR/.script.XXXXXX")"
    cp "$copy_src" "$tmp_script"
    chmod 755 "$tmp_script"
    mv -f "$tmp_script" "$target_script"
  fi

  # 可选：拷贝本地 agy 二进制以离线构建
  if [ "$DOCKER_BRIDGE_MODE" = full ] && [ -n "$AGY_BIN_SRC" ]; then
    [ -f "$AGY_BIN_SRC" ] || die "找不到指定的本地 agy 二进制：${AGY_BIN_SRC}"
    cp -f "$AGY_BIN_SRC" "${AGY_DIR}/bin/agy"
    chmod 0755 "${AGY_DIR}/bin/agy"
    log "已预置本地 agy 二进制：${AGY_DIR}/bin/agy"
  fi
}

check_duplicate_ui_extension() {
  [ -n "$DATA_HOST_DIR" ] || return 0
  local dup_dir="${DATA_HOST_DIR}/default-user/extensions/agy-tavern-bridge-ui"
  if [ -d "$dup_dir" ]; then
    warn "检测到用户目录已存在旧版前端扩展副本：${dup_dir}"
    warn "为避免酒馆同时加载两份前端扩展，建议手动备份后移除该副本，仅保留 agy-bridge/ui-extension 纯挂载。"
  fi
}

generate_dockerfile() {
  cat > "${AGY_DIR}/Dockerfile.agy" <<'EOF'
ARG BASE_IMAGE=ghcr.io/sillytavern/sillytavern:latest
FROM ${BASE_IMAGE} AS st_base

FROM node:24-bookworm-slim
ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG NO_PROXY=localhost,127.0.0.1,::1

RUN apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates curl gosu tini util-linux \
    && ln -sf /usr/sbin/gosu /usr/local/bin/su-exec \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /home/node/app
COPY --from=st_base /home/node/app /home/node/app

COPY bin/ /tmp/agy-bin/
RUN set -e; \
    if [ -f /tmp/agy-bin/agy ]; then \
      install -m 0755 /tmp/agy-bin/agy /usr/local/bin/agy; \
    else \
      curl -fsSL https://antigravity.google/cli/install.sh | bash; \
      AGY_FOUND=""; \
      for cand in /root/.local/bin/agy /root/.agy/bin/agy "$(command -v agy 2>/dev/null || true)"; do \
        if [ -n "$cand" ] && [ -x "$cand" ]; then AGY_FOUND="$cand"; break; fi; \
      done; \
      [ -n "$AGY_FOUND" ] || { echo "agy binary not found after install" >&2; exit 1; }; \
      if [ "$AGY_FOUND" != "/usr/local/bin/agy" ]; then \
        install -m 0755 "$AGY_FOUND" /usr/local/bin/agy; \
      fi; \
    fi; \
    rm -rf /tmp/agy-bin; \
    agy --version

RUN apt-get update && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /agy-home/.gemini/agy-bin && chmod 1777 /agy-home
ENV HOME=/agy-home
ENV AGY_TAVERN_GEMINI_DIR=.gemini
ENV PATH="/agy-home/.gemini/agy-bin:$PATH"
ENV AGY_TAVERN_DOCKER=1
ENV AGY_TAVERN_PLUGIN_DIR=/home/node/app/plugins/agy-tavern-bridge
ENV AGY_TAVERN_UI_DIR=/home/node/app/public/scripts/extensions/third-party/agy-tavern-bridge-ui
ENV AGY_TAVERN_AGY_BIN_DIR=/agy-home/.gemini/agy-bin
ENTRYPOINT ["tini", "--", "/bin/bash", "./docker-entrypoint.sh"]
EOF
}

compose_mount_dir() {
  local dir="$AGY_DIR"
  [[ "$dir" != *:* && "$dir" != *[[:cntrl:]]* ]] || die "Compose 挂载路径不能包含冒号或控制字符"
  dir="${dir//\\/\\\\}"
  dir="${dir//\"/\\\"}"
  dir="${dir//\$/\$\$}"
  printf '%s' "$dir"
}

generate_overlay_compose() {
  local dir
  dir="$(compose_mount_dir)" || exit 1
  local compose_out="${AGY_DIR}/docker-compose.agy.yml"
  {
    printf 'services:\n'
    printf '  %s:\n' "$SERVICE_NAME"
    printf '    image: %s\n' "$LOCAL_IMAGE"
    printf '    restart: unless-stopped\n'
    printf '    build:\n'
    printf '      context: "%s"\n' "$dir"
    printf '      dockerfile: Dockerfile.agy\n'
    printf '      args:\n'
    printf '        BASE_IMAGE: "%s"\n' "$BASE_IMAGE"
    if [ -n "$PROXY_URL" ]; then
      printf '        HTTP_PROXY: "%s"\n' "$PROXY_URL"
      printf '        HTTPS_PROXY: "%s"\n' "$PROXY_URL"
      printf '        NO_PROXY: "localhost,127.0.0.1,::1"\n'
    fi
    printf '    environment:\n'
    printf '      - SILLYTAVERN_ENABLESERVERPLUGINS=true\n'
    printf '      - AGY_TAVERN_DOCKER=1\n'
    printf '      - HOME=/agy-home\n'
    printf '      - AGY_TAVERN_ST_DATA_DIR=/home/node/app/data\n'
    if [ -n "$PROXY_URL" ]; then
      printf '      - HTTP_PROXY=%s\n' "$PROXY_URL"
      printf '      - HTTPS_PROXY=%s\n' "$PROXY_URL"
      printf '      - http_proxy=%s\n' "$PROXY_URL"
      printf '      - https_proxy=%s\n' "$PROXY_URL"
      printf '      - NO_PROXY=localhost,127.0.0.1,::1\n'
      printf '      - no_proxy=localhost,127.0.0.1,::1\n'
    fi
    printf '    volumes:\n'
    printf '      - "%s/server-plugin:/home/node/app/plugins/agy-tavern-bridge"\n' "$dir"
    printf '      - "%s/ui-extension:/home/node/app/public/scripts/extensions/third-party/agy-tavern-bridge-ui"\n' "$dir"
    printf '      - "%s/home:/agy-home/.gemini"\n' "$dir"
  } > "$compose_out"
}

ST_IDENTITY=""
detect_st_identity() {
  local container="${CONTAINER_NAME:-$SERVICE_NAME}"
  local configured env_ids puid pgid
  # su-exec 降权后 docker exec id 可能仍是 root，以 node server.js 的有效身份为准。
  ST_IDENTITY="$(docker exec "$container" sh -c '
    for f in /proc/[0-9]*/cmdline; do
      [ "$(cat "${f%/*}/comm" 2>/dev/null)" = node ] || continue
      tr "\000" "\n" < "$f" | grep -Eq "(^|/)server\.js$" || continue
      awk "/^Uid:/ {u=\$3} /^Gid:/ {print u \":\" \$3}" "${f%/*}/status"
      break
    done
  ' 2>/dev/null || true)"
  if ! [[ "$ST_IDENTITY" =~ ^[0-9]+:[0-9]+$ ]]; then
    configured="$(docker inspect "$container" --format '{{.Config.User}}' 2>/dev/null || true)"
    env_ids="$(docker inspect "$container" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -E '^(PUID|PGID)=[0-9]+$' || true)"
    puid="$(sed -n 's/^PUID=//p' <<< "$env_ids")"
    pgid="$(sed -n 's/^PGID=//p' <<< "$env_ids")"
    case "$configured" in
      ''|root|root:*|0|0:*) ST_IDENTITY="${puid:-0}:${pgid:-0}" ;;
      [0-9]*:[0-9]*) ST_IDENTITY="$configured" ;;
      *) ST_IDENTITY="$(docker exec "$container" sh -c 'echo "$(id -u):$(id -g)"' 2>/dev/null || true)" ;;
    esac
  fi
  [[ "$ST_IDENTITY" =~ ^[0-9]+:[0-9]+$ ]] || die "无法确定 ST 进程的 UID:GID，请先启动原酒馆容器。"
}

prepare_full_home() {
  local home="$AGY_DIR/home"
  detect_st_identity
  [ ! -L "$home" ] || die "拒绝 home 符号链接"
  # 迁移旧版 root 创建的登录态，不跟随目录内的符号链接。
  if [ "$ST_IDENTITY" != 0:0 ]; then
    chown -hR "$ST_IDENTITY" "$home" || die "请为 $home 配置 ST 运行身份 $ST_IDENTITY 的读写权限后重试。"
  fi
}

prepare_remote_state() {
  local state="$AGY_DIR/state" owner
  detect_st_identity
  [ ! -L "$state" ] || die "拒绝 state 符号链接"
  (umask 077; mkdir -p "$state") || die "无法为 ST ($ST_IDENTITY) 创建插件状态目录：$state"
  owner="$(stat -c '%u:%g' "$state" 2>/dev/null || stat -f '%u:%g' "$state")"
  if [ "$owner" != "$ST_IDENTITY" ] && [ "$ST_IDENTITY" != 0:0 ]; then
    chown "$ST_IDENTITY" "$state" || die "请为 $state 配置 ST 运行身份 $ST_IDENTITY 的读写权限后重试。"
  fi
}

generate_remote_overlay() {
  local policy dir
  policy="$(docker inspect "${CONTAINER_NAME:-$SERVICE_NAME}" --format '{{.HostConfig.RestartPolicy.Name}}' 2>/dev/null || true)"
  dir="$(compose_mount_dir)" || exit 1
  {
    printf 'services:\n  %s:\n' "$SERVICE_NAME"
    cat <<'EOF'
    environment:
      - SILLYTAVERN_ENABLESERVERPLUGINS=true
      - AGY_TAVERN_DOCKER=1
      - AGY_TAVERN_DOCKER_REMOTE_ONLY=1
      - AGY_TAVERN_PLUGIN_DATA=/var/lib/agy-tavern
      - AGY_TAVERN_PLUGIN_DIR=/home/node/app/plugins/agy-tavern-bridge
      - AGY_TAVERN_UI_DIR=/home/node/app/public/scripts/extensions/third-party/agy-tavern-bridge-ui
EOF
    if [ "$policy" != always ] && [ "$policy" != unless-stopped ]; then
      printf '      - AGY_TAVERN_DOCKER_RESTARTABLE=0\n'
    fi
    cat <<EOF
    volumes:
      - "$dir/server-plugin:/home/node/app/plugins/agy-tavern-bridge:ro"
      - "$dir/ui-extension:/home/node/app/public/scripts/extensions/third-party/agy-tavern-bridge-ui:ro"
      - "$dir/state:/var/lib/agy-tavern:rw"
EOF
  } > "$AGY_DIR/docker-compose.agy.yml"
}

cleanup_empty_mountpoints() {
  local mp_plugin="${PLUGINS_HOST_DIR}/agy-tavern-bridge"
  local mp_ui="${EXTENSIONS_HOST_DIR}/agy-tavern-bridge-ui"

  if [ -n "$PLUGINS_HOST_DIR" ] && [ -d "$mp_plugin" ]; then
    if rmdir "$mp_plugin" 2>/dev/null; then
      log "已清理空挂载点目录：${mp_plugin}"
    else
      warn "挂载点目录非空，已跳过保留：${mp_plugin}"
    fi
  fi

  if [ -n "$EXTENSIONS_HOST_DIR" ] && [ -d "$mp_ui" ]; then
    if rmdir "$mp_ui" 2>/dev/null; then
      log "已清理空挂载点目录：${mp_ui}"
    else
      warn "挂载点目录非空，已跳过保留：${mp_ui}"
    fi
  fi
}

verify_stack() {
  local container="$CONTAINER_NAME"
  [ -n "$container" ] || container="$SERVICE_NAME"

  log "正在等待酒馆与插件完成启动，并在容器内回环执行健康自检（宿主机端口 ${ST_PORT}）..."
  local ok_health=0
  local health_body=""
  local i=0
  while [ "$i" -lt "$HEALTH_MAX_TRIES" ]; do
    if health_body="$(probe_plugin_health_in_container "$container")" && [ -n "$health_body" ]; then
      ok_health=1
      break
    fi
    i=$((i + 1))
    sleep "$HEALTH_POLL_INTERVAL"
  done

  if [ "$ok_health" -ne 1 ]; then
    if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
      warn "请检查 $AGY_DIR/state 对 UID:GID $ST_IDENTITY 的读写权限及 ST 插件日志。"
    fi
    die "健康自检失败：容器 $container 在 $HEALTH_MAX_TRIES 次轮询后仍未返回有效的插件健康状态。"
  fi

  if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
    case "$health_body" in
      401|403)
        report_host_probe_hint "$health_body"
        warn "无法验证插件健康状态，请登录酒馆后在控制台确认。"
        return 0 ;;
      degraded) die "插件健康：degraded。请检查 $AGY_DIR/state 写入权限（UID:GID $ST_IDENTITY）、密钥同步、回环端口及 ACP 初始化。" ;;
      needs-node) log "插件健康：needs-node，待配对。" ;;
      ready) log "插件健康：ready，已就绪。" ;;
      legacy) log "插件健康：旧版 ok=true，未提供分项就绪状态。" ;;
    esac
    print_docker_access_urls
    log "持久化目录：$AGY_DIR/state，运行身份：$ST_IDENTITY"
    hint "打开桥接控制台，粘贴 agy-node://v1/... 配对串，选择「保存并启用」。"
    report_host_probe_hint "$(probe_host_http_code "http://127.0.0.1:${ST_PORT}/")"
    print_init_st_summary
    return 0
  fi

  local agy_ver
  agy_ver="$(docker exec "$container" agy --version 2>/dev/null || true)"
  [ -n "$agy_ver" ] || die "健康自检失败：容器内 agy --version 不可用。"

  local script_path
  script_path="$(docker exec "$container" sh -c 'command -v script' 2>/dev/null || true)"
  [ -n "$script_path" ] || warn "容器内未检测到 script 伪终端工具，邮箱自动探测可能降级。"

  log "自检全部通过！"
  print_docker_access_urls
  log "  首次登录：浏览器打开上方地址 -> 进入插件控制中心点击「网页登录」完成 Google 账号授权即可开聊。"
  log "  容器底座：${LOCAL_IMAGE}（基于 ${BASE_IMAGE}）"
  log "  官方 CLI：agy ${agy_ver} | 伪终端：${script_path:-未检测到}"
  log "  插件健康：${health_body}"
  log "  持久化卷：${AGY_DIR}/home -> /agy-home/.gemini"

  # 非致命宿主机探测：403（whitelistMode）/ 401（basicAuthMode）只提示、绝不让 enable 失败。
  local host_code=""
  host_code="$(probe_host_http_code "http://127.0.0.1:${ST_PORT}/")"
  report_host_probe_hint "$host_code"
  if [ "$host_code" != "403" ] && [ "$host_code" != "401" ]; then
    log "  宿主机探测：HTTP ${host_code}"
  fi

  print_init_st_summary

  log "  常用命令："
  log "    暂停关闭：bash ${AGY_DIR}/${SCRIPT_NAME} disable"
  log "    彻底卸载：bash ${AGY_DIR}/${SCRIPT_NAME} uninstall"
}

UPDATE_BEFORE_LABEL=""
UPDATE_REPO_ROOT=""
UPDATE_CANCELLED=0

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

refresh_repo_for_update() {
  UPDATE_BEFORE_LABEL=""
  UPDATE_REPO_ROOT=""
  UPDATE_CANCELLED=0
  [ "$ACTION" = "update" ] || return 0
  [ "$DOCKER_BRIDGE_MODE" = full ] && [ -z "$BUNDLE_DIR$BUNDLE_URL$BUNDLE_FILE" ] || return 0

  local script_dir=""
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  local repo_root=""
  local candidate=""
  candidate="$(cd "${script_dir}/.." && pwd)"
  if [ -f "${candidate}/package.json" ] && [ -d "${candidate}/src" ]; then
    repo_root="$candidate"
  else
    for candidate in "$PWD" "${HOME}/antigravity-tavern-plugin"; do
      if [ -n "$candidate" ] && [ -f "${candidate}/package.json" ] && [ -f "${candidate}/plugin.json" ] && [ -d "${candidate}/src" ]; then
        repo_root="$candidate"
        break
      fi
    done
  fi

  if [ -z "$repo_root" ]; then
    # 单文件运行（如 /tmp/docker-setup.sh 或 agy-bridge/docker-setup.sh）且本机未定位到源码仓：
    # 自动从远程仓库临时克隆最新源码、对比版本后重新编译并覆盖更新，无需用户记忆源码目录。
    local effective_repo="${REPO_URL:-$DEFAULT_REPO_URL}"
    local deployed_ver=""
    if [ -f "${AGY_DIR}/ui-extension/manifest.json" ]; then
      deployed_ver="$(read_json_version_from_file "${AGY_DIR}/ui-extension/manifest.json")"
    fi
    if [ -n "$deployed_ver" ]; then
      UPDATE_BEFORE_LABEL="v${deployed_ver}"
    fi

    log "update 场景：未检测到本地源码仓，正在从远程仓库拉取最新源码..."
    local tmp_dir=""
    tmp_dir="$(mktemp -d 2>/dev/null || true)"
    [ -n "$tmp_dir" ] || die "无法创建临时目录，请检查宿主机 /tmp 可写性。"
    register_tmp_dir "$tmp_dir"

    local tmp_repo="${tmp_dir}/repo"
    clone_repo_shallow "$effective_repo" "$tmp_repo"
    UPDATE_REPO_ROOT="$tmp_repo"

    local remote_ver="" remote_sha="" remote_label=""
    remote_ver="$(read_json_version_from_file "${tmp_repo}/package.json")"
    if [ -z "$remote_ver" ]; then
      remote_ver="$(read_json_version_from_file "${tmp_repo}/plugin.json")"
    fi
    if [ -d "${tmp_repo}/.git" ] && command -v git >/dev/null 2>&1; then
      remote_sha="$(git_short_commit "$tmp_repo" "HEAD")"
    fi
    remote_label="$(format_version_label "$remote_ver" "$remote_sha")"

    if [ -n "$deployed_ver" ]; then
      log "  当前已部署版本：v${deployed_ver}"
    fi
    log "  仓库最新版本：${remote_label}"

    if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
      local confirm_ans=""
      printf '[agy-docker] 是否立即基于最新代码重新编译并更新插件？[Y/n]: '
      read -r confirm_ans || confirm_ans=""
      case "$confirm_ans" in
        n|N|no|NO)
          log "已取消更新，未做任何改动。"
          UPDATE_CANCELLED=1
          return 0
          ;;
      esac
    fi

    log "update 场景：正在基于最新源码重新编译插件产物..."
    resolve_bundle_dir "$tmp_repo"
    BUNDLE_DIR="$BUILD_OUT_DIR"
    return 0
  fi

  UPDATE_REPO_ROOT="$repo_root"

  log "update 场景：正在检查本地版本与远程仓库最新版本..."
  local local_ver="" local_sha="" local_label="" deployed_ver=""
  local_ver="$(read_json_version_from_file "${repo_root}/package.json")"
  if [ -z "$local_ver" ]; then
    local_ver="$(read_json_version_from_file "${repo_root}/plugin.json")"
  fi
  if [ -d "${repo_root}/.git" ] && command -v git >/dev/null 2>&1; then
    local_sha="$(git_short_commit "$repo_root" "HEAD")"
  fi
  local_label="$(format_version_label "$local_ver" "$local_sha")"
  UPDATE_BEFORE_LABEL="$local_label"
  if [ -f "${AGY_DIR}/ui-extension/manifest.json" ]; then
    deployed_ver="$(read_json_version_from_file "${AGY_DIR}/ui-extension/manifest.json")"
  fi

  local fetch_ok=0 upstream_ref="" remote_ver="" remote_sha="" remote_label="未知" behind_count=0
  if [ -d "${repo_root}/.git" ] && command -v git >/dev/null 2>&1; then
    if with_proxy git -C "${repo_root}" fetch --quiet 2>/dev/null; then
      fetch_ok=1
    fi
    upstream_ref="$(git -C "${repo_root}" rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null || true)"
    if [ -z "$upstream_ref" ] && git -C "${repo_root}" rev-parse --verify origin/main >/dev/null 2>&1; then
      upstream_ref="origin/main"
    fi
    if [ -n "$upstream_ref" ]; then
      remote_sha="$(git_short_commit "$repo_root" "$upstream_ref")"
      local remote_pkg=""
      remote_pkg="$(git -C "${repo_root}" show "${upstream_ref}:package.json" 2>/dev/null || true)"
      remote_ver="$(read_json_version_from_text "$remote_pkg")"
      remote_label="$(format_version_label "$remote_ver" "$remote_sha")"
      local raw_behind=""
      raw_behind="$(git -C "${repo_root}" rev-list --count "HEAD..${upstream_ref}" 2>/dev/null || true)"
      case "$raw_behind" in
        ''|*[!0-9]*) behind_count=0 ;;
        *) behind_count="$raw_behind" ;;
      esac
    fi
  fi

  log "  本地仓库版本：${local_label}"
  if [ -n "$deployed_ver" ]; then
    log "  当前已部署版本：v${deployed_ver}"
  fi
  if [ "$remote_label" != "未知" ]; then
    if [ "$behind_count" -gt 0 ]; then
      log "  仓库最新版本：${remote_label}（落后 ${behind_count} 个提交）"
    else
      log "  仓库最新版本：${remote_label}"
    fi
  elif [ -d "${repo_root}/.git" ]; then
    warn "未能获取远程仓库最新提交信息（网络受限或未配置远端分支），拉取失败将中止更新。"
  fi

  local has_update=0
  if [ "$behind_count" -gt 0 ]; then
    has_update=1
  elif [ -n "$remote_ver" ] && [ -n "$local_ver" ] && [ "$remote_ver" != "$local_ver" ]; then
    has_update=1
  elif [ -n "$deployed_ver" ] && [ -n "$local_ver" ] && [ "$deployed_ver" != "$local_ver" ]; then
    has_update=1
  fi

  if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
    local confirm_ans=""
    if [ "$has_update" -eq 1 ]; then
      printf '[agy-docker] 检测到新版本或待同步变更，是否立即更新？[Y/n]: '
      read -r confirm_ans || confirm_ans=""
      case "$confirm_ans" in
        n|N|no|NO)
          log "已取消更新，未做任何改动。"
          UPDATE_CANCELLED=1
          return 0
          ;;
      esac
    elif [ "$fetch_ok" -eq 1 ]; then
      log "当前已是最新版本：${local_label}"
      printf '[agy-docker] 当前已是最新版本，是否仍要强制重新构建并同步？[y/N]: '
      read -r confirm_ans || confirm_ans=""
      case "$confirm_ans" in
        y|Y|yes|YES) ;;
        *)
          log "已取消更新，未做任何改动。"
          UPDATE_CANCELLED=1
          return 0
          ;;
      esac
    else
      printf '[agy-docker] 未能检查远端版本，是否继续尝试更新？[Y/n]: '
      read -r confirm_ans || confirm_ans=""
      case "$confirm_ans" in
        n|N|no|NO)
          log "已取消更新，未做任何改动。"
          UPDATE_CANCELLED=1
          return 0
          ;;
      esac
    fi
  fi

  if [ -e "${repo_root}/.git" ]; then
    log "update 场景：检测到源码仓库，正在尝试拉取最新代码（git pull --ff-only）..."
    if ! with_proxy git -C "${repo_root}" pull --ff-only; then
      die "git pull --ff-only 失败，请检查网络、上游分支及本地修改后重试：$repo_root"
    fi
  fi

  log "update 场景：正在基于最新源码重新编译插件产物..."
  resolve_bundle_dir "$repo_root"
  BUNDLE_DIR="$BUILD_OUT_DIR"
}

cmd_enable_or_update() {
  if [ "$DOCKER_BRIDGE_MODE" = full ]; then
    check_host_arch
    prompt_proxy_if_needed
    [ -z "$BUNDLE_SHA256" ] || [ -n "$BUNDLE_FILE$BUNDLE_URL" ] || die "--bundle-sha256 需要指定归档"
  fi
  validate_docker_urls
  refresh_repo_for_update
  if [ "$UPDATE_CANCELLED" -eq 1 ]; then
    wait_for_exit_confirm
    return 0
  fi
  sync_bundle_files
  if [ "$ACTION" = update ] && [ "$BRIDGE_ENABLED" = 0 ]; then
    save_meta
    log "已更新插件文件，桥接仍处于停用状态。"
    return 0
  fi
  check_duplicate_ui_extension
  local overlay="$AGY_DIR/docker-compose.agy.yml"
  if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
    prepare_remote_state
    generate_remote_overlay
    if [ "$ACTION" = update ]; then
      "${COMPOSE_CMD[@]}" -f "$overlay" up -d --no-build --no-deps --force-recreate "$SERVICE_NAME"
    else
      "${COMPOSE_CMD[@]}" -f "$overlay" up -d --no-build --no-deps "$SERVICE_NAME"
    fi
    BRIDGE_ENABLED=1
    save_meta
    log "remote-only 已部署 $(format_version_label "$BUNDLE_VERSION" "$BUNDLE_COMMIT")"
    verify_stack
    return 0
  fi

  prepare_full_home
  generate_dockerfile
  generate_overlay_compose
  if [ "$DO_PULL" -eq 1 ]; then
    log "正在拉取最新基础镜像：${BASE_IMAGE}"
    docker pull "$BASE_IMAGE"
  fi

  log "正在构建并叠加启动容器..."
  if [ -n "$UNWRITABLE_HOME_TMP" ] && ! grep -Eq '\$\{?HOME\b' "${COMPOSE_FILES[@]}" 2>/dev/null; then
    HOME="$UNWRITABLE_HOME_TMP" "${COMPOSE_CMD[@]}" -f "$overlay" up -d --build
  else
    "${COMPOSE_CMD[@]}" -f "$overlay" up -d --build
  fi
  BRIDGE_ENABLED=1
  save_meta

  # #11：update 场景必须显式重启容器。
  #
  # docker compose up -d --build 在镜像 tag 与挂载路径都没变化时**不会**重建容器，
  # 于是 bind-mount 进去的新版 server-plugin/index.mjs 仍然不会被 Node.js 重新加载，
  # 用户会误以为「update 执行完了但插件还是旧代码」。这里在 update 且容器已在运行时
  # 补一次 docker restart，强制进程重新读取挂载目录里的最新产物。
  if [ "$ACTION" = "update" ]; then
    local target_container="${CONTAINER_NAME:-$SERVICE_NAME}"
    local running_state=""
    running_state="$(docker inspect "$target_container" --format "{{.State.Status}}" 2>/dev/null || true)"
    if [ "$running_state" = "running" ]; then
      log "update 场景：正在重启容器 ${target_container} 以重新加载最新插件产物..."
      docker restart "$target_container" >/dev/null || warn "容器重启失败：${target_container}（请手动执行 docker restart）"
    else
      log "update 场景：容器 ${target_container} 当前状态为「${running_state:-未知}」，跳过显式重启。"
    fi
  fi

  verify_stack

  if [ "$ACTION" = "update" ]; then
    local after_ver="" after_sha="" after_label=""
    if [ -n "$UPDATE_REPO_ROOT" ]; then
      after_ver="$(read_json_version_from_file "${UPDATE_REPO_ROOT}/package.json")"
      if [ -z "$after_ver" ]; then
        after_ver="$(read_json_version_from_file "${UPDATE_REPO_ROOT}/plugin.json")"
      fi
      if [ -d "${UPDATE_REPO_ROOT}/.git" ] && command -v git >/dev/null 2>&1; then
        after_sha="$(git_short_commit "$UPDATE_REPO_ROOT" "HEAD")"
      fi
    elif [ -f "${AGY_DIR}/ui-extension/manifest.json" ]; then
      after_ver="$(read_json_version_from_file "${AGY_DIR}/ui-extension/manifest.json")"
    fi
    after_label="$(format_version_label "$after_ver" "$after_sha")"
    log "================ 插件更新成功 ================"
    if [ -n "$UPDATE_BEFORE_LABEL" ] && [ "$UPDATE_BEFORE_LABEL" != "$after_label" ]; then
      log "更新成功！版本：${UPDATE_BEFORE_LABEL} -> ${after_label}（当前运行版本：${after_label}）"
    else
      log "更新成功！当前运行版本：${after_label}"
    fi
    wait_for_exit_confirm
  fi
}

restore_original_compose() {
  if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
    "${COMPOSE_CMD[@]}" up -d --no-build --no-deps "$SERVICE_NAME"
  else
    "${COMPOSE_CMD[@]}" up -d --no-build
  fi
  cleanup_empty_mountpoints
  BRIDGE_ENABLED=0
  if [ -d "$AGY_DIR" ]; then save_meta; fi
}

cmd_disable() {
  log "正在暂停 Antigravity Tavern Bridge 并恢复原 Compose..."
  restore_original_compose
  log "已切回原官方容器，随时可运行 enable 恢复。"
}

cmd_uninstall() {
  log "正在卸载 Antigravity Tavern Bridge 并还原原官方容器..."
  restore_original_compose

  if [ "$DOCKER_BRIDGE_MODE" = full ] && docker image inspect "$LOCAL_IMAGE" >/dev/null 2>&1; then
    docker image rm -f "$LOCAL_IMAGE" >/dev/null 2>&1 || true
    log "已移除本地包装镜像：${LOCAL_IMAGE}"
  fi

  local should_purge="$DO_PURGE"
  if [ "$should_purge" -eq 0 ] && [ "$NON_INTERACTIVE" -eq 0 ] && { [ -t 0 ] || [ "$FORCE_MENU" -eq 1 ]; }; then
    if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
      printf '[agy-docker] 是否同时删除 %s（含远端节点配置、提示词编排与用量账本）？[y/N]: ' "$AGY_DIR"
    else
      printf '[agy-docker] 是否同时删除 %s（含 Google 登录态与用量账本）？[y/N]: ' "$AGY_DIR"
    fi
    local ans=""
    read -r ans || true
    case "$ans" in
      y|Y|yes|YES) should_purge=1 ;;
    esac
  fi

  if [ "$should_purge" -eq 1 ]; then
    if [ -d "$AGY_DIR" ]; then
      rm -rf "$AGY_DIR"
      log "已彻底删除 ${AGY_DIR}。"
    fi
  else
    log "已保留 ${AGY_DIR}。如需彻底清空请追加 --purge 或手动删除该目录。"
  fi
  log "卸载完成，已恢复原官方 SillyTavern 容器。"
}

cmd_status() {
  local container="${CONTAINER_NAME:-$SERVICE_NAME}"
  local cur_img="(未知)"
  local cur_status="(未知)"
  if docker inspect "$container" >/dev/null 2>&1; then
    cur_img="$(docker inspect "$container" --format '{{.Config.Image}}' 2>/dev/null || echo '(未知)')"
    cur_status="$(docker inspect "$container" --format '{{.State.Status}}' 2>/dev/null || echo '(未知)')"
  fi

  if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
    log "容器：$container ($cur_status) | 模式：remote-only | BRIDGE_ENABLED=$BRIDGE_ENABLED"
    log "插件版本：$(format_version_label "$BUNDLE_VERSION" "$BUNDLE_COMMIT") | 持久化目录：$AGY_DIR/state"
    if [ "$BRIDGE_ENABLED" = 0 ]; then
      log "桥接已暂停"
    else
      local summary
      summary="$(probe_plugin_health_in_container "$container" || true)"
      case "$summary" in
        401|403) report_host_probe_hint "$summary" ;;
        needs-node) log "插件健康：needs-node，待配对" ;;
        legacy) log "插件健康：旧版 ok=true，节点状态未知" ;;
        *) log "插件健康：${summary:-不可达}" ;;
      esac
    fi
    return 0
  fi

  local agy_ver="(未安装/未启用)"
  if [ "$cur_status" = "running" ]; then
    agy_ver="$(docker exec "$container" agy --version 2>/dev/null || echo '(不可用)')"
  fi

  local health="(不可达)"
  # 优先容器内回环探测：即使酒馆开了 whitelistMode / basicAuthMode，status 也不会误报不可达。
  health="$(probe_plugin_health_in_container "$container" 2>/dev/null || true)"
  if [ -z "$health" ]; then
    local fallback_body=""
    fallback_body="$(curl -fsS --max-time 3 "http://127.0.0.1:${ST_PORT}${HEALTH_PATH}" 2>/dev/null || true)"
    if [[ "$fallback_body" =~ \"ok\"[[:space:]]*:[[:space:]]*true ]]; then
      health='{"ok":true}'
    else
      local host_code=""
      host_code="$(probe_host_http_code "http://127.0.0.1:${ST_PORT}/")"
      case "$host_code" in
        403) health="(不可达，宿主机被默认 whitelistMode: true 白名单拦截，请把局域网/网桥 IP 加入 config/config.yaml 的 whitelist 或改用 basicAuthMode: true)" ;;
        401) health="(不可达，宿主机被 basicAuthMode 密码保护拦截，浏览器访问时输入酒馆账号密码即可)" ;;
        *) health="(不可达)" ;;
      esac
    fi
  fi

  log "=== Antigravity Tavern Bridge Docker 状态 ==="
  print_docker_access_urls
  log "  容器名称：${container}（状态：${cur_status}）"
  log "  当前镜像：${cur_img}"
  log "  原始镜像：${BASE_IMAGE}"
  log "  隔离目录：${AGY_DIR}（存在：$([ -d "$AGY_DIR" ] && echo 是 || echo 否)）"
  log "  官方 CLI：${agy_ver}"
  log "  插件健康：${health}"
}

show_interactive_menu() {
  local container="${CONTAINER_NAME:-${SERVICE_NAME:-}}"
  local cur_img="(未检测到酒馆)"
  local cur_status="(未安装)"
  if [ -n "$container" ] && docker inspect "$container" >/dev/null 2>&1; then
    cur_img="$(docker inspect "$container" --format '{{.Config.Image}}' 2>/dev/null || echo '(未知)')"
    cur_status="$(docker inspect "$container" --format '{{.State.Status}}' 2>/dev/null || echo '(未知)')"
  fi

  local agy_dir_display="${AGY_DIR:-（未检测到酒馆）}"
  local bridge_state="未安装"
  if [ "$DOCKER_BRIDGE_MODE" = remote-only ]; then
    if [ "$BRIDGE_ENABLED" = 1 ]; then bridge_state="纯远端插件模式（已开启）"; else bridge_state="纯远端插件模式（已暂停）"; fi
  elif [ "$cur_img" = "$LOCAL_IMAGE" ] && [ "$cur_status" = "running" ]; then
    bridge_state="已开启（全挂载运行中）"
  elif [ -n "${AGY_DIR:-}" ] && [ -d "${AGY_DIR}/home" ]; then
    bridge_state="已暂停（登录态与账本已保留）"
  fi

  local node_status="(未部署)"
  if docker inspect "$NODE_CONTAINER_NAME" >/dev/null 2>&1; then
    node_status="$(docker inspect "$NODE_CONTAINER_NAME" --format '{{.State.Status}}' 2>/dev/null || echo '(未知)')"
  fi

  printf '\n'
  printf '======================================================\n'
  printf '  Antigravity Tavern Bridge — NAS Docker 运维菜单\n'
  printf '======================================================\n'
  printf '  酒馆容器：%s（状态：%s）\n' "${container:-（未检测到）}" "$cur_status"
  printf '  桥接状态：%s\n' "$bridge_state"
  printf '  当前镜像：%s\n' "$cur_img"
  printf '  隔离目录：%s\n' "$agy_dir_display"
  printf '  远端节点：%s（状态：%s）\n' "$NODE_CONTAINER_NAME" "$node_status"
  printf -- '------------------------------------------------------\n'
  printf '  1) 安装 / 开启桥接（enable）\n'
  printf '  2) 暂停关闭并切回原官方镜像（disable）\n'
  printf '  3) 同步更新插件 / 重建底座（update）\n'
  printf '  4) 部署为远端运行节点容器（agy-tavern-node，不装酒馆）\n'
  printf '  5) 卸载桥接（uninstall）\n'
  printf '  6) 查看详细运行状态（status）\n'
  printf '  0) 退出\n'
  printf -- '------------------------------------------------------\n'

  local choice=""
  while true; do
    printf '请输入操作编号 [0-6]: '
    if ! read -r choice; then
      printf '\n'
      log "未检测到输入，已退出菜单。"
      exit 0
    fi
    choice="${choice#"${choice%%[![:space:]]*}"}"
    choice="${choice%"${choice##*[![:space:]]}"}"
    case "$choice" in
      1)
        ACTION="enable"
        printf '  1) 完整模式（在容器内安装 agy CLI，本机直接运行，默认）\n'
        printf '  2) 纯远端插件模式（免 agy、不重建镜像、沿用官方酒馆镜像；国内 NAS 无代理推荐）\n'
        local mode=""
        printf '请选择安装模式 [默认 1]: '
        read -r mode || mode=""
        case "$mode" in
          1|"") REQUESTED_MODE=full ;;
          2) REQUESTED_MODE=remote-only ;;
          *) warn "请输入 1 或 2"; continue ;;
        esac
        return 0
        ;;
      2)
        ACTION="disable"
        return 0
        ;;
      3)
        ACTION="update"
        if [ "$DOCKER_BRIDGE_MODE" = full ] && [ "$DO_PULL" -eq 0 ] && [ "$NON_INTERACTIVE" -eq 0 ]; then
          printf '[agy-docker] 是否同时拉取最新官方 SillyTavern 基础镜像？[y/N]: '
          local pull_ans=""
          read -r pull_ans || true
          case "$pull_ans" in
            y|Y|yes|YES) DO_PULL=1 ;;
          esac
        fi
        return 0
        ;;
      4)
        if docker inspect "$NODE_CONTAINER_NAME" >/dev/null 2>&1; then
          printf '\n检测到本机已部署远端运行节点容器（%s），请选择操作：\n' "$NODE_CONTAINER_NAME"
          printf '  1) 更新现有远端节点（保留密钥、证书与端口，极速编译重启，推荐）\n'
          printf '  2) 重新配置并覆盖部署（修改端口 / 组网方式 / 开机自启）\n'
          printf '  3) 重新查看一键配对串\n'
          printf '  4) 卸载远端节点\n'
          printf '请输入 1/2/3/4 [默认 1]: '
          local node_sub=""
          read -r node_sub || node_sub=""
          case "$node_sub" in
            1|"") ACTION="node-update" ; return 0 ;;
            2) ACTION="node-enable" ; return 0 ;;
            3) ACTION="node-pair" ; return 0 ;;
            4) ACTION="node-uninstall" ; return 0 ;;
            *) warn "无效编号：${node_sub}，请输入 1-4 之间的数字。" ;;
          esac
        else
          ACTION="node-enable"
          return 0
        fi
        ;;
      5)
        ACTION="uninstall"
        return 0
        ;;
      6)
        ACTION="status"
        return 0
        ;;
      0)
        log "已退出。"
        exit 0
        ;;
      *)
        warn "无效编号：${choice:-（空）}，请输入 0-6 之间的数字。"
        ;;
    esac
  done
}

node_detect_vpn_ip() {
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

node_detect_lan_ip() {
  local ip=""
  if command -v hostname >/dev/null 2>&1; then
    ip="$(hostname -I 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i !~ /^127\./ && $i !~ /:/) {print $i; exit}}' || true)"
  fi
  if [ -z "$ip" ] && command -v ip >/dev/null 2>&1; then
    ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}' || true)"
  fi
  printf '%s' "$ip"
}

node_detect_public_ip() {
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

node_ensure_tls_cert() {
  local san_ip="$1"
  local tls_dir="${NODE_DATA_DIR}/tls"
  local cert_path="${tls_dir}/cert.pem"
  local key_path="${tls_dir}/key.pem"
  if [ -s "$cert_path" ] && [ -s "$key_path" ]; then
    log "保留已有 TLS 证书与私钥：$tls_dir"
    return 0
  fi
  if [ -s "$cert_path" ] || [ -s "$key_path" ]; then
    die "TLS 证书或私钥缺失，请恢复完整文件对后重试：$tls_dir"
  fi
  mkdir -p "$tls_dir"
  chmod 700 "$tls_dir" 2>/dev/null || true

  if command -v openssl >/dev/null 2>&1; then
    log "正在生成 ECDSA P-256 自签 HTTPS 证书（SAN=IP:${san_ip}）..."
    openssl ecparam -name prime256v1 -genkey -noout -out "$key_path" 2>/dev/null
    openssl req -new -x509 -sha256 -key "$key_path" -out "$cert_path" -days 3650 \
      -subj "/CN=agy-tavern-node" \
      -addext "subjectAltName=IP:${san_ip}" \
      -addext "basicConstraints=critical,CA:TRUE" \
      -addext "keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign" 2>/dev/null
    chmod 600 "$key_path"
    chmod 644 "$cert_path" 2>/dev/null || true
    return 0
  fi

  die "生成公网自签 HTTPS 证书需要宿主机安装 openssl。"
}

NODE_RESOLVED_PUBLISH_BIND="0.0.0.0"
NODE_RESOLVED_ENDPOINT=""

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
    # 更新时旧容器会先被替换，可复用它当前发布的 TCP 端口。
    if is_port_in_use "$input"; then
      if docker port "$NODE_CONTAINER_NAME" 2>/dev/null | grep -Eq "/tcp -> .*:${input}$"; then
        log "检测到本机已有远端节点正在使用端口 $input，继续将自动重启接管该端口"
      else
        local owner=""
        owner="$(get_port_owner_name "$input" || true)"
        if [ -n "$owner" ]; then
          warn "TCP $input 已被占用（占用进程：$owner），请重新输入。"
        else
          warn "TCP $input 已被占用，请重新输入。"
        fi
        continue
      fi
    fi
    NODE_PORT="$input"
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
  pub="$(node_detect_public_ip)"
  awk -F. 'NF != 4 {exit 1}
    {for(i=1;i<=4;i++) if ($i !~ /^[0-9]+$/ || $i>255) exit 1}
    $1==0 || $1==10 || $1==127 || $1>=224 || ($1==169 && $2==254) ||
    ($1==192 && $2==168) || ($1==172 && $2>=16 && $2<=31) ||
    ($1==100 && $2>=64 && $2<=127) {exit 1}' <<< "$pub" || return 1
  NODE_PUBLIC_IP="$pub"
}

confirm_node_autostart() {
  [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ] || return 0
  local answer=""
  printf '是否设置远端节点容器开机自启？（回车默认：是，输入 n 仅本次启动不设开机自启）: '
  read -r answer || return 1
  case "$answer" in
    ""|y|Y|yes|YES) return 0 ;;
    *) return 1 ;;
  esac
}

node_resolve_network_topology() {
  local vpn_ip="" lan_ip=""
  if [ "$NODE_NET_MODE" = vpn ] && [ -n "$NODE_BIND_HOST" ]; then
    vpn_ip="$NODE_BIND_HOST"
  else
    vpn_ip="$(node_detect_vpn_ip)"
  fi
  lan_ip="$(node_detect_lan_ip)"

  local chosen_mode="$NODE_NET_MODE"
  if [ "$chosen_mode" = "auto" ]; then
    local recommended="lan"
    if [ -n "$vpn_ip" ]; then recommended="vpn"; fi
    if [ "$NON_INTERACTIVE" -eq 1 ] || { [ ! -t 0 ] && [ "$FORCE_MENU" -eq 0 ]; }; then
      chosen_mode="$recommended"
    else
      if [ -z "$vpn_ip" ] && node_is_cloud_host "$lan_ip"; then recommended="public"; fi
      printf '\n== 智能网络检测（agy-tavern-node 容器组网） ==\n'
      if [ -n "$vpn_ip" ]; then log "检测到 Mesh VPN / Tailscale IP：${vpn_ip}"; fi
      if [ -n "$lan_ip" ]; then log "检测到局域网 IP：${lan_ip}"; fi
      printf '  1) Mesh VPN / Tailscale 私网直连%s\n' "$([ "$recommended" = "vpn" ] && printf '（推荐，零公网暴露）' || printf '')"
      printf '  2) 局域网直连（家用 NAS / 局域网电脑 / PVE 虚拟机选此项）%s\n' "$([ "$recommended" = "lan" ] && printf '（推荐）' || printf '')"
      printf '  3) 公网 VPS 自签 HTTPS 直连（公网云服务器 / GCP / 阿里云 / 搬瓦工等选此项，零域名自动生成证书）%s\n' "$([ "$recommended" = "public" ] && printf '（推荐）' || printf '')"
      printf '  4) 已有反向代理 / SSH 隧道（仅绑定 127.0.0.1）\n'
      local def_idx="2"
      if [ "$recommended" = "vpn" ]; then def_idx="1"; fi
      if [ "$recommended" = "public" ]; then def_idx="3"; fi
      printf '请选择组网方式 [1/2/3/4，默认 %s]: ' "$def_idx"
      local pick=""
      read -r pick || pick=""
      if [ -z "$pick" ]; then pick="$def_idx"; fi
      case "$pick" in
        1) chosen_mode="vpn" ;;
        2) chosen_mode="lan" ;;
        3) chosen_mode="public" ;;
        4) chosen_mode="proxy" ;;
        *) die "非法组网选择：${pick}" ;;
      esac
    fi
  fi

  NODE_NET_MODE="$chosen_mode"
  NODE_USE_TLS=0

  case "$NODE_NET_MODE" in
    vpn)
      [ -n "$vpn_ip" ] || die "未检测到 Tailscale / WireGuard / ZeroTier / tun 虚拟网卡 IP，请改用 --node-net-mode lan|public|proxy。"
      NODE_RESOLVED_PUBLISH_BIND="$vpn_ip"
      NODE_RESOLVED_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-http://${vpn_ip}:${NODE_PORT}}"
      ;;
    lan)
      NODE_RESOLVED_PUBLISH_BIND="0.0.0.0"
      NODE_RESOLVED_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-http://${lan_ip:-127.0.0.1}:${NODE_PORT}}"
      ;;
    public)
      NODE_RESOLVED_PUBLISH_BIND="0.0.0.0"
      local pub_ip="${NODE_PUBLIC_IP:-}"
      if [ -z "$pub_ip" ]; then pub_ip="$(node_detect_public_ip || true)"; fi
      if [ -z "$pub_ip" ] && [ -t 0 ] && [ "$NON_INTERACTIVE" -eq 0 ]; then
        printf '请输入当前服务器公网 IP（用于写入自签 HTTPS 证书 SAN）: '
        read -r pub_ip || pub_ip=""
      fi
      if [ -z "$pub_ip" ]; then
        pub_ip="${lan_ip:-127.0.0.1}"
        warn "未能自动探测公网 IP，暂使用 ${pub_ip} 作为证书 SAN。"
      fi
      NODE_PUBLIC_IP="$pub_ip"
      if [ -z "$NODE_TLS_CERT$NODE_TLS_KEY" ] || {
        [ "$NODE_TLS_CERT" = "$NODE_DATA_DIR/tls/cert.pem" ] && [ "$NODE_TLS_KEY" = "$NODE_DATA_DIR/tls/key.pem" ]
      }; then
        node_ensure_tls_cert "$pub_ip"
      fi
      NODE_USE_TLS=1
      NODE_RESOLVED_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-https://${pub_ip}:${NODE_PORT}}"
      ;;
    proxy)
      NODE_RESOLVED_PUBLISH_BIND="127.0.0.1"
      NODE_RESOLVED_ENDPOINT="${NODE_PUBLIC_ENDPOINT:-http://127.0.0.1:${NODE_PORT}}"
      ;;
    *)
      die "非法 --node-net-mode：${NODE_NET_MODE}"
      ;;
  esac
}

node_prepare_build_context() {
  local ctx_dir="$1" is_update="${2:-0}"
  local repo_src=""
  if [ -z "$REPO_URL" ]; then
    local script_dir=""
    script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    local parent_dir=""
    parent_dir="$(dirname "$script_dir")"
    if [ -f "${parent_dir}/package.json" ] && [ -d "${parent_dir}/src/remote-node" ]; then
      repo_src="$parent_dir"
    elif [ -f "$(pwd)/package.json" ] && [ -d "$(pwd)/src/remote-node" ]; then
      repo_src="$(pwd)"
    fi
  fi

  NODE_BUILD_COMMIT=""
  if [ -n "$repo_src" ]; then
    if [ "$is_update" = 1 ] && [ -e "$repo_src/.git" ]; then
      log "更新节点源码：git pull --ff-only"
      with_proxy git -C "$repo_src" pull --ff-only || die "git pull --ff-only 失败，请检查网络、上游分支及本地修改后重试：$repo_src"
    fi
    # 仅复制构建输入，避免复用过期产物或把宿主机工作目录带进镜像。
    mkdir -p "$ctx_dir/app/scripts"
    cp -a "$repo_src"/package*.json "$repo_src/tsconfig.json" "$repo_src/src" "$ctx_dir/app/"
    cp "$repo_src/scripts/build.mjs" "$ctx_dir/app/scripts/"
    if [ -d "${repo_src}/.git" ] || [ -f "${repo_src}/.git" ]; then
      NODE_BUILD_COMMIT="$(git_short_commit "$repo_src" "HEAD")"
    fi
  else
    local url="${REPO_URL:-$DEFAULT_REPO_URL}"
    log "正在克隆源码用于构建 ${NODE_IMAGE}：$(redact_repo_url "$url")"
    clone_repo_shallow "$url" "${ctx_dir}/app"
    if [ -d "${ctx_dir}/app/.git" ] || [ -f "${ctx_dir}/app/.git" ]; then
      NODE_BUILD_COMMIT="$(git_short_commit "${ctx_dir}/app" "HEAD")"
    fi
  fi
  if [[ "$NODE_BUILD_COMMIT" =~ ^[0-9a-fA-F]{7,40}$ ]]; then
    NODE_BUILD_COMMIT="${NODE_BUILD_COMMIT:0:7}"
  else
    NODE_BUILD_COMMIT=""
  fi

  mkdir -p "${ctx_dir}/agy-bin"
  : > "${ctx_dir}/agy-bin/.gitkeep"
  if [ -n "$AGY_BIN_SRC" ] && [ -f "$AGY_BIN_SRC" ]; then
    cp -f "$AGY_BIN_SRC" "${ctx_dir}/agy-bin/agy"
    chmod 755 "${ctx_dir}/agy-bin/agy" 2>/dev/null || true
  fi

  cat > "${ctx_dir}/.dockerignore" <<'EOF'
app/.git
app/node_modules
app/dist
EOF

  # 按变更频率由低到高分层：apt -> agy CLI -> package*.json + npm install -> src + 极速单入口构建，
  # 确保后续 node-update 仅改业务代码时 100% 命中 agy 与 npm 缓存，数秒内完成重建。
  cat > "${ctx_dir}/Dockerfile" <<'EOF'
FROM node:24-bookworm-slim
ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG NO_PROXY=localhost,127.0.0.1,::1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates git && rm -rf /var/lib/apt/lists/*
COPY agy-bin/ /tmp/agy-bin/
RUN set -e; \
    if [ -f /tmp/agy-bin/agy ]; then \
      install -m 0755 /tmp/agy-bin/agy /usr/local/bin/agy; \
    else \
      curl -fsSL https://antigravity.google/cli/install.sh | bash; \
      AGY_FOUND=""; \
      for cand in /root/.local/bin/agy /root/.agy/bin/agy "$(command -v agy 2>/dev/null || true)"; do \
        if [ -n "$cand" ] && [ -x "$cand" ]; then AGY_FOUND="$cand"; break; fi; \
      done; \
      [ -n "$AGY_FOUND" ] || { echo "agy binary not found after install" >&2; exit 1; }; \
      if [ "$AGY_FOUND" != "/usr/local/bin/agy" ]; then \
        install -m 0755 "$AGY_FOUND" /usr/local/bin/agy; \
      fi; \
    fi; \
    rm -rf /tmp/agy-bin; \
    agy --version
COPY app/package*.json /app/
RUN if [ -f package-lock.json ]; then npm ci --include=dev --no-audit --no-fund; \
    else npm install --include=dev --no-audit --no-fund; fi
COPY app/tsconfig.json /app/
COPY app/scripts/build.mjs /app/scripts/build.mjs
COPY app/src/ /app/src/
ARG AGY_PLUGIN_COMMIT=""
RUN node scripts/build.mjs --only-remote-node --skip-typecheck
ENV PATH="/data/agy-bin:/usr/local/bin:/root/.local/bin:/root/.agy/bin:${PATH}"
ENV AGY_REMOTE_NODE_DOCKER=1
ENV AGY_REMOTE_NODE_RUNTIME_DIST_DIR=/data/runtime-dist
ENV AGY_REMOTE_NODE_AGY_BIN_DIR=/data/agy-bin
ENV AGY_REMOTE_NODE_DATA_DIR="/data"
ENTRYPOINT ["/bin/sh", "-c", "if [ -f /data/runtime-dist/index.mjs ]; then exec node /data/runtime-dist/index.mjs \"$@\"; else exec node /app/dist/remote-node/index.mjs \"$@\"; fi", "--"]
CMD ["--host", "0.0.0.0", "--port", "18767"]
EOF
}

read_node_pairing_uri() {
  local container="$NODE_CONTAINER_NAME"
  docker inspect "$container" >/dev/null 2>&1 || die "未检测到远端节点容器 ${container}，请先运行：bash scripts/docker-setup.sh node-enable"
  local args=(node /app/dist/remote-node/index.mjs --print-pairing)
  if [ -n "$NODE_RESOLVED_ENDPOINT" ]; then
    args+=(--public-endpoint "$NODE_RESOLVED_ENDPOINT")
  elif [ -n "$NODE_PUBLIC_ENDPOINT" ]; then
    args+=(--public-endpoint "$NODE_PUBLIC_ENDPOINT")
  fi
  if [ -n "$NODE_NAME" ]; then
    args+=(--node-name "$NODE_NAME")
  fi
  if [ "$NODE_USE_TLS" -eq 1 ]; then
    args+=(--tls-cert /data/tls/cert.pem)
  fi
  docker exec "$container" "${args[@]}"
}

cmd_node_pair() {
  [ -t 1 ] || die "请在交互终端查看配对串，禁止重定向到日志。"
  local uri=""
  uri="$(read_node_pairing_uri)" || die "无法生成配对串"
  printf '\n%s\n\n' "$uri"
}

is_source_tree() {
  local dir="$1"
  while [ -n "$dir" ] && [ "$dir" != "/" ]; do
    if [ -e "$dir/.git" ] || [ -f "$dir/plugin.json" ]; then return 0; fi
    dir="${dir%/*}"
  done
  return 1
}

resolve_node_data_dir() {
  # 未显式指定 --node-dir 时，若已有同名容器则优先沿用其原有宿主机数据目录
  if [ "$NODE_DATA_DIR_EXPLICIT" -eq 0 ] && command -v docker >/dev/null 2>&1; then
    local existing_mount=""
    existing_mount="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' "$NODE_CONTAINER_NAME" 2>/dev/null || true)"
    if [ -n "$existing_mount" ]; then
      case "$existing_mount" in
        */node-data)
          NODE_DATA_DIR="${existing_mount%/node-data}"
          local dir
          for dir in "$NODE_DATA_DIR" "$existing_mount"; do
            [[ -d "$dir" && -r "$dir" && -w "$dir" && -x "$dir" ]] || die "原节点数据目录不可访问或不可写：$dir，已保留旧容器"
          done
          mkdir -p "$NODE_DATA_DIR/agy-home" "$NODE_DATA_DIR/gemini-home" 2>/dev/null || die "无法创建原节点子目录：$NODE_DATA_DIR，已保留旧容器"
          return 0
          ;;
      esac
    fi
  fi

  if mkdir -p "${NODE_DATA_DIR}/node-data" "${NODE_DATA_DIR}/agy-home" "${NODE_DATA_DIR}/gemini-home" 2>/dev/null; then
    return 0
  fi

  if [ "$NODE_DATA_DIR_EXPLICIT" -eq 1 ]; then
    die "无法创建指定的节点数据目录：${NODE_DATA_DIR}（请检查目录权限，或改用可写路径传入 --node-dir）"
  fi

  warn "当前账号家目录（${HOME:-未设置}）不可写，无法创建默认节点数据目录：${NODE_DATA_DIR}"

  local suggested_dir=""
  if [ -n "$ST_DIR" ] && [ -d "$ST_DIR" ] && [ -w "$ST_DIR" ]; then
    suggested_dir="${ST_DIR}/agy-tavern-node-docker"
  elif [ -n "${PWD:-}" ] && [ "$PWD" != "/" ] && [ "$PWD" != "/tmp" ] && [ -w "$PWD" ] && ! is_source_tree "$(pwd -P)"; then
    suggested_dir="${PWD}/agy-tavern-node-docker"
  else
    suggested_dir="/tmp/agy-tavern-node-docker"
  fi

  if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
    local candidate=""
    while true; do
      printf '请输入用于保存远端节点配置与登录态的可写目录（回车默认：%s）: ' "$suggested_dir"
      read -r candidate || candidate=""
      candidate="${candidate:-$suggested_dir}"
      if mkdir -p "${candidate}/node-data" "${candidate}/agy-home" "${candidate}/gemini-home" 2>/dev/null; then
        NODE_DATA_DIR="$candidate"
        break
      fi
      warn "目录不可写或无法创建：${candidate}，请更换一个有写入权限的路径（例如 /vol1/1000/agy-tavern-node）。"
    done
  else
    NODE_DATA_DIR="$suggested_dir"
    mkdir -p "${NODE_DATA_DIR}/node-data" "${NODE_DATA_DIR}/agy-home" "${NODE_DATA_DIR}/gemini-home" \
      || die "无法创建兜底节点数据目录：${NODE_DATA_DIR}（请通过 --node-dir 指定可写目录）"
  fi

  log "已改用可写节点数据目录：${NODE_DATA_DIR}"
  case "$NODE_DATA_DIR" in
    /tmp|/tmp/*)
      warn "提示：当前目录位于 /tmp，NAS 重启后密钥与登录态可能丢失，建议改用持久化卷路径（如 --node-dir /vol1/1000/agy-tavern-node）。"
      ;;
  esac
}

NODE_META_FIELDS="NODE_NET_MODE NODE_PORT NODE_PUBLIC_IP NODE_BIND_HOST NODE_LISTEN_HOST NODE_USE_TLS NODE_TLS_CERT NODE_TLS_KEY NODE_AUTOSTART NODE_PUBLIC_ENDPOINT NODE_NAME"

node_validate_meta_value() {
  local field="$1" value="$2"
  [[ "$value" != *'$('* && "$value" != *'`'* ]] || die "无效节点配置值：$field"
  [[ "$value" != *[[:cntrl:]]* ]] || die "节点配置不能包含控制字符：$field"
}

node_save_meta() {
  local tmp field
  tmp="$(mktemp "$NODE_DATA_DIR/.node-meta.XXXXXX")"
  chmod 600 "$tmp"
  for field in $NODE_META_FIELDS; do
    printf '%s=%s\n' "$field" "${!field}"
  done > "$tmp"
  mv -f "$tmp" "$NODE_DATA_DIR/node-meta.env"
}

# 旧版节点只发布一个 TCP 端口。无法可靠还原时保留旧容器，禁止猜测默认值。
node_inspect_meta() {
  local binding policy cmd arg prev="" port="" host="" cert="" key="" bind mode tls=0
  binding="$(docker inspect --format '{{range $p, $list := .HostConfig.PortBindings}}{{range $list}}{{println .HostIp .HostPort $p}}{{end}}{{end}}' "$NODE_CONTAINER_NAME")" || return 1
  [[ "$binding" =~ ^([^[:space:]]*)[[:space:]]([0-9]+)[[:space:]]([0-9]+)/tcp$ ]] || return 1
  bind="${BASH_REMATCH[1]:-0.0.0.0}"
  port="${BASH_REMATCH[2]}"
  [ "$port" = "${BASH_REMATCH[3]}" ] || return 1
  policy="$(docker inspect --format '{{.HostConfig.RestartPolicy.Name}}{{if .HostConfig.RestartPolicy.MaximumRetryCount}}:{{.HostConfig.RestartPolicy.MaximumRetryCount}}{{end}}' "$NODE_CONTAINER_NAME")" || return 1
  cmd="$(docker inspect --format '{{range .Config.Cmd}}{{println .}}{{end}}' "$NODE_CONTAINER_NAME")" || return 1
  while IFS= read -r arg; do
    case "$prev" in
      --host) host="$arg" ;;
      --port) [ "$arg" = "$port" ] || return 1 ;;
      --tls-cert) cert="$arg" ;;
      --tls-key) key="$arg" ;;
    esac
    prev="$arg"
  done <<< "$cmd"
  [ -n "$host" ] && [ "$prev" != --tls-cert ] && [ "$prev" != --tls-key ] || return 1
  case "$bind" in
    127.*) mode=proxy ;;
    0.0.0.0) mode=lan ;;
    *) mode=vpn ;;
  esac
  if [ -n "$cert$key" ]; then
    [ "$cert" = /data/tls/cert.pem ] && [ "$key" = /data/tls/key.pem ] || return 1
    mode=public
    tls=1
  fi
  printf '%s\n' "NODE_NET_MODE=$mode" "NODE_PORT=$port" "NODE_BIND_HOST=$bind" \
    "NODE_LISTEN_HOST=$host" "NODE_USE_TLS=$tls" "NODE_AUTOSTART=$policy"
}

node_load_meta() {
  local file="$NODE_DATA_DIR/node-meta.env" data line field value seen=" "
  if [ -L "$file" ]; then die "无效节点配置：$file"; fi
  if [ -e "$file" ]; then
    [ -f "$file" ] && [ ! -L "$file" ] || die "无效节点配置：$file"
    data="$(cat "$file")"
  else
    data="$(node_inspect_meta)" || die "无法从 docker inspect 恢复现有节点，请检查容器或使用 node-enable 明确指定组网和端口。"
  fi
  # 只读取固定字段，不执行配置内容。显式更换组网方式时重新计算发布地址和 TLS。
  while IFS= read -r line; do
    field="${line%%=*}"
    value="${line#*=}"
    [[ "$line" == *=* && "$field" =~ ^NODE_[A-Z_]+$ && " $NODE_META_FIELDS " == *" $field "* ]] || die "无效节点配置字段"
    node_validate_meta_value "$field" "$value"
    [[ "$seen" != *" $field "* ]] || die "节点配置字段重复：$field"
    seen+="$field "
    [[ "$NODE_EXPLICIT" != *" $field "* ]] || continue
    if [[ "$NODE_EXPLICIT" == *" NODE_NET_MODE "* ]]; then
      case "$field" in
        NODE_BIND_HOST|NODE_USE_TLS|NODE_PUBLIC_ENDPOINT) continue ;;
        NODE_TLS_CERT|NODE_TLS_KEY) [ "$NODE_NET_MODE" = public ] || continue ;;
      esac
    fi
    printf -v "$field" '%s' "$value"
  done <<< "$data"
  for field in NODE_NET_MODE NODE_PORT NODE_BIND_HOST NODE_USE_TLS NODE_AUTOSTART; do
    [[ "$seen" == *" $field "* ]] || die "节点配置缺少 $field"
  done
  [[ "$NODE_NET_MODE" =~ ^(lan|vpn|public|proxy|auto)$ && "$NODE_USE_TLS" =~ ^[01]$ ]] || die "节点组网配置无效"
  if [[ "$NODE_EXPLICIT" != *" NODE_NET_MODE "* ]]; then
    [ -n "$NODE_BIND_HOST" ] && [ "$NODE_NET_MODE" != auto ] || die "缺少已部署节点的发布地址或组网方式"
  fi
  [ -n "$NODE_AUTOSTART" ] || die "节点重启策略缺失"
}

cmd_node_enable_or_update() {
  validate_docker_urls
  local is_update=0
  if [ "$ACTION" = "node-update" ]; then is_update=1; fi

  resolve_node_data_dir
  if [ "$is_update" = 1 ]; then node_load_meta; fi
  if [ "$is_update" = 0 ] && [ "$NODE_PORT_EXPLICIT" -eq 0 ] && [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; then
    choose_node_port
  fi
  if [[ ! "$NODE_PORT" =~ ^[0-9]{1,5}$ ]] || [ "$NODE_PORT" -lt 1 ] || [ "$NODE_PORT" -gt 65535 ]; then
    die "非法 --node-port：${NODE_PORT}"
  fi

  mkdir -p "${NODE_DATA_DIR}/node-data/agy-bin" "${NODE_DATA_DIR}/node-data/runtime-dist"
  local inherited_tls="$NODE_USE_TLS" field
  node_resolve_network_topology
  NODE_BIND_HOST="${NODE_BIND_HOST:-$NODE_RESOLVED_PUBLISH_BIND}"
  [[ "$NODE_BIND_HOST" =~ ^[0-9.]+$ ]] || die "无效发布地址：$NODE_BIND_HOST"
  if [ "$inherited_tls" = 1 ] || [ -n "$NODE_TLS_CERT$NODE_TLS_KEY" ]; then
    NODE_USE_TLS=1
    if [ -z "$NODE_PUBLIC_ENDPOINT" ]; then NODE_RESOLVED_ENDPOINT="${NODE_RESOLVED_ENDPOINT/#http:/https:}"; fi
  fi
  if [ "$NODE_USE_TLS" = 1 ]; then
    NODE_TLS_CERT="${NODE_TLS_CERT:-$NODE_DATA_DIR/tls/cert.pem}"
    NODE_TLS_KEY="${NODE_TLS_KEY:-$NODE_DATA_DIR/tls/key.pem}"
    for field in NODE_TLS_CERT NODE_TLS_KEY; do
      local path="${!field}"
      [[ "$path" == /* ]] || path="$PWD/$path"
      [[ -f "$path" && -s "$path" && "$path" != *:* ]] || die "TLS 文件无效：$path"
      printf -v "$field" '%s' "$path"
    done
  fi
  if [ "$is_update" = 0 ] && [[ "$NODE_EXPLICIT" != *" NODE_AUTOSTART "* ]]; then
    NODE_AUTOSTART=no
    if confirm_node_autostart; then NODE_AUTOSTART=unless-stopped; fi
  fi
  [[ "$NODE_AUTOSTART" =~ ^(always|unless-stopped|no|on-failure(:[0-9]+)?)$ ]] || die "无效节点重启策略"
  for field in $NODE_META_FIELDS; do
    node_validate_meta_value "$field" "${!field}"
  done

  local ctx_dir=""
  ctx_dir="$(mktemp -d)" || die "无法创建临时构建目录"
  register_tmp_dir "$ctx_dir"
  node_prepare_build_context "$ctx_dir" "$is_update"
  log "正在构建独立远端节点镜像：${NODE_IMAGE}（绝不触碰 sillytavern 容器）..."
  local build_args=(
    docker build
    -t "$NODE_IMAGE"
  )
  if [ -n "${NODE_BUILD_COMMIT:-}" ]; then
    build_args+=(--build-arg "AGY_PLUGIN_COMMIT=${NODE_BUILD_COMMIT}")
  fi
  if [ -n "$PROXY_URL" ]; then
    build_args+=(
      --build-arg "HTTP_PROXY=${PROXY_URL}"
      --build-arg "HTTPS_PROXY=${PROXY_URL}"
      --build-arg "NO_PROXY=localhost,127.0.0.1,::1"
    )
  fi
  "${build_args[@]}" "$ctx_dir"

  # 清理旧版网页热更新残留，确保重建后的镜像内产物不会被 /data/runtime-dist 覆盖。
  rm -f "${NODE_DATA_DIR}/node-data/runtime-dist/index.mjs" "${NODE_DATA_DIR}/node-data/runtime-dist/build-meta.json"

  local restart_policy="$NODE_AUTOSTART"
  if docker inspect "$NODE_CONTAINER_NAME" >/dev/null 2>&1; then
    log "正在替换旧的 ${NODE_CONTAINER_NAME} 容器（保留隔离目录 ${NODE_DATA_DIR}）..."
    docker rm -f "$NODE_CONTAINER_NAME" >/dev/null 2>&1 || true
  fi

  local run_args=(
    docker run -d
    --name "$NODE_CONTAINER_NAME"
    --restart "$restart_policy"
    -p "${NODE_BIND_HOST}:${NODE_PORT}:${NODE_PORT}"
    -e "AGY_REMOTE_NODE_DATA_DIR=/data"
    -v "${NODE_DATA_DIR}/node-data:/data"
    -v "${NODE_DATA_DIR}/agy-home:/root/.agy"
    -v "${NODE_DATA_DIR}/gemini-home:/root/.gemini"
  )
  if [ "$NODE_NET_MODE" = "proxy" ] && [[ "$NODE_BIND_HOST" == 127.* ]]; then
    run_args+=(-e "AGY_REMOTE_NODE_TRUST_PROXY=1")
  fi
  if [ -n "$PROXY_URL" ]; then
    run_args+=(
      -e "HTTP_PROXY=${PROXY_URL}"
      -e "HTTPS_PROXY=${PROXY_URL}"
      -e "http_proxy=${PROXY_URL}"
      -e "https_proxy=${PROXY_URL}"
      -e "NO_PROXY=localhost,127.0.0.1,::1"
      -e "no_proxy=localhost,127.0.0.1,::1"
    )
  fi

  local node_cmd=(--host "$NODE_LISTEN_HOST" --port "$NODE_PORT")
  if [ "$NODE_USE_TLS" -eq 1 ]; then
    run_args+=(-v "$NODE_TLS_CERT:/data/tls/cert.pem:ro" -v "$NODE_TLS_KEY:/data/tls/key.pem:ro")
    node_cmd+=(--tls-cert /data/tls/cert.pem --tls-key /data/tls/key.pem)
  fi

  "${run_args[@]}" "$NODE_IMAGE" "${node_cmd[@]}" >/dev/null
  node_save_meta
  log "远端节点容器 ${NODE_CONTAINER_NAME} 已启动（隔离目录：${NODE_DATA_DIR}）。"

  local meta_args=(node /app/dist/remote-node/index.mjs --save-pair-meta --host "$NODE_LISTEN_HOST" --port "$NODE_PORT" --public-endpoint "$NODE_RESOLVED_ENDPOINT")
  if [ -n "$NODE_NAME" ]; then
    meta_args+=(--node-name "$NODE_NAME")
  fi
  if [ "$NODE_USE_TLS" -eq 1 ]; then
    meta_args+=(--tls-cert /data/tls/cert.pem)
  fi
  docker exec "$NODE_CONTAINER_NAME" "${meta_args[@]}" >/dev/null 2>&1 || true

  if [ "$is_update" -eq 0 ] && [ -t 0 ] && [ "$NON_INTERACTIVE" -eq 0 ]; then
    printf '\n在 SSH 终端登录时，请用鼠标拖动选中 / 右键 / Ctrl+Shift+C 复制授权链接，切勿按 Ctrl+C，否则会中断登录。\n'
    printf '是否现在在容器内执行 agy acp --login 登录 Google 账号？（回车默认：否，配对后在酒馆控制台点「网页登录」更方便；如有安全顾虑想在终端登录请输入 y）: '
    local login_ans=""
    read -r login_ans || login_ans=n
    case "$login_ans" in
      y|Y|yes|YES)
        docker exec -it "$NODE_CONTAINER_NAME" agy acp --login || warn "容器内 agy acp --login 未完成，稍后可执行：docker exec -it ${NODE_CONTAINER_NAME} agy acp --login"
        ;;
      *)
        log "已跳过容器内终端登录；配对后可在酒馆控制台直接点击「网页登录」，或稍后执行：docker exec -it ${NODE_CONTAINER_NAME} agy acp --login"
        ;;
    esac
  fi

  if [ -t 0 ] && [ -t 1 ] && [ "$NON_INTERACTIVE" -eq 0 ]; then
    sleep 1
    local uri=""
    if uri="$(read_node_pairing_uri 2>/dev/null)"; then
      if is_color_tty; then
        printf '\n\033[1;30;46m  重要信息：一键配对串与常用管理命令  \033[0m\n'
      else
        printf '\n=== 重要信息：一键配对串与常用管理命令 ===\n'
      fi
      log "一键配对串（仅在当前终端显示，不写入容器日志）："
      printf '\n%s\n\n' "$uri"
      if [ "$NODE_NET_MODE" = "proxy" ]; then
        hint "反代 / SSH 隧道提示：在 SillyTavern「添加节点」粘贴此配对串后，将访问地址改为您的 https://<域名> 或本地转发端口。"
      fi
    else
      hint "稍后可随时运行：bash scripts/docker-setup.sh node-pair 获取一键配对串。"
    fi
  else
    hint "非交互模式不输出配对串；请在交互终端运行：bash scripts/docker-setup.sh node-pair"
  fi
  # 持久化一份脚本副本到 NODE_DATA_DIR，避免通过 mktemp 或 bash <(curl ...) 运行后
  # 结束页打印的「重看配对串 / 彻底卸载」指向已失效的临时路径。
  local manage_script="$0"
  local node_script_copy="${NODE_DATA_DIR}/${SCRIPT_NAME}"
  local node_self_src=""
  if [ -f "${BASH_SOURCE[0]:-}" ]; then
    node_self_src="${BASH_SOURCE[0]}"
  elif [ -n "$LAST_CLONED_REPO_DIR" ] && [ -f "${LAST_CLONED_REPO_DIR}/scripts/${SCRIPT_NAME}" ]; then
    node_self_src="${LAST_CLONED_REPO_DIR}/scripts/${SCRIPT_NAME}"
  fi
  if [ -n "$node_self_src" ] && [ -d "$NODE_DATA_DIR" ]; then
    if [ "$node_self_src" = "$node_script_copy" ] || (cp -f "$node_self_src" "$node_script_copy" 2>/dev/null && chmod +x "$node_script_copy" 2>/dev/null); then
      manage_script="$node_script_copy"
    fi
  elif [ -f "$node_script_copy" ]; then
    manage_script="$node_script_copy"
  fi

  if is_color_tty; then
    printf '  \033[1;36m容器重启策略：\033[0m%s\n' "$restart_policy"
    printf '  \033[1;36m暂停节点：\033[0mdocker stop %q\n' "$NODE_CONTAINER_NAME"
    printf '  \033[1;36m恢复启动：\033[0mdocker start %q\n' "$NODE_CONTAINER_NAME"
    printf '  \033[1;36m重看配对串：\033[0mAGY_REMOTE_NODE_CONTAINER=%q bash %q node-pair\n' "$NODE_CONTAINER_NAME" "$manage_script"
    printf '  \033[1;36m彻底卸载（删除节点数据和登录态）：\033[0mAGY_REMOTE_NODE_CONTAINER=%q bash %q node-uninstall --node-dir %q --purge\n' "$NODE_CONTAINER_NAME" "$manage_script" "$NODE_DATA_DIR"
  else
    printf '  容器重启策略：%s\n' "$restart_policy"
    printf '  暂停节点：docker stop %q\n' "$NODE_CONTAINER_NAME"
    printf '  恢复启动：docker start %q\n' "$NODE_CONTAINER_NAME"
    printf '  重看配对串：AGY_REMOTE_NODE_CONTAINER=%q bash %q node-pair\n' "$NODE_CONTAINER_NAME" "$manage_script"
    printf '  彻底卸载（删除节点数据和登录态）：AGY_REMOTE_NODE_CONTAINER=%q bash %q node-uninstall --node-dir %q --purge\n' "$NODE_CONTAINER_NAME" "$manage_script" "$NODE_DATA_DIR"
  fi
}

cmd_node_uninstall() {
  log "正在卸载独立远端节点容器 ${NODE_CONTAINER_NAME}（绝不触碰 sillytavern 容器）..."
  if docker inspect "$NODE_CONTAINER_NAME" >/dev/null 2>&1; then
    docker rm -f "$NODE_CONTAINER_NAME" >/dev/null 2>&1 || true
    log "已移除容器：${NODE_CONTAINER_NAME}"
  fi
  if docker image inspect "$NODE_IMAGE" >/dev/null 2>&1; then
    docker image rm -f "$NODE_IMAGE" >/dev/null 2>&1 || true
    log "已移除镜像：${NODE_IMAGE}"
  fi
  if [ "$DO_PURGE" -eq 1 ] && [ -d "$NODE_DATA_DIR" ]; then
    rm -rf "$NODE_DATA_DIR"
    log "已清空隔离数据目录：${NODE_DATA_DIR}"
  else
    log "已保留隔离数据目录：${NODE_DATA_DIR}（如需清空请追加 --purge）。"
  fi
}

main() {
  parse_args "$@"
  # 兜底清理：无论成功失败，临时构建目录都不会残留在宿主机
  trap cleanup_build_workspace EXIT

  if [ "$FORCE_MENU" -eq 1 ] || { [ "$ACTION_EXPLICIT" -eq 0 ] && [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ]; }; then
    command -v docker >/dev/null 2>&1 || die "未检测到 docker 命令，请在运行 Docker 的 NAS 宿主机执行本脚本。"
    ensure_writable_docker_config
    # 菜单展示前仅做轻量无害探测，避免纯新机器想选「4) 远端运行节点」时被强制要求初始化酒馆
    local menu_dir="$ST_DIR"
    if [ -z "$CONTAINER_NAME" ]; then
      local matches
      matches="$(list_st_candidates || true)"
      if [[ "$matches" != *$'\n'* ]]; then CONTAINER_NAME="$matches"; fi
    fi
    if [ -z "$menu_dir" ] && [ -n "$CONTAINER_NAME" ]; then
      menu_dir="$(docker inspect "$CONTAINER_NAME" --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' 2>/dev/null || true)"
    fi
    if [ -n "$menu_dir" ]; then
      AGY_DIR="$menu_dir/agy-bridge"
      META_FILE="$AGY_DIR/meta.env"
      load_meta_if_exists menu
    fi
    show_interactive_menu
  fi

  case "$ACTION" in
    node-enable|node-update)
      command -v docker >/dev/null 2>&1 || die "未检测到 docker 命令，请在运行 Docker 的 NAS 宿主机执行本脚本。"
      ensure_writable_docker_config
      cmd_node_enable_or_update
      return 0
      ;;
    node-pair)
      command -v docker >/dev/null 2>&1 || die "未检测到 docker 命令，请在运行 Docker 的 NAS 宿主机执行本脚本。"
      ensure_writable_docker_config
      cmd_node_pair
      return 0
      ;;
    node-uninstall)
      command -v docker >/dev/null 2>&1 || die "未检测到 docker 命令，请在运行 Docker 的 NAS 宿主机执行本脚本。"
      ensure_writable_docker_config
      cmd_node_uninstall
      return 0
      ;;
  esac

  detect_docker_tools
  detect_container
  # 既有容器 / compose：100% 沿用原零污染叠加流程；完全未探测到且显式允许时才初始化新环境
  ensure_st_environment
  discover_environment

  case "$ACTION" in
    enable|update)
      cmd_enable_or_update
      ;;
    disable)
      cmd_disable
      ;;
    uninstall)
      cmd_uninstall
      ;;
    status)
      cmd_status
      ;;
    *)
      die "不支持的命令：${ACTION}"
      ;;
  esac
}

main "$@"
