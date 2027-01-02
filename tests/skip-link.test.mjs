import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pages = ['home.html', 'index.html', 'checkout.html', 'success.html', '404.html'];
const skipLinks = ['<a class="skip-link" href="#main-content">Skip to main content</a>', '<a href="#main-content" class="skip-link">Skip to main content</a>'];

for (const page of pages) {
  test(page + ' has a skip-to-main-content link as its first link', () => {
    const html = readFileSync(join(root, page), 'utf8');
    const skipIndex = Math.max(html.indexOf(skipLinks[0]), html.indexOf(skipLinks[1]));
    assert.notEqual(skipIndex, -1, page + ' should contain the skip link');
    assert.equal(html.indexOf('<a '), skipIndex, page + ' skip link should be the first link');
    assert.ok(skipIndex > html.indexOf('<body'), page + ' skip link should be inside the body');
    const mainIndex = html.indexOf('<main');
    assert.notEqual(mainIndex, -1, page + ' should have a main element');
    const mainTag = html.slice(mainIndex, html.indexOf('>', mainIndex) + 1);
    assert.ok(mainTag.includes('id="main-content"'), page + ' main should have id main-content');
    assert.ok(skipIndex < mainIndex, page + ' skip link should come before its target');
  });
}
