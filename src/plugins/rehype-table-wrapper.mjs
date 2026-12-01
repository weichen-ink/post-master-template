import { visit } from 'unist-util-visit';

/**
 * Rehype 插件：为表格添加响应式包装器
 * 在移动端允许表格水平滚动
 */
export default function rehypeTableWrapper() {
    return (tree) => {
        visit(tree, 'element', (node, index, parent) => {
            if (node.tagName === 'table' && parent) {
                // 创建包装器 div
                const wrapper = {
                    type: 'element',
                    tagName: 'div',
                    properties: { className: ['table-wrapper'] },
                    children: [node]
                };
                // 替换原表格为包装后的版本
                parent.children[index] = wrapper;
            }
        });
    };
}
