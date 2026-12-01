import { visit } from 'unist-util-visit';

function getText(node) {
    if (!node) return '';
    if (node.type === 'text') return node.value || '';
    if (!Array.isArray(node.children)) return '';
    return node.children.map(getText).join('');
}

export default function rehypeMermaidPre() {
    return (tree) => {
        visit(tree, 'element', (node) => {
            if (node.tagName !== 'pre' || !Array.isArray(node.children) || node.children.length !== 1) {
                return;
            }

            const [codeNode] = node.children;
            if (codeNode?.type !== 'element' || codeNode.tagName !== 'code') {
                return;
            }

            const classNames = Array.isArray(codeNode.properties?.className)
                ? codeNode.properties.className
                : [];

            if (!classNames.includes('language-mermaid')) {
                return;
            }

            const source = getText(codeNode).trim();
            const preClassNames = Array.isArray(node.properties?.className)
                ? node.properties.className
                : [];

            node.properties = {
                ...node.properties,
                className: [...new Set([...preClassNames, 'mermaid'])],
            };
            node.children = [{ type: 'text', value: source }];
        });
    };
}
