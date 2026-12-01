<# :
@echo off
chcp 65001 >nul
setlocal

REM ============== 配置区域 ==============
REM Obsidian vault 路径（请填写完整路径）
set "OBSIDIAN_VAULT="

REM 三个目标目录（都应在同一个 git 仓库中）：
REM   默认 share:true 的笔记 -> posts
REM   frontmatter 标了 blog-type: page 的笔记 -> pages
REM   frontmatter 标了 type: book 或 blog-type: book 的笔记 -> books
set "TARGET_DIR_POSTS="
set "TARGET_DIR_PAGES="
set "TARGET_DIR_BOOKS="
REM =====================================

if "%OBSIDIAN_VAULT%"=="" (
    echo [错误] 请在脚本中配置 OBSIDIAN_VAULT 路径
    exit /b 1
)
if "%TARGET_DIR_POSTS%"=="" (
    echo [错误] 请在脚本中配置 TARGET_DIR_POSTS 路径
    exit /b 1
)
if "%TARGET_DIR_PAGES%"=="" (
    echo [错误] 请在脚本中配置 TARGET_DIR_PAGES 路径
    exit /b 1
)
if "%TARGET_DIR_BOOKS%"=="" (
    echo [错误] 请在脚本中配置 TARGET_DIR_BOOKS 路径
    exit /b 1
)

set "SELF_SCRIPT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Command -ScriptBlock ([ScriptBlock]::Create((Get-Content -LiteralPath $env:SELF_SCRIPT -Raw))) -ArgumentList $env:OBSIDIAN_VAULT, $env:TARGET_DIR_POSTS, $env:TARGET_DIR_PAGES, $env:TARGET_DIR_BOOKS"
exit /b %ERRORLEVEL%
#>

param([string]$VaultPath, [string]$PostsDir, [string]$PagesDir, [string]$BooksDir)

$ErrorActionPreference = "Stop"

function Write-Info { param($msg) Write-Host $msg -ForegroundColor Cyan }
function Write-Success { param($msg) Write-Host $msg -ForegroundColor Green }
function Write-Warning { param($msg) Write-Host $msg -ForegroundColor Yellow }
function Write-ErrorMsg { param($msg) Write-Host $msg -ForegroundColor Red }

# 计算单个目标目录的 增/改/删（按内容 Hash 比对；删除 = 目标有但同步集没有）
function Get-Changes {
    param($targetDir, $syncMap)
    $add = @{}; $update = @{}; $del = @()
    foreach ($key in $syncMap.Keys) {
        $src = $syncMap[$key]
        $tgt = Join-Path $targetDir $key
        if (-not (Test-Path $tgt -PathType Leaf)) {
            $add[$key] = $src
        } elseif ((Get-FileHash -LiteralPath $src).Hash -ne (Get-FileHash -LiteralPath $tgt).Hash) {
            $update[$key] = $src
        }
    }
    if (Test-Path $targetDir -PathType Container) {
        Get-ChildItem -Path $targetDir -File | Where-Object { $_.Name -notmatch '^[._]' } | ForEach-Object {
            if (-not $syncMap.ContainsKey($_.Name)) { $del += $_.Name }
        }
    }
    return @{ Add = $add; Update = $update; Delete = $del }
}

# 单个目标的预览块
function Show-PreviewBlock {
    param($label, $ch)
    if ($ch.Add.Count -eq 0 -and $ch.Update.Count -eq 0 -and $ch.Delete.Count -eq 0) { return }
    Write-Info "`n[$label]"
    if ($ch.Add.Count -gt 0) {
        Write-Success "  ✨ 新增 ($($ch.Add.Count)):"
        foreach ($k in $ch.Add.Keys) { Write-Host "     + $k" }
    }
    if ($ch.Update.Count -gt 0) {
        Write-Info "  📝 更新 ($($ch.Update.Count)):"
        foreach ($k in $ch.Update.Keys) { Write-Host "     ~ $k" }
    }
    if ($ch.Delete.Count -gt 0) {
        Write-Warning "  🗑️ 删除 ($($ch.Delete.Count)):"
        foreach ($k in $ch.Delete) { Write-Host "     - $k" }
    }
}

# 执行单个目标的复制 + 删除
function Invoke-SyncTarget {
    param($targetDir, $ch)
    if (-not (Test-Path $targetDir)) { New-Item -ItemType Directory -Path $targetDir | Out-Null }
    foreach ($k in $ch.Add.Keys) {
        Copy-Item -Path $ch.Add[$k] -Destination (Join-Path $targetDir $k) -Force
        Write-Success "   ✅ $k"
    }
    foreach ($k in $ch.Update.Keys) {
        Copy-Item -Path $ch.Update[$k] -Destination (Join-Path $targetDir $k) -Force
        Write-Success "   ✅ $k"
    }
    foreach ($k in $ch.Delete) {
        Remove-Item -Path (Join-Path $targetDir $k) -Force
        Write-Warning "   🗑️ $k"
    }
}

Write-Host "`n🔄 Obsidian to GitHub 同步工具 (Windows 版)`n" -ForegroundColor Cyan
Write-Info "📁 Obsidian: $VaultPath"
Write-Info "📁 posts:    $PostsDir"
Write-Info "📁 pages:    $PagesDir"
Write-Info "📁 books:    $BooksDir`n"

if (!(Test-Path $VaultPath)) {
    Write-ErrorMsg "❌ Obsidian vault 不存在: $VaultPath"
    exit 1
}

# 1. 预建文件索引 (全内存 Hash Map)
Write-Info "📚 预建文件索引..."
$index = @{}
Get-ChildItem -Path $VaultPath -File -Recurse | Where-Object { $_.FullName -notmatch '\\\.' } | ForEach-Object {
    $index[$_.Name] = $_.FullName
}
Write-Info "   已索引 $($index.Count) 个文件`n"

# 2. 精确扫描 frontmatter：share: true（顺便记录 blog-type / type）
Write-Info "📂 扫描 Obsidian vault..."
$sharedNotes = @()
$pageFlag = @{}
$bookFlag = @{}
Get-ChildItem -Path $VaultPath -Filter "*.md" -Recurse -File | Where-Object { $_.FullName -notmatch '\\\.' -and $_.Name -notmatch '^[._]' } | ForEach-Object {
    $path = $_.FullName
    try {
        $c = 0; $lineNo = 0; $isShared = $false; $isPage = $false; $isBook = $false
        foreach ($line in [System.IO.File]::ReadLines($path, [System.Text.Encoding]::UTF8)) {
            $lineNo++
            if ($lineNo -eq 1 -and $line.TrimEnd() -ne "---") { break }
            if ($line.TrimEnd() -eq "---") {
                $c++
                if ($c -ge 2) { break } else { continue }
            }
            if ($c -eq 1) {
                if ($line -match '^share:\s*["'']?true["'']?\s*(#.*)?$') { $isShared = $true }
                elseif ($line -match '^(blog-)?type:\s*["'']?book["'']?\s*(#.*)?$') { $isBook = $true }
                elseif ($line -match '^(blog-)?type:\s*["'']?page["'']?\s*(#.*)?$') { $isPage = $true }
            }
        }
        if ($isShared) {
            $sharedNotes += $path
            if ($isBook) { $bookFlag[$path] = $true }
            elseif ($isPage) { $pageFlag[$path] = $true }
        }
    } catch {}
}
Write-Info "   找到 $($sharedNotes.Count) 篇待发布笔记`n"

if ($sharedNotes.Count -eq 0) {
    Write-Info "没有找到 share: true 的笔记"
    exit 0
}

# 3. 分流笔记 + 解析引用
Write-Info "🔀 分流 posts / pages / books 并检测引用文件..."
$postsSync = @{}
$pagesSync = @{}
$booksSync = @{}
$warnings = @()

# 笔记本体：按 type / blog-type 分流
foreach ($note in $sharedNotes) {
    $base = [System.IO.Path]::GetFileName($note)
    if ($bookFlag.ContainsKey($note)) {
        $booksSync[$base] = $note
    } elseif ($pageFlag.ContainsKey($note)) {
        $pagesSync[$base] = $note
    } else {
        $postsSync[$base] = $note
    }
}

# 引用的图片/附件：按归属分流到 posts 或 books
foreach ($note in $sharedNotes) {
    $content = Get-Content $note -Encoding UTF8 -Raw -ErrorAction SilentlyContinue
    if ($null -eq $content) { continue }
    $isBookNote = $bookFlag.ContainsKey($note)

    $assetExt = '\.(png|jpe?g|gif|webp|avif|svg|pdf|mp4|mov|webm|mp3|m4a|wav|zip|rar|7z|docx?|xlsx?|pptx?)$'
    $refs = @()
    $content | Select-String -Pattern '!\[\[([^\]|#]+)' -AllMatches | ForEach-Object { $_.Matches } | ForEach-Object {
        $refs += ($_.Groups[1].Value.Trim() -replace '\\+$', '')
    }
    $content | Select-String -Pattern '(?<!!)\[\[([^\]|#]+)' -AllMatches | ForEach-Object { $_.Matches } | ForEach-Object {
        $wiki = $_.Groups[1].Value.Trim() -replace '\\+$', ''
        if ($wiki -match $assetExt) { $refs += $wiki }
    }
    $content | Select-String -Pattern '!?\[[^\]]*\]\(([^)#?]+)\)' -AllMatches | ForEach-Object { $_.Matches } | ForEach-Object {
        $refs += ($_.Groups[1].Value.Trim() -replace '\\+$', '')
    }

    foreach ($ref in $refs) {
        $ref = $ref.Trim() -replace '\\+$', ''
        if ($ref -match '^<(.*)>$') { $ref = $Matches[1] }      # 标准 Markdown 的 <路径> 包裹形式
        if ($ref -match "^https?://|^mailto:|^/") { continue }  # 跳过外链与绝对路径
        try { $ref = [System.Uri]::UnescapeDataString($ref) } catch {} # URL 解码
        $ref = $ref.Trim() -replace '\\+$', ''
        if ($ref -notmatch '\.[A-Za-z0-9]{1,10}$') { continue }  # 必须有真实扩展名
        if ($ref -match '\.(md|mdx|markdown)$') { continue }     # 绝不把被链接的笔记当附件同步

        $foundPath = ""
        $dir = Split-Path $note -Parent
        $relPath = Join-Path $dir $ref
        if (Test-Path $relPath -PathType Leaf) {
            $foundPath = $relPath
        } else {
            $base = [System.IO.Path]::GetFileName($ref)
            if ($index.ContainsKey($base)) {
                $foundPath = $index[$base]
            }
        }

        if ($foundPath) {
            $refBase = [System.IO.Path]::GetFileName($foundPath)
            if ($isBookNote) {
                if (-not $booksSync.ContainsKey($refBase)) {
                    $booksSync[$refBase] = $foundPath
                }
            } else {
                if (-not $postsSync.ContainsKey($refBase)) {
                    $postsSync[$refBase] = $foundPath
                }
            }
        } else {
            $warnings += "NOT_FOUND:$ref"
        }
    }
}
Write-Info "   posts: $($postsSync.Count) 项   pages: $($pagesSync.Count) 项   books: $($booksSync.Count) 项（含封面附件）`n"

# 4. 计算变化（三个目标各自算）
$postsChanges = Get-Changes $PostsDir $postsSync
$pagesChanges = Get-Changes $PagesDir $pagesSync
$booksChanges = Get-Changes $BooksDir $booksSync
$total = $postsChanges.Add.Count + $postsChanges.Update.Count + $postsChanges.Delete.Count + `
         $pagesChanges.Add.Count + $pagesChanges.Update.Count + $pagesChanges.Delete.Count + `
         $booksChanges.Add.Count + $booksChanges.Update.Count + $booksChanges.Delete.Count

# 5. 显示预览
Write-Host "📋 同步预览"
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
Show-PreviewBlock "posts" $postsChanges
Show-PreviewBlock "pages" $pagesChanges
Show-PreviewBlock "books" $booksChanges
if ($total -eq 0) {
    Write-Host "`n   没有需要同步的变化"
}
Write-Host "`n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`n"

if ($warnings.Count -gt 0) {
    Write-Warning "⚠️ 警告信息"
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    foreach ($w in $warnings) {
        if ($w -match "^NOT_FOUND:(.*)") {
            Write-ErrorMsg "❌ 未找到: `"$($matches[1])`""
        }
    }
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`n"
}

if ($total -eq 0) {
    exit 0
}

# 6. 确认与执行
$confirm = Read-Host "确认执行同步？ [Y/n]"
if ($confirm -match "^[Nn]") {
    Write-Info "`n已取消同步"
    exit 0
}

Write-Info "`n🚀 执行同步..."
Invoke-SyncTarget $PostsDir $postsChanges
Invoke-SyncTarget $PagesDir $pagesChanges
Invoke-SyncTarget $BooksDir $booksChanges
Write-Success "`n✅ 同步完成`n"

$confirmPush = Read-Host "确认提交并推送到远程仓库？ [Y/n]"
if ($confirmPush -match "^[Nn]") {
    Write-Info "`n已跳过 git 操作"
    exit 0
}

# 7. Git 操作（针对三个同步目录）
Set-Location $PostsDir
while (-not (Test-Path ".git")) {
    $parent = Split-Path (Get-Location) -Parent
    if ($parent -eq (Get-Location).Path) {
        Write-ErrorMsg "❌ 未找到 git 仓库"
        exit 1
    }
    Set-Location $parent
}

Write-Info "`n📥 拉取远程更新..."
git fetch origin

$status = git status --porcelain $PostsDir $PagesDir $BooksDir
if (-not $status) {
    Write-Info "📝 同步目录没有需要提交的变化"
    exit 0
}

git add $PostsDir $PagesDir $BooksDir
$dateStr = Get-Date -Format "yyyy-MM-dd"
$msg = "sync: update content from obsidian ($dateStr)"
git commit -m $msg
Write-Info "📝 已创建 commit: $msg"

Write-Info "🔄 合并远程更新..."
git pull --rebase origin main
if ($LASTEXITCODE -ne 0) {
    Write-ErrorMsg "❌ 合并冲突，请手动解决"
    exit 1
}

git push
Write-Success "🚀 已推送到远程仓库`n"
