# GitHub Actions 部署到 VPS

这个方案会在 GitHub Actions 中构建 Astro 站点，然后用 `rsync` 把 `dist/` 同步到 VPS 指定目录。

`rsync` 会按差异同步文件；默认开启 `--delete`，远端多余文件会被删除，避免旧资源残留。

## 文件

- `.github/workflows/deploy-vps.yml`：GitHub Actions 工作流
- `scripts/deploy-vps.sh`：部署脚本，负责把 `dist/` 同步到 VPS

## VPS 准备

在 VPS 上准备一个部署用户和站点目录，例如：

```bash
sudo mkdir -p /var/www/post-master-site
sudo chown -R deploy:deploy /var/www/post-master-site
```

确认 VPS 已安装 `rsync`：

```bash
rsync --version
```

如果没有：

```bash
sudo apt update
sudo apt install -y rsync
```

## SSH 密钥

在本地生成一把专门用于部署的密钥：

```bash
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ./github-actions-deploy
```

把公钥加入 VPS 部署用户：

```bash
ssh-copy-id -i ./github-actions-deploy.pub deploy@your-vps-host
```

测试登录：

```bash
ssh -i ./github-actions-deploy deploy@your-vps-host
```

## GitHub Secrets

在 GitHub 仓库中进入：

`Settings -> Secrets and variables -> Actions -> Secrets`

添加：

| 名称 | 示例 | 说明 |
| --- | --- | --- |
| `VPS_HOST` | `1.2.3.4` | VPS IP 或域名 |
| `VPS_USER` | `deploy` | VPS 部署用户 |
| `VPS_PORT` | `22` | SSH 端口 |
| `VPS_TARGET_DIR` | `/var/www/post-master-site` | 远端站点目录 |
| `VPS_SSH_PRIVATE_KEY` | 私钥全文 | `github-actions-deploy` 私钥内容 |

添加 `VPS_SSH_KNOWN_HOSTS`，并确认其中的主机公钥指纹。

获取 known hosts：

```bash
ssh-keyscan -H your-vps-host
```

## GitHub Variables

在 `Settings -> Secrets and variables -> Actions -> Variables` 中添加 `POST_MASTER_ENABLE_VPS=true`。还可以设置：

| 名称 | 默认值 | 说明 |
| --- | --- | --- |
| `RSYNC_DELETE` | `true` | 是否删除远端多余文件（保持线上与仓库一致，已删除/撤回的文章也会下线）。`VPS_TARGET_DIR` 必须是站点专用的绝对路径目录，脚本会拒绝 `/`、`/var/www`、`/home/user` 这类过浅路径 |

如果你不希望删除远端已有文件，设置为：

```text
false
```

## 触发方式

启用后，每次推送到 `main` 分支会触发部署。

也可以在 GitHub Actions 页面手动点击：

`Deploy to VPS -> Run workflow`

## Nginx 示例

如果 VPS 用 Nginx 托管静态站点，可以参考：

```nginx
server {
    listen 80;
    server_name example.com;

    root /var/www/post-master-site;
    index index.html;

    # 自动重定向去掉尾部斜杠（避免 404 且统一 SEO 权重）
    if ($request_uri ~ ^/(.+)/$) {
        return 301 /$1;
    }

    location / {
        try_files $uri $uri.html $uri/ /404.html;
    }

    location ~* \.(css|js|png|jpg|jpeg|gif|webp|svg|woff2?)$ {
        expires 30d;
        add_header Cache-Control "public, max-age=2592000, immutable";
    }

    # 本地视频/音频：文件名未哈希，用 7 天缓存而非 immutable
    location /media/ {
        expires 7d;
        add_header Cache-Control "public, max-age=604800";
    }
}
```

## Caddy 示例

如果 VPS 用 Caddy 托管静态站点，可以参考以下配置。推荐将 `www` 域名重定向到主域名，以避免 CSP 或跨域导致静态资源（如 CSS）加载失败：

```caddyfile
# 将 www 域名 301 重定向到主域名（推荐，避免 CSS 跨域加载失败及 SEO 重复内容问题）
www.example.com {
    redir https://example.com{uri}
}

example.com {
    root * /var/www/post-master-site
    file_server

    # 自动重定向去掉尾部斜杠（避免 404 且统一 SEO 权重）
    @strip_slash {
        path_regexp slash ^/(.+)/$
    }
    redir @strip_slash /{re.slash.1} 301

    try_files {path} {path}.html {path}/ /404.html

    @static {
        path *.css *.js *.png *.jpg *.jpeg *.gif *.webp *.svg *.woff *.woff2
    }
    header @static Cache-Control "public, max-age=2592000, immutable"

    # 本地视频/音频：文件名未哈希，用 7 天缓存而非 immutable
    @media path /media/*
    header @media Cache-Control "public, max-age=604800"
}
```

如果你已经启用了 HTTPS，Caddy 会自动申请和续期证书。把 `example.com` 改成你的域名，把 `/var/www/post-master-site` 改成 `VPS_TARGET_DIR` 对应的目录。

## 本地测试脚本

本地也可以先构建，再用同一脚本部署：

```bash
npm run build
VPS_HOST=your-vps-host \
VPS_USER=deploy \
VPS_PORT=22 \
VPS_TARGET_DIR=/var/www/post-master-site \
SSH_KEY_PATH=./github-actions-deploy \
bash scripts/deploy-vps.sh
```

如果只想预览将同步哪些文件，可以临时追加：

```bash
VPS_HOST=your-vps-host \
VPS_USER=deploy \
VPS_PORT=22 \
VPS_TARGET_DIR=/var/www/post-master-site \
SSH_KEY_PATH=./github-actions-deploy \
RSYNC_EXTRA_ARGS="--dry-run" \
bash scripts/deploy-vps.sh
```
