
import { visit } from 'unist-util-visit';

/**
 * Remark Plugin: Smart Autolink Fix
 * 修复 GFM Autolink 贪婪匹配问题（误吞中文全角括号、句号等）
 * 
 * 场景：
 * - 输入：(http://example.com/）
 * - GFM 输出：Link { url: "http://example.com/）" }
 * - 期望：Link { url: "http://example.com/" } + Text { value: "）" }
 */
export default function remarkSmartAutolinkFix() {
    return (tree) => {
        visit(tree, 'link', (node, index, parent) => {
            // 必须有效且有父节点
            if (!node.url || !parent) return;

            // 仅处理 Autolink (通常 autolink 的 children text === url)
            // 如果 children[0] 的文本和 URL 不一致，说明是 Markdown [text](url) 语法，这种通常不会有问题
            // 除非 GFM autolink 生成的也是这种结构
            const firstChild = node.children && node.children.length > 0 ? node.children[0] : null;
            if (!firstChild || firstChild.type !== 'text' || firstChild.value !== node.url) {
                return;
            }

            // 正则匹配结尾的常见全角标点
            // ） ： ， 。 ； ？ ！
            const greedySuffixRegex = /([）】：，。；？！]+.*)$/;
            const match = node.url.match(greedySuffixRegex);

            if (match) {
                const invalidSuffix = match[1];
                const cleanUrl = node.url.replace(invalidSuffix, '');

                // 1. 修正 Link 节点
                node.url = cleanUrl;
                firstChild.value = cleanUrl;

                // 2. 将被误吞的后缀作为新的 Text 节点插入到 Link 后面
                const suffixNode = {
                    type: 'text',
                    value: invalidSuffix
                };

                parent.children.splice(index + 1, 0, suffixNode);
            }
        });
    };
}
