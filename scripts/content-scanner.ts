/**
 * Shared content scanning utilities for build scripts.
 * 
 * Single source of truth for:
 *  - Frontmatter field extraction
 *  - Scanning src/content/posts and src/content/pages
 * 
 * Used by: build-graph.ts, build-backlinks.ts
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { load as loadYaml } from 'js-yaml';

import { siteConfig } from '../src/site.config';
import {
    buildContentUrl,
    filenameToSlug,
    isHeroPostFilename,
    normalizeString,
    stripComments,
    type ContentCollectionType,
} from '../src/utils/path-utils';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

export const POSTS_DIR = path.join(PROJECT_ROOT, 'src/content/posts');
export const PAGES_DIR = path.join(PROJECT_ROOT, 'src/content/pages');
export const BOOKS_DIR = path.join(PROJECT_ROOT, 'src/content/books');

export interface ContentEntry {
    filename: string;
    slug: string;
    path: string;
    title: string;
    date: string;
    raw: string;
    body: string;
    frontmatter: Record<string, unknown>;
    collection: ContentCollectionType;
    isPage: boolean;
}

function formatDuplicateDetails(
    entries: ContentEntry[],
    selector: (entry: ContentEntry) => string,
    label: string,
): string[] {
    const groups = new Map<string, ContentEntry[]>();

    for (const entry of entries) {
        const key = selector(entry);
        const existing = groups.get(key) || [];
        existing.push(entry);
        groups.set(key, existing);
    }

    return Array.from(groups.entries())
        .filter(([, group]) => group.length > 1)
        .map(([key, group]) => {
            const files = group
                .map((entry) => `${entry.collection}:${entry.filename}`)
                .join(', ');
            return `- duplicate ${label} "${key}" in ${files}`;
        });
}

/**
 * Extract the raw YAML frontmatter block.
 */
function extractFrontmatterBlock(content: string): string | null {
    const frontmatterMatch = content.match(/^---\s*([\s\S]*?)\s*---/);
    return frontmatterMatch ? frontmatterMatch[1] : null;
}

function stripFrontmatter(content: string): string {
    return content.replace(/^---\s*[\s\S]*?\s*---\s*/, '');
}

function normalizeFrontmatterValue(value: unknown): string | null {
    if (value == null) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string') {
        const normalized = value.trim();
        return normalized.length > 0 ? normalized : null;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    return null;
}

function parseFrontmatter(content: string): Record<string, unknown> {
    const block = extractFrontmatterBlock(content);
    if (!block) return {};

    try {
        const parsed = loadYaml(block);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
        }
    } catch (error) {
        console.warn(`[content-scanner] Failed to parse frontmatter: ${error instanceof Error ? error.message : String(error)}`);
    }

    return {};
}

/**
 * Extract a single field value from YAML frontmatter.
 */
export function extractFrontmatterField(content: string, field: string): string | null {
    const frontmatter = parseFrontmatter(content);
    return normalizeFrontmatterValue(frontmatter[field]);
}

function createContentEntry(
    filename: string,
    filePath: string,
    collection: ContentCollectionType,
): ContentEntry {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const frontmatter = parseFrontmatter(raw);
    const body = stripComments(stripFrontmatter(raw));
    const slug = normalizeFrontmatterValue(frontmatter.slug) || filenameToSlug(filename);
    const title = normalizeFrontmatterValue(frontmatter.title) || filename.replace(/\.md$/, '');
    const date =
        normalizeFrontmatterValue(frontmatter.created) ||
        normalizeFrontmatterValue(frontmatter.updated) ||
        normalizeFrontmatterValue(frontmatter.date) ||
        normalizeFrontmatterValue(frontmatter.completion_date) ||
        new Date().toISOString().split('T')[0];
    const isHero = collection === 'posts' && isHeroPostFilename(filename);
    const entryPath = isHero ? '/' : buildContentUrl(collection, slug);

    return {
        filename,
        slug,
        path: entryPath,
        title,
        date,
        raw,
        body,
        frontmatter,
        collection,
        isPage: collection === 'pages',
    };
}

export function validateContentEntries(entries: ContentEntry[]): void {
    // Canonical URL path must be globally unique across all collections
    const duplicatePaths = formatDuplicateDetails(entries, (entry) => entry.path, 'path');

    if (duplicatePaths.length > 0) {
        throw new Error(
            `[content-scanner] Content integrity check failed:\n${duplicatePaths.join('\n')}`,
        );
    }
}

/**
 * Recursively collect non-hidden, non-underscore .md file paths under a directory.
 */
function collectMarkdownFiles(dir: string): string[] {
    const results: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...collectMarkdownFiles(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
            results.push(fullPath);
        }
    }
    return results;
}

function isEntryPublished(fm: Record<string, unknown>): boolean {
    const draft = fm.draft;
    if (draft === true || (typeof draft === 'string' && draft.trim().toLowerCase() === 'true')) {
        return false;
    }
    const share = fm.share;
    if (share === false || (typeof share === 'string' && share.trim().toLowerCase() === 'false')) {
        return false;
    }
    return true;
}

/**
 * Scan all published markdown files in posts, pages, and books directories.
 */
export function scanAllContent(): ContentEntry[] {
    const entries: ContentEntry[] = [];
    const collections: { dir: string; type: ContentCollectionType }[] = [
        { dir: POSTS_DIR, type: 'posts' },
        { dir: PAGES_DIR, type: 'pages' },
        { dir: BOOKS_DIR, type: 'books' },
    ];

    for (const { dir, type } of collections) {
        if (!fs.existsSync(dir)) continue;
        for (const filePath of collectMarkdownFiles(dir)) {
            const item = createContentEntry(path.basename(filePath), filePath, type);
            if (isEntryPublished(item.frontmatter)) {
                entries.push(item);
            }
        }
    }

    validateContentEntries(entries);

    return entries;
}

/**
 * Common regex for [[WikiLink]] and [[WikiLink|Display]]
 */
export const WIKI_LINK_PATTERN = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

/**
 * Resolves all valid internal WikiLinks from a body of text.
 * Returns an array of objects containing the target ContentEntry and the original target name.
 */
export function resolveWikiLinks(
    body: string,
    allSources: ContentEntry[],
): { target: ContentEntry; rawTarget: string; displayText: string }[] {
    const results: { target: ContentEntry; rawTarget: string; displayText: string }[] = [];
    let match;

    // Reset regex state (important for global regex in loops)
    WIKI_LINK_PATTERN.lastIndex = 0;

    while ((match = WIKI_LINK_PATTERN.exec(body)) !== null) {
        const rawInner = match[1]?.trim().replace(/\\+$/, '').trim();
        if (!rawInner) continue;

        // [[Note#Heading]] / [[Note#Heading|alias]]：锚点不参与目标匹配
        const targetName = rawInner.split('#')[0].trim();
        if (!targetName) continue; // [[#Heading]] 页内锚点，无目标

        const displayText = match[2]?.trim() || rawInner;

        // Skip image embeds
        if (/\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)$/i.test(targetName)) {
            continue;
        }

        // Find target in sources
        const target = allSources.find(p =>
            p.filename.replace(/\.md$/, '') === targetName ||
            normalizeString(p.filename.replace(/\.md$/, '')) === normalizeString(targetName) ||
            p.slug === targetName ||
            p.slug === filenameToSlug(targetName)
        );

        if (target) {
            results.push({ target, rawTarget: targetName, displayText });
        }
    }

    return results;
}
