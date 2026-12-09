import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer, parsePort } from "../server/server.mjs";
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
function rawRequest(requestPath, { method = "GET", port: targetPort = port } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: targetPort, path: requestPath, method },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") })
        );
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
  const unknown = await fetch(`${base}/api/orders`);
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

test("GET /api and GET /api/ return the endpoint discovery index (#147)", async () => {
  for (const pathname of ["/api", "/api/"]) {
    const res = await fetch(`${base}${pathname}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^application\/json/);
    const body = await res.json();
    assert.equal(body.service, "zentro");
    assert.deepEqual(body.endpoints, [
      "/api/health",
      "/api/products",
      "/api/products/:id",
      "/api/categories",
    ]);
  }

  const head = await fetch(`${base}/api`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal((await head.text()).length, 0);
});

test("parsePort falls back to 5501 for invalid values and accepts valid ones (#147)", () => {
  for (const bad of ["", "   ", null, undefined, -1, 70000, 65536, "abc", "1.5", true, NaN, Infinity]) {
    assert.equal(parsePort(bad), 5501, `expected fallback for ${String(bad)}`);
  }
  assert.equal(parsePort("3000"), 3000);
  assert.equal(parsePort(" 8080 "), 8080);
  assert.equal(parsePort("0"), 0);
  assert.equal(parsePort("65535"), 65535);
});

test("HOST environment variable binds the server to that address (#147)", async (t) => {
  const { spawn } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const serverEntry = fileURLToPath(new URL("../server/server.mjs", import.meta.url));
  const child = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill());

  const match = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("server did not announce a port")), 8000);
    child.stdout.on("data", (chunk) => {
      buf += chunk;
      const found = /running at http:\/\/([^:]+):(\d+)/.exec(buf);
      if (found) {
        clearTimeout(timer);
        resolve(found);
      }
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  const host = match[1];
  const announcedPort = Number(match[2]);
  assert.equal(host, "127.0.0.1");
  assert.ok(announcedPort > 0);

  const res = await fetch(`http://${host}:${announcedPort}/api/health`);
  assert.equal(res.status, 200);
});
