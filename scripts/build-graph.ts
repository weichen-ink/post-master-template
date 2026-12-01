/**
 * 构建时预生成内容地图数据 (Graph Data)
 * 在 `npm run build` 前自动执行
 * 
 * 输出: src/data/graph.json
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { resolveWikiLinks } from './content-scanner';
import type { ContentEntry } from './content-scanner';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const OUTPUT_FILE = path.join(PROJECT_ROOT, 'src/data/graph.json');

interface GraphNode {
    id: string;      // slug
    name: string;    // title
    path: string;    // canonical URL path
    group: number;   // 1 = post, 2 = page
    val: number;     // weight/radius based on connections
}

interface GraphLink {
    source: string;  // slug of source
    target: string;  // slug of target
}

interface GraphData {
    nodes: GraphNode[];
    links: GraphLink[];
}

function writeGraphFile(graphData: GraphData): void {
    const outputDir = path.dirname(OUTPUT_FILE);
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(graphData, null, 2), 'utf-8');
}

export function createGraphData(allSources: ContentEntry[]): GraphData {
    const nodesMap = new Map<string, GraphNode>();
    const links: GraphLink[] = [];

    for (const entry of allSources) {
        const { title, collection, path: nodePath } = entry;
        const group = collection === 'pages' ? 2 : collection === 'books' ? 3 : 1;

        nodesMap.set(nodePath, {
            id: nodePath,
            name: title,
            path: nodePath,
            group,
            val: 1
        });
    }

    // Scan each source file for WikiLinks using the centralized scanner
    for (const source of allSources) {
        const resolved = resolveWikiLinks(source.body, allSources);

        for (const { target } of resolved) {
            if (target.path !== source.path) {
                const linkExists = links.some(l => l.source === source.path && l.target === target.path);
                if (!linkExists) {
                    links.push({
                        source: source.path,
                        target: target.path
                    });
                }
            }
        }
    }

    // Format output
    return {
        nodes: Array.from(nodesMap.values()),
        links: links
    };
}

export function writeGraphData(graphData: GraphData): void {
    writeGraphFile(graphData);
}
