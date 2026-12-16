import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const SCRIPT_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "script.js");
const SCRIPT_SOURCE = fs.readFileSync(SCRIPT_PATH, "utf8");

function createClassList() {
  const set = new Set();
  return {
    add(...names) {
      for (const name of names) set.add(name);
    },
    remove(...names) {
      for (const name of names) set.delete(name);
    },
    contains(name) {
      return set.has(name);
    },
  };
}

function createElement(id = "", { focusable = true, isConnected = true, top = 0 } = {}) {
  const attributes = new Map();
  const el = {
    id,
    innerText: "",
    isConnected,
    classList: createClassList(),
    focusCount: 0,
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    getBoundingClientRect() {
      return { top: this._top };
    },
    _top: top,
  };
  if (focusable) {
    el.focus = () => {
      el.focusCount += 1;
    };
  }
  return el;
}

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [String(k), String(v)]));
  return {
    getItem(key) {
      return store.has(String(key)) ? store.get(String(key)) : null;
    },
  };
}

function loadScript({
  localStorage = createMemoryStorage(),
  safeGetStorage,
  elements = {},
  reveals = [],
  innerHeight = 900,
  activeElement = null,
} = {}) {
  const listeners = new Map();
  const byId = new Map(Object.entries(elements));

  const document = {
    activeElement,
    getElementById(id) {
      return byId.has(id) ? byId.get(id) : null;
    },
    querySelectorAll(selector) {
      return selector === ".reveal" ? reveals : [];
    },
  };

  const windowObj = {
    innerHeight,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      for (const fn of listeners.get(evt.type) || []) fn(evt);
    },
  };

  const sandbox = {
    window: windowObj,
    document,
    localStorage,
    Event: class Event {
      constructor(type) {
        this.type = type;
      }
    },
  };

  if (safeGetStorage !== undefined) {
    sandbox.safeGetStorage = safeGetStorage;
  }

  const context = vm.createContext(sandbox);
  vm.runInContext(SCRIPT_SOURCE, context, { filename: "script.js" });
  return { context, document, window: windowObj, elements: byId, reveals };
}

test("welcome greeting trims userName and writes to #welcome-user", () => {
  const welcomeEl = createElement("welcome-user");
  loadScript({
    localStorage: createMemoryStorage({ userName: "   Ayaan Kapoor   " }),
    elements: { "welcome-user": welcomeEl },
  });

  assert.equal(welcomeEl.innerText, "Welcome, Ayaan Kapoor 👋");
});

test("welcome greeting leaves #welcome-user untouched when userName is missing or whitespace-only", () => {
  for (const initial of [{}, { userName: "" }, { userName: "   \t\n  " }]) {
    const welcomeEl = createElement("welcome-user");
    loadScript({
      localStorage: createMemoryStorage(initial),
      elements: { "welcome-user": welcomeEl },
    });

    assert.equal(welcomeEl.innerText, "");
  }
});

test("welcome greeting prefers safeGetStorage over localStorage.getItem when defined", () => {
  const welcomeEl = createElement("welcome-user");
  const calls = [];
  let localStorageCalled = false;

  loadScript({
    safeGetStorage(key, fallback) {
      calls.push([key, fallback]);
      return "  Safe Shopper  ";
    },
    localStorage: {
      getItem() {
        localStorageCalled = true;
        return "Direct Storage Name";
      },
    },
    elements: { "welcome-user": welcomeEl },
  });

  assert.deepEqual(calls, [["userName", ""]]);
  assert.equal(localStorageCalled, false);
  assert.equal(welcomeEl.innerText, "Welcome, Safe Shopper 👋");
});

test("welcome greeting falls back safely when localStorage.getItem throws SecurityError", () => {
  const welcomeEl = createElement("welcome-user");
  const sidebar = createElement("cart-sidebar");

  const { context } = loadScript({
    localStorage: {
      getItem() {
        const err = new Error("Storage blocked");
        err.name = "SecurityError";
        throw err;
      },
    },
    elements: {
      "welcome-user": welcomeEl,
      "cart-sidebar": sidebar,
    },
  });

  assert.equal(welcomeEl.innerText, "");
  assert.doesNotThrow(() => context.openCart());
  assert.equal(sidebar.classList.contains("active"), true);
});

test("welcome greeting does not throw when #welcome-user is missing", () => {
  assert.doesNotThrow(() => {
    loadScript({
      localStorage: createMemoryStorage({ userName: "Ayaan" }),
      elements: {},
    });
  });
});

test("openCart and closeCart toggle .active, aria-hidden, and manage focus", () => {
  const sidebar = createElement("cart-sidebar");
  const closeButton = createElement("close-cart");
  const triggerButton = createElement("cart-trigger");

  const { context, document } = loadScript({
    elements: {
      "cart-sidebar": sidebar,
      "close-cart": closeButton,
    },
    activeElement: triggerButton,
  });

  context.openCart();
  assert.equal(sidebar.classList.contains("active"), true);
  assert.equal(sidebar.getAttribute("aria-hidden"), "false");
  assert.equal(closeButton.focusCount, 1);

  // Calling openCart again while already open preserves the original trigger.
  document.activeElement = closeButton;
  context.openCart();
  assert.equal(closeButton.focusCount, 2);

  context.closeCart();
  assert.equal(sidebar.classList.contains("active"), false);
  assert.equal(sidebar.getAttribute("aria-hidden"), "true");
  assert.equal(triggerButton.focusCount, 1);

  // Calling closeCart again does not refocus the cleared trigger.
  context.closeCart();
  assert.equal(triggerButton.focusCount, 1);
});

test("openCart and closeCart safely no-op when #cart-sidebar is missing or trigger is disconnected", () => {
  const missingHarness = loadScript({ elements: {} });
  assert.doesNotThrow(() => missingHarness.context.openCart());
  assert.doesNotThrow(() => missingHarness.context.closeCart());

  const sidebar = createElement("cart-sidebar");
  delete sidebar.setAttribute;
  const triggerButton = createElement("cart-trigger", { isConnected: true });
  const { context } = loadScript({
    elements: { "cart-sidebar": sidebar },
    activeElement: triggerButton,
  });

  assert.doesNotThrow(() => context.openCart());
  assert.equal(sidebar.classList.contains("active"), true);

  triggerButton.isConnected = false;
  assert.doesNotThrow(() => context.closeCart());
  assert.equal(sidebar.classList.contains("active"), false);
  assert.equal(triggerButton.focusCount, 0);
});

test("reveal and scroll listener add .active only to .reveal elements above innerHeight - 100", () => {
  const aboveThreshold = createElement("r1", { top: 799 });
  const atThreshold = createElement("r2", { top: 800 });
  const belowThreshold = createElement("r3", { top: 950 });

  const { context, window } = loadScript({
    innerHeight: 900,
    reveals: [aboveThreshold, atThreshold, belowThreshold],
  });

  // Initial load triggers scroll + reveal() immediately.
  assert.equal(aboveThreshold.classList.contains("active"), true);
  assert.equal(atThreshold.classList.contains("active"), false);
  assert.equal(belowThreshold.classList.contains("active"), false);

  // Scrolling an element into the threshold range activates it on scroll event.
  atThreshold._top = 750;
  window.dispatchEvent(new context.Event("scroll"));
  assert.equal(atThreshold.classList.contains("active"), true);
  assert.equal(belowThreshold.classList.contains("active"), false);

  // Direct reveal() call activates newly visible elements as well.
  belowThreshold._top = 600;
  context.reveal();
  assert.equal(belowThreshold.classList.contains("active"), true);
});
