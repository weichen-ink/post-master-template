#!/bin/bash

# ============== 配置区域 ==============
# Obsidian vault 路径（请填写完整路径，例如 /path/to/your/obsidian/vault）
OBSIDIAN_VAULT=""

# 三个目标目录（都应在同一个 git 仓库中）：
#   默认 share:true 的笔记 -> posts
#   frontmatter 标了 type: page（兼容 blog-type: page）的笔记 -> pages
#   frontmatter 标了 type: book（兼容 blog-type: book）的笔记 -> books
TARGET_DIR_POSTS=""
TARGET_DIR_PAGES=""
TARGET_DIR_BOOKS=""
# =====================================

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 临时文件
TEMP_DIR=$(mktemp -d)
SHARED_NOTES="$TEMP_DIR/shared_notes.txt"
POSTS_SYNC="$TEMP_DIR/posts_sync.txt"   # basename|源路径 —— posts（笔记 + 图片附件）
PAGES_SYNC="$TEMP_DIR/pages_sync.txt"   # basename|源路径 —— pages（仅笔记）
BOOKS_SYNC="$TEMP_DIR/books_sync.txt"   # basename|源路径 —— books（笔记 + 封面附件）
WARNINGS="$TEMP_DIR/warnings.txt"
INDEX_FILE="$TEMP_DIR/file_index.txt"   # 预建索引（basename|fullpath 格式）
# 每个目标各自的 增/改/删 清单
TO_ADD_POSTS="$TEMP_DIR/add_posts.txt"
TO_UPDATE_POSTS="$TEMP_DIR/upd_posts.txt"
TO_DELETE_POSTS="$TEMP_DIR/del_posts.txt"
TO_ADD_PAGES="$TEMP_DIR/add_pages.txt"
TO_UPDATE_PAGES="$TEMP_DIR/upd_pages.txt"
TO_DELETE_PAGES="$TEMP_DIR/del_pages.txt"
TO_ADD_BOOKS="$TEMP_DIR/add_books.txt"
TO_UPDATE_BOOKS="$TEMP_DIR/upd_books.txt"
TO_DELETE_BOOKS="$TEMP_DIR/del_books.txt"

# 清理临时文件
cleanup() {
    rm -rf "$TEMP_DIR"
}
trap cleanup EXIT

# 打印带颜色的消息
info() { echo -e "${BLUE}$1${NC}"; }
success() { echo -e "${GREEN}$1${NC}"; }
warning() { echo -e "${YELLOW}$1${NC}"; }
error() { echo -e "${RED}$1${NC}"; }

# 检查配置
check_config() {
    if [ -z "$OBSIDIAN_VAULT" ]; then
        error "❌ 请在脚本中配置 OBSIDIAN_VAULT 路径"
        exit 1
    fi

    if [ -z "$TARGET_DIR_POSTS" ] || [ -z "$TARGET_DIR_PAGES" ] || [ -z "$TARGET_DIR_BOOKS" ]; then
        error "❌ 请在脚本中配置 TARGET_DIR_POSTS / TARGET_DIR_PAGES / TARGET_DIR_BOOKS 路径"
        exit 1
    fi

    if [ ! -d "$OBSIDIAN_VAULT" ]; then
        error "❌ Obsidian vault 不存在: $OBSIDIAN_VAULT"
        exit 1
    fi
}

# 扫描 share: true 的笔记
scan_shared_notes() {
    info "📂 扫描 Obsidian vault..."
    # 使用 perl 并发处理，精确只在第一对 --- 之间的 frontmatter 查找 share: true
    # 先剥掉行尾 \r，CRLF 文件的 frontmatter 边界才能匹配
    find "$OBSIDIAN_VAULT" -type d -name '.*' -prune -o -name "*.md" -type f -print0 2>/dev/null | \
        xargs -0 -P 8 perl -nle 's/\r$//; if (/^---$/) { $c++; if ($c == 2) { $c = 0; close ARGV; next; } } if ($c == 1 && /^share:\s*true/) { print $ARGV; $c = 0; close ARGV; next; } eof && ($c = 0);' > "$SHARED_NOTES"
    local count=$(wc -l < "$SHARED_NOTES" | tr -d ' ')
    info "   找到 ${count} 篇待发布笔记"
    echo
}

# 预建文件索引（一个 find + awk 完成）
build_file_index() {
    info "📚 预建文件索引..."
    find "$OBSIDIAN_VAULT" -not -path '*/.*' -type f -print 2>/dev/null \
        | awk -F'/' '{print $NF "|" $0}' > "$INDEX_FILE"
    local count=$(wc -l < "$INDEX_FILE" | tr -d ' ')
    info "   已索引 ${count} 个文件"
    echo
}

# 判断一篇笔记是否 type: page（兼容 blog-type: page，默认 post）；命中返回 0
is_page_note() {
    awk '
        /^---[[:space:]]*$/ { c++; if (c >= 2) exit }
        c == 1 && tolower($0) ~ /^(blog-)?type:[[:space:]]*"?page/ { found = 1; exit }
        END { exit !found }
    ' "$1"
}

# 判断一篇笔记是否 type: book（兼容 blog-type: book）；命中返回 0
is_book_note() {
    awk '
        /^---[[:space:]]*$/ { c++; if (c >= 2) exit }
        c == 1 && tolower($0) ~ /^(blog-)?type:[[:space:]]*"?book/ { found = 1; exit }
        END { exit !found }
    ' "$1"
}

# 分流笔记到 posts / pages / books，并收集引用的图片附件
classify_and_collect() {
    info "🔀 分流 posts / pages / books 并检测引用文件..."
    > "$POSTS_SYNC"
    > "$PAGES_SYNC"
    > "$BOOKS_SYNC"
    > "$WARNINGS"

    # 1. 笔记本体：按 blog-type 分流（blog-type: book -> books, blog-type: page -> pages, 其余 -> posts）
    while IFS= read -r note; do
        [ -z "$note" ] && continue
        local base="${note##*/}"
        if is_book_note "$note"; then
            echo "$base|$note" >> "$BOOKS_SYNC"
        elif is_page_note "$note"; then
            echo "$base|$note" >> "$PAGES_SYNC"
        else
            echo "$base|$note" >> "$POSTS_SYNC"
        fi
    done < "$SHARED_NOTES"

    # 同名笔记会被 last-wins 覆盖（行为保持不变），这里先记 MULTIPLE 警告让用户看到
    local list
    for list in "$POSTS_SYNC" "$PAGES_SYNC" "$BOOKS_SYNC"; do
        awk -F'|' '
            { if ($1 in paths) { dup[$1] = 1; paths[$1] = paths[$1] " | " $2 } else paths[$1] = $2 }
            END { for (b in dup) print "MULTIPLE:" b ":" paths[b] }
        ' "$list" >> "$WARNINGS"
    done

    # 2. 引用的图片/附件：按笔记归属分流到 posts 或 books
    perl -e '
        my $index_file = "'"$INDEX_FILE"'";
        my $shared_notes = "'"$SHARED_NOTES"'";
        my $posts_sync_file = "'"$POSTS_SYNC"'";
        my $books_sync_file = "'"$BOOKS_SYNC"'";
        my $warnings_file = "'"$WARNINGS"'";

        my (%index, %dups);
        open my $idx_fh, "<", $index_file or die "Cannot open index: $!";
        while (<$idx_fh>) {
            chomp;
            my ($base, $path) = split /\|/, $_, 2;
            # 同名文件记下全部候选；覆盖行为保持 last-wins，命中引用时才告警
            if (exists $index{$base}) {
                $dups{$base} = exists $dups{$base} ? "$dups{$base} | $path" : "$index{$base} | $path";
            }
            $index{$base} = $path;
        }
        close $idx_fh;

        my (%added_posts, %added_books, %warned);
        open my $warn_fh, ">>", $warnings_file or die;
        open my $posts_sync_fh, ">>", $posts_sync_file or die;
        open my $books_sync_fh, ">>", $books_sync_file or die;

        open my $notes_fh, "<", $shared_notes or die;
        while (my $note = <$notes_fh>) {
            chomp $note;
            open my $content_fh, "<", $note or do { warn "Cannot open note $note: $!"; next; };
            my $content = do { local $/; <$content_fh> };
            close $content_fh;

            my ($fm) = ($content =~ /\A---\r?\n(.*?)\r?\n---(?:\r?\n|\z)/s);
            my $is_book = defined($fm) && ($fm =~ /^(?:blog-)?type:\s*[\x22\x27]?book[\x22\x27]?\s*(?:#.*)?$/mi);

            my @refs;
            while ($content =~ /!\[\[([^\]|#]+)/g) {
                my $r = $1;
                $r =~ s/\\+$//;
                push @refs, $r;
            }
            while ($content =~ /(?<!!)\[\[([^\]|#]+)/g) {
                my $wiki_ref = $1;
                $wiki_ref =~ s/\\+$//;
                push @refs, $wiki_ref if $wiki_ref =~ /\.(png|jpe?g|gif|webp|avif|svg|pdf|mp4|mov|webm|mp3|m4a|wav|zip|rar|7z|docx?|xlsx?|pptx?)$/i;
            }
            while ($content =~ /!\[[^\]]*\]\(([^)#?]+)\)/g) {
                my $r = $1;
                $r =~ s/\\+$//;
                push @refs, $r;
            }
            while ($content =~ /(?<!!)\[[^\]]*\]\(([^)#?]+)\)/g) {
                my $r = $1;
                $r =~ s/\\+$//;
                push @refs, $r;
            }

            for my $ref (@refs) {
                $ref =~ s/^\s+|\s+$//g;
                $ref =~ s/\\+$//g;
                $ref =~ s/^\s+|\s+$//g;
                $ref =~ s/^<(.*)>$/$1/;                         # 标准 Markdown 的 <路径> 包裹形式
                next if $ref =~ m{^https?://|^mailto:|^/};
                $ref =~ s/%([0-9A-Fa-f]{2})/chr(hex($1))/ge;    # %20 等百分号编码还原为原始文件名
                $ref =~ s/\\+$//g;
                $ref =~ s/^\s+|\s+$//g;
                next unless $ref =~ /\.[A-Za-z0-9]{1,10}$/;
                next if $ref =~ /\.(md|mdx|markdown)$/i;

                my $found_path = "";
                my $dir = $note;
                $dir =~ s{/[^/]+$}{};
                my $rel_path = "$dir/$ref";
                if (-f $rel_path) {
                    $found_path = $rel_path;
                } else {
                    my $base = $ref;
                    $base =~ s{.*/}{};
                    if (exists $index{$base}) {
                        $found_path = $index{$base};
                        if (exists $dups{$base} && !$warned{$base}++) {
                            print $warn_fh "MULTIPLE:$base:$dups{$base}\n";
                        }
                    }
                }

                if ($found_path) {
                    my $ref_basename = $found_path;
                    $ref_basename =~ s{.*/}{};
                    if ($is_book) {
                        if (!$added_books{$ref_basename}) {
                            print $books_sync_fh "$ref_basename|$found_path\n";
                            $added_books{$ref_basename} = 1;
                        }
                    } else {
                        if (!$added_posts{$ref_basename}) {
                            print $posts_sync_fh "$ref_basename|$found_path\n";
                            $added_posts{$ref_basename} = 1;
                        }
                    }
                } else {
                    print $warn_fh "NOT_FOUND:$ref\n";
                }
            }
        }
        close $notes_fh;
        close $posts_sync_fh;
        close $books_sync_fh;
        close $warn_fh;
    '

    local p=$(wc -l < "$POSTS_SYNC" | tr -d ' ')
    local g=$(wc -l < "$PAGES_SYNC" | tr -d ' ')
    local b=$(wc -l < "$BOOKS_SYNC" | tr -d ' ')
    info "   posts: ${p} 项   pages: ${g} 项   books: ${b} 项（含封面附件）"
    echo
}

# 计算单个目标目录的 增/改/删
calc_target() {
    local target_dir="$1" sync_file="$2" add="$3" update="$4" del="$5"
    > "$add"; > "$update"; > "$del"

    # 新增 / 修改：按内容比对（cmp），目标相对名|源绝对路径
    while IFS='|' read -r filename source_path; do
        [ -z "$filename" ] && continue
        local target_path="$target_dir/$filename"
        if [ ! -f "$target_path" ]; then
            echo "$filename|$source_path" >> "$add"
        elif ! cmp -s "$source_path" "$target_path"; then
            echo "$filename|$source_path" >> "$update"
        fi
    done < "$sync_file"

    # 删除：目标目录里有、但同步集没有的（单向同步，以 Obsidian 为准；跳过以 . 或 _ 开头的系统/隐藏文件）
    if [ -d "$target_dir" ]; then
        find "$target_dir" -maxdepth 1 -type f ! -name '.*' ! -name '_*' -exec basename {} \; | sort > "$TEMP_DIR/existing.txt"
        cut -d'|' -f1 "$sync_file" | sort -u > "$TEMP_DIR/syncing.txt"
        comm -13 "$TEMP_DIR/syncing.txt" "$TEMP_DIR/existing.txt" > "$del"
    fi
}

# 计算所有目标的变化
calculate_changes() {
    calc_target "$TARGET_DIR_POSTS" "$POSTS_SYNC" "$TO_ADD_POSTS" "$TO_UPDATE_POSTS" "$TO_DELETE_POSTS"
    calc_target "$TARGET_DIR_PAGES" "$PAGES_SYNC" "$TO_ADD_PAGES" "$TO_UPDATE_PAGES" "$TO_DELETE_PAGES"
    calc_target "$TARGET_DIR_BOOKS" "$BOOKS_SYNC" "$TO_ADD_BOOKS" "$TO_UPDATE_BOOKS" "$TO_DELETE_BOOKS"
}

# 单个目标的预览块
preview_target() {
    local label="$1" add="$2" update="$3" del="$4"
    local a=$(wc -l < "$add" | tr -d ' ')
    local u=$(wc -l < "$update" | tr -d ' ')
    local d=$(wc -l < "$del" | tr -d ' ')
    if [ "$a" -eq 0 ] && [ "$u" -eq 0 ] && [ "$d" -eq 0 ]; then
        return
    fi
    echo
    info "[$label]"
    if [ "$a" -gt 0 ]; then
        success "  ✨ 新增 ($a):"
        cut -d'|' -f1 "$add" | sed 's/^/     + /'
    fi
    if [ "$u" -gt 0 ]; then
        info "  📝 更新 ($u):"
        cut -d'|' -f1 "$update" | sed 's/^/     ~ /'
    fi
    if [ "$d" -gt 0 ]; then
        warning "  🗑️  删除 ($d):"
        sed 's/^/     - /' "$del"
    fi
}

# 所有目标的变化总数
total_changes() {
    local t=0
    for f in "$TO_ADD_POSTS" "$TO_UPDATE_POSTS" "$TO_DELETE_POSTS" \
             "$TO_ADD_PAGES" "$TO_UPDATE_PAGES" "$TO_DELETE_PAGES" \
             "$TO_ADD_BOOKS" "$TO_UPDATE_BOOKS" "$TO_DELETE_BOOKS"; do
        t=$((t + $(wc -l < "$f" | tr -d ' ')))
    done
    echo "$t"
}

# 显示同步预览
show_preview() {
    echo "📋 同步预览"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    preview_target "posts" "$TO_ADD_POSTS" "$TO_UPDATE_POSTS" "$TO_DELETE_POSTS"
    preview_target "pages" "$TO_ADD_PAGES" "$TO_UPDATE_PAGES" "$TO_DELETE_PAGES"
    preview_target "books" "$TO_ADD_BOOKS" "$TO_UPDATE_BOOKS" "$TO_DELETE_BOOKS"
    if [ "$(total_changes)" -eq 0 ]; then
        echo
        echo "   没有需要同步的变化"
    fi
    echo
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo
}

# 显示警告
show_warnings() {
    if [ ! -s "$WARNINGS" ]; then
        return
    fi

    echo
    warning "⚠️  警告信息"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

    while IFS= read -r line; do
        if [[ "$line" == NOT_FOUND:* ]]; then
            local ref="${line#NOT_FOUND:}"
            error "❌ 未找到: \"$ref\""
        elif [[ "$line" == MULTIPLE:* ]]; then
            local rest="${line#MULTIPLE:}"
            local ref="${rest%%:*}"
            local candidates="${rest#*:}"
            warning "⚠️  找到多个: \"$ref\""
            echo "   候选: $candidates"
        fi
    done < "$WARNINGS"

    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo
}

# 确认操作
confirm() {
    local prompt="$1"
    local default="${2:-Y}"

    if [ "$default" = "Y" ]; then
        read -p "$prompt [Y/n] " -r answer
        answer=${answer:-Y}
    else
        read -p "$prompt [y/N] " -r answer
        answer=${answer:-N}
    fi

    [[ "$answer" =~ ^[Yy]$ ]]
}

# 执行单个目标的复制 + 删除
exec_target() {
    local target_dir="$1" add="$2" update="$3" del="$4"
    mkdir -p "$target_dir"

    cat "$add" "$update" 2>/dev/null | while IFS='|' read -r filename source_path; do
        if [ -n "$filename" ] && [ -n "$source_path" ] && [ -f "$source_path" ]; then
            cp "$source_path" "$target_dir/$filename"
            success "   ✅ $filename"
        fi
    done

    while IFS= read -r filename; do
        if [ -n "$filename" ]; then
            rm -f "$target_dir/$filename"
            warning "   🗑️  $filename"
        fi
    done < "$del"
}

# 执行同步
execute_sync() {
    info "🚀 执行同步..."
    exec_target "$TARGET_DIR_POSTS" "$TO_ADD_POSTS" "$TO_UPDATE_POSTS" "$TO_DELETE_POSTS"
    exec_target "$TARGET_DIR_PAGES" "$TO_ADD_PAGES" "$TO_UPDATE_PAGES" "$TO_DELETE_PAGES"
    exec_target "$TARGET_DIR_BOOKS" "$TO_ADD_BOOKS" "$TO_UPDATE_BOOKS" "$TO_DELETE_BOOKS"
    echo
    success "✅ 同步完成"
    echo
}

# Git 操作
git_commit_and_push() {
    # 找到 git 仓库根目录（从 posts 目录往上找）
    local git_root="$TARGET_DIR_POSTS"
    while [ ! -d "$git_root/.git" ]; do
        git_root=$(dirname "$git_root")
        if [ "$git_root" = "/" ]; then
            error "❌ 未找到 git 仓库"
            return 1
        fi
    done

    cd "$git_root"

    # 先拉取远程更新，避免冲突
    info "📥 拉取远程更新..."
    git fetch origin

    # 只看三个同步目录是否有变化（防止混入其它修改）
    local changes=$(git status --porcelain "$TARGET_DIR_POSTS" "$TARGET_DIR_PAGES" "$TARGET_DIR_BOOKS")
    if [ -z "$changes" ]; then
        info "📝 同步目录没有需要提交的变化"
        return 0
    fi

    # Git add 强制限定只添加三个同步目录
    git add "$TARGET_DIR_POSTS" "$TARGET_DIR_PAGES" "$TARGET_DIR_BOOKS"

    # Git commit
    local date=$(date +%Y-%m-%d)
    local commit_msg="sync: update content from obsidian ($date)"
    git commit -m "$commit_msg"
    info "📝 已创建 commit: $commit_msg"

    # Rebase 到远程最新
    info "🔄 合并远程更新..."
    if ! git pull --rebase origin main; then
        error "❌ 合并冲突，请手动解决"
        return 1
    fi

    # Git push
    git push
    success "🚀 已推送到远程仓库"

    return 0
}

# 主函数
main() {
    echo
    info "🔄 Obsidian to GitHub 同步工具"
    echo

    check_config

    info "📁 Obsidian: $OBSIDIAN_VAULT"
    info "📁 posts:    $TARGET_DIR_POSTS"
    info "📁 pages:    $TARGET_DIR_PAGES"
    info "📁 books:    $TARGET_DIR_BOOKS"
    echo

    # 预建文件索引（全库只 find 一次）
    build_file_index

    # 扫描共享笔记
    scan_shared_notes

    local note_count=$(wc -l < "$SHARED_NOTES" | tr -d ' ')
    if [ "$note_count" -eq 0 ]; then
        info "没有找到 share: true 的笔记"
        exit 0
    fi

    # 分流 + 收集资源
    classify_and_collect

    # 计算变化
    calculate_changes

    # 显示预览
    show_preview

    # 显示警告
    show_warnings

    # 检查是否有变化
    if [ "$(total_changes)" -eq 0 ]; then
        exit 0
    fi

    # 确认同步
    if ! confirm "确认执行同步？" "Y"; then
        info "已取消同步"
        exit 0
    fi

    # 执行同步
    execute_sync

    # 确认推送
    if ! confirm "确认提交并推送到远程仓库？" "Y"; then
        info "已跳过 git 操作"
        exit 0
    fi

    # Git 操作
    git_commit_and_push

    echo
    success "✨ 完成!"
    echo
}

main
