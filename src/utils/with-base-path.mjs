export function withBasePath(url, base) {
    if (!url.startsWith("/") || url.startsWith("//")) return url;
    const prefix = base.replace(/\/+$/, "");
    const pathname = url.split(/[?#]/, 1)[0];
    if (!prefix || pathname === prefix || pathname.startsWith(`${prefix}/`)) return url;
    return prefix + url;
}

export function withDirectoryRoute(url, base, directoryRoutes) {
    const href = withBasePath(url, base);
    if (!directoryRoutes || !href.startsWith("/") || href.startsWith("//")) return href;
    const pathname = href.split(/[?#]/, 1)[0];
    const isBase = pathname === base.replace(/\/+$/, "");
    if (pathname.endsWith("/") || (!isBase && /\.[^/]+$/.test(pathname))) return href;
    return `${pathname}/${href.slice(pathname.length)}`;
}
