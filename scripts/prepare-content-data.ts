import { createGraphData, writeGraphData } from './build-graph';
import { scanAllContent } from './content-scanner';

async function prepareContentData(): Promise<void> {
    console.log('🧱 Preparing content-derived data...');

    const startTime = Date.now();
    const entries = scanAllContent();

    const graph = createGraphData(entries);

    writeGraphData(graph);

    const duration = Date.now() - startTime;

    const postCount = entries.filter((entry) => entry.collection === 'posts').length;
    const pageCount = entries.filter((entry) => entry.collection === 'pages').length;
    const bookCount = entries.filter((entry) => entry.collection === 'books').length;

    console.log(`✅ Content data prepared in ${duration}ms`);
    console.log(`   📄 ${postCount} posts + ${pageCount} pages + ${bookCount} books scanned once`);
    console.log(`   🌌 ${graph.nodes.length} graph nodes / ${graph.links.length} graph links written`);
}

prepareContentData().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
