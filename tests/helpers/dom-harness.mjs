import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();

function createStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(String(key)) ? store.get(String(key)) : null;
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
  };
}

function createClassList() {
  const set = new Set();
  return {
    _set: set,
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (name) => set.has(name),
    toggle(name, force) {
  if (force !== undefined) {
    if (force) {
      set.add(name);
      return true;
    }

    set.delete(name);
    return false;
  }

  if (set.has(name)) {
    set.delete(name);
    return false;
  }

  set.add(name);
  return true;
},
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// Serialize nodes built with createElement the way a browser does: their
// text is escaped, so a "<img ...>" name never comes back as a tag.
function serialized(node) {
  if (node._fragment) return node._children.map(serialized).join("");
  const inner = node._children.length
    ? node._children.map(serialized).join("")
    : escapeHtml(node.textContent ?? "");
  const tag = String(node.tagName || "div").toLowerCase();
  return `<${tag}>${inner}</${tag}>`;
}

function createElement(id = "", tagName = "div") {
  return {
    id,
    tagName: tagName.toUpperCase(),
    value: "",
    innerText: "",
    _text: "",
    _html: "",
    _parent: null,
    _fragment: false,
    get className() {
      return Array.from(this.classList._set).join(" ");
    },
    set className(value) {
      this.classList._set.clear();
      for (const name of String(value).split(/\s+/).filter(Boolean)) this.classList.add(name);
    },
    get textContent() {
      return this._children.length ? this._children.map((c) => c.textContent).join("") : this._text;
    },
    set textContent(value) {
      this._children.length = 0;
      this._text = String(value);
    },
    // A string set here is kept as is (e.g. "<p>No items yet</p>"); nodes
    // appended with appendChild are serialized with their text escaped.
    get innerHTML() {
      return this._children.length ? this._children.map(serialized).join("") : this._html;
    },
    set innerHTML(value) {
      this._children.length = 0;
      this._html = String(value);
    },
    appendChild(child) {
      if (child._fragment) {
        for (const node of child._children.splice(0)) this.appendChild(node);
        return child;
      }
      if (child._parent) {
        const siblings = child._parent._children;
        siblings.splice(siblings.indexOf(child), 1);
      }
      child._parent = this;
      this._children.push(child);
      return child;
    },
    src: "",
    style: {},
    classList: createClassList(),
    onclick: null,
    _listeners: new Map(),
    _children: [],
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      for (const fn of this._listeners.get(evt.type) || []) fn(evt);
    },
    animate() {
      return {};
    },
    getBoundingClientRect() {
      return { top: 0 };
    },
    querySelector(selector) {
      const matches = (node) =>
        node._matches === selector ||
        (selector.startsWith(".") && node.classList?.contains(selector.slice(1)));
      const visit = (node) => {
        for (const child of node._children) {
          if (matches(child)) return child;
          const found = visit(child);
          if (found) return found;
        }
        return null;
      };
      return visit(this);
    },
    get parentNode() {
      return this._parent || null;
    },
    remove() {
      if (!this._parent) return;
      const siblings = this._parent._children;
      const index = siblings.indexOf(this);
      if (index >= 0) siblings.splice(index, 1);
      this._parent = null;
    },
    _attributes: new Map(),
    setAttribute(name, value) {
      this._attributes.set(name, String(value));
    },
    getAttribute(name) {
      return this._attributes.has(name) ? this._attributes.get(name) : null;
    },
    removeAttribute(name) {
      this._attributes.delete(name);
    },
  };
}

function parseProductCards(html) {
  const cards = [];
  const cardRegex =
    /<div class="card product-card"[\s\S]*?<img\b[^>]*\bsrc="([^"]+)"[^>]*>[\s\S]*?<h3\b[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<div class="price">\s*(.*?)\s*<\/div>/g;
  let match;
  while ((match = cardRegex.exec(html)) !== null) {
    const card = createElement("", "div");
    card.classList.add("card", "product-card");
    const img = createElement("", "img");
    img.src = match[1];
    img._matches = "img";
    const h3 = createElement("", "h3");
    h3.innerText = match[2].replace(/<[^>]+>/g, "").trim();
    h3._matches = "h3";
    const price = createElement("", "div");
    price.innerText = match[3].trim();
    price._matches = ".price";
    card._children = [img, h3, price];
    const ratingMatch = html.slice(cardRegex.lastIndex).match(/^\s*<div class="product-rating" role="img" aria-label="([^"]+)">([^<]*)<span>([^<]*)<\/span><\/div>/);
    if (ratingMatch) {
      const rating = createElement("", "div");
      rating._matches = ".product-rating";
      rating.setAttribute("aria-label", ratingMatch[1]);
      rating.textContent = ratingMatch[2] + ratingMatch[3];
      card._children.push(rating);
    }
    cards.push(card);
  }
  return cards;
}

export function loadHtmlApp(htmlFile, initialStorage = {}, customLocalStorage = null) {
  const html = fs.readFileSync(path.join(ROOT, htmlFile), "utf8");
  const localStorage = customLocalStorage || createStorage();
  for (const [k, v] of Object.entries(initialStorage)) {
    localStorage.setItem(k, v);
  }

  const elementsById = new Map();
  const idRegex = /\bid=["']([^"']+)["']/g;
  let m;
  while ((m = idRegex.exec(html)) !== null) {
    elementsById.set(m[1], createElement(m[1]));
  }

  const productCards = parseProductCards(html);

const productsEl = createElement("", "div");
productsEl.classList.add("products");

productsEl._children = productCards;
productCards.forEach((card) => {
  card._parent = productsEl;
});

const statsEl = createElement("", "section");
const glowEl = createElement("", "div");
  const counters = [...html.matchAll(/class="counter" data-target="(\d+)"(?: data-label="([^"]*)")?/g)].map((c) => {
    const el = createElement("", "h2");
    el.getAttribute = (attr) => {
      if (attr === "data-target") return c[1];
      if (attr === "data-label") return c[2] ?? null;
      return null;
    };
    return el;
  });

  const docListeners = new Map();
  const winListeners = new Map();
  const alerts = [];

  const document = {
    body: createElement("", "body"),
    createElement(tag) {
      return createElement("", tag);
    },
    createTextNode(text) {
      return {
        _text: String(text),
        _children: [],
        _parent: null,
        _fragment: false,
        get textContent() {
          return this._text;
        },
        set textContent(v) {
          this._text = String(v);
        },
      };
    },
    createDocumentFragment() {
      const fragment = createElement("", "documentfragment");
      fragment._fragment = true;
      return fragment;
    },
    getElementById(id) {
      if (!elementsById.has(id)) elementsById.set(id, createElement(id));
      return elementsById.get(id);
    },
    querySelector(selector) {
  if (selector === ".stats") return statsEl;
  if (selector === ".mouse-glow") return glowEl;
  if (selector === ".products") return productsEl;
  return null;
},
    querySelectorAll(selector) {
      if (selector === ".product-card") return productCards;
      if (selector === ".counter") return counters;
      if (selector === ".reveal") return [];
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };

  const windowObj = {
    innerHeight: 900,
    location: { href: htmlFile },
    confirm: () => true,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      for (const fn of winListeners.get(evt.type) || []) fn(evt);
    },
  };

  class MockIntersectionObserver {
    observe() {}
    disconnect() {}
  }

  const timers = [];
  let nextTimerId = 1;
  const frames = [];

  const context = vm.createContext({
    window: windowObj,
    document,
    localStorage,
    alert: (msg) => alerts.push(msg),
    Event: class Event {
      constructor(type) {
        this.type = type;
      }
    },
    IntersectionObserver: MockIntersectionObserver,
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      timers.push({ id, fn, ms });
      return id;
    },
    requestAnimationFrame(fn) {
      frames.push(fn);
      return frames.length;
    },
    clearTimeout(id) {
      const index = timers.findIndex((timer) => timer.id === id);
      if (index !== -1) timers.splice(index, 1);
    },
    console: { log() {}, error() {}, warn() {} },
  });

  const scriptRegex = /<script(?:\s+src=["']([^"']+)["'])?[^>]*>([\s\S]*?)<\/script>/gi;
  let sm;
  while ((sm = scriptRegex.exec(html)) !== null) {
    if (sm[1]) {
      const ext = fs.readFileSync(path.join(ROOT, sm[1]), "utf8");
      vm.runInContext(ext, context, { filename: sm[1] });
    } else if (sm[2].trim()) {
      vm.runInContext(sm[2], context, { filename: htmlFile });
    }
  }

  for (const fn of docListeners.get("DOMContentLoaded") || []) {
    fn();
  }

  return {
    context,
    document,
    window: windowObj,
    localStorage,
    alerts,
    productCards,
    timers,
    frames,
  };
}
