import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { loadHtmlApp } from "./helpers/dom-harness.mjs";

test("index.html: enterWorld validates empty name, empty phone, and phone length inline without alert()", () => {
  const app = loadHtmlApp("index.html");
  const { document, window, localStorage, alerts, context } = app;
  const nameInput = document.getElementById("nameInput");
  const phoneInput = document.getElementById("phoneInput");
  const loginError = document.getElementById("login-error");
  nameInput.focus = () => { document.activeElement = nameInput; };
  phoneInput.focus = () => { document.activeElement = phoneInput; };

  nameInput.value = "";
  phoneInput.value = "9876543210";
  context.enterWorld();
  assert.equal(alerts.length, 0);
  assert.equal(loginError.textContent, "Please enter your full name");
  assert.equal(nameInput.classList.contains("input-error"), true);
  assert.equal(document.activeElement, nameInput);
  assert.equal(window.location.href, "index.html");

  nameInput.value = "Demo Shopper";
  phoneInput.value = "";
  context.enterWorld();
  assert.equal(alerts.length, 0);
  assert.equal(loginError.textContent, "Please enter your mobile number 📱");
  assert.equal(nameInput.classList.contains("input-error"), false);
  assert.equal(phoneInput.classList.contains("input-error"), true);
  assert.equal(document.activeElement, phoneInput);
  assert.equal(window.location.href, "index.html");

  phoneInput.value = "12345";
  context.enterWorld();
  assert.equal(alerts.length, 0);
  assert.equal(loginError.textContent, "Please enter a valid 10-digit mobile number");
  assert.equal(phoneInput.classList.contains("input-error"), true);
  assert.equal(localStorage.getItem("userName"), null);
  assert.equal(window.location.href, "index.html");
});

test("index.html: enterWorld rejects non-digit and formatted phone numbers", () => {
  const app = loadHtmlApp("index.html");
  const { document, window, localStorage, alerts, context } = app;
  const loginError = document.getElementById("login-error");

  document.getElementById("nameInput").value = "Demo Shopper";

  for (const phone of ["abcdefghij", "98765-4321", "98765 4321"]) {
    document.getElementById("phoneInput").value = phone;
    context.enterWorld();

    assert.equal(alerts.length, 0);
    assert.equal(loginError.textContent, "Please enter a valid 10-digit mobile number");
    assert.equal(localStorage.getItem("userName"), null);
    assert.equal(localStorage.getItem("userPhone"), null);
    assert.equal(window.location.href, "index.html");
  }
});

test("index.html: typing into nameInput or phoneInput clears #login-error and .input-error (#180)", () => {
  const app = loadHtmlApp("index.html");
  const { document, context } = app;
  const nameInput = document.getElementById("nameInput");
  const phoneInput = document.getElementById("phoneInput");
  const loginError = document.getElementById("login-error");

  nameInput.value = "";
  phoneInput.value = "9876543210";
  context.enterWorld();
  assert.equal(loginError.textContent, "Please enter your full name");
  assert.equal(nameInput.classList.contains("input-error"), true);

  nameInput.value = "A";
  nameInput.dispatchEvent({ type: "input" });
  assert.equal(loginError.textContent, "");
  assert.equal(nameInput.classList.contains("input-error"), false);

  phoneInput.value = "123";
  context.enterWorld();
  assert.equal(loginError.textContent, "Please enter a valid 10-digit mobile number");
  assert.equal(phoneInput.classList.contains("input-error"), true);

  phoneInput.dispatchEvent({ type: "input" });
  assert.equal(loginError.textContent, "");
  assert.equal(phoneInput.classList.contains("input-error"), false);
});

test("index.html: enterWorld stores user details and redirects to home.html on valid input", () => {
  const app = loadHtmlApp("index.html");
  const { document, window, localStorage, alerts, context } = app;

  document.getElementById("nameInput").value = "  Demo Shopper  ";
  document.getElementById("phoneInput").value = "9876543210";
  context.enterWorld();

  assert.equal(alerts.length, 0);
  assert.equal(document.getElementById("login-error").textContent, "");
  assert.equal(localStorage.getItem("userName"), "Demo Shopper");
  assert.equal(localStorage.getItem("userPhone"), "9876543210");
  assert.equal(window.location.href, "home.html");
});

test("home.html + script.js: renders greeting, toggles cart sidebar, and parses 16 product cards", () => {
  const app = loadHtmlApp("home.html", { userName: "Demo Shopper" });
  const { document, context, productCards } = app;

  assert.equal(productCards.length, 16);
  assert.equal(document.getElementById("welcome-user").innerText, "Welcome, Demo Shopper 👋");
  assert.equal(document.getElementById("cart-count").innerText, 0);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹0");

  context.openCart();
  assert.equal(document.getElementById("cart-sidebar").classList.contains("active"), true);
  context.closeCart();
  assert.equal(document.getElementById("cart-sidebar").classList.contains("active"), false);
});

test("home.html: cart add, repeat add, quantity controls, persistence, and reset work", () => {
  const app = loadHtmlApp("home.html");
  const { document, localStorage, context } = app;

  context.addToCart("iPhone 16", 79999);
  assert.equal(document.getElementById("cart-count").innerText, 1);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹79,999");
  assert.equal(document.getElementById("toast").classList.contains("show"), true);

  context.addToCart("iPhone 16", 79999);
  assert.equal(document.getElementById("cart-count").innerText, 2);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹1,59,998");

  context.increaseQuantity("iPhone 16");
  assert.equal(document.getElementById("cart-count").innerText, 3);

  context.decreaseQuantity("iPhone 16");
  assert.equal(document.getElementById("cart-count").innerText, 2);

  const saved = JSON.parse(localStorage.getItem("cart"));
  assert.deepEqual(saved, [{ name: "iPhone 16", price: 79999, quantity: 2 }]);

  const reloaded = loadHtmlApp("home.html", { cart: JSON.stringify(saved) });
  assert.equal(reloaded.document.getElementById("cart-count").innerText, 2);
  assert.equal(reloaded.document.getElementById("cart-total").innerText, "Total: ₹1,59,998");

  reloaded.context.clearCart();
  assert.equal(reloaded.localStorage.getItem("cart"), null);
  assert.equal(reloaded.document.getElementById("cart-count").innerText, 0);
  assert.equal(reloaded.document.getElementById("cart-total").innerText, "Total: ₹0");
  assert.ok(reloaded.document.getElementById("cart-items")._children.some((node) => node.className === "cart-empty"));
});

test("home.html: a tampered cart name is text and an apostrophe still decrements", () => {
  const payload = "<img src=x onerror=alert(1)>";
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([
      { name: payload, price: 10, quantity: 2 },
      { name: "O'Brien", price: 5, quantity: 2 },
    ]),
  });
  const items = app.document.getElementById("cart-items");

  assert.match(items.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(items.innerHTML, /<img\b/);
  assert.equal(app.document.getElementById("cart-count").innerText, 4);

  const row = items._children.find((node) => node.textContent.includes("O'Brien"));
  assert.ok(row, "the O'Brien cart row is rendered as a node");
  const minus = row._children.find((node) => node.textContent === "-");
  assert.equal(minus.type, "button");
  minus.dispatchEvent({ type: "click" });
  assert.equal(app.document.getElementById("cart-count").innerText, 3);
});

test("home.html: each cart quantity button names the product it changes", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([
      { name: "iPhone 16", price: 10, quantity: 1 },
      { name: "O'Brien", price: 5, quantity: 2 },
    ]),
  });
  const rows = app.document.getElementById("cart-items")._children;
  assert.equal(rows.length, 2);
  for (const [row, name] of [[rows[0], "iPhone 16"], [rows[1], "O'Brien"]]) {
    const minus = row._children.find((node) => node.textContent === "-");
    const plus = row._children.find((node) => node.textContent === "+");
    assert.equal(minus.getAttribute("aria-label"), "Decrease quantity of " + name);
    assert.equal(plus.getAttribute("aria-label"), "Increase quantity of " + name);
  }
});

test("home.html: searchProducts filters cards by title and quick-view modal adds selected item", () => {
  const app = loadHtmlApp("home.html");
  const { document, context, productCards } = app;

  document.getElementById("searchInput").value = "watch";
  context.searchProducts();

  const visibleNames = productCards
    .filter((card) => card.style.display === "block")
    .map((card) => card.querySelector("h3").innerText);
  assert.deepEqual(visibleNames, ["Smart Watch", "Apple Watch", "Luxury Watch"]);

  const firstCard = productCards[0];
  context.showProduct(firstCard);
  assert.equal(document.getElementById("popup-title").innerText, "iPhone 16");
  assert.equal(document.getElementById("popup-price").innerText, "₹79,999");
  assert.equal(document.getElementById("product-popup").style.display, "flex");

  document.getElementById("popup-cart-btn").onclick();
  assert.equal(document.getElementById("cart-count").innerText, 1);
  assert.equal(document.getElementById("product-popup").style.display, "none");
});

test("home.html: product search trims whitespace, ignores case and restores all cards when cleared (#21)", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const input = document.getElementById("searchInput");
  const status = document.getElementById("no-results");
  const visibleNames = () => productCards
    .filter((card) => card.style.display !== "none")
    .map((card) => card.querySelector("h3").innerText);

  for (const query of [" watch ", " WATCH ", "watch "]) {
    input.value = query;
    context.searchProducts();
    assert.deepEqual(visibleNames(), ["Smart Watch", "Apple Watch", "Luxury Watch"]);
    assert.equal(status.textContent, "");
  }

  input.value = "tablet";
  context.searchProducts();
  assert.equal(visibleNames().length, 0);
  assert.equal(status.textContent, 'No products found matching "tablet".');

  for (const query of ["", "   "]) {
    input.value = "nonexistent";
    context.searchProducts();
    input.value = query;
    context.searchProducts();
    assert.equal(visibleNames().length, 16);
    assert.equal(status.textContent, "");
  }
});

test("home.html: product search announces visible result counts to screen readers (#289)", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.ok(home.includes('<p id="search-status" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></p>'));

  const { document, context, productCards } = loadHtmlApp("home.html");
  const input = document.getElementById("searchInput");
  const status = document.getElementById("search-status");

  input.value = "watch";
  context.searchProducts();
  assert.equal(status.textContent, "Showing 3 of 16 products");

  input.value = "iphone 16";
  context.searchProducts();
  assert.equal(status.textContent, "Showing 1 of 16 products");

  input.value = "";
  context.searchProducts();
  assert.equal(status.textContent, "Showing 16 of 16 products");

  input.value = "tablet";
  context.searchProducts();
  assert.equal(status.textContent, "No products found");
  assert.equal(productCards.filter((card) => card.style.display !== "none").length, 0);
});

test("home.html: product search displays an accessible empty state as plain text (#21)", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(home, /<input\b[^>]*type="search"[^>]*id="searchInput"[^>]*aria-label="Search products"[^>]*oninput="searchProducts\(\)"[^>]*>/);
  assert.match(home, /<p id="no-results" role="status"><\/p>/);

  const { document, context, productCards } = loadHtmlApp("home.html");
  const payload = '<img src=x onerror=alert(1)>';
  document.getElementById("searchInput").value = payload;
  context.searchProducts();
  const status = document.getElementById("no-results");
  assert.equal(status.textContent, `No products found matching "${payload}".`);
  assert.equal(status.innerHTML, "");
  assert.ok(productCards.every((card) => card.style.display === "none"));

  document.getElementById("searchInput").value = "watch";
  context.searchProducts();
  assert.equal(status.textContent, "");
  assert.equal(productCards.filter((card) => card.style.display !== "none").length, 3);
});

test("home.html: product modal locks scrolling until closed or added to cart (#110)", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const { body } = document;
  const locked = () => body.classList.contains("modal-open");
  body.classList.add("existing-class");
  body.style.overflow = "auto";
  assert.equal(locked(), false);

  context.showProduct(productCards[0]);
  assert.equal(locked(), true);
  context.showProduct(productCards[1]);
  assert.equal(locked(), true);
  context.closePopup();
  assert.equal(locked(), false);
  context.closePopup();
  assert.equal(locked(), false);

  context.showProduct(productCards[0]);
  assert.equal(locked(), true);
  document.getElementById("popup-cart-btn").onclick();
  assert.equal(locked(), false);
  assert.equal(document.getElementById("cart-count").innerText, 1);
  assert.equal(body.classList.contains("existing-class"), true);
  assert.equal(body.style.overflow, "auto");
});

test("home.html: product modal tolerates an absent document body (#110)", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  delete document.body;
  assert.doesNotThrow(() => context.showProduct(productCards[0]));
  assert.doesNotThrow(() => context.closePopup());
  assert.equal(document.getElementById("product-popup").style.display, "none");
});

test("style.css: modal-open class prevents body scrolling (#110)", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "style.css"), "utf8");
  assert.match(css, /body\.modal-open\s*\{[^}]*\boverflow\s*:\s*hidden\s*;/);
});

test("home.html: quick-view modal quantity selector resets, caps at 1, and adds the selected quantity", () => {
  const app = loadHtmlApp("home.html");
  const { document, localStorage, context, productCards } = app;

  const firstCard = productCards[0];
  context.showProduct(firstCard);
  assert.equal(document.getElementById("popup-qty-value").innerText, 1);

  context.changePopupQuantity(-1);
  assert.equal(document.getElementById("popup-qty-value").innerText, 1);

  context.changePopupQuantity(1);
  context.changePopupQuantity(1);
  assert.equal(document.getElementById("popup-qty-value").innerText, 3);

  document.getElementById("popup-cart-btn").onclick();
  assert.equal(document.getElementById("cart-count").innerText, 3);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹2,39,997");
  assert.equal(document.getElementById("toast").classList.contains("show"), true);
  assert.equal(document.getElementById("product-popup").style.display, "none");

  const saved = JSON.parse(localStorage.getItem("cart"));
  assert.deepEqual(saved, [{ name: "iPhone 16", price: 79999, quantity: 3 }]);

  context.showProduct(productCards[1]);
  assert.equal(document.getElementById("popup-qty-value").innerText, 1);

  context.addToCart("iPhone 16", 79999);
  assert.equal(document.getElementById("cart-count").innerText, 4);
});

test("home.html: quick-view stepper buttons are disabled at 1 and at 99", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const minus = document.getElementById("popup-qty-minus");
  const plus = document.getElementById("popup-qty-plus");

  context.showProduct(productCards[0]);
  assert.equal(minus.disabled, true);
  assert.equal(plus.disabled, false);

  context.changePopupQuantity(1);
  assert.equal(minus.disabled, false);
  assert.equal(plus.disabled, false);

  context.changePopupQuantity(-1);
  assert.equal(minus.disabled, true);

  context.changePopupQuantity(98);
  assert.equal(document.getElementById("popup-qty-value").innerText, 99);
  assert.equal(plus.disabled, true);
  assert.equal(minus.disabled, false);

  context.changePopupQuantity(-1);
  assert.equal(plus.disabled, false);

  context.showProduct(productCards[1]);
  assert.equal(minus.disabled, true);
  assert.equal(plus.disabled, false);
});

test("home.html: disabled quick-view stepper buttons look disabled", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "style.css"), "utf8");
  const rule = css.match(/\.popup-quantity button:disabled[^{]*\{([^}]*)\}/);
  assert.ok(rule, "a .popup-quantity button:disabled rule exists");
  assert.match(rule[1], /opacity\s*:\s*0\.4/);
  assert.match(rule[1], /cursor\s*:\s*not-allowed/);
});

test("home.html: updatePopupQuantity skips missing stepper buttons", () => {
  const { document, context } = loadHtmlApp("home.html");
  const getElementById = document.getElementById.bind(document);
  document.getElementById = (id) => (id === "popup-qty-minus" || id === "popup-qty-plus" ? null : getElementById(id));
  assert.doesNotThrow(() => context.changePopupQuantity(1));
});

test("checkout.html and success.html: mock checkout moves cart to lastOrder and confirmation renders it", () => {
  const cartPayload = JSON.stringify([{ name: "Smart Watch", price: 4999, quantity: 2 }]);
  const checkout = loadHtmlApp("checkout.html", { cart: cartPayload });

  checkout.document.getElementById("name").value = "Demo Shopper";
  checkout.context.placeOrder();

  assert.equal(checkout.localStorage.getItem("customerName"), "Demo Shopper");
  assert.equal(checkout.localStorage.getItem("lastOrder"), cartPayload);
  assert.equal(checkout.localStorage.getItem("cart"), null);
  assert.equal(checkout.window.location.href, "success.html");

  const success = loadHtmlApp("success.html", {
    customerName: checkout.localStorage.getItem("customerName"),
    lastOrder: checkout.localStorage.getItem("lastOrder"),
  });

  assert.match(success.document.getElementById("order-id").innerText, /^Order ID: ZT\d+$/);
  assert.equal(
    success.document.getElementById("customer-message").innerText,
    "Thank you for shopping with us, Demo Shopper ❤️"
  );
  assert.match(success.document.getElementById("order-items").innerHTML, /Smart Watch\s*\(2\)/);
});


test("checkout.html and success.html: selected payment method is saved and shown (#69)", () => {
  const cartPayload = JSON.stringify([{ name: "Smart Watch", price: 4999, quantity: 1 }]);
  const checkout = loadHtmlApp("checkout.html", { cart: cartPayload });

  checkout.document.querySelector = (selector) =>
    selector === 'input[name="payment-method"]:checked' ? { value: "Demo UPI" } : null;
  checkout.document.getElementById("name").value = "Demo Shopper";
  checkout.context.placeOrder();

  assert.equal(checkout.localStorage.getItem("lastPaymentMethod"), "Demo UPI");

  const success = loadHtmlApp("success.html", {
    lastOrder: checkout.localStorage.getItem("lastOrder"),
    lastPaymentMethod: checkout.localStorage.getItem("lastPaymentMethod"),
  });
  const line = success.document.getElementById("payment-method");

  assert.equal(line.textContent, "💳 Payment Method: Demo UPI");
  assert.equal(line.hidden, false);
});

test("checkout.html: payment method defaults to Cash on Delivery when nothing is selected (#69)", () => {
  const checkout = loadHtmlApp("checkout.html", { cart: "[]" });

  checkout.context.placeOrder();

  assert.equal(checkout.localStorage.getItem("lastPaymentMethod"), "Cash on Delivery (COD)");
});

test("checkout.html: renders an accessible demo payment fieldset with a disclaimer (#69)", () => {
  const html = fs.readFileSync("checkout.html", "utf8");
  const fieldset = html.match(/<fieldset\b[^>]*>([\s\S]*?)<\/fieldset>/);

  assert.ok(fieldset);
  assert.match(fieldset[1], /<legend>Demo Payment Method<\/legend>/);
  const radios = fieldset[1].match(/<input\b[^>]*type="radio"[^>]*>/g) || [];
  assert.deepEqual(
    radios.map((radio) => radio.match(/value="([^"]+)"/)[1]),
    ["Cash on Delivery (COD)", "Demo UPI", "Demo Card"]
  );
  assert.equal(radios.filter((radio) => /\bchecked\b/.test(radio)).length, 1);
  assert.match(radios[0], /\bchecked\b/);
  assert.match(fieldset[1], /no real payment is processed/);
});

test("success.html: payment method is hidden when missing and rendered as text when tampered (#69)", () => {
  const missing = loadHtmlApp("success.html");
  assert.equal(missing.document.getElementById("payment-method").textContent, "");

  const payload = "<img src=x onerror=alert(1)>";
  const tampered = loadHtmlApp("success.html", { lastPaymentMethod: payload });
  assert.equal(
    tampered.document.getElementById("payment-method").textContent,
    "💳 Payment Method: " + payload
  );
  assert.equal(tampered.document.getElementById("payment-method").innerHTML, "");
});


test("home.html: handles malformed cart data without crashing", () => {
  const app = loadHtmlApp("home.html", {
    cart: "{invalid",
  });

  assert.equal(app.document.getElementById("cart-count").innerText, 0);
  assert.equal(app.document.getElementById("cart-total").innerText, "Total: ₹0");
});

test("home.html: addToCart skips null cart entries and refuses a bad name or price", () => {
  const app = loadHtmlApp("home.html", { cart: "[null]" });
  const { document, localStorage, context } = app;

  assert.doesNotThrow(() => context.addToCart("iPhone 16", 79999));
  assert.equal(document.getElementById("cart-count").innerText, 1);
  assert.deepEqual(JSON.parse(localStorage.getItem("cart")), [{ name: "iPhone 16", price: 79999, quantity: 1 }]);

  const total = document.getElementById("cart-total").innerText;
  for (const [name, price] of [["Broken", NaN], ["Broken", -100], ["Broken", "invalid"], ["", 100]]) {
    context.addToCart(name, price);
    assert.equal(document.getElementById("cart-count").innerText, 1, `${name} at ${price}`);
    assert.equal(document.getElementById("cart-total").innerText, total, `${name} at ${price}`);
  }
  assert.deepEqual(JSON.parse(localStorage.getItem("cart")), [{ name: "iPhone 16", price: 79999, quantity: 1 }]);

  context.addToCart("AirPods", "24900", 2);
  assert.equal(document.getElementById("cart-count").innerText, 3);
  assert.equal(JSON.parse(localStorage.getItem("cart"))[1].price, 24900);
});


test("success.html: handles malformed lastOrder data without crashing", () => {
  assert.doesNotThrow(() => {
    loadHtmlApp("success.html", {
      lastOrder: "{invalid",
    });
  });
});



test("home.html: handles valid JSON that is not an array", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify({ name: "Demo" }),
  });

  assert.equal(app.document.getElementById("cart-count").innerText, 0);
  assert.equal(app.document.getElementById("cart-total").innerText, "Total: ₹0");
});


test("success.html: handles valid JSON that is not an array", () => {
  const app = loadHtmlApp("success.html", {
    lastOrder: JSON.stringify({ name: "Demo" }),
  });

  assert.equal(app.document.getElementById("order-items").innerHTML, "");
});

test("success.html: a tampered order name is text", () => {
  const payload = "<img src=x onerror=alert(1)>";
  const app = loadHtmlApp("success.html", {
    lastOrder: JSON.stringify([{ name: payload, price: 10, quantity: 2 }]),
  });
  const items = app.document.getElementById("order-items");
  assert.match(items.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(items.innerHTML, /<img\b/);
});

test("home.html: proceedToCheckout blocks an empty cart and navigates once an item is added", () => {
  const app = loadHtmlApp("home.html");
  const { document, window, context } = app;

  context.proceedToCheckout();
  assert.equal(window.location.href, "home.html");
  assert.equal(document.getElementById("toast").innerText, "Your cart is empty! Add an item first.");
  assert.equal(document.getElementById("toast").classList.contains("show"), true);

  context.addToCart("iPhone 16", 79999);
  context.proceedToCheckout();
  assert.equal(window.location.href, "checkout.html");
});

test("home.html: proceedToCheckout is blocked again after the last item is removed", () => {
  const app = loadHtmlApp("home.html");
  const { window, context } = app;

  context.addToCart("iPhone 16", 79999);
  context.decreaseQuantity("iPhone 16");
  context.proceedToCheckout();
  assert.equal(window.location.href, "home.html");
});

test("home.html: showToast skips a missing live region without scheduling a timer", () => {
  const { document, context, timers } = loadHtmlApp("home.html");
  const getElementById = document.getElementById.bind(document);
  document.getElementById = (id) => id === "toast" ? null : getElementById(id);
  const before = timers.length;

  assert.doesNotThrow(() => context.showToast("Added"));
  assert.equal(timers.length, before);
});

test("home.html: a second toast cancels the first timer and keeps its full 2 seconds", () => {
  const app = loadHtmlApp("home.html");
  const { document, context, timers } = app;
  const toast = document.getElementById("toast");
  const before = timers.length;

  context.showToast("Added A");
  context.showToast("Added B");

  assert.equal(timers.length, before + 1);
  assert.equal(toast.innerText, "Added B");
  assert.equal(toast.classList.contains("show"), true);

  const last = timers.at(-1);
  assert.equal(last.ms, 2000);
  last.fn();
  assert.equal(toast.classList.contains("show"), false);
});

// Storage that throws on every write, as a full quota or a private mode does.
function breakStorageWrites(localStorage, name = "QuotaExceededError") {
  const fail = () => {
    const error = new Error("storage write refused");
    error.name = name;
    throw error;
  };
  localStorage.setItem = fail;
  localStorage.removeItem = fail;
}

test("storage.js: safeSetStorage and safeRemoveStorage report whether the write worked", () => {
  const { context, localStorage } = loadHtmlApp("home.html");
  assert.equal(context.safeSetStorage("k", "v"), true);
  assert.equal(localStorage.getItem("k"), "v");
  assert.equal(context.safeRemoveStorage("k"), true);
  assert.equal(localStorage.getItem("k"), null);

  breakStorageWrites(localStorage, "SecurityError");
  assert.equal(context.safeSetStorage("k", "v"), false);
  assert.equal(context.safeRemoveStorage("k"), false);
});

test("home.html: clearCart removes the cart and does not leave a stored count", () => {
  const { document, context, localStorage } = loadHtmlApp("home.html");
  context.addToCart("Smart Watch", 4999);
  localStorage.setItem("cartCount", "1");

  context.clearCart();
  assert.equal(localStorage.getItem("cart"), null);
  assert.equal(localStorage.getItem("cartCount"), null);
  assert.equal(document.getElementById("cart-count").innerText, 0);
});

test("home.html: addToCart and clearCart keep the cart UI working when storage throws", () => {
  const app = loadHtmlApp("home.html");
  const { document, localStorage, context } = app;
  context.addToCart("Smart Watch", 4999);
  const total = document.getElementById("cart-total").innerText;
  breakStorageWrites(localStorage);

  assert.doesNotThrow(() => context.addToCart("Smart Watch", 4999));
  assert.equal(document.getElementById("cart-count").innerText, 2);
  assert.notEqual(document.getElementById("cart-total").innerText, total);
  assert.equal(document.getElementById("toast").classList.contains("show"), true);

  assert.doesNotThrow(() => context.clearCart());
  assert.equal(document.getElementById("cart-count").innerText, 0);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹0");
});

test("home.html: empty cart state renders on load, add, reset, removal, and Browse Products click", () => {
  const app = loadHtmlApp("home.html");
  const { document, context } = app;
  const cartItems = document.getElementById("cart-items");
  const emptyState = () => cartItems._children.find((node) => node.className === "cart-empty");

  assert.equal(emptyState().tagName, "SECTION");
  assert.equal(emptyState()._children[0].textContent, "🛍️");
  assert.equal(emptyState()._children[0].getAttribute("aria-hidden"), "true");
  assert.equal(emptyState()._children[1].textContent, "Your cart is empty");
  assert.equal(emptyState()._children[2].textContent, "Looks like you haven't added anything yet.");
  context.addToCart("Smart Watch", 4999);
  assert.equal(emptyState(), undefined);
  assert.equal(cartItems._children.length, 1);

  context.clearCart();
  assert.equal(emptyState().tagName, "SECTION");

  context.addToCart("Smart Watch", 4999);
  context.decreaseQuantity("Smart Watch");
  const finalEmptyState = emptyState();
  assert.equal(finalEmptyState.tagName, "SECTION");
  const browseButton = finalEmptyState._children.find((node) => node.className === "cart-empty-btn");
  assert.equal(browseButton.tagName, "BUTTON");
  assert.equal(browseButton.type, "button");
  assert.equal(browseButton.textContent, "Browse Products");

  context.openCart();
  browseButton.dispatchEvent({ type: "click" });
  assert.equal(document.getElementById("cart-sidebar").classList.contains("active"), false);
});

test("index.html and checkout.html: login and checkout still move on when storage throws", () => {
  const index = loadHtmlApp("index.html");
  breakStorageWrites(index.localStorage);
  index.document.getElementById("nameInput").value = "Demo Shopper";
  index.document.getElementById("phoneInput").value = "9876543210";
  assert.doesNotThrow(() => index.context.enterWorld());
  assert.equal(index.window.location.href, "home.html");

  const checkout = loadHtmlApp("checkout.html", { cart: JSON.stringify([{ name: "Smart Watch", price: 4999, quantity: 1 }]) });
  breakStorageWrites(checkout.localStorage);
  checkout.document.getElementById("name").value = "Demo Shopper";
  assert.doesNotThrow(() => checkout.context.placeOrder());
  assert.equal(checkout.window.location.href, "success.html");
});

test("home.html and index.html: cart trigger, close icon and product cards use keyboard-reachable buttons", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  const index = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");

  assert.match(home, /<button type="button" class="cart-button" onclick="openCart\(\)" aria-label="Open cart">/);
  for (const page of [home, index]) {
    assert.match(page, /<button type="button"[^>]*id="close-popup"[^>]*aria-label="Close"/);
    assert.doesNotMatch(page, /<span[^>]*id="close-popup"/);
  }
  assert.doesNotMatch(home, /class="card product-card"\s*onclick=/);
  assert.doesNotMatch(home, /event\.stopPropagation\(\);addToCart/);

  const { productCards } = loadHtmlApp("home.html");
  assert.equal(productCards.length, 16);
  assert.equal(productCards[0]._children[1].innerText, "iPhone 16");
});

test("home.html: product cards declare image shimmer and Quick View badge cues (#111)", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");

  assert.match(home, /@keyframes\s+card-img-shimmer\s*\{/);
  assert.match(home, /\.card\s+img\s*\{[^}]*animation\s*:\s*card-img-shimmer\b/);
  assert.match(home, /\.card\s+img\s*\{[^}]*background-size\s*:\s*200%\s+100%/);

  assert.match(home, /\.card\s+\.quick-view-badge\s*\{[^}]*pointer-events\s*:\s*none/);
  assert.match(
    home,
    /\.card:hover\s+\.quick-view-badge\s*,\s*\.card:focus-within\s+\.quick-view-badge\s*\{[^}]*opacity\s*:\s*1/,
  );
  assert.match(
    home,
    /@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?\.card\s+\.quick-view-badge\s*\{[^}]*max-width\s*:\s*calc\(100%\s*-\s*24px\)/,
  );

  const badges = home.match(/<span class="quick-view-badge" aria-hidden="true">Quick View<\/span>/g) ?? [];
  assert.equal(badges.length, 16);
});

test("index.html, home.html and checkout.html: every button declares a type", () => {
  for (const file of ["index.html", "home.html", "checkout.html"]) {
    const html = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    const tags = html.match(/<button\b[^>]*>/g) ?? [];
    assert.ok(tags.length > 0, `${file} has no <button> tags`);
    const missing = tags.filter((tag) => !/\stype\s*=/.test(tag));
    assert.deepEqual(missing, [], `${file} has <button> tags without a type attribute`);
  }
});

test("index.html and checkout.html: customer inputs provide autocomplete and telephone hints (#107)", () => {
  const readInputs = (file) => {
    const html = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    return (html.match(/<input\b[^>]*>/g) ?? []).map((tag) =>
      Object.fromEntries(Array.from(tag.matchAll(/\s([\w-]+)="([^"]*)"/g), ([, key, value]) => [key, value]))
    );
  };
  const index = readInputs("index.html");
  const checkout = readInputs("checkout.html");
  const assertAttributes = (input, expected) => {
    assert.ok(input, "Expected input to exist");
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(input[key], value, `Expected ${key}=${value} on ${input.id ?? input.placeholder}`);
    }
  };
  const phoneAttributes = {
    type: "tel", inputmode: "numeric", maxlength: "10", autocomplete: "tel-national"
  };

  assertAttributes(index.find((input) => input.id === "nameInput"), { autocomplete: "name" });
  assertAttributes(index.find((input) => input.id === "phoneInput"), phoneAttributes);
  assertAttributes(checkout.find((input) => input.id === "name"), { autocomplete: "name" });
  assertAttributes(checkout.find((input) => input.placeholder === "Address"), { autocomplete: "street-address" });
  assertAttributes(checkout.find((input) => input.placeholder === "Phone Number"), phoneAttributes);
});

test("home.html: getShippingProgress covers empty, partial, exact, over-threshold and invalid totals", () => {
  const { context } = loadHtmlApp("home.html");

  const empty = context.getShippingProgress(0);
  assert.equal(empty.percent, 0);
  assert.equal(empty.remaining, 5000);
  assert.equal(empty.unlocked, false);
  assert.equal(empty.message, "Add ₹5,000 more for Free Delivery 🚚");

  const partial = context.getShippingProgress(2999);
  assert.equal(partial.percent, 60);
  assert.equal(partial.remaining, 2001);
  assert.equal(partial.message, "Add ₹2,001 more for Free Delivery 🚚");

  const exact = context.getShippingProgress(5000);
  assert.equal(exact.percent, 100);
  assert.equal(exact.unlocked, true);
  assert.equal(exact.message, "🎉 You unlocked Free Delivery!");

  assert.equal(context.getShippingProgress(5998).percent, 100);
  assert.equal(context.getShippingProgress(-50).percent, 0);
  assert.equal(context.getShippingProgress(NaN).percent, 0);
});

test("home.html: free shipping bar starts at 0%, tracks cart changes, unlocks at ₹5,000 and resets", () => {
  const app = loadHtmlApp("home.html");
  const { document, context } = app;
  const status = document.getElementById("shipping-status");
  const bar = document.getElementById("shipping-progress-bar");

  assert.equal(status.innerText, "Add ₹5,000 more for Free Delivery 🚚");
  assert.equal(bar.style.width, "0%");

  context.addToCart("Headphones", 2999);
  assert.equal(status.innerText, "Add ₹2,001 more for Free Delivery 🚚");
  assert.equal(bar.style.width, "60%");
  assert.equal(bar.classList.contains("unlocked"), false);

  context.addToCart("Headphones", 2999);
  assert.equal(status.innerText, "🎉 You unlocked Free Delivery!");
  assert.equal(bar.style.width, "100%");
  assert.equal(bar.classList.contains("unlocked"), true);

  context.decreaseQuantity("Headphones");
  assert.equal(bar.style.width, "60%");
  assert.equal(bar.classList.contains("unlocked"), false);

  context.addToCart("Headphones", 2999);
  context.clearCart();
  assert.equal(status.innerText, "Add ₹5,000 more for Free Delivery 🚚");
  assert.equal(bar.style.width, "0%");
  assert.equal(bar.classList.contains("unlocked"), false);
});

test("home.html: free shipping bar reflects a cart restored from localStorage", () => {
  const saved = JSON.stringify([{ name: "Smart Watch", price: 4999, quantity: 1 }]);
  const { document } = loadHtmlApp("home.html", { cart: saved });

  assert.equal(document.getElementById("shipping-status").innerText, "Add ₹1 more for Free Delivery 🚚");
  assert.equal(document.getElementById("shipping-progress-bar").style.width, "99%");
});

test("home.html: the free shipping bar is a progressbar that announces its percent", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(
    home,
    /<div id="shipping-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-labelledby="shipping-status"><\/div>/
  );

  const { document, context } = loadHtmlApp("home.html");
  const bar = document.getElementById("shipping-progress-bar");
  assert.equal(bar.getAttribute("aria-valuenow"), "0");
  context.addToCart("Headphones", 2999);
  assert.equal(bar.getAttribute("aria-valuenow"), "60");
  context.addToCart("Headphones", 2999);
  assert.equal(bar.getAttribute("aria-valuenow"), "100");
  context.clearCart();
  assert.equal(bar.getAttribute("aria-valuenow"), "0");

  const restored = loadHtmlApp("home.html", { cart: JSON.stringify([{ name: "Smart Watch", price: 4999, quantity: 1 }]) });
  assert.equal(restored.document.getElementById("shipping-progress-bar").getAttribute("aria-valuenow"), "99");
});

test("home.html: updateShippingProgress skips a missing status or bar", () => {
  for (const missing of ["shipping-status", "shipping-progress-bar"]) {
    const { document, context } = loadHtmlApp("home.html");
    const getElementById = document.getElementById.bind(document);
    document.getElementById = (id) => (id === missing ? null : getElementById(id));
    assert.doesNotThrow(() => context.updateShippingProgress(2999), missing);
  }
});

test("home.html: popup image has a default empty alt in markup", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(home, /<img id="popup-image" alt="">/);
});

test("home.html: showProduct sets #popup-image alt to the selected product and updates on every open", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const popupImage = document.getElementById("popup-image");

  context.showProduct(productCards[0]);
  assert.equal(popupImage.alt, "iPhone 16");

  context.showProduct(productCards[1]);
  assert.equal(popupImage.alt, "Smart Watch");

  context.showProduct(productCards[2]);
  assert.equal(popupImage.alt, "Headphones");
});

test("home.html: showProduct prefers the card image's own alt and closePopup clears the popup alt", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const popupImage = document.getElementById("popup-image");

  productCards[0]._children[0].alt = "Black iPhone 16 front view";
  context.showProduct(productCards[0]);
  assert.equal(popupImage.alt, "Black iPhone 16 front view");

  context.closePopup();
  assert.equal(popupImage.alt, "");
});
test("home.html: applyImageFallback replaces a failed image with the SVG placeholder only once", () => {
  const { context, productCards } = loadHtmlApp("home.html");
  const image = productCards[0].querySelector("img");

  image.onerror = () => context.applyImageFallback(image);

  image.onerror();

  assert.match(image.src, /^data:image\/svg\+xml;charset=UTF-8,/);
  assert.equal(image.onerror, null);
  assert.equal(image._fallbackApplied, true);

  const fallbackSrc = image.src;

  // Calling the helper again must not replace the fallback or cause a loop.
  context.applyImageFallback(image);

  assert.equal(image.src, fallbackSrc);
  assert.match(decodeURIComponent(image.src.split(",")[1]), /#1e293b/);
  assert.match(decodeURIComponent(image.src.split(",")[1]), /#00c2ff/);
});
function runFrame(frames, timestamp) {
  frames.splice(0).forEach((fn) => fn(timestamp));
}

test("home.html: stats counters declare data-label and JS has no hardcoded counter targets", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");

  assert.match(home, /class="counter" data-target="10000" data-label="10K\+"/);
  assert.match(home, /class="counter" data-target="500" data-label="500\+"/);
  assert.match(home, /class="counter" data-target="24" data-label="24\/7"/);
  assert.doesNotMatch(home, /target\s*===\s*\d+/);
});

test("home.html: animateCounters animates smoothly and finishes on each data-label", () => {
  const { context, document, frames } = loadHtmlApp("home.html");
  const counters = document.querySelectorAll(".counter");

  context.animateCounters();
  assert.equal(frames.length, 3);

  runFrame(frames, 0);
  assert.deepEqual(counters.map((c) => c.innerText), [0, 0, 0]);

  runFrame(frames, 1000);
  const targets = [10000, 500, 24];
  counters.forEach((c, i) => {
    assert.equal(typeof c.innerText, "number");
    assert.ok(c.innerText > 0 && c.innerText < targets[i]);
  });
  assert.equal(frames.length, 3);

  runFrame(frames, 2000);
  assert.deepEqual(counters.map((c) => c.innerText), ["10K+", "500+", "24/7"]);
  assert.equal(frames.length, 0);
});

test("home.html: animateCounters uses a custom data-label and falls back to the target number", () => {
  const { context, document, frames } = loadHtmlApp("home.html");
  const counters = document.querySelectorAll(".counter");

  counters[0].getAttribute = (attr) => ({ "data-target": "99", "data-label": "99%" })[attr] ?? null;
  counters[1].getAttribute = (attr) => ({ "data-target": "99" })[attr] ?? null;

  context.animateCounters();
  runFrame(frames, 0);
  runFrame(frames, 2000);

  assert.equal(counters[0].innerText, "99%");
  assert.equal(counters[1].innerText, "99");
  assert.equal(counters[2].innerText, "24/7");
});

function runScriptJs({ userName = null, elements = {} } = {}) {
  const context = vm.createContext({
    localStorage: { getItem: (key) => (key === "userName" ? userName : null) },
    document: {
      getElementById: (id) => elements[id] ?? null,
      querySelectorAll: () => [],
    },
    window: { innerHeight: 900, addEventListener() {}, dispatchEvent() {} },
    Event: class Event {},
  });
  const source = fs.readFileSync(path.join(process.cwd(), "script.js"), "utf8");
  vm.runInContext(source, context, { filename: "script.js" });
  return context;
}

function fakeElement() {
  const classes = new Set();
  return {
    innerText: "",
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
  };
}

test("script.js: greeting trims leading and trailing whitespace from userName", () => {
  const { document } = loadHtmlApp("home.html", { userName: "  Ayaan  " });
  assert.equal(document.getElementById("welcome-user").innerText, "Welcome, Ayaan 👋");
});

test("script.js: whitespace-only or missing userName leaves #welcome-user empty", () => {
  for (const initial of [{ userName: "   " }, { userName: "" }, {}]) {
    const { document } = loadHtmlApp("home.html", initial);
    assert.equal(document.getElementById("welcome-user").innerText, "");
  }
});

test("script.js: does not throw when #welcome-user is missing from the page", () => {
  assert.doesNotThrow(() => runScriptJs({ userName: "Ayaan", elements: {} }));
});

test("script.js: openCart and closeCart return safely when #cart-sidebar is missing", () => {
  const context = runScriptJs({ elements: {} });
  assert.doesNotThrow(() => context.openCart());
  assert.doesNotThrow(() => context.closeCart());
});

test("script.js: openCart and closeCart still toggle #cart-sidebar when it exists", () => {
  const sidebar = fakeElement();
  const context = runScriptJs({ elements: { "cart-sidebar": sidebar } });

  context.openCart();
  assert.equal(sidebar.classList.contains("active"), true);
  context.closeCart();
  assert.equal(sidebar.classList.contains("active"), false);
});

test("home.html: checkApiHealth marks #api-status connected when /api/health returns ok", async () => {
  const app = loadHtmlApp("home.html");
  const badge = app.document.getElementById("api-status");
  badge.textContent = "Static Prototype Mode";

  app.window.location.protocol = "http:";
  app.context.fetch = async (url) => {
    assert.equal(url, "/api/health");
    return {
      ok: true,
      async json() {
        return { status: "ok" };
      },
    };
  };

  await app.context.checkApiHealth();

  assert.equal(badge.textContent, "🟢 API Connected");
  assert.equal(badge.classList.contains("connected"), true);
});

test("home.html: checkApiHealth keeps Static Prototype Mode on network error, non-ok response, or file protocol", async () => {
  const failing = loadHtmlApp("home.html");
  const failingBadge = failing.document.getElementById("api-status");
  failingBadge.textContent = "Static Prototype Mode";
  failing.window.location.protocol = "https:";
  failing.context.fetch = async () => {
    throw new Error("Network error");
  };

  await failing.context.checkApiHealth();
  assert.equal(failingBadge.textContent, "Static Prototype Mode");
  assert.equal(failingBadge.classList.contains("connected"), false);

  const notOk = loadHtmlApp("home.html");
  const notOkBadge = notOk.document.getElementById("api-status");
  notOkBadge.textContent = "Static Prototype Mode";
  notOk.window.location.protocol = "http:";
  notOk.context.fetch = async () => ({
    ok: false,
    async json() {
      return { status: "ok" };
    },
  });

  await notOk.context.checkApiHealth();
  assert.equal(notOkBadge.textContent, "Static Prototype Mode");
  assert.equal(notOkBadge.classList.contains("connected"), false);

  const fileProto = loadHtmlApp("home.html");
  const fileBadge = fileProto.document.getElementById("api-status");
  fileBadge.textContent = "Static Prototype Mode";
  fileProto.window.location.protocol = "file:";
  let called = false;
  fileProto.context.fetch = async () => {
    called = true;
    return { ok: true, async json() { return { status: "ok" }; } };
  };

  await fileProto.context.checkApiHealth();
  assert.equal(called, false);
  assert.equal(fileBadge.textContent, "Static Prototype Mode");
  assert.equal(fileBadge.classList.contains("connected"), false);
});

// Model focus transitions without changing the shared DOM harness.
function focusable(document, element) {
  element.focus = () => { document.activeElement = element; };
  return element;
}

test("home.html: product modal moves focus on open and restores the original trigger (#109)", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const first = focusable(document, document.createElement("button"));
  const second = focusable(document, document.createElement("button"));
  const close = focusable(document, document.getElementById("close-popup"));

  first.focus();
  context.showProduct(productCards[0]);
  assert.equal(document.activeElement, close);
  // Reopening an already visible modal must not overwrite its trigger.
  context.showProduct(productCards[0]);
  context.closePopup();
  assert.equal(document.activeElement, first);

  second.focus();
  context.showProduct(productCards[1]);
  assert.equal(document.activeElement, close);
  document.getElementById("popup-cart-btn").onclick();
  assert.equal(document.activeElement, second);
  first.focus();
  context.closePopup();
  assert.equal(document.activeElement, first);
});

test("home.html: cart sidebar moves focus on open and restores its trigger (#109)", () => {
  const { document, context } = loadHtmlApp("home.html");
  const trigger = focusable(document, document.createElement("button"));
  const close = focusable(document, document.getElementById("close-cart"));
  assert.match(fs.readFileSync("home.html", "utf8"), /<button type="button" id="close-cart" onclick="closeCart\(\)">/);

  trigger.focus();
  context.openCart();
  assert.equal(document.activeElement, close);
  context.openCart();
  context.closeCart();
  assert.equal(document.activeElement, trigger);
});

test("home.html: focus management tolerates absent and non-focusable elements (#109)", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const getElementById = document.getElementById.bind(document);
  document.getElementById = (id) => ["close-popup", "close-cart"].includes(id) ? null : getElementById(id);
  document.activeElement = null;
  assert.doesNotThrow(() => { context.showProduct(productCards[0]); context.closePopup(); });
  document.activeElement = {};
  assert.doesNotThrow(() => { context.openCart(); context.closeCart(); });

  // Existing elements without a focus method are valid harness inputs too.
  document.getElementById = getElementById;
  assert.doesNotThrow(() => { context.showProduct(productCards[0]); context.closePopup(); });
  assert.doesNotThrow(() => { context.openCart(); context.closeCart(); });
});

test("home.html: searchProducts highlights the matched part and clears cleanly (#133)", () => {
  const app = loadHtmlApp("home.html");
  const { document, context, productCards } = app;

  document.getElementById("searchInput").value = "watch";
  context.searchProducts();

  const smartWatch = productCards.find((c) => c.querySelector("h3").innerText === "Smart Watch");
  const h3 = smartWatch.querySelector("h3");
  const mark = h3._children.find((n) => n.tagName === "MARK");
  assert.ok(mark, "a <mark> element wraps the matched part");
  assert.ok(mark.classList.contains("search-highlight"));
  assert.equal(mark.textContent, "Watch");
  // The full concatenated title is preserved for any consumer (e.g., showProduct).
  assert.equal(h3.textContent, "Smart Watch");

  context.showProduct(smartWatch);
  assert.equal(document.getElementById("popup-title").innerText, "Smart Watch");

  document.getElementById("searchInput").value = "";
  context.searchProducts();
  assert.ok(h3._children.every((n) => n.tagName !== "MARK"), "no marks left after clearing");
  assert.equal(h3.textContent, "Smart Watch");
});

test("index.html: decortive particles. mouse glow, and bot head are aria-hidden", () => {
  const  html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /<div class="particles" aria-hidden="true">/);
  assert.match(html, /<div class="mouse-glow" aria-hidden="true">/);
  assert.match(html, /<div class="bot-head" id="botHead" aria-hidden="true">/);
});

test("home.html: loadCart skips malformed entries so count and total never render NaN (#132)", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([
      { name: "Broken" },
      { name: "BadPrice", price: "abc", quantity: 2 },
      { name: "Smart Watch", price: 4999, quantity: 1 },
    ]),
  });
  const { document } = app;

  assert.equal(document.getElementById("cart-count").innerText, 1);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹4,999");

  const onlyBad = loadHtmlApp("home.html", {
    cart: JSON.stringify([
      { name: "Broken" },
      { name: "BadPrice", price: "abc", quantity: 2 },
      { name: "NegativeQty", price: 10, quantity: -3 },
    ]),
  });
  assert.equal(onlyBad.document.getElementById("cart-count").innerText, 0);
  assert.equal(onlyBad.document.getElementById("cart-total").innerText, "Total: ₹0");
});

test("success.html: formatEstimatedDelivery handles same-month dates and year rollover", () => {
  const app = loadHtmlApp("success.html");
  const { formatEstimatedDelivery } = app.context;

  // 19 June + 5 days -> 24 June (same month and year)
  assert.equal(formatEstimatedDelivery(new Date(2026, 5, 19), 5), "24 June 2026");
  // 29 Dec + 5 days -> 3 January of the next year
  assert.equal(formatEstimatedDelivery(new Date(2026, 11, 29), 5), "3 January 2027");
  // Leap-year boundary: 27 Feb 2028 + 5 days -> 3 March 2028
  assert.equal(formatEstimatedDelivery(new Date(2028, 1, 27), 5), "3 March 2028");
  // Month-end rollover: 31 Jan + 5 days -> 5 February
  assert.equal(formatEstimatedDelivery(new Date(2026, 0, 31), 5), "5 February 2026");
});

test("success.html: delivery banner shows a dynamic date instead of a hardcoded one", () => {
  const app = loadHtmlApp("success.html");
  const el = app.document.getElementById("estimated-delivery");

  assert.equal(el.textContent, "📦 Estimated Delivery: " + app.context.formatEstimatedDelivery());
  assert.match(el.textContent, /^📦 Estimated Delivery: \d{1,2} \w+ \d{4}$/);
});

test("success.html: renders a friendly fallback without 'null' when customerName is missing", () => {
  const app = loadHtmlApp("success.html");
  const message = app.document.getElementById("customer-message").innerText;

  assert.ok(!message.includes("null"));
  assert.equal(message, "Thank you for shopping with us! ❤️");
});

test("success.html: skips malformed lastOrder entries and renders only valid items", () => {
  const app = loadHtmlApp("success.html", {
    lastOrder: JSON.stringify([
      null,
      { name: "Smart Watch", quantity: 2 },
      { name: "   ", quantity: 1 },
      { price: 4999, quantity: 1 },
      { name: "Headphones", quantity: "abc" },
      { name: "Gift Card", quantity: true },
    ]),
  });
  const html = app.document.getElementById("order-items").innerHTML;

  assert.match(html, /Smart Watch\s*\(2\)/);
  assert.ok(!html.includes("Headphones"));
  assert.ok(!html.includes("Gift Card"));
  assert.ok(!html.includes("undefined"));
});

test("success.html: renders an empty-state message when lastOrder has no valid items", () => {
  const app = loadHtmlApp("success.html", {
    lastOrder: JSON.stringify([null, { name: "Broken" }]),
  });

  assert.equal(
    app.document.getElementById("order-items").textContent,
    "No recent order items found."
  );
});

test("home.html: all-malformed cart renders the styled empty state (#143)", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([
      { name: "Broken" },
      { name: "BadPrice", price: "abc", quantity: 2 },
    ]),
  });
  const { document } = app;

  assert.equal(document.getElementById("cart-count").innerText, 0);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹0");
  assert.ok(
    document.getElementById("cart-items")._children.some((node) => node.className === "cart-empty"),
    "expected the styled empty cart state inside #cart-items"
  );
});

test("home.html: loadCart rejects null, empty-string and boolean prices/quantities", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([
      { name: "NullPrice", price: null, quantity: 1 },
      { name: "EmptyPrice", price: "", quantity: 1 },
      { name: "BoolPrice", price: false, quantity: 1 },
      { name: "BoolQty", price: 100, quantity: true },
      { name: "Good", price: 100, quantity: 2 },
    ]),
  });
  const { document } = app;

  assert.equal(document.getElementById("cart-count").innerText, 2);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹200");

  const items = document.getElementById("cart-items").innerHTML;
  assert.ok(!items.includes("NullPrice"));
  assert.ok(!items.includes("EmptyPrice"));
  assert.ok(!items.includes("BoolPrice"));
  assert.ok(!items.includes("BoolQty"));
  assert.match(items, /Good/);
});

test("home.html: loadCart formats per-item prices with en-IN locale commas (#220)", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([
      { name: "Smart Watch", price: 12999, quantity: 1 },
      { name: "Laptop Pro", price: 125000, quantity: 2 },
    ]),
  });
  const { document } = app;
  const itemsHtml = document.getElementById("cart-items").innerHTML;

  assert.match(itemsHtml, /₹12,999/);
  assert.match(itemsHtml, /₹1,25,000/);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹2,62,999");
});

test("script.js initializes when localStorage.getItem throws SecurityError (#144)", () => {
  const throwingStorage = {
    getItem() {
      throw new Error("Simulated SecurityError");
    },
    setItem() {},
    removeItem() {},
  };
  const app = loadHtmlApp("home.html", {}, throwingStorage);
  const { document, context } = app;

  assert.equal(typeof context.openCart, "function");
  assert.equal(typeof context.closeCart, "function");
  assert.equal(document.getElementById("welcome-user").innerText, "");
  assert.equal(document.getElementById("cart-count").innerText, 0);
});

test("checkout.html placeOrder completes when localStorage.getItem throws (#144)", () => {
  const throwingStorage = {
    getItem() {
      throw new Error("Simulated SecurityError");
    },
    setItem() {},
    removeItem() {},
  };
  const app = loadHtmlApp("checkout.html", {}, throwingStorage);

  app.document.getElementById("name").value = "Demo Shopper";
  assert.doesNotThrow(() => app.context.placeOrder());
  assert.equal(app.window.location.href, "success.html");
});

test("home.html: skip link is the first focusable element and targets a focusable main (#70)", () => {
  const html = fs.readFileSync("home.html", "utf8");
  assert.match(html, /<body>\s*<a href="#main-content" class="skip-link">Skip to main content<\/a>/);
  assert.match(html, /<main id="main-content" tabindex="-1">/);
  assert.equal((html.match(/<main\b/g) || []).length, 1);
});

test("home.html: main landmark wraps storefront content, not navigation or footer (#70)", () => {
  const html = fs.readFileSync("home.html", "utf8");
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/);
  assert.ok(main);
  for (const marker of ['class="hero"', 'class="stats reveal"', 'class="section-title reveal"', 'class="products reveal"', 'id="no-results"']) {
    assert.ok(main[1].includes(marker), `${marker} belongs inside main`);
  }
  assert.doesNotMatch(main[1], /<(?:nav|footer)\b|id="(?:cart-sidebar|product-popup|toast)"/);
});

test("home.html: toast is an initially empty polite atomic live region (#70)", () => {
  const html = fs.readFileSync("home.html", "utf8");
  assert.match(html, /<div id="toast" role="status" aria-live="polite" aria-atomic="true">\s*<\/div>/);
  const { document, context } = loadHtmlApp("home.html");
  context.showToast("Cart updated");
  assert.equal(document.getElementById("toast").innerText, "Cart updated");
});

test("style.css: skip link is off-screen until focused and has a visible outline (#70)", () => {
  const css = fs.readFileSync("style.css", "utf8");
  assert.match(css, /\.skip-link\s*\{[^}]*position:\s*fixed;[^}]*transform:\s*translateY\(calc\(-100% - 24px\)\);/);
  assert.match(css, /\.skip-link:focus\s*\{[^}]*transform:\s*none;[^}]*outline:\s*2px solid/);
});

test("home.html: a storage event from another tab reloads cart badge, total and sidebar", () => {
  const app = loadHtmlApp("home.html");
  const { document, window, localStorage } = app;

  // Another open tab wrote the shared cart.
  localStorage.setItem(
    "cart",
    JSON.stringify([{ name: "Coffee Mug", price: 299, quantity: 2 }])
  );
  window.dispatchEvent({ type: "storage", key: "cart" });

  assert.equal(document.getElementById("cart-count").innerText, 2);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹598");
  assert.match(
    document.getElementById("cart-items").innerHTML,
    /Coffee Mug/
  );

  // localStorage.clear() in another tab (key === null) empties the cart.
  localStorage.clear();
  window.dispatchEvent({ type: "storage", key: null });

  assert.equal(document.getElementById("cart-count").innerText, 0);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹0");
  assert.ok(
    document.getElementById("cart-items")._children.some(
      (node) => node.className === "cart-empty"
    )
  );
});

test("home.html: an unrelated storage event leaves the cart untouched", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([{ name: "Coffee Mug", price: 299, quantity: 2 }]),
  });
  const { document, window } = app;

  window.dispatchEvent({ type: "storage", key: "userName" });

  assert.equal(document.getElementById("cart-count").innerText, 2);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹598");
});

test("storefront HTML pages contain a single <main> landmark (#182)", () => {
  for (const file of ["index.html", "home.html", "checkout.html", "success.html", "404.html"]) {
    const html = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    const matches = html.match(/<main(?:\s|>)/gi) ?? [];
    assert.equal(
      matches.length,
      1,
      `Expected ${file} to have exactly one <main> element, found ${matches.length}`
    );
  }
});

test("issue #57: updateCardBadges renders an In Cart badge", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(home, /function updateCardBadges\(\) \{/);
  assert.match(home, /Number\.isInteger\(item\.quantity\) && item\.quantity > 0/);
  assert.match(home, /querySelectorAll\("\.product-card"\)/);
  assert.match(home, /badge\.className = "in-cart-badge"/);
  assert.match(home, /"In Cart: " \+ item\.quantity/);
});

test("issue #57: loadCart refreshes card badges", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(home, /updateShippingProgress\(totalPrice\);\s*updateCardBadges\(\);/);
});

test("issue #57: clearCart refreshes card badges and badges can be removed", () => {
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(home, /updateShippingProgress\(0\);\s*updateCardBadges\(\);/);
  assert.match(home, /badge\.remove\(\)/);
});

test("issue #57: in-cart badge is styled in style.css", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "style.css"), "utf8");
  assert.match(css, /\.in-cart-badge\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.in-cart-badge\s*\{[^}]*top:\s*12px/);
  assert.match(css, /\.in-cart-badge\s*\{[^}]*right:\s*12px/);
});

test("issue #57: in-cart badge appears, updates and disappears with the cart", () => {
  const app = loadHtmlApp("home.html");
  const { context, document } = app;
  const card = document
    .querySelectorAll(".product-card")
    .find((entry) => entry.querySelector("h3").innerText.trim() === "iPhone 16");
  assert.ok(card, "expected a iPhone 16 product card");
  const badge = () => card.querySelector(".in-cart-badge");
  const badgeCount = () =>
    card._children.filter((child) => child.className === "in-cart-badge").length;
  assert.equal(badge(), null);
  context.addToCart("iPhone 16", 79999);
  assert.equal(badge().textContent, "In Cart: 1");
  assert.equal(badgeCount(), 1);
  context.increaseQuantity("iPhone 16");
  assert.equal(badge().textContent, "In Cart: 2");
  assert.equal(badgeCount(), 1);
  context.decreaseQuantity("iPhone 16");
  assert.equal(badge().textContent, "In Cart: 1");
  context.decreaseQuantity("iPhone 16");
  assert.equal(badge(), null);
  context.addToCart("iPhone 16", 79999);
  assert.equal(badge().textContent, "In Cart: 1");
  context.clearCart();
  assert.equal(badge(), null);
});

test("issue #57: in-cart badge is hidden for non-positive or non-integer quantities", () => {
  for (const quantity of [0, -1, 1.5, "2", null]) {
    const app = loadHtmlApp("home.html", {
      cart: JSON.stringify([{ name: "iPhone 16", price: 79999, quantity }]),
    });
    const card = app.document
      .querySelectorAll(".product-card")
      .find((entry) => entry.querySelector("h3").innerText.trim() === "iPhone 16");
    assert.equal(
      card.querySelector(".in-cart-badge"),
      null,
      `quantity ${String(quantity)} should not render a badge`,
    );
  }
});
test("issue #13: index.html and home.html inputs have sr-only labels", () => {
  const index = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  const home = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(index, /<label class="sr-only" for="nameInput">/);
  assert.match(index, /<label class="sr-only" for="phoneInput">/);
  assert.match(home, /<label class="sr-only" for="searchInput">/);
});

test("issue #13: checkout.html inputs have ids and sr-only labels", () => {
  const checkout = fs.readFileSync(path.join(process.cwd(), "checkout.html"), "utf8");
  assert.match(checkout, /<label class="sr-only" for="name">/);
  assert.match(checkout, /id="address"/);
  assert.match(checkout, /<label class="sr-only" for="address">/);
  assert.match(checkout, /id="phone"/);
  assert.match(checkout, /<label class="sr-only" for="phone">/);
});

test("issue #13: .sr-only is defined and images keep alt text", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "style.css"), "utf8");
  const index = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  const checkout = fs.readFileSync(path.join(process.cwd(), "checkout.html"), "utf8");
  assert.match(css, /\.sr-only\s*\{/);
  assert.match(index, /\.sr-only\s*\{/);
  assert.match(checkout, /\.sr-only\s*\{/);
  for (const file of ["index.html", "home.html", "checkout.html"]) {
    const html = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    const images = html.match(/<img\b[^>]*>/gi) ?? [];
    for (const image of images) {
      assert.match(image, /\balt=/, `${file}: image without alt: ${image}`);
    }
  }
});

test("home.html: #cart-sidebar and #product-popup declare dialog ARIA semantics and toggle aria-hidden (#179)", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  assert.match(
    html,
    /<div id="cart-sidebar" role="dialog" aria-modal="true" aria-labelledby="cart-title" aria-hidden="true">/
  );
  assert.match(html, /<h2 id="cart-title">/);
  assert.match(
    html,
    /<div id="product-popup" role="dialog" aria-modal="true" aria-labelledby="popup-title" aria-hidden="true">/
  );
  assert.match(html, /<span id="cart-count" aria-live="polite">/);

  const app = loadHtmlApp("home.html");
  const { document, context, productCards } = app;
  const sidebar = document.getElementById("cart-sidebar");
  const popup = document.getElementById("product-popup");

  context.openCart();
  assert.equal(sidebar.getAttribute("aria-hidden"), "false");
  context.closeCart();
  assert.equal(sidebar.getAttribute("aria-hidden"), "true");

  context.showProduct(productCards[0]);
  assert.equal(popup.getAttribute("aria-hidden"), "false");
  context.closePopup();
  assert.equal(popup.getAttribute("aria-hidden"), "true");
});

test("home.html: searchProducts caches trimmed data-title and avoids whitespace glitches on hidden cards (#177)", () => {
  const { document, context, productCards } = loadHtmlApp("home.html");
  const iphoneTitle = productCards[0].querySelector("h3");
  iphoneTitle.innerText = "\n  iPhone 16  \n";

  // First search caches the trimmed original title in data-title and hides non-matching cards.
  document.getElementById("searchInput").value = "watch";
  context.searchProducts();
  assert.equal(productCards[0].style.display, "none");
  assert.equal(iphoneTitle.getAttribute("data-title"), "iPhone 16");
  assert.equal(iphoneTitle.textContent, "iPhone 16");

  // Simulate hidden-element innerText newline fallback while card is hidden; subsequent search uses cached data-title.
  iphoneTitle.innerText = "\n  iPhone 16  \n";
  document.getElementById("searchInput").value = "";
  context.searchProducts();
  assert.equal(productCards[0].style.display, "block");
  assert.equal(iphoneTitle.textContent, "iPhone 16");

  document.getElementById("searchInput").value = "iphone";
  context.searchProducts();
  assert.equal(productCards[0].style.display, "block");
  assert.equal(iphoneTitle.textContent, "iPhone 16");
  assert.match(iphoneTitle.innerHTML, /<mark>iPhone<\/mark>/);
});

test("404.html: displays requested missing pathname via textContent and wires Go Back button (#224)", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "404.html"), "utf8");
  assert.doesNotMatch(html, /innerHTML\s*=/);
  assert.match(html, /id="missing-path"/);
  assert.match(html, /id="go-back-btn"/);

  const scriptMatch = /<script>([\s\S]*?)<\/script>/i.exec(html);
  assert.ok(scriptMatch);

  const makeHarness = (pathname, historyLength) => {
    const missingEl = { id: "missing-path", hidden: true, _text: "", get textContent() { return this._text; }, set textContent(v) { this._text = String(v); } };
    const backBtn = { id: "go-back-btn", listeners: {}, addEventListener(t, fn) { this.listeners[t] = fn; } };
    const docListeners = {};
    let backed = false;
    const win = {
      location: { pathname, href: `http://localhost:5501${pathname}` },
      history: { length: historyLength, back() { backed = true; } },
    };
    const ctx = vm.createContext({
      window: win,
      document: {
        getElementById(id) {
          if (id === "missing-path") return missingEl;
          if (id === "go-back-btn") return backBtn;
          return null;
        },
        addEventListener(t, fn) {
          docListeners[t] = fn;
        },
      },
    });
    vm.runInContext(scriptMatch[1], ctx);
    docListeners.DOMContentLoaded();
    return { missingEl, backBtn, win, wasBacked: () => backed };
  };

  const xssAttempt = "/missing/<img src=x onerror=alert(1)>";
  const withHistory = makeHarness(xssAttempt, 2);
  assert.equal(withHistory.missingEl.hidden, false);
  assert.equal(withHistory.missingEl.textContent, "Requested path: " + xssAttempt);
  withHistory.backBtn.listeners.click();
  assert.equal(withHistory.wasBacked(), true);

  const withoutHistory = makeHarness("/no-history", 1);
  withoutHistory.backBtn.listeners.click();
  assert.equal(withoutHistory.wasBacked(), false);
  assert.equal(withoutHistory.win.location.href, "/home.html");
});

test("home.html: empty search shows suggested search chips and applySuggestedSearch filters catalog (#223)", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "home.html"), "utf8");
  const css = fs.readFileSync(path.join(process.cwd(), "style.css"), "utf8");
  assert.match(html, /id="suggested-searches"/);
  assert.match(html, /applySuggestedSearch\('Watch'\)/);
  assert.match(css, /\.suggested-chip\s*\{/);

  const { document, context, productCards } = loadHtmlApp("home.html");
  const suggested = document.getElementById("suggested-searches");
  const input = document.getElementById("searchInput");

  input.value = "nonexistent-product";
  context.searchProducts();
  assert.equal(suggested.hidden, false);
  assert.equal(productCards.filter((card) => card.style.display !== "none").length, 0);

  context.applySuggestedSearch("Watch");
  assert.equal(input.value, "Watch");
  assert.equal(suggested.hidden, true);
  assert.deepEqual(
    productCards
      .filter((card) => card.style.display !== "none")
      .map((card) => card.querySelector("h3").innerText),
    ["Smart Watch", "Apple Watch", "Luxury Watch"]
  );
});

test("home.html: keyboard Tab and Shift+Tab trap focus inside #product-popup and #cart-sidebar and restore trigger focus (#221)", () => {
  const origLoad = loadHtmlApp("home.html");
  const { document, context, productCards } = origLoad;

  const capturedListeners = new Map();
  const sidebarEl = document.getElementById("cart-sidebar");
  const popupEl = document.getElementById("product-popup");
  const sandboxDoc = {
    body: document.body,
    activeElement: null,
    getElementById(id) {
      if (id === "close-cart") return cartLast;
      if (id === "close-popup") return popupClose;
      return document.getElementById(id);
    },
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!capturedListeners.has(type)) capturedListeners.set(type, []);
      capturedListeners.get(type).push(fn);
    },
  };

  const makeFocusable = (targetDoc, id, disabled = false) => {
    const el = {
      id,
      disabled,
      hidden: false,
      style: {},
      focus() {
        targetDoc.activeElement = el;
      },
      getAttribute() {
        return null;
      },
    };
    return el;
  };

  const triggerBtn = makeFocusable(sandboxDoc, "trigger-btn");
  const cartFirst = makeFocusable(sandboxDoc, "cart-checkout");
  const cartLast = makeFocusable(sandboxDoc, "close-cart");
  const popupTrigger = makeFocusable(document, "popup-trigger");
  const popupClose = makeFocusable(sandboxDoc, "close-popup");
  const popupMinusDisabled = makeFocusable(sandboxDoc, "popup-qty-minus", true);
  const popupAddBtn = makeFocusable(sandboxDoc, "popup-cart-btn");

  sandboxDoc.activeElement = triggerBtn;
  sidebarEl.querySelectorAll = () => [cartFirst, cartLast];
  popupEl.querySelectorAll = () => [popupClose, popupMinusDisabled, popupAddBtn];

  const winListeners = new Map();
  const vmCtx = vm.createContext({
    document: sandboxDoc,
    window: {
      innerHeight: 900,
      addEventListener(t, fn) {
        if (!winListeners.has(t)) winListeners.set(t, []);
        winListeners.get(t).push(fn);
      },
      dispatchEvent() {},
    },
    localStorage: origLoad.localStorage,
    Event: class Event { constructor(t) { this.type = t; } },
  });
  vm.runInContext(fs.readFileSync(path.join(process.cwd(), "script.js"), "utf8"), vmCtx);

  const keydown = (key, shiftKey = false) => {
    let prevented = false;
    const evt = { key, shiftKey, preventDefault() { prevented = true; } };
    for (const fn of capturedListeners.get("keydown") || []) {
      fn(evt);
    }
    return prevented;
  };

  // Cart sidebar Tab / Shift+Tab wrap + restore focus
  vmCtx.openCart();
  assert.equal(sandboxDoc.activeElement, cartLast);
  assert.equal(keydown("Tab", false), true);
  assert.equal(sandboxDoc.activeElement, cartFirst);
  assert.equal(keydown("Tab", true), true);
  assert.equal(sandboxDoc.activeElement, cartLast);
  vmCtx.closeCart();
  assert.equal(sandboxDoc.activeElement, triggerBtn);

  // Popup focus trap (skips disabled minus button) + restore focus
  document.activeElement = popupTrigger;
  context.showProduct(productCards[0]);
  assert.equal(popupEl.style.display, "flex");
  sandboxDoc.activeElement = popupAddBtn;
  assert.equal(keydown("Tab", false), true);
  assert.equal(sandboxDoc.activeElement, popupClose);
  assert.equal(keydown("Tab", true), true);
  assert.equal(sandboxDoc.activeElement, popupAddBtn);
  context.closePopup();
  assert.equal(document.activeElement, popupTrigger);
});

test("verifying all 4 html pages declare lang='en'", () => {
  const pages = ["home.html", "success.html", "index.html", "checkout.html"];

  for (const file of pages) {
    const html = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(html, /<html lang="en">/, `${file} does not declare lang='en'`);
  }
});

test("home.html: every card has an accessible rating and quick view follows the selected card", () => {
  const { context, document, productCards } = loadHtmlApp("home.html");
  assert.equal(productCards.length, 16);
  const popupRating = document.getElementById("popup-rating");
  for (const card of productCards) {
    const rating = card.querySelector(".product-rating");
    assert.ok(rating);
    assert.match(rating.getAttribute("aria-label"), /^Rated [1-5](\.\d)? out of 5 from \d+ reviews$/);
    assert.match(rating.textContent, /\u2605 [1-5]\.\d \(\d+\)/);
    context.showProduct(card);
    assert.equal(popupRating.textContent, rating.textContent);
    assert.equal(popupRating.getAttribute("aria-label"), rating.getAttribute("aria-label"));
    assert.equal(popupRating.hidden, false);
  }
  const card = productCards[0];
  card._children = card._children.filter((child) => child._matches !== ".product-rating");
  context.showProduct(card);
  assert.equal(popupRating.textContent, "");
  assert.equal(popupRating.getAttribute("aria-label"), null);
  assert.equal(popupRating.hidden, true);
});

test("home.html: clearCart shows Undo button inside #toast and restores multi-item cart (#282)", () => {
  const initialCart = [
    { name: "iPhone 16", price: 79999, quantity: 2 },
    { name: "Smart Watch", price: 4999, quantity: 1 },
  ];
  const app = loadHtmlApp("home.html", { cart: JSON.stringify(initialCart) });
  const { context, document, localStorage, productCards } = app;
  const toast = document.getElementById("toast");
  const cartItems = document.getElementById("cart-items");

  assert.equal(cartItems._children.length, 2);
  assert.equal(document.getElementById("cart-count").innerText, 3);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹1,64,997");
  assert.deepEqual(JSON.parse(localStorage.getItem("cart")), initialCart);

  context.clearCart();

  assert.equal(document.getElementById("cart-count").innerText, 0);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹0");
  assert.equal(localStorage.getItem("cart"), null);
  assert.ok(cartItems._children.some((node) => node.className === "cart-empty"));
  assert.equal(toast.classList.contains("show"), true);

  const undoBtn = toast.querySelector(".toast-undo-btn");
  assert.ok(undoBtn, "expected Undo button inside #toast");
  assert.equal(undoBtn.textContent, "Undo");

  undoBtn.dispatchEvent({ type: "click" });

  assert.equal(cartItems._children.length, 2);
  assert.equal(cartItems._children.some((node) => node.className === "cart-empty"), false);
  assert.match(cartItems.innerHTML, /iPhone 16/);
  assert.match(cartItems.innerHTML, /Smart Watch/);
  assert.equal(document.getElementById("cart-count").innerText, 3);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹1,64,997");
  assert.deepEqual(JSON.parse(localStorage.getItem("cart")), initialCart);

  const iphoneCard = productCards.find((card) => card.querySelector("h3").innerText.trim() === "iPhone 16");
  const watchCard = productCards.find((card) => card.querySelector("h3").innerText.trim() === "Smart Watch");
  assert.equal(iphoneCard.querySelector(".in-cart-badge").textContent, "In Cart: 2");
  assert.equal(watchCard.querySelector(".in-cart-badge").textContent, "In Cart: 1");

  assert.equal(toast.innerText, "Cart restored");
  assert.equal(toast.textContent, "Cart restored");
  assert.equal(toast.querySelector(".toast-undo-btn"), null);
});

test("home.html: decreaseQuantity shows Undo on last-unit removal and restores exact cart (#282)", () => {
  const initialCart = [
    { name: "iPhone 16", price: 79999, quantity: 1 },
    { name: "Smart Watch", price: 4999, quantity: 2 },
  ];
  const app = loadHtmlApp("home.html", { cart: JSON.stringify(initialCart) });
  const { context, document, localStorage } = app;
  const toast = document.getElementById("toast");
  const cartItems = document.getElementById("cart-items");

  context.decreaseQuantity("iPhone 16");

  assert.equal(cartItems._children.length, 1);
  assert.ok(!cartItems.innerHTML.includes("iPhone 16"));
  assert.match(cartItems.innerHTML, /Smart Watch/);
  assert.equal(document.getElementById("cart-count").innerText, 2);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹9,998");
  assert.equal(toast.classList.contains("show"), true);

  const undoBtn = toast.querySelector(".toast-undo-btn");
  assert.ok(undoBtn, "expected Undo button after removing last unit");

  undoBtn.dispatchEvent({ type: "click" });

  assert.equal(cartItems._children.length, 2);
  assert.match(cartItems.innerHTML, /iPhone 16/);
  assert.match(cartItems.innerHTML, /Smart Watch/);
  assert.equal(document.getElementById("cart-count").innerText, 3);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹89,997");
  assert.deepEqual(JSON.parse(localStorage.getItem("cart")), initialCart);
  assert.equal(toast.innerText, "Cart restored");
});

test("home.html: decreaseQuantity from 2 to 1 does not show Undo (#282)", () => {
  const app = loadHtmlApp("home.html", {
    cart: JSON.stringify([{ name: "Smart Watch", price: 4999, quantity: 2 }]),
  });
  const { context, document, localStorage } = app;
  const toast = document.getElementById("toast");

  context.decreaseQuantity("Smart Watch");

  assert.equal(document.getElementById("cart-count").innerText, 1);
  assert.equal(document.getElementById("cart-total").innerText, "Total: ₹4,999");
  assert.deepEqual(JSON.parse(localStorage.getItem("cart")), [
    { name: "Smart Watch", price: 4999, quantity: 1 },
  ]);
  assert.equal(toast.querySelector(".toast-undo-btn"), null);
  assert.equal(toast.classList.contains("show"), false);
});

test("home.html: clearCart on an empty cart keeps normal toast without Undo (#282)", () => {
  const app = loadHtmlApp("home.html");
  const { context, document, localStorage } = app;
  const toast = document.getElementById("toast");

  context.clearCart();

  assert.equal(localStorage.getItem("cart"), null);
  assert.equal(document.getElementById("cart-count").innerText, 0);
  assert.equal(toast.classList.contains("show"), true);
  assert.equal(toast.innerText, "Cart Reset 🛍️");
  assert.equal(toast.querySelector(".toast-undo-btn"), null);
});

test("home.html: Undo button uses safe DOM nodes, event listener, and escapes special characters (#282)", () => {
  const specialItem = { name: "O'Malley's <img src=x onerror=alert(1)>", price: 1200, quantity: 1 };
  const app = loadHtmlApp("home.html", { cart: JSON.stringify([specialItem]) });
  const { context, document } = app;
  const toast = document.getElementById("toast");

  context.decreaseQuantity(specialItem.name);

  const undoBtn = toast.querySelector(".toast-undo-btn");
  assert.ok(undoBtn);
  assert.equal(undoBtn.tagName, "BUTTON");
  assert.equal(undoBtn.type, "button");
  assert.equal(undoBtn.className, "toast-undo-btn");
  assert.equal(undoBtn.onclick, null);
  assert.ok(!toast.innerHTML.includes("<img"));
  assert.ok(toast.innerHTML.includes("&lt;img"));

  undoBtn.dispatchEvent({ type: "click" });
  assert.equal(document.getElementById("cart-count").innerText, 1);
  assert.equal(toast.innerText, "Cart restored");
});

test("home.html: normal showToast stays plain text and Undo timer expires after 4s (#282)", () => {
  const initialCart = [{ name: "Smart Watch", price: 4999, quantity: 1 }];
  const app = loadHtmlApp("home.html", { cart: JSON.stringify(initialCart) });
  const { context, document, timers, localStorage } = app;
  const toast = document.getElementById("toast");

  context.showToast("Test notification");
  assert.equal(toast.innerText, "Test notification");
  assert.equal(toast.textContent, "Test notification");
  assert.equal(toast.classList.contains("show"), true);
  assert.equal(toast.querySelector(".toast-undo-btn"), null);
  assert.equal(timers.at(-1).ms, 2000);

  context.clearCart();
  const undoBtn = toast.querySelector(".toast-undo-btn");
  assert.ok(undoBtn);
  const undoTimer = timers.at(-1);
  assert.equal(undoTimer.ms, 4000);

  // Calling a normal toast while Undo is active invalidates the stale Undo action.
  context.showToast("Interrupted");
  assert.equal(toast.querySelector(".toast-undo-btn"), null);
  undoBtn.dispatchEvent({ type: "click" });
  assert.equal(localStorage.getItem("cart"), null);
  assert.equal(document.getElementById("cart-count").innerText, 0);

  // Re-add and verify natural 4s expiration clears Undo state and hides toast.
  context.addToCart("Smart Watch", 4999);
  context.clearCart();
  const activeUndoBtn = toast.querySelector(".toast-undo-btn");
  const activeUndoTimer = timers.at(-1);
  assert.equal(activeUndoTimer.ms, 4000);
  activeUndoTimer.fn();

  assert.equal(toast.classList.contains("show"), false);
  assert.equal(toast.querySelector(".toast-undo-btn"), null);
  activeUndoBtn.dispatchEvent({ type: "click" });
  assert.equal(localStorage.getItem("cart"), null);
  assert.equal(document.getElementById("cart-count").innerText, 0);
});

test("home.html: clearCart offers Undo when non-empty cart contains an invalid item (#282)", () => {
  const initialCart = [{ name: "Broken Item", price: "invalid", quantity: 1 }];
  const app = loadHtmlApp("home.html", { cart: JSON.stringify(initialCart) });
  const { context, document, localStorage } = app;
  const toast = document.getElementById("toast");

  context.clearCart();

  assert.equal(localStorage.getItem("cart"), null);
  const undoBtn = toast.querySelector(".toast-undo-btn");
  assert.ok(undoBtn, "expected Undo button when cart array is non-empty");

  undoBtn.dispatchEvent({ type: "click" });
  assert.deepEqual(JSON.parse(localStorage.getItem("cart")), initialCart);
  assert.equal(toast.innerText, "Cart restored");
});
