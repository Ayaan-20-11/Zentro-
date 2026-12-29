import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from '../server/server.mjs';

const notFoundHtml = await readFile(new URL('../404.html', import.meta.url), 'utf8');

async function withServer(run) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(baseUrl);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('404.html offers recovery links back into the store', () => {
  assert.match(notFoundHtml, /<title>[^<]*Page Not Found[^<]*<\/title>/i);
  assert.match(notFoundHtml, /href="\/home\.html"/);
  assert.match(notFoundHtml, /href="\/index\.html"/);
});

test('404.html displays the missing pathname without interpreting it as HTML', () => {
  assert.match(notFoundHtml, /id="missing-path"/);
  assert.match(notFoundHtml, /\.textContent\s*=\s*window\.location\.pathname/);
  assert.doesNotMatch(notFoundHtml, /\.innerHTML\s*=/);
});

test('server returns the branded 404 page to HTML clients', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/no-such-page`, {
      headers: { accept: 'text/html' },
    });
    const body = await response.text();

    assert.equal(response.status, 404);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(body, /id="missing-path"/);
    assert.match(body, /href="\/home\.html"/);
  });
});

test('server returns plain text to non-HTML clients', async () => {
  await withServer(async (baseUrl) => {
    for (const accept of ['application/json', '*/*']) {
      const response = await fetch(`${baseUrl}/no-such-page`, {
        headers: { accept },
      });

      assert.equal(response.status, 404);
      assert.match(response.headers.get('content-type'), /text\/plain/);
      assert.equal((await response.text()).trim(), 'Not Found');
    }
  });
});

test('server answers HEAD requests for missing pages without a body', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/no-such-page`, {
      method: 'HEAD',
      headers: { accept: 'text/html' },
    });

    assert.equal(response.status, 404);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.equal(await response.text(), '');
  });
});
