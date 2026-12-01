import rawSiteConfig from '../site.config.json';

export interface UrlReplacementRule {
    from: string;
    to: string;
}

export interface SocialLinkItem {
    id: string;
    name: string;
    href: string;
}

export interface FeaturedEntryItem {
    href: string;
    label: string;
    title: string;
    description: string;
}

export interface NavHeaderItem {
    href: string;
    label: string;
    exact?: boolean;
}

export interface SiteConfig {
    siteUrl: string;
    title: string;
    description: string;
    author: string;
    authorZh: string;
    language: 'zh' | 'en';
    branding: {
        avatar: string;
        logo: string;
        heroArt: string;
        defaultCover: string;
    };
    urlReplacements: UrlReplacementRule[];
    content: {
        heroPost: string;
        homeDefaultView: 'latest' | 'hot' | 'recommended';
    };
    social: SocialLinkItem[];
    entries: FeaturedEntryItem[];
    navigation: {
        header: NavHeaderItem[];
    };
    footer: {
        startYear: number;
        copyrightHolder: string;
        copyrightHolderZh: string;
        hosting: {
            name: string;
            url: string;
        };
        icpBeian: string;
        policeBeian: string;
        customHtml: string;
    };
    integrations: {
        comments: {
            provider: 'artalk';
            enabled: boolean;
            server: string;
            site: string;
        };
    };
    watermark: {
        enabled: boolean;
        text: string;
        minWidth: number;
    };
    dev: {
        allowedHosts: string[];
    };
}

const raw = (rawSiteConfig ?? {}) as Partial<SiteConfig>;

const rawDefaultView = raw.content?.homeDefaultView;
const homeDefaultView: 'latest' | 'hot' | 'recommended' =
    rawDefaultView === 'hot' || rawDefaultView === 'recommended' ? rawDefaultView : 'latest';

/**
 * 全站配置中心（单一事实真源位于根目录 site.config.json，支持手改与 Post Master 插件可视化同步）
 */
export const siteConfig: SiteConfig = {
    siteUrl: (raw.siteUrl || 'https://example.com').replace(/\/+$/, ''),
    title: raw.title || 'Post Master',
    description: raw.description || '基于 Obsidian 写作的数字花园与个人博客。',
    author: raw.author?.trim() || 'Weichen',
    authorZh: raw.authorZh?.trim() ?? (raw.author?.trim() ? '' : '微尘'),
    language: raw.language === 'en' ? 'en' : 'zh',
    branding: {
        avatar: raw.branding?.avatar ?? '/src/assets/avatar.jpg',
        logo: raw.branding?.logo ?? '',
        heroArt: raw.branding?.heroArt ?? '/src/assets/ink_avatar.png',
        defaultCover: raw.branding?.defaultCover ?? '/src/assets/default-covers',
    },
    urlReplacements: Array.isArray(raw.urlReplacements) ? raw.urlReplacements : [],
    content: {
        heroPost: raw.content?.heroPost || '首页.md',
        homeDefaultView,
    },
    social: Array.isArray(raw.social) ? raw.social : [],
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    navigation: {
        header: Array.isArray(raw.navigation?.header) && raw.navigation.header.length > 0
            ? raw.navigation.header
            : [
                { href: '/', label: '首页' },
                { href: '/posts', label: '文章' },
                { href: '/categories', label: '分类' },
                { href: '/books', label: '书架' },
                { href: '/about', label: '关于' },
            ],
    },
    footer: {
        startYear: Number(raw.footer?.startYear) || new Date().getFullYear(),
        copyrightHolder: raw.footer?.copyrightHolder?.trim() || '',
        copyrightHolderZh: raw.footer?.copyrightHolderZh?.trim() || '',
        hosting: {
            name: raw.footer?.hosting?.name ?? '',
            url: raw.footer?.hosting?.url ?? '',
        },
        icpBeian: raw.footer?.icpBeian ?? '',
        policeBeian: raw.footer?.policeBeian ?? '',
        customHtml: raw.footer?.customHtml ?? '',
    },
    integrations: {
        comments: {
            provider: 'artalk',
            enabled: Boolean(raw.integrations?.comments?.enabled),
            server: raw.integrations?.comments?.server ?? '',
            site: raw.integrations?.comments?.site ?? '',
        },
    },
    watermark: {
        enabled: Boolean(raw.watermark?.enabled),
        text: raw.watermark?.text ?? '',
        minWidth: Number(raw.watermark?.minWidth) || 1000,
    },
    dev: {
        allowedHosts: Array.isArray(raw.dev?.allowedHosts) ? raw.dev.allowedHosts : [],
    },
};
