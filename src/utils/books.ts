import { getCollection, type CollectionEntry } from 'astro:content';
import fs from 'node:fs';
import path from 'node:path';
import { getEntrySlug, getPostTitle } from './posts';

export type BookEntry = CollectionEntry<'books'>;

const BOOKS_ROOT = path.resolve(process.cwd(), 'src/content/books');

export function getBookSlug(book: BookEntry): string {
    return getEntrySlug(book);
}

export function getBookTitle(book: BookEntry): string {
    return getPostTitle(book);
}

/**
 * 格式化书籍相关日期（统一输出 YYYY.MM.DD 或空字符串）
 */
export function formatBookDate(dateVal: unknown): string {
    if (!dateVal) return '';
    let year = 0, month = 0, day = 0;
    if (dateVal instanceof Date && !isNaN(dateVal.getTime())) {
        year = dateVal.getFullYear();
        month = dateVal.getMonth() + 1;
        day = dateVal.getDate();
    } else {
        const s = String(dateVal).trim();
        const match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
        if (match) {
            year = parseInt(match[1], 10);
            month = parseInt(match[2], 10);
            day = parseInt(match[3], 10);
        } else {
            const parsed = new Date(s);
            if (!isNaN(parsed.getTime())) {
                year = parsed.getFullYear();
                month = parsed.getMonth() + 1;
                day = parsed.getDate();
            }
        }
    }
    if (year && month && day) {
        const mm = String(month).padStart(2, '0');
        const dd = String(day).padStart(2, '0');
        return `${year}.${mm}.${dd}`;
    }
    return '';
}

/**
 * 获取书籍有效日期（优先级与全站文章保持一致）：
 * created > date > completion_date > 物理文件系统时间
 */
export function getBookDate(book: BookEntry): Date {
    const candidates = [book.data.created, book.data.date];
    for (const candidate of candidates) {
        if (candidate) {
            const date = new Date(candidate);
            if (!isNaN(date.getTime())) {
                return date;
            }
        }
    }

    if (book.data.completion_date) {
        const date = new Date(book.data.completion_date);
        if (!isNaN(date.getTime())) {
            return date;
        }
    }

    const filePath = path.join(BOOKS_ROOT, `${book.id}.md`);
    try {
        if (fs.existsSync(filePath)) {
            const stats = fs.statSync(filePath);
            return stats.birthtime && stats.birthtime.getTime() > 0 ? stats.birthtime : stats.mtime;
        }
    } catch {
        // ignore
    }

    return new Date(0);
}

/**
 * 按创建时间倒序排列书籍（最新创建的在前），与全站文章 sortPostsByDate 逻辑完全对齐
 */
export function sortBooksByDate(books: BookEntry[]): BookEntry[] {
    return [...books].sort((a, b) => {
        const diff = getBookDate(b).getTime() - getBookDate(a).getTime();
        if (diff !== 0) return diff;
        return (a.data.title || a.id).localeCompare(b.data.title || b.id, 'zh-CN');
    });
}

/**
 * 核心统一入口：获取所有可展示的书籍
 * 自动过滤 share: false 与 draft: true，并按日期倒序排列
 */
export async function getAllBooks(options?: { includeDrafts?: boolean }): Promise<BookEntry[]> {
    const includeDrafts = options?.includeDrafts ?? false;
    const books = await getCollection('books', ({ data }) => {
        if (data.share === false) return false;
        if (includeDrafts) return true;
        return !data.draft;
    });
    return sortBooksByDate(books);
}
