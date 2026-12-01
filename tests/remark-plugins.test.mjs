import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import remarkObsidian from '../src/plugins/remark-obsidian.mjs';
import remarkDirectives from '../src/plugins/remark-directives.mjs';

async function render(markdown) {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkDirective)
    .use(remarkObsidian)
    .use(remarkDirectives)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeStringify)
    .process({ value: markdown, path: path.resolve('src/content/posts/test.md') });
  return String(file);
}

test('highlight syntax becomes <mark> and comparisons are left alone', async () => {
  const html = await render('==hello== and a == b == c');
  assert.match(html, /<mark>hello<\/mark>/);
  assert.match(html, /a == b == c/);
});

test('Obsidian comments are stripped', async () => {
  const html = await render('before %%secret note%% after');
  assert.doesNotMatch(html, /secret note/);
});

test('unknown text directives (e.g. times like 10:30) are restored as plain text', async () => {
  const html = await render('Meet at 10:30 sharp');
  assert.match(html, /10:30/);
});

test('collapse directive renders a <details> block', async () => {
  const html = await render(':::collapse{title="More"}\nhidden body\n:::');
  assert.match(html, /<details/);
  assert.match(html, /hidden body/);
});

test('columns directive renders column containers', async () => {
  const html = await render('::::columns\n:::col\nleft\n:::\n:::col\nright\n:::\n::::');
  assert.match(html, /left/);
  assert.match(html, /right/);
});

test('code blocks keep wiki-link syntax verbatim', async () => {
  const html = await render('```\n[[Not A Link]]\n```');
  assert.match(html, /\[\[Not A Link\]\]/);
});
