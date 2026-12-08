#!/usr/bin/env bash
set -euo pipefail

required_vars=(
  VPS_HOST
  VPS_USER
  VPS_TARGET_DIR
)

for var_name in "${required_vars[@]}"; do
  if [[ -z "${!var_name:-}" ]]; then
    echo "Missing required environment variable: ${var_name}" >&2
    exit 1
  fi
done

# 防呆：--delete 会清理目标目录中的多余文件，目标必须是站点专用的绝对路径目录
target_trimmed="${VPS_TARGET_DIR%/}"
case "${target_trimmed}" in
  /*) ;;
  *)
    echo "VPS_TARGET_DIR must be an absolute path (got: ${VPS_TARGET_DIR})" >&2
    exit 1
    ;;
esac
if [[ "${target_trimmed}" == *".."* ]] || [[ ! "${target_trimmed}" =~ ^/[^/]+/[^/]+ ]]; then
  echo "Refusing unsafe VPS_TARGET_DIR '${VPS_TARGET_DIR}': use a dedicated site directory at least two levels deep (e.g. /var/www/my-site)." >&2
  exit 1
fi
case "${target_trimmed}" in
  /bin|/boot|/dev|/etc|/home|/lib*|/opt|/proc|/root|/run|/sbin|/srv|/sys|/tmp|/usr|/var|/var/www|/home/*|/root/*)
    if [[ "${target_trimmed}" != /home/*/* && "${target_trimmed}" != /root/*/* && "${target_trimmed}" != /var/www/* ]]; then
      echo "Refusing unsafe VPS_TARGET_DIR '${VPS_TARGET_DIR}': use a dedicated site directory." >&2
      exit 1
    fi
    ;;
esac

SOURCE_DIR="${SOURCE_DIR:-dist}"
VPS_PORT="${VPS_PORT:-22}"
SSH_KEY_PATH="${SSH_KEY_PATH:-}"
KNOWN_HOSTS_PATH="${KNOWN_HOSTS_PATH:-}"
RSYNC_DELETE="${RSYNC_DELETE:-true}"
RSYNC_EXTRA_ARGS="${RSYNC_EXTRA_ARGS:-}"
RSYNC_MAX_RETRIES="${RSYNC_MAX_RETRIES:-3}"

if [[ ! -d "${SOURCE_DIR}" ]]; then
  echo "Build output directory not found: ${SOURCE_DIR}" >&2
  exit 1
fi

SSH_CTL_DIR="$(mktemp -d)"
chmod 700 "${SSH_CTL_DIR}"
SSH_CTL_PATH="${SSH_CTL_DIR}/cm-%r@%h:%p"

ssh_args=(
  ssh
  -p "${VPS_PORT}"
  -o StrictHostKeyChecking=yes
  -o ConnectTimeout=20
  -o TCPKeepAlive=yes
  -o ServerAliveInterval=15
  -o ServerAliveCountMax=3
  -o ControlMaster=auto
  -o ControlPath="${SSH_CTL_PATH}"
  -o ControlPersist=60
  -c aes128-gcm@openssh.com
)

if [[ -n "${KNOWN_HOSTS_PATH}" ]]; then
  ssh_args+=(
    -o UserKnownHostsFile="${KNOWN_HOSTS_PATH}"
  )
fi

if [[ -n "${SSH_KEY_PATH}" ]]; then
  ssh_args+=(
    -i "${SSH_KEY_PATH}"
    -o IdentitiesOnly=yes
  )
fi

cleanup_ssh_master() {
  "${ssh_args[@]}" -O exit "${VPS_USER}@${VPS_HOST}" >/dev/null 2>&1 || true
  rm -rf "${SSH_CTL_DIR}" >/dev/null 2>&1 || true
}
trap cleanup_ssh_master EXIT

run_rsync_with_retry() {
  local attempt=1
  local exit_code=0
  while (( attempt <= RSYNC_MAX_RETRIES )); do
    if rsync "$@"; then
      return 0
    else
      exit_code=$?
    fi
    # 仅对常见网络/SSH 握手抖动错误码重试（10/12/30/35/255）
    if [[ "${exit_code}" != "10" && "${exit_code}" != "12" && "${exit_code}" != "30" && "${exit_code}" != "35" && "${exit_code}" != "255" ]]; then
      return "${exit_code}"
    fi
    if (( attempt < RSYNC_MAX_RETRIES )); then
      local delay=$(( attempt * 3 ))
      echo "⚠️ rsync 传输中断 (exit ${exit_code})，${delay}s 后进行第 $((attempt + 1))/${RSYNC_MAX_RETRIES} 次重试..." >&2
      "${ssh_args[@]}" -O exit "${VPS_USER}@${VPS_HOST}" >/dev/null 2>&1 || true
      sleep "${delay}"
    fi
    (( attempt++ ))
  done
  return "${exit_code}"
}

REMOTE_TARGET="${VPS_USER}@${VPS_HOST}:${VPS_TARGET_DIR}"

echo "=========================================================="
echo "🚀 开始增量分层部署: ${SOURCE_DIR}/ -> ${REMOTE_TARGET}"
echo "=========================================================="

# -----------------------------------------------------------------------------
# 阶段 1：增量同步不可变静态资源 (_astro/ 下的图片、带 Hash 的 JS/CSS)
# 核心提速原则：
# 1. 采用 --ignore-existing：远端已有文件直接 0 延迟跳过，只传本次新增的图片！
# 2. 采用 --size-only，移除 --checksum，消除跨国逐文件计算 MD5 的高 RTT 往返开销。
# 3. 不启用 -z（WebP/JPG 本身已是高压缩二进制流，避免二次无谓压缩消耗 CPU）。
# 4. 绝对不带 --delete，保留老哈希资产，防止浏览器或反向代理缓存产生 404。
# -----------------------------------------------------------------------------
if [[ -d "${SOURCE_DIR}/_astro" ]]; then
  echo "▶️ [阶段 1/2] 增量同步不可变静态资源 (_astro/*，跳过已有文件)..."
  
  stage1_args=(
    -a
    --size-only
    --ignore-existing
    --human-readable
    --info=stats2,progress2
  )

  if [[ -n "${RSYNC_EXTRA_ARGS}" ]]; then
    # shellcheck disable=SC2206
    extra_args=(${RSYNC_EXTRA_ARGS})
    stage1_args+=("${extra_args[@]}")
  fi

  run_rsync_with_retry "${stage1_args[@]}" \
    -e "${ssh_args[*]}" \
    "${SOURCE_DIR}/_astro/" \
    "${REMOTE_TARGET}/_astro/"
  
  echo "✅ [阶段 1/2] 静态资产增量同步完毕"
fi

# -----------------------------------------------------------------------------
# 阶段 2：同步全站 HTML、RSS、Sitemap、Search 索引等动态页面
# 核心原则：
# 1. 排除 /_astro/ 目录，避免在比对页面时重复扫描上千张已有图片。
# 2. 启用 -z 压缩：文本类页面（HTML/XML/JSON）压缩率极高，几兆内容秒级传输。
# 3. 遵从 RSYNC_DELETE：安全清理已废弃或下线的文章页面。
# -----------------------------------------------------------------------------
echo "▶️ [阶段 2/2] 同步全站页面与元数据文件 (HTML / RSS / Sitemap / Search)..."

stage2_args=(
  -az
  --human-readable
  --info=stats2,progress2
  --filter="- /_astro/"
)

if [[ "${RSYNC_DELETE}" == "true" ]]; then
  stage2_args+=(--delete)
fi

if [[ -n "${RSYNC_EXTRA_ARGS}" ]]; then
  # shellcheck disable=SC2206
  extra_args=(${RSYNC_EXTRA_ARGS})
  stage2_args+=("${extra_args[@]}")
fi

run_rsync_with_retry "${stage2_args[@]}" \
  -e "${ssh_args[*]}" \
  "${SOURCE_DIR}/" \
  "${REMOTE_TARGET}/"

echo "=========================================================="
echo "🎉 部署完成 (Deploy complete)!"
echo "=========================================================="

