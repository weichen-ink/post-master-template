type NavLink = { href: string; label: string; exact?: boolean };

function normalizePath(path: string): string {
    let pathname = path.split(/[?#]/, 1)[0].replace(/\/+$/, "");
    try {
        pathname = decodeURIComponent(pathname);
    } catch {
        // Leave malformed percent escapes as written.
    }
    return pathname.replace(/\/index\.html$/, "").replace(/\.html$/, "") || "/";
}

export function getActiveNavLink(pathname: string, items: NavLink[], base = "/") {
    const currentPath = normalizePath(pathname);
    const basePath = normalizePath(base);
    let active: { item: NavLink; current: "page" | "location"; length: number } | undefined;

    for (const item of items) {
        if (!item.href.startsWith("/") || item.href.startsWith("//")) continue;
        const path = normalizePath(item.href);
        const target = basePath === "/" ? path : normalizePath(`${basePath}${path}`);

        if (target === currentPath) return { item, current: "page" as const };
        if (item.exact || path === "/" || !currentPath.startsWith(`${target}/`)) continue;
        if (!active || target.length > active.length) {
            active = { item, current: "location", length: target.length };
        }
    }

    return active;
}
