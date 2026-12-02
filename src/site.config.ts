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
    language: 'zh' | 'en';
    branding: {
        avatar: string;
        logo: string;
        favicon: string;
        ogImage: string;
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
            showPageViews: boolean;
            showSiteViews: boolean;
        };
        analytics: {
            provider: 'off' | 'ga' | 'umami' | 'cloudflare';
            gaId: string;
            umamiWebsiteId: string;
            umamiScriptUrl: string;
            cloudflareToken: string;
        };
    };
    watermark: {
        enabled: boolean;
        type: 'text' | 'image' | 'tile';
        position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center';
        opacity: number;
        scale: number;
        margin: number;
        minWidth: number;
        text: string;
        image: string;
        imageDark: string;
        autoContrast: boolean;
        color: string;
        colorDark: string;
    };
    dev: {
        allowedHosts: string[];
    };
}

const raw = (rawSiteConfig ?? {}) as unknown as Partial<SiteConfig>;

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
    author: raw.author?.trim() || (raw as { authorZh?: string }).authorZh?.trim() || 'Weichen',
    language: raw.language === 'en' ? 'en' : 'zh',
    branding: {
        avatar: raw.branding?.avatar ?? '/src/assets/avatar.jpg',
        logo: raw.branding?.logo ?? '',
        favicon: raw.branding?.favicon?.trim() ?? '',
        ogImage: raw.branding?.ogImage?.trim() ?? '',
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
        hosting: {
            name: raw.footer?.hosting?.name?.trim() ?? '',
            url: raw.footer?.hosting?.url?.trim() ?? '',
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
            showPageViews: raw.integrations?.comments?.showPageViews !== false,
            showSiteViews: raw.integrations?.comments?.showSiteViews !== false,
        },
        analytics: {
            provider:
                raw.integrations?.analytics?.provider === 'ga' ||
                raw.integrations?.analytics?.provider === 'umami' ||
                raw.integrations?.analytics?.provider === 'cloudflare' ||
                raw.integrations?.analytics?.provider === 'off'
                    ? raw.integrations.analytics.provider
                    : raw.integrations?.analytics?.gaId?.trim()
                        ? 'ga'
                        : raw.integrations?.analytics?.umamiWebsiteId?.trim()
                            ? 'umami'
                            : raw.integrations?.analytics?.cloudflareToken?.trim()
                                ? 'cloudflare'
                                : 'off',
            gaId: raw.integrations?.analytics?.gaId?.trim() ?? '',
            umamiWebsiteId: raw.integrations?.analytics?.umamiWebsiteId?.trim() ?? '',
            umamiScriptUrl: raw.integrations?.analytics?.umamiScriptUrl?.trim() ?? '',
            cloudflareToken: raw.integrations?.analytics?.cloudflareToken?.trim() ?? '',
        },
    },
    watermark: {
        enabled: Boolean(raw.watermark?.enabled),
        type: raw.watermark?.type === 'image' || raw.watermark?.type === 'tile' ? raw.watermark.type : 'text',
        position:
            raw.watermark?.position === 'bottom-left' ||
            raw.watermark?.position === 'top-right' ||
            raw.watermark?.position === 'top-left' ||
            raw.watermark?.position === 'center'
                ? raw.watermark.position
                : 'bottom-right',
        opacity: Math.min(1, Math.max(0.05, Number(raw.watermark?.opacity) || 0.65)),
        scale: Math.min(0.5, Math.max(0.05, Number(raw.watermark?.scale) || 0.16)),
        margin: Math.max(0, Number(raw.watermark?.margin ?? 24) || 0),
        minWidth: Math.max(0, Number(raw.watermark?.minWidth) || 1000),
        text: raw.watermark?.text ?? '',
        image: raw.watermark?.image ?? '',
        imageDark: raw.watermark?.imageDark ?? '',
        autoContrast: raw.watermark?.autoContrast !== false,
        color: raw.watermark?.color || '#ffffff',
        colorDark: raw.watermark?.colorDark || '#111827',
    },
    dev: {
        allowedHosts: Array.isArray(raw.dev?.allowedHosts) ? raw.dev.allowedHosts : [],
    },
};
