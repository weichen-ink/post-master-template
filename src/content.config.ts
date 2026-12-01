import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import path from 'node:path';
import { resolveForAstro } from './utils/file-resolver';
import { parseCoverUrl } from './utils/url-replacer';

/**
 * 辅助函数：处理 YAML 空值 (null) 转为 undefined
 * 解决 frontmatter 中 key: 留空导致的类型错误
 */
const nullableBoolean = () =>
  z.preprocess((val) => {
    if (val === null || val === undefined || val === '') return undefined;
    if (typeof val === 'string') {
      const lower = val.trim().toLowerCase();
      if (lower === 'true') return true;
      if (lower === 'false') return false;
    }
    return val;
  }, z.boolean().optional());

const nullableString = () =>
  z.preprocess((val) => val === null ? undefined : String(val).trim() || undefined, z.string().optional());

const stringListField = () =>
  z.preprocess((val) => {
    if (val === null) return undefined;
    if (typeof val === 'string') {
      return val.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    }
    return val;
  }, z.array(z.string()).optional());

/**
 * 共享的功能开关 schema
 * 不设置默认值，由布局组件根据内容类型决定
 */
const featureToggles = {
  showTitle: nullableBoolean(),
  showToc: nullableBoolean(),
  showComments: nullableBoolean(),
  showNav: nullableBoolean(),
  showMeta: nullableBoolean(),
  showGraph: nullableBoolean(),
};

/**
 * 跨集合通用的基础内容字段（posts / pages / books 共享）
 * 其中 type ('post' | 'page' | 'book') 为发布分流标识（同时向下兼容历史 blog-type）
 */
const baseContentFields = {
  title: nullableString(),
  description: nullableString(),
  created: z.coerce.date().optional(),
  updated: z.coerce.date().optional(),
  date: z.coerce.date().optional(),
  slug: nullableString(),
  type: nullableString(),
  'blog-type': nullableString(),
  share: nullableBoolean(),
  draft: nullableBoolean(),
  ...featureToggles,
};

function generatePathId({ entry }: { entry: string }): string {
  // 明确只去掉内容文件扩展名，避免误伤含点的文件名（如 Vol.7 xxx.md）
  return entry.replace(/\.(md|mdx|markdown|json|yaml|yml)$/i, '');
}

const posts = defineCollection({
  loader: glob({
    pattern: '**/[^_]*.md',
    base: './src/content/posts',
    generateId: generatePathId,
  }),
  schema: ({ image }) => z.object({
    ...baseContentFields,
    categories: stringListField(),

    cover: z.preprocess((val) => {
      if (val === null || val === undefined) {
        return undefined;
      }

      if (typeof val === 'string') {
        const cleanCover = parseCoverUrl(val);
        if (!cleanCover) return undefined;

        // 如果是远程 URL 或绝对路径，直接作为字符串返回，不走本地文件解析
        if (/^https?:\/\//i.test(cleanCover) || cleanCover.startsWith('/')) {
          return cleanCover;
        }

        const resolvedPath = resolveForAstro(cleanCover);

        if (resolvedPath) {
          const isSystemPath =
            path.isAbsolute(resolvedPath) && resolvedPath.startsWith(process.cwd());

          if (!isSystemPath && !resolvedPath.startsWith('/@fs')) {
            return resolvedPath;
          }
        }

        return `./${cleanCover}`;
      }

      return val;
    }, z.union([image(), z.string()]).optional()),

    featured: z.preprocess(
      (val) => val === null ? undefined : val,
      z.boolean().optional().default(false),
    ),
  }),
});

const pages = defineCollection({
  loader: glob({
    pattern: '**/[^_]*.md',
    base: './src/content/pages',
    generateId: generatePathId,
  }),
  schema: z.object({
    ...baseContentFields,
  }),
});

const books = defineCollection({
  loader: glob({
    pattern: '**/[^_]*.md',
    base: './src/content/books',
    generateId: generatePathId,
  }),
  schema: z.object({
    ...baseContentFields,
    subtitle: nullableString(),
    author: z.preprocess((val) => {
      if (val === null || val === undefined) return undefined;
      if (Array.isArray(val)) return val.join(' / ');
      return String(val);
    }, z.string().optional()),
    cover: z.preprocess((val) => {
      if (val === null || val === undefined) return '';
      return parseCoverUrl(val);
    }, z.string().optional().default('')),
    rating: z.preprocess((val) => {
      if (val === null || val === undefined) return '';
      return String(val).trim();
    }, z.string().optional().default('')),
    status: z.preprocess((val) => {
      if (val === null || val === undefined) return '想看';
      const s = String(val).trim();
      if (s.includes('在看') || s.includes('在读')) return '在读';
      if (s.includes('已读')) return '已读';
      if (s.includes('想看')) return '想看';
      return s || '想看';
    }, z.string().optional().default('想看')),
    completion_date: z.preprocess((val) => {
      if (val === null || val === undefined) return undefined;
      if (val instanceof Date && !isNaN(val.getTime())) {
        return val.toISOString().split('T')[0];
      }
      const str = String(val).trim();
      return str || undefined;
    }, z.string().optional()),
  }),
});

export const collections = { posts, pages, books };
