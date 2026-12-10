// Zero-dependency Node.js server for Zentro.
//
//   npm start            -> http://localhost:5501 (override with PORT)
//
// It serves the static storefront and a small JSON API:
//   GET /api/health
//   GET /api/products[?q=<term>&category=<name>]
//   GET /api/products/:id
//
// The storefront pages keep working without this server (any static file
// server will do); the server only adds the API.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { products as defaultProducts } from "./products.mjs";

const DEFAULT_PORT = 5501;
const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

// Only these files and folders are public. Everything else in the repository
// (package.json, tests/, scripts/, server/, .git/, ...) is never served.
const PUBLIC_FILES = new Set([
  "index.html",
  "home.html",
  "checkout.html",
  "success.html",
  "style.css",
  "script.js",
  "storage.js",
  "background.jpg",
  "hero-bg.jpg",
]);
const PUBLIC_DIRS = ["assets", "screenshots"];

function sendJson(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(payload);
}

function sendText(res, status, text, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(text);
}

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null; // malformed percent-encoding
  }
}

// Accepts only whole numbers >= 1, so "0", "-1", "1.5" and "abc" are refused.
// Digit strings past Number.MAX_SAFE_INTEGER are refused too.
function parsePositiveInt(value) {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

// --- API -------------------------------------------------------------------

function handleApi(req, res, rawPath, searchParams, products) {
  // HEAD mirrors GET per RFC 9110 (same headers, no body) so uptime monitors
  // and curl -I can probe /api/health without a full GET.
  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendJson(res, 405, { error: "Method Not Allowed" }, { Allow: "GET, HEAD" });
  }

  // "/api/products/" and "/api/products" are the same route.
  const segments = rawPath.split("/").filter(Boolean).slice(1); // drop "api"

  if (segments.length === 1 && segments[0] === "health") {
    return sendJson(res, 200, {
      status: "ok",
      service: "zentro",
      timestamp: new Date().toISOString(),
    });
  }

  if (segments.length === 1 && segments[0] === "stats") {
    const categoryNames = new Set();
    const prices = [];
    for (const product of products) {
      const category =
        typeof product?.category === "string" ? product.category.trim().toLowerCase() : "";
      if (category) categoryNames.add(category);
      const price =
        product && typeof product.price === "number" && Number.isFinite(product.price)
          ? product.price
          : null;
      if (price !== null) prices.push(price);
    }

    const empty = prices.length === 0;
    return sendJson(res, 200, {
      totalProducts: products.length,
      totalCategories: categoryNames.size,
      minPrice: empty ? null : Math.min(...prices),
      maxPrice: empty ? null : Math.max(...prices),
      averagePrice: empty ? null : Math.round(prices.reduce((sum, p) => sum + p, 0) / prices.length),
    });
  }

  if (segments[0] === "categories" && segments.length === 1) {
    const categoryCounts = new Map();
    for (const product of products) {
      // Products injected via createServer({ products }) may carry a missing,
      // null, non-string or whitespace-only category; skip those entries.
      const category =
        typeof product?.category === "string" ? product.category.trim().toLowerCase() : "";
      if (!category) continue;
      categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
    }

    const categories = [...categoryCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return sendJson(res, 200, {
      count: categories.length,
      categories,
    });
  }

  if (segments[0] === "products" && segments.length === 1) {
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const category = (searchParams.get("category") || "").trim().toLowerCase();

    const result = products.filter((p) => {
      // Injected catalogs may carry null entries or products with missing
      // or non-string name / category fields; skip null entries and treat
      // non-string fields as empty instead of throwing a 500.
      if (p === null || typeof p !== "object") return false;
      const name = typeof p.name === "string" ? p.name.toLowerCase() : "";
      const cat = typeof p.category === "string" ? p.category.trim().toLowerCase() : "";
      return (!q || name.includes(q)) && (!category || cat === category);
    });

    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");
    // Without either parameter the response stays exactly as it was.
    if (pageParam === null && limitParam === null) {
      return sendJson(res, 200, { count: result.length, products: result });
    }

    const page = pageParam === null ? 1 : parsePositiveInt(pageParam);
    const limit = limitParam === null ? 8 : parsePositiveInt(limitParam);
    if (page === null || limit === null) {
      return sendJson(res, 400, {
        error: "page and limit must be positive integers",
      });
    }

    const total = result.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const pageProducts = result.slice(start, start + limit);

    return sendJson(res, 200, {
      count: pageProducts.length,
      total,
      page,
      limit,
      totalPages,
      products: pageProducts,
    });
  }

  if (segments[0] === "products" && segments.length === 2) {
    const id = decodeSegment(segments[1]);
    // Malformed percent-encoding is a client syntax error, not a missing id.
    if (id === null) {
      return sendJson(res, 400, { error: "Invalid product ID encoding" });
    }
    const product = products.find((p) => p.id === id);
    if (!product) {
      return sendJson(res, 404, { error: "Product not found" });
    }
    return sendJson(res, 200, product);
  }

  if (segments[0] === "products" && segments.length === 3 && segments[2] === "related") {
    const id = decodeSegment(segments[1]);
    if (id === null) {
      return sendJson(res, 400, { error: "Invalid product ID encoding" });
    }
    const product = products.find((p) => p && p.id === id);
    if (!product) {
      return sendJson(res, 404, { error: "Product not found" });
    }

    const limitParam = searchParams.get("limit");
    const limit = limitParam === null ? 4 : parsePositiveInt(limitParam);
    if (limit === null) {
      return sendJson(res, 400, { error: "limit must be a positive integer" });
    }

    const category =
      typeof product.category === "string" ? product.category.trim().toLowerCase() : "";

    const related = products
      .filter((p) => {
        if (!p || p.id === product.id) return false;
        const cat = typeof p.category === "string" ? p.category.trim().toLowerCase() : "";
        return cat !== "" && cat === category;
      })
      .slice(0, limit);

    return sendJson(res, 200, {
      productId: product.id,
      category,
      count: related.length,
      products: related,
    });
  }

  return sendJson(res, 404, { error: "Not Found" });
}

// --- Static files ----------------------------------------------------------

// Turns a request pathname into a safe path relative to the root.
// Returns { status } when the request must be refused, { relative } otherwise.
function resolvePublicPath(pathname) {
  const parts = [];
  for (const raw of pathname.split("/")) {
    if (raw === "") continue;
    const part = decodeSegment(raw);
    if (part === null) return { status: 400 };
    // Reject traversal ("..", "%2e%2e", "..%2f"), backslashes and NUL bytes
    // outright instead of trying to normalise them.
    if (part === ".." || part.includes("/") || part.includes("\\") || part.includes("\0")) {
      return { status: 403 };
    }
    if (part === ".") continue;
    parts.push(part);
  }

  const relative = parts.length === 0 ? "index.html" : parts.join("/");
  const isPublic =
    PUBLIC_FILES.has(relative) ||
    (parts.length > 1 && PUBLIC_DIRS.includes(parts[0]) && CONTENT_TYPES[path.extname(relative).toLowerCase()]);

  return isPublic ? { relative } : { status: 404 };
}

// Browser navigation 404s get the branded glassmorphic page (still HTTP 404);
// non-HTML clients keep the plain-text body, and if 404.html is missing the
// plain-text fallback is used.
async function serve404Page(req, res, root) {
  try {
    const filePath = path.join(root, "404.html");
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) throw Object.assign(new Error("404.html is not a file"), { code: "ENOENT" });
    res.writeHead(404, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": stat.size,
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(filePath);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  } catch (err) {
    if (err && err.code === "ENOENT") return sendText(res, 404, "Not Found");
    throw err;
  }
}

function matchesIfNoneMatch(headerValue, etag) {
  if (typeof headerValue !== "string") return false;
  const trimmed = headerValue.trim();
  if (!trimmed) return false;
  if (trimmed === "*") return true;
  const normalize = (tag) => tag.trim().replace(/^W\//, "");
  const target = normalize(etag);
  return trimmed.split(",").some((candidate) => normalize(candidate) === target);
}

async function handleStatic(req, res, rawPath, root) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendText(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
  }

  const resolved = resolvePublicPath(rawPath);
  if (resolved.status) {
    if (resolved.status === 404 && (req.headers.accept || "").includes("text/html")) {
      return await serve404Page(req, res, root);
    }
    return sendText(res, resolved.status, resolved.status === 403 ? "Forbidden" : resolved.status === 400 ? "Bad Request" : "Not Found");
  }

  const filePath = path.join(root, resolved.relative);

  // Defence in depth: after following symlinks the file must still be inside root.
  let realFile;
  try {
    const realRoot = await fs.promises.realpath(root);
    realFile = await fs.promises.realpath(filePath);
    if (realFile !== realRoot && !realFile.startsWith(realRoot + path.sep)) {
      return sendText(res, 403, "Forbidden");
    }
    const stat = await fs.promises.stat(realFile);
    if (!stat.isFile()) return sendText(res, 404, "Not Found");

    const etag = `W/"${stat.size}-${Math.trunc(stat.mtimeMs)}"`;
    const cacheControl = "public, max-age=300";

    if (matchesIfNoneMatch(req.headers["if-none-match"], etag)) {
      res.writeHead(304, {
        ETag: etag,
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      });
      return res.end();
    }

    const type = CONTENT_TYPES[path.extname(realFile).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": stat.size,
      ETag: etag,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") return res.end();

    const stream = fs.createReadStream(realFile);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
      if ((req.headers.accept || "").includes("text/html")) {
        return await serve404Page(req, res, root);
      }
      return sendText(res, 404, "Not Found");
    }
    throw err;
  }
}

// --- Server ----------------------------------------------------------------

export function createServer(options = {}) {
  const root = path.resolve(options.root || DEFAULT_ROOT);
  const products = options.products || defaultProducts;
  const logger = typeof options.logger === "function" ? options.logger : null;

  return http.createServer(async (req, res) => {
    // Use the raw path, not url.pathname: the URL parser silently resolves
    // "/../" and "%2e%2e", which would hide traversal attempts from us.
    const rawUrl = req.url || "/";
    const rawPath = rawUrl.split(/[?#]/)[0];
    const startedAt = Date.now();
    // Optional per-request logging: silent unless createServer({ logger }).
    if (logger) {
      res.on("finish", () => {
        logger({
          method: req.method,
          path: rawPath,
          status: res.statusCode,
          durationMs: Date.now() - startedAt,
        });
      });
    }
    try {
      const searchParams = new URL(rawUrl, "http://localhost").searchParams;
      if (rawPath === "/api" || rawPath.startsWith("/api/")) {
        return handleApi(req, res, rawPath, searchParams, products);
      }
      return await handleStatic(req, res, rawPath, root);
    } catch {
      if (!res.headersSent) {
        sendJson(res, 500, { error: "Internal Server Error" });
      } else {
        res.destroy();
      }
    }
  });
}

function parsePort(value) {
  const port = Number(value);
  return Number.isInteger(port) && port >= 0 && port <= 65535 ? port : DEFAULT_PORT;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = parsePort(process.env.PORT ?? DEFAULT_PORT);
  const server = createServer({
    logger: ({ method, path: reqPath, status, durationMs }) =>
      console.log(`${method} ${reqPath} ${status} (${durationMs}ms)`),
  });
  server.listen(port, () => {
    console.log(`Zentro server running at http://localhost:${server.address().port}`);
  });
}
