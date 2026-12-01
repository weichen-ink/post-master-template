# 升级已创建的站点仓库

GitHub 的 **Use this template** 会复制创建时的文件快照。用户的仓库独立维护，之后要从上游版本取差异。Post Master 插件可以继续管理笔记、附件和 `site.config.json`。要升级站点代码，在插件设置的「模板更新」中检查版本，再点击「更新到」创建 PR。GitHub 令牌需要仓库的 Contents 和 Pull requests 读写权限。

## 模板维护者

让供用户复制的默认分支对应已发布的模板版本。每次发布时更新根目录的 `.post-master-template-version`，创建相同版本的 tag 和稳定版 GitHub Release，例如 `v1.1.0`。版本文件的值可写为 `1.1.0`。Release Notes 说明配置字段变更和需要手动合并的部署工作流。

## 手动升级已有站点

在站点仓库中运行下列命令。把仓库地址和示例 tag 换成实际的上游地址和版本。旧站若缺少版本文件，可从创建站点时记录的模板版本确定起点。

```bash
git remote add upstream https://github.com/YOUR-OWNER/post-master-template.git
git fetch upstream '+refs/tags/*:refs/tags/post-master-upstream/*'
git switch -c upgrade/post-master-1.1.0
bash scripts/upgrade-template.sh post-master-upstream/v1.0.0 post-master-upstream/v1.1.0
git diff --cached
npm ci
npm run build
```

脚本将上游两个版本之间的页面代码、样式、构建脚本和依赖修改暂存到当前分支。笔记、附件、站点配置 JSON、公共资源和部署设置继续由站点仓库管理。若本地改动与上游重叠，按 `git status` 处理冲突，再提交并推送分支，创建 PR 合并到生产分支。生产部署会按仓库原来的方式触发。

在尚无升级脚本的旧站点中，可以从目标版本运行脚本，再审阅差异。

```bash
git show post-master-upstream/v1.1.0:scripts/upgrade-template.sh > /tmp/post-master-upgrade.sh
cat /tmp/post-master-upgrade.sh
bash /tmp/post-master-upgrade.sh post-master-upstream/v1.0.0 post-master-upstream/v1.1.0
```
