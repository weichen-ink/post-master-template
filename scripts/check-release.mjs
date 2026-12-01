import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const packageVersion = JSON.parse(read('package.json')).version;
const marker = read('.post-master-template-version').trim();
const tag = process.argv[2];
assert.match(packageVersion, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'Package needs a stable version.');
assert.equal(marker, packageVersion, 'Template version file must match package.json.');
if (tag) assert.equal(tag, 'v' + packageVersion, 'Release tag must match the template version.');
console.log('Verified template version v' + packageVersion);
