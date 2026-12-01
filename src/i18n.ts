import { siteConfig } from './site.config';

export const siteLocale = siteConfig.language === 'en' ? 'en' : 'zh-CN';

export function ui(zh: string, en: string): string {
    return siteLocale === 'en' ? en : zh;
}

export function postCount(count: number): string {
    return ui(`共 ${count} 篇文章`, `${count} ${count === 1 ? 'post' : 'posts'}`);
}

const defaultNavLabels: Record<string, [string, string]> = {
    '/': ['首页', 'Home'],
    '/posts': ['文章', 'Posts'],
    '/categories': ['分类', 'Categories'],
    '/books': ['书架', 'Bookshelf'],
    '/demo': ['排版演示', 'Formatting demo'],
    '/friends': ['朋友', 'Friends'],
    '/about': ['关于', 'About'],
};

export function navLabel(href: string, label: string): string {
    const labels = defaultNavLabels[href];
    return labels && labels[0] === label ? ui(...labels) : label;
}
