interface Window {
    __backToTopHandler?: () => void;
    __readingProgressHandler?: () => void;
    __mermaidBlocksBound?: boolean;
}

declare module "js-yaml" {
    export function load(str: string): unknown;
}

