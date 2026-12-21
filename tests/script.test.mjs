import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const SCRIPT_PATH = path.join(process.cwd(), "script.js");
const SCRIPT_SOURCE = fs.readFileSync(SCRIPT_PATH, "utf8");

function makeElement({ top = 0, isConnected = true, focusable = true } = {}) {
  const classes = new Set();
  const attributes = new Map();
  let focusCalls = 0;

  const element = {
    innerText: "",
    isConnected,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    setAttribute: (name, value) => attributes.set(name, String(value)),
    getAttribute: (name) => attributes.get(name) ?? null,
    getBoundingClientRect: () => ({ top }),
  };

  if (focusable) {
    element.focus = () => {
      focusCalls += 1;
      if (element._ownerDoc) {
        element._ownerDoc.activeElement = element;
      }
    };
  }

  Object.defineProperty(element, "focusCalls", {
    get: () => focusCalls,
  });

  return element;
}

function loadScriptContext({
  userName = null,
  safeGetStorage,
  localStorageThrows = false,
  elements = {},
  reveals = [],
  innerHeight = 900,
  activeElement = null,
} = {}) {
  const scrollListeners = [];
  const dispatchedEvents = [];

  const document = {
    activeElement,
    getElementById: (id) => elements[id] ?? null,
    querySelectorAll: (selector) => (selector === ".reveal" ? reveals : []),
  };

  for (const el of Object.values(elements)) {
    if (el && typeof el === "object") el._ownerDoc = document;
  }
  if (activeElement && typeof activeElement === "object") {
    activeElement._ownerDoc = document;
  }

  const window = {
    innerHeight,
    addEventListener: (type, listener) => {
      if (type === "scroll" && typeof listener === "function") {
        scrollListeners.push(listener);
      }
    },
    dispatchEvent: (event) => {
      dispatchedEvents.push(event);
      if (event?.type === "scroll") {
        for (const listener of scrollListeners) listener(event);
      }
      return true;
    },
  };

  const sandbox = {
    localStorage: {
      getItem: (key) => {
        if (localStorageThrows) throw new Error("SecurityError: storage denied");
        return key === "userName" ? userName : null;
      },
    },
    document,
    window,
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

  return { context, document, window, scrollListeners, dispatchedEvents };
}

test("script.js prefers safeGetStorage over localStorage when available", () => {
  const welcome = makeElement();
  const safeCalls = [];

  loadScriptContext({
    userName: "IgnoredLocalName",
    localStorageThrows: true,
    safeGetStorage: (key, fallback) => {
      safeCalls.push([key, fallback]);
      return "  Priya  ";
    },
    elements: { "welcome-user": welcome },
  });

  assert.deepEqual(safeCalls, [["userName", ""]]);
  assert.equal(welcome.innerText, "Welcome, Priya 👋");
});

test("script.js falls back to direct localStorage and handles throwing getItem", () => {
  const welcome = makeElement();
  loadScriptContext({
    userName: "\tArjun\n",
    elements: { "welcome-user": welcome },
  });
  assert.equal(welcome.innerText, "Welcome, Arjun 👋");

  const welcomeOnError = makeElement();
  assert.doesNotThrow(() =>
    loadScriptContext({
      localStorageThrows: true,
      elements: { "welcome-user": welcomeOnError },
    })
  );
  assert.equal(welcomeOnError.innerText, "");
});

test("script.js ignores blank userName and missing #welcome-user", () => {
  for (const val of [null, "", "   \t\n  "]) {
    const welcome = makeElement();
    loadScriptContext({
      userName: val,
      elements: { "welcome-user": welcome },
    });
    assert.equal(welcome.innerText, "");
  }

  assert.doesNotThrow(() =>
    loadScriptContext({
      userName: "Ayaan",
      elements: {},
    })
  );
});

test("script.js openCart/closeCart manage active class, aria-hidden, and focus restoration", () => {
  const triggerBtn = makeElement({ isConnected: true });
  const closeBtn = makeElement();
  const sidebar = makeElement();

  const { context, document } = loadScriptContext({
    activeElement: triggerBtn,
    elements: {
      "cart-sidebar": sidebar,
      "close-cart": closeBtn,
    },
  });

  context.openCart();
  assert.equal(sidebar.classList.contains("active"), true);
  assert.equal(sidebar.getAttribute("aria-hidden"), "false");
  assert.equal(closeBtn.focusCalls, 1);
  assert.equal(document.activeElement, closeBtn);

  // Calling openCart while already active must not overwrite the original trigger.
  context.openCart();
  assert.equal(closeBtn.focusCalls, 2);

  context.closeCart();
  assert.equal(sidebar.classList.contains("active"), false);
  assert.equal(sidebar.getAttribute("aria-hidden"), "true");
  assert.equal(triggerBtn.focusCalls, 1);
  assert.equal(document.activeElement, triggerBtn);

  // Calling closeCart again after trigger was cleared should not re-focus it.
  context.closeCart();
  assert.equal(triggerBtn.focusCalls, 1);
});

test("script.js openCart/closeCart tolerate missing sidebar, missing #close-cart, and disconnected trigger", () => {
  const missingCtx = loadScriptContext({ elements: {} });
  assert.doesNotThrow(() => missingCtx.context.openCart());
  assert.doesNotThrow(() => missingCtx.context.closeCart());

  const disconnectedTrigger = makeElement({ isConnected: false });
  const sidebar = makeElement();
  const nonFocusableTrigger = makeElement({ focusable: false });

  const disconnectedCtx = loadScriptContext({
    activeElement: disconnectedTrigger,
    elements: { "cart-sidebar": sidebar },
  });
  disconnectedCtx.context.openCart();
  disconnectedCtx.context.closeCart();
  assert.equal(disconnectedTrigger.focusCalls, 0);

  const nonFocusableCtx = loadScriptContext({
    activeElement: nonFocusableTrigger,
    elements: { "cart-sidebar": sidebar },
  });
  assert.doesNotThrow(() => {
    nonFocusableCtx.context.openCart();
    nonFocusableCtx.context.closeCart();
  });
});

test("script.js reveals elements strictly below (innerHeight - 100) threshold on init and scroll", () => {
  let dynamicTop = 850;
  const visibleOnLoad = makeElement({ top: 799 });
  const exactBoundary = makeElement({ top: 800 });
  const belowFoldInitially = {
    ...makeElement(),
    getBoundingClientRect: () => ({ top: dynamicTop }),
  };

  const { window, dispatchedEvents } = loadScriptContext({
    innerHeight: 900,
    reveals: [visibleOnLoad, exactBoundary, belowFoldInitially],
  });

  assert.equal(dispatchedEvents.length, 1);
  assert.equal(dispatchedEvents[0].type, "scroll");
  assert.equal(visibleOnLoad.classList.contains("active"), true);
  assert.equal(exactBoundary.classList.contains("active"), false);
  assert.equal(belowFoldInitially.classList.contains("active"), false);

  dynamicTop = 750;
  window.dispatchEvent({ type: "scroll" });
  assert.equal(belowFoldInitially.classList.contains("active"), true);
});
