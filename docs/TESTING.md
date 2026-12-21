# Testing Zentro

This guide explains how to run and write the automated checks in Zentro. Zentro has no npm dependencies, so there is nothing to install: you only need Node.js `>= 20.0.0`.

## Run the checks

```bash
npm run validate          # static repository checks (links, anchors, JS/HTML/CSS, YAML)
npm test                  # the full node:test suite (tests/*.test.mjs)
node --test tests/storage.test.mjs   # one test file
git diff --check          # whitespace and line-ending problems in your changes
```

Run all four before opening a pull request. `npm run validate` and `npm test` must both exit `0`.

## Test files

| File | What it covers |
| --- | --- |
| `tests/zentro.test.mjs` | Frontend DOM behaviour of the storefront pages, run through the DOM harness |
| `tests/script.test.mjs` | Shared front-end script behaviour in `script.js` |
| `tests/server.test.mjs` | The built-in HTTP server: routes, status codes, static file rules |
| `tests/orders-api.test.mjs` | The `/api/orders` endpoints, including server-side totals |
| `tests/orders-store.test.mjs` | Order storage logic used by the orders API |
| `tests/products.test.mjs` | Product data and the products/categories API |
| `tests/storage.test.mjs` | Atomic file writes and recovery when a write fails |
| `tests/validate.test.mjs` | The `npm run validate` script itself, including its behaviour without Ruby |

## Patterns

### Frontend DOM tests with `loadHtmlApp()`

`tests/helpers/dom-harness.mjs` loads a page into a small fake DOM running in `node:vm`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { loadHtmlApp } from "./helpers/dom-harness.mjs";

test("index.html: empty name shows an inline error", () => {
  const app = loadHtmlApp("index.html");
  const { document } = app;
  // Read and set elements through document.getElementById(...), then call the page's functions.
  assert.ok(document.getElementById("nameInput"));
});
```

Pass initial `localStorage` values as the second argument: `loadHtmlApp("checkout.html", { "zentro-key": "value" })` (replace `zentro-key` with a real key).

### Backend HTTP tests with `createServer()`

Start the server on an ephemeral port so tests never collide with a running `npm start`:

```js
import { createServer } from "../server/server.mjs";

const server = createServer({ ordersFilePath });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
// ... make fetch(`${base}/api/health`) calls ...
await new Promise((resolve) => server.close(resolve));
```

Always close the server in an `after()` hook, and remove any temporary files the test created.

### Validator tests

`tests/validate.test.mjs` runs `scripts/validate.mjs` as a child process against fixture files and checks its exit code and output. Use the same approach when you change a validation rule: add one failing fixture and one passing fixture.

## Common pitfalls

- **No global `document` or `window` in Node.** Only code that runs through `loadHtmlApp()` sees them. Referencing `document` directly in a test file throws `ReferenceError`.
- **`assert.deepEqual` across `vm` contexts.** Objects created inside a `vm` context have different prototypes from objects created in the test file, so `deepEqual` can fail even when the values match. Compare plain copies, for example `JSON.parse(JSON.stringify(value))`, or compare fields one by one.
- **Guard `document.addEventListener` in `script.js`.** Scripts are loaded in pages that do not always have a `document` with event support, so wrap top-level listeners in `if (typeof document.addEventListener === "function") { ... }`, as the existing code does.
- **Trailing whitespace and line endings.** `git diff --check` fails on trailing spaces. Use LF line endings in every file you edit.
