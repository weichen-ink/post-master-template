import { withBasePath, withDirectoryRoute } from "./with-base-path.mjs";

export function sitePath(url: string): string {
    return withBasePath(url, import.meta.env.BASE_URL);
}

export function siteHref(url: string): string {
    return withDirectoryRoute(url, import.meta.env.BASE_URL, import.meta.env.POST_MASTER_DIRECTORY_ROUTES === "true");
}
