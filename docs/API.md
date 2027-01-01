# Zentro API Reference

Zentro ships a zero-dependency Node.js server (`server/server.mjs`) that serves
the static storefront and a small read-only JSON API. No `npm install` is
needed; the API has no database — every response is computed live from the
product catalog in [`server/products.mjs`](../server/products.mjs).

## Starting the server

```bash
npm start
```

- Serves on **http://localhost:5501** by default.
- `PORT` overrides the port (must be a whole number `0–65535`; invalid or
  empty values fall back to `5501`):

  ```bash
  PORT=3000 npm start
  ```

- The storefront pages keep working without this server (any static file
  server will do); the server only adds the API.

## Conventions

- `GET` and `HEAD` are supported on every API route (`HEAD` mirrors `GET`
  headers with an empty body). Any other method returns:

  ```json
  405 Method Not Allowed   (Allow: GET, HEAD)
  ```

- Errors are always JSON:

  | Status | Body | When |
  | :--- | :--- | :--- |
  | `400` | `{ "error": "..." }` | Invalid query values or malformed percent-encoding |
  | `404` | `{ "error": "Not Found" }` | Unknown API route |
  | `404` | `{ "error": "Product not found" }` | Unknown product id |
  | `405` | `{ "error": "Method Not Allowed" }` | Unsupported method |

## Endpoints

### GET /api/health

Liveness probe for uptime monitors.

```bash
curl http://localhost:5501/api/health
```

```json
{ "status": "ok", "service": "zentro", "timestamp": "2026-12-10T02:00:00.000Z" }
```

### GET /api/products

The full catalog, with optional filters and pagination.

```bash
curl http://localhost:5501/api/products
curl "http://localhost:5501/api/products?q=watch"
curl "http://localhost:5501/api/products?category=watches"
curl "http://localhost:5501/api/products?page=2&limit=5"
```

Query parameters:

| Parameter | Rules |
| :--- | :--- |
| `q` | Case-insensitive substring match on the product name |
| `category` | Case-insensitive exact match on the product category (`electronics`, `watches`, `footwear`, `fashion`); combinable with `q` |
| `page` | Whole number `>= 1` (only when `limit` is also present; defaults to `1`) |
| `limit` | Whole number `>= 1` (defaults to `8`); invalid `page`/`limit` values return `400` |

Without `page`/`limit`:

```json
{ "count": 16, "products": [ { "id": "iphone-16", "name": "iPhone 16", "price": 79999, "category": "electronics", "image": "https://..." }, "..." ] }
```

With `page`/`limit` the response also includes pagination metadata:

```json
{ "count": 5, "total": 16, "page": 2, "limit": 5, "totalPages": 4, "products": [ "..." ] }
```

### GET /api/products/price-range

Lowest, highest and average price per category, sorted alphabetically.
`averagePrice` is rounded to the nearest whole number.

```bash
curl http://localhost:5501/api/products/price-range
```

```json
{ "count": 4, "categories": [ { "category": "electronics", "count": 8, "minPrice": 1999, "maxPrice": 99999, "averagePrice": 37124 }, "..." ] }
```

Products without a category or a numeric price are skipped. An empty catalog
returns `{ "count": 0, "categories": [] }`.

### GET /api/products/:id

One product by its URL-safe slug.

```bash
curl http://localhost:5501/api/products/macbook-air
```

- `200` with the product object, or `404` with `{ "error": "Product not found" }`.
- Malformed percent-encoding in the id returns `400` with `{ "error": "Invalid product ID encoding" }`.

### GET /api/categories

Unique categories from the active catalog with product counts, sorted
alphabetically.

```bash
curl http://localhost:5501/api/categories
```

```json
{ "count": 4, "categories": [ { "name": "electronics", "count": 8 }, "..." ] }
```

An empty catalog returns `{ "count": 0, "categories": [] }`.

## Static file serving

The server only serves the storefront pages and assets listed in
`PUBLIC_FILES` (`index.html`, `home.html`, `checkout.html`, `success.html`,
`style.css`, `script.js`, `storage.js`, images) and the `PUBLIC_DIRS`
(`assets`, `screenshots`) — never `package.json`, `tests/`, `server/`,
`.git/`, or anything else in the repository.

Path-traversal attempts (`/../package.json`, `%2e%2e`, backslashes, NUL
bytes) are rejected with `403 Forbidden`, and malformed percent-encoding with
`400 Bad Request`.
