# Zentro storefront architecture

Zentro is a static HTML, CSS and vanilla JavaScript storefront prototype. The four pages share state through the browser's `localStorage` on the same origin. The optional Node.js server can serve these pages and provides a separate JSON API with file-backed order persistence (see [API documentation](API.md) and [Orders API](ORDERS_API.md)). The mock storefront checkout does not submit orders to that API. There is no real authentication, production database or payment processing.

## Page flow

```text
index.html -> home.html -> checkout.html -> success.html
                  ^                             |
                  +-------- Continue shopping --+
```

| Page | What it does | State handoff |
| --- | --- | --- |
| [`index.html`](../index.html) | Entry form; `enterWorld()` trims the name and checks that the phone number has exactly ten digits. | Writes `userName` and `userPhone`, then navigates to `home.html`. Invalid input shows an inline error and does not navigate. |
| [`home.html`](../home.html) | Static product cards, search, quick view and cart. `addToCart()`, `increaseQuantity()` and `decreaseQuantity()` update the cart, and `loadCart()` renders its contents and totals. | Reads and writes `cart`; `proceedToCheckout()` navigates to checkout when the cart contains an item with positive quantity. `clearCart()` removes the cart and any old `cartCount` key. |
| [`checkout.html`](../checkout.html) | Mock checkout form and demo payment method selector. | `placeOrder()` stores the customer name, selected payment method and a snapshot of the cart; removes `cart` and navigates to `success.html`. |
| [`success.html`](../success.html) | Simulated confirmation; generates an order ID, calculates an estimated delivery date and displays the most recent order. | Reads `customerName`, `lastOrder` and `lastPaymentMethod`. Continue shopping links back to `home.html`. |

### Shared files

- [`storage.js`](../storage.js) provides guarded storage access and is loaded by all four pages. `success.html` also contains an earlier, separately guarded name read.
- [`style.css`](../style.css) provides the storefront styles used by `home.html`; the pages also have their own inline styles.
- [`script.js`](../script.js) is loaded by `home.html` and handles the stored-user greeting, cart sidebar visibility and focus, modal keyboard focus management and scroll reveal effects.

## Browser storage schema

`localStorage` stores strings. JSON arrays are serialized before writing and parsed when read. The following table describes the current storefront code, including keys that are only written or removed.

| Key | Stored type / example | Written or removed by | Read by |
| --- | --- | --- | --- |
| `userName` | Plain string: `Demo Shopper` | `index.html` / `enterWorld()` (trimmed name) | `script.js` / greeting in `home.html` |
| `userPhone` | Plain string: `9876543210` | `index.html` / `enterWorld()` (validated ten-digit number) | No current storefront read; it is not used to authenticate or prefill checkout. |
| `cart` | JSON array of `{ "name": "Mouse", "price": 499, "quantity": 2 }` objects; `price` is in rupees and `quantity` is an integer. | `home.html` / `saveCart()`; removed by `clearCart()` and checkout's `placeOrder()`. | `home.html` on initialization and matching cross-tab storage events; `checkout.html` to capture the order snapshot. |
| `cartCount` | Legacy key, if present (e.g. `2`); no current persistent write. | Removed by `home.html` / `clearCart()`. | No current read. The displayed count is derived from valid cart quantities in `loadCart()`. |
| `customerName` | Plain string: `Demo Shopper` | `checkout.html` / `placeOrder()` (the name field's value) | `success.html` reads and trims it for the thank-you message; a missing or blank name gets a generic message. |
| `lastOrder` | JSON string copied from `cart`, with the same item shape. | `checkout.html` / `placeOrder()` | `success.html` parses it to render item names and quantities, or an empty-state message. |
| `lastPaymentMethod` | Plain string: `Cash on Delivery (COD)`, `Demo UPI` or `Demo Card` | `checkout.html` / `placeOrder()` (defaults to cash on delivery if no selection is found) | `success.html` renders the non-blank value as text; otherwise the payment line remains hidden. |

The checkout snapshot is not a durable order record: it overwrites the previous `lastOrder`. If the cart is missing, the copied value may be the string `null`, which the confirmation page treats as an empty order. Neither the checkout phone/address fields nor the confirmation's generated order ID and estimated date are stored here. The optional server's order store is independent of browser storage.

### Reading and writing safely

- `safeParseStorage(key, fallback = [])` reads and parses JSON and returns it only when it is an array. Missing keys, malformed JSON, non-array JSON, and blocked reads all return the fallback. This is not an item-level schema validator: `home.html` checks names, prices and quantities before totaling items, and `success.html` checks names and quantities before rendering them.
- `safeGetStorage(key, fallback = null)` reads a raw string, returning the fallback for a missing key or blocked read. `safeSetStorage(key, value)` and `safeRemoveStorage(key)` catch storage errors and return `true` on success or `false` on failure. Pass `JSON.stringify(cart)` when saving an array; these helpers do not serialize JSON automatically.
- Stored values can be tampered with or become stale. Render user-provided strings as text rather than HTML. The cart and order summary build DOM nodes using `textContent`; the greeting uses `innerText`.
- `home.html` listens for `storage` events with key `cart` (or `null` after a storage clear) so other storefront tabs can reload the cart and recompute its badge, totals and shipping progress.

## Writing storefront tests

The frontend tests use Node's built-in test runner and the lightweight [`tests/helpers/dom-harness.mjs`](../tests/helpers/dom-harness.mjs), not a full browser or a DOM package. From the repository root, call `loadHtmlApp(htmlFile, initialStorage = {}, customLocalStorage = null)`. It reads the HTML, creates a mock document and window, seeds storage before executing inline and external scripts in their original order using `node:vm`, and invokes registered `DOMContentLoaded` handlers. Supply a custom storage object to exercise blocked reads or writes.

The returned object provides:

| Property | Use in tests |
| --- | --- |
| `context` | Invoke functions declared in the page scripts, e.g. `context.placeOrder()`. |
| `document` | Set mock form input values; inspect text, classes and attributes; dispatch supported events. |
| `window` | Inspect a redirect via `window.location.href` or dispatch a mock window event. |
| `localStorage` | Inspect or update the seeded storage (strings, not objects). |
| `alerts` | Collect calls to the mocked `alert()` function to check legacy or unexpected alerts. |
| `productCards` | Array of product card stubs parsed from storefront markup. |
| `timers` | Captured timeout callbacks with their IDs and durations; tests can invoke a callback explicitly. |
| `frames` | Captured `requestAnimationFrame` callbacks; invoke the desired callback explicitly to exercise animation logic. |

The harness seeds storage separately for each page unless the same custom storage is supplied. Navigation only changes the mock URL; to test a second page, load it explicitly with the desired storage values. It does not model full CSS layout, actual browser navigation, all selectors, or real rendering, so continue to use browser checks for UI changes.

### Example: add a checkout snapshot test

Add this example to [`tests/zentro.test.mjs`](../tests/zentro.test.mjs), which already imports `test`, `assert` and `loadHtmlApp`:

```js
test("checkout copies the cart into the most recent order", () => {
  const cart = [{ name: "Demo Mouse", price: 499, quantity: 2 }];
  const app = loadHtmlApp("checkout.html", { cart: JSON.stringify(cart) });
  app.document.getElementById("name").value = "Demo Shopper";
  app.context.placeOrder();

  assert.deepEqual(JSON.parse(app.localStorage.getItem("lastOrder")), cart);
  assert.equal(app.localStorage.getItem("cart"), null);
  assert.equal(app.window.location.href, "success.html");
});
```

Run a focused storefront test suite and the full repository checks from the project root (Node.js 20 or later, no dependency install needed):

```sh
node --test tests/zentro.test.mjs
npm run validate
npm test
```

For browser testing steps and the other API, storage and validation suites, see the [contributing testing guidelines](../CONTRIBUTING.md#10-testing-guidelines).
