import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchPublicResource, isPublicAddress, isSafePublicHttpUrl } from '../scripts/public-fetch.ts';

test('Resource downloads require public uncredentialed HTTP URLs', async () => {
    assert.equal(isSafePublicHttpUrl('https://example.com/image.png'), true);
    assert.equal(isSafePublicHttpUrl('ftp://example.com/image.png'), false);
    assert.equal(isSafePublicHttpUrl('https://reader@example.com/image.png'), false);
    assert.equal(isPublicAddress('192.168.10.1'), false);
    assert.equal(isPublicAddress('::ffff:127.0.0.1'), false);
    assert.equal(isPublicAddress('fe80::1'), false);
    assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
    await assert.rejects(fetchPublicResource('http://127.0.0.1:1/image.png'), /public HTTP/);
});
