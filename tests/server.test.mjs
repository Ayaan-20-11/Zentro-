import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { createServer } from "../server/server.mjs";
import { products } from "../server/products.mjs";

let server;
let base;
let port;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

// fetch() (like browsers) normalises "/../" and "%2e%2e" before sending, so
// traversal attempts must go out as raw HTTP requests to be a real test.
function rawRequest(requestPath, { method = "GET", port: targetPort = port, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: targetPort, path: requestPath, method, headers },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const rawBody = Buffer.concat(chunks);
          resolve({ status: res.statusCode, headers: res.headers, body: rawBody.toString("utf8"), rawBody });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

test("products catalog mirrors the 16 storefront cards with unique ids", () => {
  assert.equal(products.length, 16);
  assert.equal(new Set(products.map((p) => p.id)).size, 16);
  for (const p of products) {
    assert.match(p.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(typeof p.name, "string");
    assert.ok(Number.isFinite(p.price) && p.price > 0);
    assert.ok(p.category);
    assert.match(p.image, /^https:\/\//);
  }
});

test("catalog stays in sync with the product cards in home.html", () => {
  const html = fs.readFileSync(new URL("../home.html", import.meta.url), "utf8");
  const fromHtml = [...html.matchAll(/addToCart\('([^']+)',(\d+)\)/g)].map((m) => [m[1], Number(m[2])]);
  const fromCatalog = products.map((p) => [p.name, p.price]);
  assert.deepEqual(fromCatalog, fromHtml);
});

test("GET /api/health returns status, service and an ISO timestamp", async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^application\/json/);
  const body = await res.json();
  assert.equal(body.status, "ok");
  assert.equal(body.service, "zentro");
  assert.equal(new Date(body.timestamp).toISOString(), body.timestamp);
});

test("GET /api/categories returns unique categories and product counts", async () => {
  const res = await fetch(`${base}/api/categories`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^application\/json/);

  const body = await res.json();
  assert.deepEqual(body, {
    count: 4,
    categories: [
      { name: "electronics", count: 8 },
      { name: "fashion", count: 2 },
      { name: "footwear", count: 3 },
      { name: "watches", count: 3 },
    ],
  });
})

test("GET /api/categories works with custom products", async (t) => {
  const custom = createServer({
    products: [
      { id: "1", name: "Book", category: "books" },
      { id: "2", name: "Novel", category: "books" },
      { id: "3", name: "Phone", category: "electronics" },
    ],
  });

  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));

  const customBase = `http://127.0.0.1:${custom.address().port}`;
  const body = await (await fetch(`${customBase}/api/categories`)).json();

  assert.deepEqual(body, {
    count: 2,
    categories: [
      { name: "books", count: 2 },
      { name: "electronics", count: 1 },
    ],
  });
});

test("GET /api/products rejects page values beyond Number.MAX_SAFE_INTEGER with 400", async () => {
  const res = await fetch(`${base}/api/products?page=999999999999999999999999&limit=5`);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(body.error, /positive integers/);
});

test("GET /api/categories skips products with missing, null, blank or non-string categories", async (t) => {
  const custom = createServer({
    products: [
      { id: "1", name: "No Cat" },
      { id: "2", name: "Null Cat", category: null },
      { id: "3", name: "Blank", category: "  " },
      { id: "4", name: "NonString", category: 42 },
      { id: "5", name: "Watch", category: " Watches " },
    ],
  });

  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));

  const customBase = `http://127.0.0.1:${custom.address().port}`;
  const body = await (await fetch(`${customBase}/api/categories`)).json();

  assert.deepEqual(body, {
    count: 1,
    categories: [{ name: "watches", count: 1 }],
  });
});

test("GET /api/categories returns an empty list when there are no products", async (t) => {
  const custom = createServer({ products: [] });

  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));

  const customBase = `http://127.0.0.1:${custom.address().port}`;
  const body = await (await fetch(`${customBase}/api/categories`)).json();

  assert.deepEqual(body, {
    count: 0,
    categories: [],
  });
});

test("non-GET requests to /api/categories return 405", async () => {
  const res = await fetch(`${base}/api/categories`, {
    method: "POST",
  });

  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET, HEAD");
  assert.deepEqual(await res.json(), {
    error: "Method Not Allowed",
  });
});

test("HEAD /api/health and /api/products mirror GET with no body", async () => {
  const health = await rawRequest("/api/health", { method: "HEAD" });
  assert.equal(health.status, 200);
  assert.equal(health.body, "");
  assert.ok(Number(health.headers["content-length"]) > 0);
  assert.match(health.headers["content-type"], /^application\/json/);

  const list = await rawRequest("/api/products", { method: "HEAD" });
  assert.equal(list.status, 200);
  assert.equal(list.body, "");
  assert.ok(Number(list.headers["content-length"]) > 0);
});

test("GET /api/products returns the whole catalog with a count", async () => {
  const res = await fetch(`${base}/api/products`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.count, 16);
  assert.equal(body.products.length, 16);
  assert.deepEqual(body.products[0], { ...products[0] });
});

test("GET /api/products?q= filters by name, case-insensitively", async () => {
  const body = await (await fetch(`${base}/api/products?q=watch`)).json();
  assert.equal(body.count, 3);
  assert.deepEqual(body.products.map((p) => p.id).sort(), ["apple-watch", "luxury-watch", "smart-watch"]);

  const upper = await (await fetch(`${base}/api/products?q=WATCH`)).json();
  assert.equal(upper.count, 3);

  const none = await (await fetch(`${base}/api/products?q=zzz-no-match`)).json();
  assert.deepEqual(none, { count: 0, products: [] });

  const blank = await (await fetch(`${base}/api/products?q=`)).json();
  assert.equal(blank.count, 16);
});

test("GET /api/products?category= filters by category, case-insensitively", async () => {
  const footwear = await (await fetch(`${base}/api/products?category=Footwear`)).json();
  assert.deepEqual(footwear.products.map((p) => p.id).sort(), ["nike-shoes", "running-shoes", "sneakers"]);

  const combined = await (await fetch(`${base}/api/products?q=watch&category=watches`)).json();
  assert.equal(combined.count, 3);

  const mismatch = await (await fetch(`${base}/api/products?q=watch&category=footwear`)).json();
  assert.equal(mismatch.count, 0);
});

test("GET /api/products paginates with page and limit", async () => {
  const page2 = await (
    await fetch(`${base}/api/products?page=2&limit=5`)
  ).json();
  assert.equal(page2.count, 5);
  assert.equal(page2.total, 16);
  assert.equal(page2.page, 2);
  assert.equal(page2.limit, 5);
  assert.equal(page2.totalPages, 4);
  assert.deepEqual(
    page2.products.map((p) => p.id),
    products.slice(5, 10).map((p) => p.id)
  );

  const limitOnly = await (await fetch(`${base}/api/products?limit=4`)).json();
  assert.equal(limitOnly.page, 1);
  assert.equal(limitOnly.count, 4);

  const pageOnly = await (await fetch(`${base}/api/products?page=2`)).json();
  assert.equal(pageOnly.limit, 8);
  assert.equal(pageOnly.count, 8);
  assert.equal(pageOnly.totalPages, 2);

  const beyond = await (
    await fetch(`${base}/api/products?page=99&limit=5`)
  ).json();
  assert.equal(beyond.count, 0);
  assert.equal(beyond.total, 16);
  assert.deepEqual(beyond.products, []);

  const filtered = await (
    await fetch(`${base}/api/products?q=watch&page=2&limit=2`)
  ).json();
  assert.equal(filtered.total, 3);
  assert.equal(filtered.count, 1);
  assert.equal(filtered.totalPages, 2);

  const unpaginated = await (await fetch(`${base}/api/products`)).json();
  assert.deepEqual(Object.keys(unpaginated), ["count", "products"]);
});

test("invalid page or limit values return 400", async () => {
  for (const query of [
    "page=0",
    "limit=0",
    "page=-1",
    "limit=abc",
    "page=1.5",
    "limit=2.5",
  ]) {
    const res = await fetch(`${base}/api/products?${query}`);
    assert.equal(res.status, 400, query);
    assert.ok((await res.json()).error);
  }
});

test("GET /api/products/:id returns a product or a 404 JSON error", async () => {
  const ok = await fetch(`${base}/api/products/macbook-air`);
  assert.equal(ok.status, 200);
  const product = await ok.json();
  assert.equal(product.name, "MacBook Air");
  assert.equal(product.price, 99999);

  const missing = await fetch(`${base}/api/products/does-not-exist`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Product not found" });

  const malformed = await rawRequest("/api/products/%E0%A4%A");
  assert.equal(malformed.status, 400);
  assert.deepEqual(JSON.parse(malformed.body), {
    error: "Invalid product ID encoding",
  });
});

test("unknown API routes return 404 and non-GET methods return 405", async () => {
  const unknown = await fetch(`${base}/api/not-a-real-route`);
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: "Not Found" });

  const tooDeep = await fetch(`${base}/api/products/a/b`);
  assert.equal(tooDeep.status, 404);

  const post = await fetch(`${base}/api/products`, { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
  assert.deepEqual(await post.json(), { error: "Method Not Allowed" });
});

test("static pages are served with the right Content-Type", async () => {
  const cases = [
    ["/", "text/html"],
    ["/index.html", "text/html"],
    ["/home.html", "text/html"],
    ["/checkout.html", "text/html"],
    ["/success.html", "text/html"],
    ["/style.css", "text/css"],
    ["/script.js", "text/javascript"],
    ["/storage.js", "text/javascript"],
    ["/background.jpg", "image/jpeg"],
    ["/assets/zentro-banner.svg", "image/svg+xml"],
    ["/screenshots/storefront.png", "image/png"],
  ];
  for (const [url, type] of cases) {
    const res = await fetch(`${base}${url}`);
    assert.equal(res.status, 200, url);
    assert.ok(res.headers.get("content-type").startsWith(type), `${url} -> ${res.headers.get("content-type")}`);
    await res.arrayBuffer();
  }

  const home = await (await fetch(`${base}/home.html`)).text();
  assert.equal(home, fs.readFileSync(new URL("../home.html", import.meta.url), "utf8"));
});

test("HEAD works for static files and other static methods get 405", async () => {
  const head = await rawRequest("/style.css", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.body, "");
  assert.ok(Number(head.headers["content-length"]) > 0);

  const post = await rawRequest("/home.html", { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, "GET, HEAD");
});

test("path traversal attempts are rejected and never leak files", async () => {
  const attempts = [
    "/../package.json",
    "/%2e%2e/package.json",
    "/%2E%2E/package.json",
    "/..%2fpackage.json",
    "/%2e%2e%2fpackage.json",
    "/assets/../../package.json",
    "/assets/..%5c..%5cpackage.json",
    "/..\\package.json",
    "/%00",
    "/index.html%00.png",
    "//../package.json",
  ];
  for (const attempt of attempts) {
    const res = await rawRequest(attempt);
    assert.ok([400, 403, 404].includes(res.status), `${attempt} -> ${res.status}`);
    assert.ok(!res.body.includes('"name": "zentro"'), `${attempt} leaked package.json`);
  }
  // The explicit traversal forms must be refused outright, not merely missing.
  assert.equal((await rawRequest("/../package.json")).status, 403);
  assert.equal((await rawRequest("/%2e%2e/package.json")).status, 403);
  assert.equal((await rawRequest("/%E0%A4%A")).status, 400);
});

test("only public storefront files are served, not repository internals", async () => {
  for (const url of [
    "/package.json",
    "/README.md",
    "/.git/config",
    "/.github/workflows/ci.yml",
    "/server/server.mjs",
    "/tests/server.test.mjs",
    "/scripts/validate.mjs",
    "/assets/",
    "/assets",
    "/assets/missing.svg",
    "/nope.html",
  ]) {
    const res = await rawRequest(url);
    assert.equal(res.status, 404, url);
  }
});

test("symlinks that point outside the root are not followed", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-root-"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-outside-"));
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(outside, "secret.txt"), "top secret");
  fs.writeFileSync(path.join(root, "index.html"), "<!DOCTYPE html><title>ok</title>");
  fs.mkdirSync(path.join(root, "assets"));
  try {
    fs.symlinkSync(path.join(outside, "secret.txt"), path.join(root, "assets", "leak.svg"));
  } catch {
    t.skip("symlinks are not available on this platform");
    return;
  }

  const custom = createServer({ root });
  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));
  const customPort = custom.address().port;

  const ok = await rawRequest("/", { port: customPort });
  assert.equal(ok.status, 200);

  const leak = await rawRequest("/assets/leak.svg", { port: customPort });
  assert.equal(leak.status, 403);
  assert.ok(!leak.body.includes("top secret"));
});

test("createServer accepts a custom product list", async (t) => {
  const custom = createServer({
    products: [{ id: "x", name: "Only One", price: 1, category: "misc", image: "https://example.com/x.png" }],
  });
  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));
  const customBase = `http://127.0.0.1:${custom.address().port}`;

  const body = await (await fetch(`${customBase}/api/products`)).json();
  assert.equal(body.count, 1);
  assert.equal(body.products[0].id, "x");
});

test("GET /api/products/:id/related returns same-category products (#146)", async () => {
  const res = await fetch(`${base}/api/products/smart-watch/related`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.productId, "smart-watch");
  assert.equal(body.category, "watches");
  assert.equal(body.count, 2);
  assert.deepEqual(
    body.products.map((p) => p.id),
    ["apple-watch", "luxury-watch"]
  );
});

test("GET /api/products/:id/related respects the optional ?limit= (#146)", async () => {
  const res = await fetch(`${base}/api/products/iphone-16/related?limit=2`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.count, 2);
  assert.equal(body.products.length, 2);
  assert.ok(body.products.every((p) => p.id !== "iphone-16"));
});

test("GET /api/products/:id/related rejects unknown ids, bad limits and bad encodings (#146)", async () => {
  assert.equal((await fetch(`${base}/api/products/does-not-exist/related`)).status, 404);
  assert.equal((await fetch(`${base}/api/products/smart-watch/related?limit=0`)).status, 400);
  assert.equal((await fetch(`${base}/api/products/smart-watch/related?limit=abc`)).status, 400);

  // fetch() normalises malformed percent-encoding, so this goes out raw.
  const malformed = await rawRequest("/api/products/%E0%A4%A/related");
  assert.equal(malformed.status, 400);

  const head = await rawRequest("/api/products/smart-watch/related", { method: "HEAD" });
  assert.equal(head.status, 200);
});

test("GET /api/stats summarizes the default 16-product catalog (#130)", async () => {
  const res = await fetch(`${base}/api/stats`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.totalProducts, 16);
  assert.equal(body.totalCategories, 4);
  assert.equal(body.minPrice, 799);
  assert.equal(body.maxPrice, 99999);
  assert.equal(
    body.averagePrice,
    Math.round(products.reduce((sum, p) => sum + p.price, 0) / products.length)
  );
});

test("GET /api/stats handles custom and empty catalogs (#130)", async (t) => {
  const custom = createServer({
    products: [
      { id: "a", name: "A", price: 100, category: "x" },
      { id: "b", name: "B", price: 300, category: "x" },
      { id: "c", name: "C", price: 200, category: "y" },
    ],
  });
  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));
  const customBase = `http://127.0.0.1:${custom.address().port}`;

  const customBody = await (await fetch(`${customBase}/api/stats`)).json();
  assert.deepEqual(customBody, {
    totalProducts: 3,
    totalCategories: 2,
    minPrice: 100,
    maxPrice: 300,
    averagePrice: 200,
  });

  const empty = createServer({ products: [] });
  await new Promise((resolve) => empty.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => empty.close(resolve)));
  const emptyBase = `http://127.0.0.1:${empty.address().port}`;

  const emptyBody = await (await fetch(`${emptyBase}/api/stats`)).json();
  assert.deepEqual(emptyBody, {
    totalProducts: 0,
    totalCategories: 0,
    minPrice: null,
    maxPrice: null,
    averagePrice: null,
  });
});

test("createServer({ logger }) reports completed requests and stays silent otherwise (#131)", async (t) => {
  const entries = [];
  const custom = createServer({
    logger: (entry) => entries.push(entry),
  });
  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));
  const customBase = `http://127.0.0.1:${custom.address().port}`;

  await fetch(`${customBase}/api/health`);
  await fetch(`${customBase}/api/nope`);

  // "finish" fires as the response drains; wait a tick for both entries.
  const deadline = Date.now() + 2000;
  while (entries.length < 2 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  assert.equal(entries.length, 2);
  assert.deepEqual(
    entries.map((e) => [e.method, e.path, e.status]),
    [
      ["GET", "/api/health", 200],
      ["GET", "/api/nope", 404],
    ]
  );
  for (const entry of entries) {
    assert.equal(typeof entry.durationMs, "number");
    assert.ok(entry.durationMs >= 0);
  }
});

test("browser navigation 404s get the branded 404.html page (#134)", async () => {
  const res = await rawRequest("/nope.html", {
    headers: { accept: "text/html,application/xhtml+xml" },
  });
  assert.equal(res.status, 404);
  assert.match(res.headers["content-type"], /^text\/html/);
  assert.match(res.body, /404/);
  assert.match(res.body, /Back to Storefront/);
  assert.match(res.body, /href="\/home\.html"/);
  assert.match(res.body, /href="\/index\.html"/);

  // Nested unknown URLs serve the same 404 page with root-relative recovery links (#176).
  const nested = await rawRequest("/shop/missing", {
    headers: { accept: "text/html,application/xhtml+xml" },
  });
  assert.equal(nested.status, 404);
  assert.match(nested.headers["content-type"], /^text\/html/);
  assert.match(nested.body, /href="\/home\.html"/);
  assert.match(nested.body, /href="\/index\.html"/);

  // Missing asset inside a public directory gets the same treatment.
  const missing = await rawRequest("/assets/does-not-exist.png", {
    headers: { accept: "text/html" },
  });
  assert.equal(missing.status, 404);
  assert.match(missing.headers["content-type"], /^text\/html/);
});

test("non-HTML clients and API routes keep plain-text/JSON 404s (#134)", async () => {
  const plain = await rawRequest("/nope.html");
  assert.equal(plain.status, 404);
  assert.match(plain.headers["content-type"], /^text\/plain/);
  assert.equal(plain.body, "Not Found");

  const api = await rawRequest("/api/unknown");
  assert.equal(api.status, 404);
  assert.match(api.headers["content-type"], /^application\/json/);

  const traversal = await rawRequest("/%2e%2e/package.json");
  assert.equal(traversal.status, 403);
  assert.equal(traversal.body, "Forbidden");
});

test("GET /api/products tolerates null and malformed catalog entries (#145)", async (t) => {
  const custom = createServer({
    products: [
      null,
      { id: "casio", name: "Casio", category: " Watches " },
      { id: "bare", name: null, category: "watches" },
      { id: "blank", name: "", category: "watches" },
      { id: "numeric", name: 42, category: "watches" },
      { id: "nocat", name: "Hoodie" },
      {},
    ],
  });
  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));
  const customBase = `http://127.0.0.1:${custom.address().port}`;

  const q = await (await fetch(`${customBase}/api/products?q=casio`)).json();
  assert.equal(q.count, 1);
  assert.equal(q.products[0].id, "casio");

  // Whitespace-padded " Watches " is trimmed and matches ?category=watches,
  // consistent with GET /api/categories.
  const byCategory = await (await fetch(`${customBase}/api/products?category=watches`)).json();
  assert.equal(byCategory.count, 4);
  assert.ok(byCategory.products.some((p) => p.id === "casio"));

  // Unfiltered listing skips the null entry and never throws.
  const all = await (await fetch(`${customBase}/api/products`)).json();
  assert.equal(all.count, 6);
  assert.ok(all.products.every((p) => p !== null));
});

test("static assets return ETag and Cache-Control and honor If-None-Match with 304 (#115)", async () => {
  const first = await rawRequest("/style.css");
  assert.equal(first.status, 200);
  const etag = first.headers.etag;
  assert.match(etag, /^W\/"\d+-\d+"$/);
  assert.equal(first.headers["cache-control"], "public, max-age=300");
  assert.ok(first.body.length > 0);

  // Matching If-None-Match returns 304 Not Modified with an empty body.
  const notModified = await rawRequest("/style.css", {
    headers: { "if-none-match": etag },
  });
  assert.equal(notModified.status, 304);
  assert.equal(notModified.body, "");
  assert.equal(notModified.headers.etag, etag);
  assert.equal(notModified.headers["cache-control"], "public, max-age=300");

  // Matching HEAD also returns 304 with an empty body.
  const headNotModified = await rawRequest("/style.css", {
    method: "HEAD",
    headers: { "if-none-match": etag },
  });
  assert.equal(headNotModified.status, 304);
  assert.equal(headNotModified.body, "");

  // Comma-separated If-None-Match list containing the matching ETag also returns 304.
  const listMatch = await rawRequest("/style.css", {
    headers: { "if-none-match": `W/"0-0", ${etag}` },
  });
  assert.equal(listMatch.status, 304);
  assert.equal(listMatch.body, "");

  // Non-matching If-None-Match returns 200 OK with the full body.
  const stale = await rawRequest("/style.css", {
    headers: { "if-none-match": 'W/"0-0"' },
  });
  assert.equal(stale.status, 200);
  assert.equal(stale.body, first.body);
  assert.equal(stale.headers.etag, etag);
  assert.equal(stale.headers["cache-control"], "public, max-age=300");

  // API routes keep Cache-Control: no-store.
  const api = await rawRequest("/api/health");
  assert.equal(api.status, 200);
  assert.equal(api.headers["cache-control"], "no-store");
});

test("GET /api/products supports ?minPrice, ?maxPrice, and ?sort query params (#103)", async () => {
  const ranged = await (await fetch(`${base}/api/products?minPrice=3000&maxPrice=10000`)).json();
  assert.ok(ranged.count > 0);
  assert.ok(ranged.products.every((p) => p.price >= 3000 && p.price <= 10000));

  const priceAsc = await (await fetch(`${base}/api/products?minPrice=2000&maxPrice=7000&sort=price_asc`)).json();
  for (let i = 1; i < priceAsc.products.length; i += 1) {
    assert.ok(priceAsc.products[i - 1].price <= priceAsc.products[i].price);
  }

  const priceDesc = await (await fetch(`${base}/api/products?category=electronics&sort=price_desc`)).json();
  assert.equal(priceDesc.products[0].id, "macbook-air");
  for (let i = 1; i < priceDesc.products.length; i += 1) {
    assert.ok(priceDesc.products[i - 1].price >= priceDesc.products[i].price);
  }

  const nameAsc = await (await fetch(`${base}/api/products?q=watch&sort=name_asc`)).json();
  assert.deepEqual(
    nameAsc.products.map((p) => p.name),
    ["Apple Watch", "Luxury Watch", "Smart Watch"]
  );

  const nameDesc = await (await fetch(`${base}/api/products?q=watch&sort=name_desc`)).json();
  assert.deepEqual(
    nameDesc.products.map((p) => p.name),
    ["Smart Watch", "Luxury Watch", "Apple Watch"]
  );

  // Original frozen catalog order remains untouched.
  assert.equal(products[0].id, "iphone-16");

  for (const query of ["minPrice=-1", "maxPrice=abc", "minPrice=5000&maxPrice=1000", "sort=invalid"]) {
    const bad = await fetch(`${base}/api/products?${query}`);
    assert.equal(bad.status, 400, query);
    const errBody = await bad.json();
    assert.equal(typeof errBody.error, "string");
  }
});


test("GET /api/products filters by freeDelivery=true (#273)", async () => {
  const freeDelivery = await fetch(`${base}/api/products?freeDelivery=true`);
  const data = await freeDelivery.json();

  assert.equal(freeDelivery.status, 200);
  assert.equal(data.count, 9);


  assert.ok(
    data.products.every((p) =>
      typeof p.price === "number" &&
      Number.isFinite(p.price) &&
      p.price >= 5000
    )
  );
});

test("GET /api/products filters by freeDelivery=false (#273)", async () => {
  const freeDelivery = await fetch(`${base}/api/products?freeDelivery=false`);
  const data = await freeDelivery.json();

  assert.equal(freeDelivery.status, 200);
  assert.equal(data.count, 7);

  assert.ok(
    data.products.every((p) =>
      typeof p.price === "number" &&
      Number.isFinite(p.price) &&
      p.price < 5000
    )
  );
});

test("GET /api/products rejects invalid freeDelivery values (#273)", async () => {
  for (const value of ["yes", "1", "no", ""]) {
    const response = await fetch(
      `${base}/api/products?freeDelivery=${value}`
    );

    assert.equal(response.status, 400);

    const data = await response.json();

    assert.deepEqual(data, {
      error: "freeDelivery must be true or false",
    });
  }
});

test("GET /api/products combines freeDelivery with existing filters (#273)", async () => {
  const response = await fetch(
    `${base}/api/products?freeDelivery=true&category=electronics&sort=price_asc`
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.ok(data.count > 0);

  assert.ok(
    data.products.every(
      (p) =>
        p.category.toLowerCase() === "electronics" &&
        p.price >= 5000
    )
  );

  for (let i = 1; i < data.products.length; i += 1) {
    assert.ok(data.products[i - 1].price <= data.products[i].price);

  }
});
test("freeDelivery handles the exact ₹5,000 threshold (#273)", async (t) => {
  const custom = createServer({
    products: [
      { id: "below", name: "Below", category: "test", price: 4999 },
      { id: "exact", name: "Exact", category: "test", price: 5000 },
      { id: "above", name: "Above", category: "test", price: 5001 },
    ],
  });

  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));

  const customBase = `http://127.0.0.1:${custom.address().port}`;
  const eligible = await (
    await fetch(`${customBase}/api/products?freeDelivery=true`)
  ).json();

  assert.deepEqual(
    eligible.products.map((p) => p.id),
    ["exact", "above"]
  );
  const ineligible = await (
    await fetch(`${customBase}/api/products?freeDelivery=false`)
  ).json();

  assert.deepEqual(
    ineligible.products.map((p) => p.id),
    ["below"]
  );
})


test("gzip compression applies to large JSON and static text responses when Accept-Encoding: gzip (#175)", async () => {
  const plainJson = await rawRequest("/api/products");
  assert.equal(plainJson.headers["content-encoding"], undefined);

  const gzipJson = await rawRequest("/api/products", {
    headers: { "accept-encoding": "gzip" },
  });
  assert.equal(gzipJson.status, 200);
  assert.equal(gzipJson.headers["content-encoding"], "gzip");
  assert.equal(gzipJson.headers.vary, "Accept-Encoding");
  assert.ok(gzipJson.rawBody.length < plainJson.rawBody.length);
  assert.equal(gunzipSync(gzipJson.rawBody).toString("utf8"), plainJson.body);

  const plainHtml = await rawRequest("/home.html");
  const gzipHtml = await rawRequest("/home.html", {
    headers: { "accept-encoding": "gzip, deflate" },
  });
  assert.equal(gzipHtml.status, 200);
  assert.equal(gzipHtml.headers["content-encoding"], "gzip");
  assert.equal(gzipHtml.headers.vary, "Accept-Encoding");
  assert.ok(gzipHtml.rawBody.length < plainHtml.rawBody.length);
  assert.equal(gunzipSync(gzipHtml.rawBody).toString("utf8"), plainHtml.body);

  // HEAD and 304 stay empty.
  const headHtml = await rawRequest("/home.html", {
    method: "HEAD",
    headers: { "accept-encoding": "gzip" },
  });
  assert.equal(headHtml.status, 200);
  assert.equal(headHtml.rawBody.length, 0);

  const notMod = await rawRequest("/home.html", {
    headers: { "accept-encoding": "gzip", "if-none-match": plainHtml.headers.etag },
  });
  assert.equal(notMod.status, 304);
  assert.equal(notMod.rawBody.length, 0);
  assert.equal(notMod.headers["content-encoding"], undefined);

  // Small responses (< 1024 bytes) and binary images are not compressed.
  const smallHealth = await rawRequest("/api/health", {
    headers: { "accept-encoding": "gzip" },
  });
  assert.equal(smallHealth.headers["content-encoding"], undefined);

  const binaryImg = await rawRequest("/background.jpg", {
    headers: { "accept-encoding": "gzip" },
  });
  assert.equal(binaryImg.status, 200);
  assert.equal(binaryImg.headers["content-encoding"], undefined);
});

test("GET /api/products/featured returns highest-priced featured products with optional ?limit= (#173)", async () => {
  const res = await fetch(`${base}/api/products/featured`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.count, 4);
  assert.equal(body.products.length, 4);
  assert.equal(body.products[0].id, "macbook-air");
  assert.equal(body.products[0].price, 99999);
  for (let i = 1; i < body.products.length; i += 1) {
    assert.ok(body.products[i - 1].price >= body.products[i].price);
  }

  const limited = await (await fetch(`${base}/api/products/featured?limit=2`)).json();
  assert.equal(limited.count, 2);
  assert.deepEqual(
    limited.products.map((p) => p.id),
    ["macbook-air", "iphone-16"]
  );

  for (const invalid of ["0", "-1", "abc"]) {
    const bad = await fetch(`${base}/api/products/featured?limit=${invalid}`);
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: "limit must be a positive integer" });
  }

  const headRes = await rawRequest("/api/products/featured", { method: "HEAD" });
  assert.equal(headRes.status, 200);
  assert.equal(headRes.body, "");

  const byId = await fetch(`${base}/api/products/macbook-air`);
  assert.equal(byId.status, 200);
  assert.equal((await byId.json()).id, "macbook-air");
});

test("CORS headers and OPTIONS preflight are opt-in via createServer({ corsOrigin }) (#174)", async (t) => {
  // Default server omits CORS headers and returns 405 on OPTIONS.
  const defaultGet = await rawRequest("/api/health");
  assert.equal(defaultGet.headers["access-control-allow-origin"], undefined);
  const defaultOptions = await rawRequest("/api/products", { method: "OPTIONS" });
  assert.equal(defaultOptions.status, 405);

  const corsServer = createServer({ corsOrigin: "http://localhost:5500" });
  await new Promise((resolve) => corsServer.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => corsServer.close(resolve)));
  const corsPort = corsServer.address().port;

  const getRes = await rawRequest("/api/health", { port: corsPort });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers["access-control-allow-origin"], "http://localhost:5500");
  assert.equal(getRes.headers["access-control-allow-methods"], "GET, HEAD, OPTIONS");
  assert.equal(getRes.headers.vary, "Origin");

  // Large gzipped JSON response preserves both Vary: Origin and Accept-Encoding.
  const gzipCors = await rawRequest("/api/products", {
    port: corsPort,
    headers: { "accept-encoding": "gzip" },
  });
  assert.equal(gzipCors.status, 200);
  assert.equal(gzipCors.headers["content-encoding"], "gzip");
  assert.equal(gzipCors.headers["access-control-allow-origin"], "http://localhost:5500");
  assert.equal(gzipCors.headers.vary, "Origin, Accept-Encoding");
  assert.equal(JSON.parse(gunzipSync(gzipCors.rawBody).toString("utf8")).products.length, products.length);

  // Wildcard corsOrigin omits Vary: Origin, so gzipped JSON only sets Vary: Accept-Encoding.
  const wildcardServer = createServer({ corsOrigin: "*" });
  await new Promise((resolve) => wildcardServer.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => wildcardServer.close(resolve)));
  const wildcardPort = wildcardServer.address().port;
  const gzipWildcard = await rawRequest("/api/products", {
    port: wildcardPort,
    headers: { "accept-encoding": "gzip" },
  });
  assert.equal(gzipWildcard.status, 200);
  assert.equal(gzipWildcard.headers["content-encoding"], "gzip");
  assert.equal(gzipWildcard.headers["access-control-allow-origin"], "*");
  assert.equal(gzipWildcard.headers.vary, "Accept-Encoding");

  const preflight = await rawRequest("/api/products", { method: "OPTIONS", port: corsPort });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.body, "");
  assert.equal(preflight.headers["access-control-allow-origin"], "http://localhost:5500");
  assert.equal(preflight.headers["access-control-allow-methods"], "GET, HEAD, OPTIONS");
  assert.equal(preflight.headers["access-control-allow-headers"], "Content-Type");
  assert.equal(preflight.headers.vary, "Origin");
});

test("GET /api/products supports comma-separated ?category= and bulk ?ids= lookup (#172)", async () => {
  const multiCat = await (await fetch(`${base}/api/products?category=watches,footwear`)).json();
  assert.equal(multiCat.count, 6);
  assert.ok(multiCat.products.every((p) => p.category === "watches" || p.category === "footwear"));

  const withSpaces = await (await fetch(`${base}/api/products?category= Watches , , FOOTWEAR `)).json();
  assert.equal(withSpaces.count, 6);

  const sortedRange = await (
    await fetch(`${base}/api/products?category=watches,footwear&minPrice=2000&sort=price_asc`)
  ).json();
  assert.ok(sortedRange.count > 0);
  assert.ok(sortedRange.products.every((p) => (p.category === "watches" || p.category === "footwear") && p.price >= 2000));
  for (let i = 1; i < sortedRange.products.length; i += 1) {
    assert.ok(sortedRange.products[i - 1].price <= sortedRange.products[i].price);
  }

  const byIds = await (await fetch(`${base}/api/products?ids=iphone-16,smart-watch`)).json();
  assert.equal(byIds.count, 2);
  assert.deepEqual(
    byIds.products.map((p) => p.id),
    ["iphone-16", "smart-watch"]
  );

  const partialIds = await (await fetch(`${base}/api/products?ids=iphone-16, ,does-not-exist`)).json();
  assert.equal(partialIds.count, 1);
  assert.equal(partialIds.products[0].id, "iphone-16");

  const missingIds = await (await fetch(`${base}/api/products?ids=does-not-exist`)).json();
  assert.equal(missingIds.count, 0);
  assert.deepEqual(missingIds.products, []);

  const pagedIds = await (
    await fetch(`${base}/api/products?ids=iphone-16,smart-watch,headphones&page=2&limit=2`)
  ).json();
  assert.equal(pagedIds.total, 3);
  assert.equal(pagedIds.count, 1);
  assert.equal(pagedIds.products[0].id, "headphones");
});

test("static assets emit Last-Modified and honor If-Modified-Since with If-None-Match precedence", async () => {
  const initial = await rawRequest("/style.css");
  assert.equal(initial.status, 200);
  const lastModified = initial.headers["last-modified"];
  assert.ok(lastModified, "expected Last-Modified header on static response");
  assert.ok(Number.isFinite(Date.parse(lastModified)), "expected valid HTTP date");
  assert.ok(initial.rawBody.length > 0);

  const notModified = await rawRequest("/style.css", {
    headers: { "if-modified-since": lastModified },
  });
  assert.equal(notModified.status, 304);
  assert.equal(notModified.headers["last-modified"], lastModified);
  assert.equal(notModified.headers["etag"], initial.headers["etag"]);
  assert.equal(notModified.rawBody.length, 0);

  const headNotModified = await rawRequest("/style.css", {
    method: "HEAD",
    headers: { "if-modified-since": lastModified },
  });
  assert.equal(headNotModified.status, 304);
  assert.equal(headNotModified.rawBody.length, 0);

  const newerDate = new Date(Date.parse(lastModified) + 60_000).toUTCString();
  const newerRes = await rawRequest("/style.css", {
    headers: { "if-modified-since": newerDate },
  });
  assert.equal(newerRes.status, 304);

  const olderDate = new Date(Date.parse(lastModified) - 60_000).toUTCString();
  const olderRes = await rawRequest("/style.css", {
    headers: { "if-modified-since": olderDate },
  });
  assert.equal(olderRes.status, 200);
  assert.ok(olderRes.rawBody.length > 0);

  const invalidRes = await rawRequest("/style.css", {
    headers: { "if-modified-since": "not-a-valid-http-date" },
  });
  assert.equal(invalidRes.status, 200);

  // Per RFC 9110, If-None-Match takes precedence over If-Modified-Since when present.
  const etagMismatch = await rawRequest("/style.css", {
    headers: {
      "if-none-match": '"stale-etag"',
      "if-modified-since": lastModified,
    },
  });
  assert.equal(etagMismatch.status, 200);
  assert.ok(etagMismatch.rawBody.length > 0);
});

test("HEAD requests suppress response body on plain-text error responses (#219)", async () => {
  for (const [reqPath, expectedStatus] of [
    ["/missing.txt", 404],
    ["/../secret", 403],
    ["/%E0%A4", 400],
  ]) {
    const getRes = await rawRequest(reqPath, { method: "GET" });
    const headRes = await rawRequest(reqPath, { method: "HEAD" });
    assert.equal(headRes.status, expectedStatus);
    assert.equal(headRes.status, getRes.status);
    assert.equal(headRes.headers["content-type"], getRes.headers["content-type"]);
    assert.equal(headRes.headers["content-length"], getRes.headers["content-length"]);
    assert.equal(headRes.rawBody.length, 0);

  }
});

test("GET and HEAD /api/products support ?minRating= and reject invalid values (#321)", async () => {
  const filtered = await fetch(`${base}/api/products?minRating=4.7`);
  assert.equal(filtered.status, 200);
  const body = await filtered.json();
  assert.equal(body.count, 6);
  assert.ok(body.products.every((p) => p.rating >= 4.7));

  const zeroMin = await (await fetch(`${base}/api/products?minRating=0`)).json();
  assert.equal(zeroMin.count, products.length);

  const maxMin = await (await fetch(`${base}/api/products?minRating=5`)).json();
  assert.equal(maxMin.count, 0);
  assert.deepEqual(maxMin.products, []);

  const headRes = await rawRequest("/api/products?minRating=4.7", { method: "HEAD" });
  const getRes = await rawRequest("/api/products?minRating=4.7", { method: "GET" });
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers["content-length"], getRes.headers["content-length"]);
  assert.equal(headRes.rawBody.length, 0);

  for (const invalid of ["-0.1", "5.1", "abc", "", "NaN", "Infinity"]) {
    const bad = await fetch(`${base}/api/products?minRating=${encodeURIComponent(invalid)}`);
    assert.equal(bad.status, 400, `Expected 400 for minRating=${invalid}`);
    assert.deepEqual(await bad.json(), {
      error: "minRating must be a number between 0 and 5",
    });
  }
});

test("GET /api/products supports ?sort=rating_desc with reviewCount tie-breaker (#321)", async (t) => {
  const res = await fetch(`${base}/api/products?sort=rating_desc`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.count, products.length);
  assert.equal(data.products[0].id, "macbook-air");
  assert.equal(data.products[1].id, "laptop");
  assert.equal(data.products[2].id, "iphone-16");
  assert.equal(data.products[3].id, "headphones");
  assert.equal(data.products[4].id, "mechanical-keyboard");
  assert.equal(data.products[5].id, "luxury-watch");

  for (let i = 1; i < data.products.length; i += 1) {
    const prev = data.products[i - 1];
    const curr = data.products[i];
    assert.ok(
      prev.rating > curr.rating ||
        (prev.rating === curr.rating && prev.reviewCount >= curr.reviewCount)
    );
  }

  // Deterministic tie-breaker and resilience against missing rating/reviewCount fields.
  const custom = createServer({
    products: [
      { id: "missing", name: "Missing", category: "test", price: 100 },
      { id: "low-reviews", name: "Low Reviews", category: "test", price: 200, rating: 4.5, reviewCount: 10 },
      { id: "high-reviews", name: "High Reviews", category: "test", price: 300, rating: 4.5, reviewCount: 50 },
      { id: "top-rated", name: "Top Rated", category: "test", price: 400, rating: 4.9, reviewCount: 5 },
    ],
  });
  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => custom.close(resolve)));
  const customBase = `http://127.0.0.1:${custom.address().port}`;

  const customSorted = await (await fetch(`${customBase}/api/products?sort=rating_desc`)).json();
  assert.deepEqual(
    customSorted.products.map((p) => p.id),
    ["top-rated", "high-reviews", "low-reviews", "missing"]
  );
});

test("GET /api/products composes ?minRating= and ?sort=rating_desc with filters and pagination (#321)", async () => {
  const composed = await (
    await fetch(
      `${base}/api/products?category=electronics&freeDelivery=true&minPrice=40000&maxPrice=90000&minRating=4.5&sort=rating_desc`
    )
  ).json();

  assert.deepEqual(
    composed.products.map((p) => p.id),
    ["laptop", "iphone-16", "camera"]
  );

  const paged = await (
    await fetch(`${base}/api/products?minRating=4.5&sort=rating_desc&page=2&limit=3`)
  ).json();
  assert.equal(paged.total, 11);
  assert.equal(paged.page, 2);
  assert.equal(paged.limit, 3);
  assert.equal(paged.totalPages, 4);
  assert.deepEqual(
    paged.products.map((p) => p.id),
    ["headphones", "mechanical-keyboard", "luxury-watch"]
  );

  const searchComposed = await (
    await fetch(`${base}/api/products?q=watch&minRating=4.6&sort=rating_desc`)
  ).json();
  assert.deepEqual(
    searchComposed.products.map((p) => p.id),
    ["luxury-watch", "apple-watch"]
  );
});
