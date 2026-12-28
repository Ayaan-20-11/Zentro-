// Zero-dependency Node.js server for Zentro.
//
//   npm start            -> http://localhost:5501 (override with PORT)
//
// It serves the static storefront and a small JSON API:
//   GET /api/health
//   GET /api/products[?q=<term>&category=<name>]
//   GET /api/products/:id
//   POST /api/orders
//   GET  /api/orders
//   GET  /api/orders/:id
//
// The storefront pages keep working without this server (any static file
// server will do); the server only adds the API.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { products as defaultProducts } from "./products.mjs";
import { createOrdersStore } from "./orders-store.mjs";

const MAX_ORDER_BODY_BYTES = 64 * 1024;
const GZIP_MIN_BYTES = 1024;
const COMPRESSIBLE_EXTS = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg"]);
const DEFAULT_ORDER_RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_ORDER_RATE_LIMIT_MAX = 30;
const MAX_IDEMPOTENCY_KEY_LENGTH = 128;
const MAX_IDEMPOTENCY_CACHE_ENTRIES = 1000;

function parseIdempotencyKey(req) {
  const raw = req.headers?.["idempotency-key"];
  if (raw === undefined) return { provided: false, key: null };
  if (typeof raw !== "string") return { provided: true, error: "Invalid Idempotency-Key header" };
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    return { provided: true, error: "Invalid Idempotency-Key header" };
  }
  return { provided: true, key: trimmed };
}

function rememberIdempotencyKey(cache, key, orderId) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_IDEMPOTENCY_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, orderId);
}

function createOrderRateLimiter(config = {}) {
  if (config === false) return null;
  const max =
    Number.isInteger(config.max) && config.max > 0 ? config.max : DEFAULT_ORDER_RATE_LIMIT_MAX;
  const windowMs =
    Number.isFinite(config.windowMs) && config.windowMs > 0
      ? config.windowMs
      : DEFAULT_ORDER_RATE_LIMIT_WINDOW_MS;
  const nowFn = typeof config.now === "function" ? config.now : Date.now;
  const hits = new Map();

  return function check(req) {
    const now = nowFn();
    const key = req.socket?.remoteAddress || "unknown";
    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
      if (hits.size > 1000) {
        for (const [k, v] of hits) {
          if (now >= v.resetAt) hits.delete(k);
        }
      }
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true };
  };
}

function acceptsGzip(req) {
  const header = req.headers?.["accept-encoding"];
  if (typeof header !== "string" || !header.trim()) return false;
  return header.split(",").some((part) => {
    const [encoding, ...params] = part.trim().toLowerCase().split(";");
    if (encoding !== "gzip") return false;
    const qParam = params.find((p) => p.trim().startsWith("q="));
    if (!qParam) return true;
    const q = Number(qParam.trim().slice(2));
    return Number.isFinite(q) ? q > 0 : false;
  });
}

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

function mergeVaryHeader(existing, token) {
  const raw = Array.isArray(existing) ? existing.join(", ") : existing ? String(existing) : "";
  const parts = raw
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  if (!parts.some((v) => v.toLowerCase() === token.toLowerCase())) {
    parts.push(token);
  }
  return parts.join(", ");
}

function sendJson(res, status, body, extraHeaders = {}) {
  const rawBuffer = Buffer.from(JSON.stringify(body), "utf8");
  if (res._acceptsGzip && rawBuffer.length >= GZIP_MIN_BYTES) {
    const compressed = gzipSync(rawBuffer);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Encoding": "gzip",
      "Content-Length": compressed.length,
      Vary: mergeVaryHeader(res.getHeader("Vary"), "Accept-Encoding"),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    });
    res.end(res._isHead ? undefined : compressed);
    return;
  }

  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": rawBuffer.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(res._isHead ? undefined : rawBuffer);
}

function sendText(res, status, text, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(res._isHead ? undefined : text);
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

// --- Orders API (#92) ------------------------------------------------------

function readJsonBody(req, { limit = MAX_ORDER_BODY_BYTES } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        const err = new Error("Payload Too Large");
        err.code = "PAYLOAD_TOO_LARGE";
        // Reject without destroying the socket so the caller can still
        // answer 413 while the client finishes sending.
        fail(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error("Invalid JSON");
        err.code = "INVALID_JSON";
        reject(err);
      }
    });

    req.on("error", fail);
  });
}

function createOrderId() {
  const rand = Math.floor(Math.random() * 1e6)
    .toString()
    .padStart(6, "0");
  return `ZT${Date.now()}${rand}`;
}

function validateOrderPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be a JSON object" };
  }

  const customerName =
    typeof body.customerName === "string" ? body.customerName.trim() : "";
  if (!customerName) {
    return { error: "customerName must be a non-empty string" };
  }
  if (customerName.length > 100) {
    return { error: "customerName must be at most 100 characters" };
  }

  const address = typeof body.address === "string" ? body.address.trim() : "";
  if (!address) {
    return { error: "address must be a non-empty string" };
  }
  if (address.length > 500) {
    return { error: "address must be at most 500 characters" };
  }

  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!/^\d{10}$/.test(phone)) {
    return { error: "phone must be a 10-digit string" };
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return { error: "items must be a non-empty array" };
  }
  if (body.items.length > 50) {
    return { error: "items must contain at most 50 items" };
  }

  const items = [];
  for (const item of body.items) {
    if (!item || typeof item !== "object") {
      return { error: "each item must be an object" };
    }
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name) {
      return { error: "each item requires a non-empty name" };
    }
    if (name.length > 150) {
      return { error: "each item name must be at most 150 characters" };
    }
    const price = typeof item.price === "number" ? item.price : Number.NaN;
    if (!Number.isFinite(price) || price < 0) {
      return { error: "each item requires a finite price >= 0" };
    }
    if (price > Number.MAX_SAFE_INTEGER) {
      return { error: "each item price must not exceed Number.MAX_SAFE_INTEGER" };
    }
    const quantity =
      typeof item.quantity === "number" && Number.isInteger(item.quantity)
        ? item.quantity
        : Number.NaN;
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { error: "each item requires a positive integer quantity >= 1" };
    }
    if (quantity > 99) {
      return { error: "each item quantity must be at most 99" };
    }
    items.push({ name, price, quantity });
  }

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (!Number.isFinite(subtotal) || subtotal > Number.MAX_SAFE_INTEGER) {
    return { error: "order subtotal exceeds safe integer limit" };
  }
  const freeDelivery = subtotal >= 5000;

  return {
    order: {
      orderId: createOrderId(),
      customerName,
      address,
      phone,
      items,
      subtotal,
      freeDelivery,
      total: subtotal,
      status: "confirmed",
      createdAt: new Date().toISOString(),
    },
  };
}

async function handleOrdersApi(
  req,
  res,
  segments,
  searchParams,
  ordersStore,
  orderRateLimiter,
  idempotencyCache
) {
  // POST /api/orders
  if (segments.length === 1 && req.method === "POST") {
    if (orderRateLimiter) {
      const limitResult = orderRateLimiter(req);
      if (!limitResult.allowed) {
        return sendJson(
          res,
          429,
          { error: "Too many order requests. Please try again later." },
          { "Retry-After": String(limitResult.retryAfterSec) }
        );
      }
    }

    const idempotency = parseIdempotencyKey(req);
    if (idempotency.error) {
      return sendJson(res, 400, { error: idempotency.error });
    }
    if (idempotency.provided) {
      const cachedOrderId = idempotencyCache.get(idempotency.key);
      if (cachedOrderId) {
        const existing = ordersStore.getOrderById(cachedOrderId);
        if (existing) {
          return sendJson(res, 200, existing, {
            Location: `/api/orders/${existing.orderId}`,
            "Idempotent-Replayed": "true",
          });
        }
        idempotencyCache.delete(idempotency.key);
      }
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err && err.code === "PAYLOAD_TOO_LARGE") {
        return sendJson(res, 413, { error: "Payload Too Large" });
      }
      if (err && err.code === "INVALID_JSON") {
        return sendJson(res, 400, { error: "Invalid JSON" });
      }
      throw err;
    }

    const result = validateOrderPayload(body);
    if (result.error) {
      return sendJson(res, 400, { error: result.error });
    }

    const created = ordersStore.createOrder(result.order);
    if (idempotency.provided) {
      rememberIdempotencyKey(idempotencyCache, idempotency.key, created.orderId);
    }
    return sendJson(res, 201, created, {
      Location: `/api/orders/${created.orderId}`,
    });
  }

  // GET/HEAD /api/orders
  if (segments.length === 1 && (req.method === "GET" || req.method === "HEAD")) {
    const phone = (searchParams.get("phone") || "").trim();
    const orders = phone
      ? ordersStore.listOrders().filter((order) => order && order.phone === phone)
      : ordersStore.listOrders();

    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");
    if (pageParam === null && limitParam === null) {
      return sendJson(res, 200, { count: orders.length, orders });
    }

    const page = pageParam === null ? 1 : parsePositiveInt(pageParam);
    const limit = limitParam === null ? 8 : parsePositiveInt(limitParam);
    if (page === null || limit === null) {
      return sendJson(res, 400, {
        error: "page and limit must be positive integers",
      });
    }

    const total = orders.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const pageOrders = orders.slice(start, start + limit);

    return sendJson(res, 200, {
      count: pageOrders.length,
      total,
      page,
      limit,
      totalPages,
      orders: pageOrders,
    });
  }

  // GET/HEAD /api/orders/:id
  // GET/HEAD /api/orders/:id
if (segments.length === 2 &&
    (req.method === "GET" || req.method === "HEAD")) {

  const id = decodeSegment(segments[1]);

  if (id === null) {
    return sendJson(res, 400, {
      error: "Invalid order ID encoding",
    });
  }

  const order = ordersStore.getOrderById(id);

  if (!order) {
    return sendJson(res, 404, {
      error: "Order not found",
    });
  }

  return sendJson(res, 200, order);
}
  // PATCH /api/orders/:id
if (segments.length === 2 && req.method === "PATCH") {
  const id = decodeSegment(segments[1]);

  if (id === null) {
    return sendJson(res, 400, {
      error: "Invalid order ID encoding",
    });
  }

  try {
    const body = await readJsonBody(req);

    const validStatuses = [
      "confirmed",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
    ];

    if (!validStatuses.includes(body?.status)) {
      return sendJson(res, 400, {
        error: "Invalid or missing status",
      });
    }

    const updated = ordersStore.updateOrderStatus(
      id,
      body.status
    );

    if (!updated) {
      return sendJson(res, 404, {
        error: "Order not found",
      });
    }

    return sendJson(res, 200, updated);

  } catch (err) {
    if (err?.code === "PAYLOAD_TOO_LARGE") {
      return sendJson(res, 413, {
        error: "Payload Too Large",
      });
    }

    if (err?.code === "INVALID_JSON") {
      return sendJson(res, 400, {
        error: "Invalid JSON",
      });
    }

    if (err?.code === "INVALID_STATUS_TRANSITION") {
      return sendJson(res, 400, {
        error: "Invalid status transition",
      });
    }

    throw err;
  }
}

  // DELETE /api/orders/:id
  if (segments.length === 2 && req.method === "DELETE") {
    const id = decodeSegment(segments[1]);
    if (id === null) {
      return sendJson(res, 400, { error: "Invalid order ID encoding" });
    }
    const deleted = ordersStore.deleteOrder(id);
    if (!deleted) {
      return sendJson(res, 404, { error: "Order not found" });
    }
    return sendJson(res, 200, { deleted: true, order: deleted });
  }

  if (segments[0] === "orders") {
    const allow = segments.length === 1 ? "GET, HEAD, POST" : "GET, HEAD, PATCH, DELETE";
    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      !(segments.length === 1 && req.method === "POST") &&
      !(segments.length === 2 &&( req.method === "DELETE"||req.method === "PATCH"))
    ) {
      return sendJson(res, 405, { error: "Method Not Allowed" }, { Allow: allow });
    }
    return sendJson(res, 404, { error: "Not Found" });
  }

  return sendJson(res, 404, { error: "Not Found" });
}

// --- API -------------------------------------------------------------------

async function handleApi(
  req,
  res,
  rawPath,
  searchParams,
  products,
  ordersStore,
  orderRateLimiter,
  idempotencyCache
) {
  // "/api/products/" and "/api/products" are the same route.
  const segments = rawPath.split("/").filter(Boolean).slice(1); // drop "api"

  if (segments[0] === "orders") {
    return handleOrdersApi(
      req,
      res,
      segments,
      searchParams,
      ordersStore,
      orderRateLimiter,
      idempotencyCache
    );
  }

  // HEAD mirrors GET per RFC 9110 (same headers, no body) so uptime monitors
  // and curl -I can probe /api/health without a full GET.
  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendJson(res, 405, { error: "Method Not Allowed" }, { Allow: "GET, HEAD" });
  }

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
    const categoryTokens = (searchParams.get("category") || "")
      .split(",")
      .map((token) => token.trim().toLowerCase())
      .filter(Boolean);
    const categoriesSet = categoryTokens.length > 0 ? new Set(categoryTokens) : null;

    const idTokens = (searchParams.get("ids") || "")
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean);
    const idsSet = idTokens.length > 0 ? new Set(idTokens) : null;

    const rawMinPrice = searchParams.get("minPrice");
    const rawMaxPrice = searchParams.get("maxPrice");
    const minPrice = rawMinPrice !== null ? parseNonNegativeNumber(rawMinPrice) : null;
    const maxPrice = rawMaxPrice !== null ? parseNonNegativeNumber(rawMaxPrice) : null;
    if (rawMinPrice !== null && minPrice === null) {
      return sendJson(res, 400, { error: "minPrice must be a non-negative number" });
    }
    if (rawMaxPrice !== null && maxPrice === null) {
      return sendJson(res, 400, { error: "maxPrice must be a non-negative number" });
    }
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      return sendJson(res, 400, { error: "minPrice cannot exceed maxPrice" });
    }
      const rawFreeDelivery = searchParams.get("freeDelivery");

    if (
      rawFreeDelivery !== null &&
      rawFreeDelivery !== "true" &&
      rawFreeDelivery !== "false"
    ) {
      return sendJson(res, 400, {
        error: "freeDelivery must be true or false",
      });
    }

    const freeDelivery =
      rawFreeDelivery === null ? null : rawFreeDelivery === "true";

    const sortParam = searchParams.get("sort");
    if (sortParam !== null && !VALID_PRODUCT_SORTS.has(sortParam)) {
      return sendJson(res, 400, {
        error: "sort must be one of price_asc, price_desc, name_asc, name_desc",
      });
    }

    let result = products.filter((p) => {
      // Injected catalogs may carry null entries or products with missing
      // or non-string name / category fields; skip null entries and treat
      // non-string fields as empty instead of throwing a 500.
      if (p === null || typeof p !== "object") return false;
      const name = typeof p.name === "string" ? p.name.toLowerCase() : "";
      const cat = typeof p.category === "string" ? p.category.trim().toLowerCase() : "";
      const id = typeof p.id === "string" ? p.id : "";
      const matchesPrice =
        minPrice === null && maxPrice === null
          ? true
          : typeof p.price === "number" &&
            Number.isFinite(p.price) &&
            (minPrice === null || p.price >= minPrice) &&
            (maxPrice === null || p.price <= maxPrice);
            const matchesFreeDelivery =
  freeDelivery === null ||
  (typeof p.price === "number" &&
    Number.isFinite(p.price) &&
    (freeDelivery ? p.price >= 5000 : p.price < 5000));
      return (
        (!q || name.includes(q)) &&
        (!categoriesSet || categoriesSet.has(cat)) &&
        (!idsSet || idsSet.has(id)) &&
        matchesPrice &&
        matchesFreeDelivery
      );
    });

    if (sortParam) {
      result = result.slice().sort((a, b) => {
        if (sortParam === "price_asc") return (a.price ?? 0) - (b.price ?? 0);
        if (sortParam === "price_desc") return (b.price ?? 0) - (a.price ?? 0);
        const nameA = typeof a.name === "string" ? a.name : "";
        const nameB = typeof b.name === "string" ? b.name : "";
        return sortParam === "name_asc" ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA);
      });
    }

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

  if (segments[0] === "products" && segments.length === 2 && segments[1] === "featured") {
    const limitParam = searchParams.get("limit");
    const limit = limitParam === null ? 4 : parsePositiveInt(limitParam);
    if (limit === null) {
      return sendJson(res, 400, { error: "limit must be a positive integer" });
    }

    const featured = products
      .filter((p) => p && typeof p === "object" && typeof p.price === "number" && Number.isFinite(p.price))
      .slice()
      .sort((a, b) => b.price - a.price)
      .slice(0, limit);

    return sendJson(res, 200, {
      count: featured.length,
      products: featured,
    });
  }

  if (segments[0] === "products" && segments.length === 2 && segments[1] === "suggest") {
    const limitParam = searchParams.get("limit");
    const limit = limitParam === null ? 5 : parsePositiveInt(limitParam);
    if (limit === null) {
      return sendJson(res, 400, { error: "limit must be a positive integer" });
    }

    const query = (searchParams.get("q") || "").trim();
    if (!query) {
      return sendJson(res, 200, {
        query: "",
        count: 0,
        suggestions: [],
      });
    }

    const normalizedQuery = query.toLowerCase();
    const prefixMatches = [];
    const substringMatches = [];

    for (const product of products) {
      if (!product || typeof product !== "object" || typeof product.name !== "string") {
        continue;
      }
      const lowerName = product.name.toLowerCase();
      if (!lowerName) continue;

      if (lowerName.startsWith(normalizedQuery)) {
        prefixMatches.push(product);
      } else if (lowerName.includes(normalizedQuery)) {
        substringMatches.push(product);
      }
    }

    const suggestions = prefixMatches
      .concat(substringMatches)
      .slice(0, limit)
      .map((product) => ({
        id: product.id,
        name: product.name,
        price: product.price,
        category: product.category,
      }));

    return sendJson(res, 200, {
      query,
      count: suggestions.length,
      suggestions,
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
    const mtimeSecondsMs = Math.floor(stat.mtimeMs / 1000) * 1000;
    const lastModified = new Date(mtimeSecondsMs).toUTCString();
    const cacheControl = "public, max-age=300";

    const hasIfNoneMatch = typeof req.headers["if-none-match"] === "string";
    const isNotModified = hasIfNoneMatch
      ? matchesIfNoneMatch(req.headers["if-none-match"], etag)
      : (() => {
          const ims = req.headers["if-modified-since"];
          if (typeof ims !== "string" || !ims.trim()) return false;
          const sinceMs = Date.parse(ims);
          return Number.isFinite(sinceMs) && mtimeSecondsMs <= sinceMs;
        })();

    if (isNotModified) {
      res.writeHead(304, {
        ETag: etag,
        "Last-Modified": lastModified,
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      });
      return res.end();
    }

    const ext = path.extname(realFile).toLowerCase();
    const type = CONTENT_TYPES[ext] || "application/octet-stream";
    if (res._acceptsGzip && stat.size >= GZIP_MIN_BYTES && COMPRESSIBLE_EXTS.has(ext)) {
      const raw = await fs.promises.readFile(realFile);
      const compressed = gzipSync(raw);
      res.writeHead(200, {
        "Content-Type": type,
        "Content-Encoding": "gzip",
        "Content-Length": compressed.length,
        Vary: mergeVaryHeader(res.getHeader("Vary"), "Accept-Encoding"),
        ETag: etag,
        "Last-Modified": lastModified,
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      });
      return res.end(req.method === "HEAD" ? undefined : compressed);
    }

    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": stat.size,
      ETag: etag,
      "Last-Modified": lastModified,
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

const VALID_PRODUCT_SORTS = new Set(["price_asc", "price_desc", "name_asc", "name_desc"]);

function parseNonNegativeNumber(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function buildCorsHeaders(corsOrigin) {
  if (!corsOrigin) return null;
  const headers = {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  };
  if (corsOrigin !== "*") {
    headers.Vary = "Origin";
  }
  return headers;
}

export function createServer(options = {}) {
  const root = path.resolve(options.root || DEFAULT_ROOT);
  const products = options.products || defaultProducts;
  const logger = typeof options.logger === "function" ? options.logger : null;
  const corsOrigin =
    typeof options.corsOrigin === "string" && options.corsOrigin.trim() !== ""
      ? options.corsOrigin.trim()
      : null;
  const ordersStore =
    options.ordersStore ||
    createOrdersStore(options.ordersFilePath ? { filePath: options.ordersFilePath } : {});
  const orderRateLimiter = createOrderRateLimiter(options.orderRateLimit);
  const idempotencyCache = new Map();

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
      res._acceptsGzip = acceptsGzip(req);
      res._isHead = req.method === "HEAD";
      const searchParams = new URL(rawUrl, "http://localhost").searchParams;
      if (rawPath === "/api" || rawPath.startsWith("/api/")) {
        const corsHeaders = buildCorsHeaders(corsOrigin);
        if (corsHeaders) {
          for (const [key, value] of Object.entries(corsHeaders)) {
            res.setHeader(key, value);
          }
          if (req.method === "OPTIONS") {
            res.writeHead(204, {
              ...corsHeaders,
              "Access-Control-Allow-Headers": "Content-Type",
            });
            return res.end();
          }
        }
        return await handleApi(
          req,
          res,
          rawPath,
          searchParams,
          products,
          ordersStore,
          orderRateLimiter,
          idempotencyCache
        );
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
  const maxEnv = parsePositiveInt(process.env.ORDER_RATE_LIMIT_MAX || "");
  const windowEnv = parsePositiveInt(process.env.ORDER_RATE_LIMIT_WINDOW_MS || "");
  const server = createServer({
    corsOrigin: process.env.CORS_ORIGIN || null,
    orderRateLimit:
      maxEnv || windowEnv
        ? {
            ...(maxEnv ? { max: maxEnv } : {}),
            ...(windowEnv ? { windowMs: windowEnv } : {}),
          }
        : undefined,
    logger: ({ method, path: reqPath, status, durationMs }) =>
      console.log(`${method} ${reqPath} ${status} (${durationMs}ms)`),
  });
  server.listen(port, () => {
    console.log(`Zentro server running at http://localhost:${server.address().port}`);
  });
}
