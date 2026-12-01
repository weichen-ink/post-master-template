import test from 'node:test';
import assert from 'node:assert/strict';
import { emojiFaviconHref, faviconMimeType, isEmojiFavicon } from '../src/utils/favicon.ts';

test('emoji and short text are treated as emoji favicons', () => {
  for (const value of ['🌿', '🌱', '👨‍👩‍👧', '🇨🇳', '微', 'PM', ' 🌿 ']) {
    assert.equal(isEmojiFavicon(value), true, value);
  }
});

test('paths, URLs and image names are not emoji favicons', () => {
  for (const value of ['', undefined, '/src/assets/favicon.png', 'favicon.png', 'https://x.com/i.png',
    '//cdn/i.ico', './icon.svg', 'assets/icon', 'logo', 'my-site-icon', '🌿🌿🌿']) {
    assert.equal(isEmojiFavicon(value), false, String(value));
  }
});

test('emoji favicon becomes an escaped SVG data URI', () => {
  const href = emojiFaviconHref('🌿');
  assert.match(href, /^data:image\/svg\+xml,/);
  const svg = decodeURIComponent(href.slice('data:image/svg+xml,'.length));
  assert.match(svg, /<text[^>]*>🌿<\/text>/);
  const hostile = decodeURIComponent(emojiFaviconHref('<&>').slice('data:image/svg+xml,'.length));
  assert.match(hostile, /&lt;&amp;&gt;/);
  assert.doesNotMatch(hostile, /<&>/);
});

test('favicon mime type follows the extension', () => {
  assert.equal(faviconMimeType('/a/b.PNG?x=1'), 'image/png');
  assert.equal(faviconMimeType('https://x/y.svg'), 'image/svg+xml');
  assert.equal(faviconMimeType('/noext'), undefined);
});
