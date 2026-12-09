import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const STORAGE_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "storage.js");
const STORAGE_SOURCE = fs.readFileSync(STORAGE_PATH, "utf8");

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [String(k), String(v)]));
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
  };
}

function loadStorage(localStorage = createMemoryStorage()) {
  const context = vm.createContext({ localStorage });
  vm.runInContext(STORAGE_SOURCE, context, { filename: "storage.js" });
  return { context, localStorage };
}

function makeStorageError(name) {
  const error = new Error(`Simulated ${name}`);
  error.name = name;
  return error;
}

test("safeParseStorage returns default [] or custom fallback when key is missing", () => {
  const { context } = loadStorage();

  assert.deepEqual(structuredClone(context.safeParseStorage("cart")), []);
  const customFallback = { empty: true };
  assert.strictEqual(context.safeParseStorage("cart", customFallback), customFallback);
});

test("safeParseStorage parses valid JSON arrays including empty and nested arrays", () => {
  const items = [{ name: "Phone", price: 19999, quantity: 2 }];
  const { context } = loadStorage(
    createMemoryStorage({
      empty: "[]",
      cart: JSON.stringify(items),
    }),
  );

  assert.deepEqual(structuredClone(context.safeParseStorage("empty")), []);
  assert.deepEqual(structuredClone(context.safeParseStorage("cart")), items);
});

test("safeParseStorage returns fallback on malformed JSON without throwing", () => {
  const customFallback = ["fallback"];
  const { context } = loadStorage(
    createMemoryStorage({
      broken: "{invalid",
    }),
  );

  assert.deepEqual(structuredClone(context.safeParseStorage("broken")), []);
  assert.strictEqual(context.safeParseStorage("broken", customFallback), customFallback);
});

test("safeParseStorage rejects valid non-array JSON primitives and objects", () => {
  const nonArrays = ["{}", "42", "true", "false", "null", '"hello"'];
  const initial = Object.fromEntries(nonArrays.map((raw, idx) => [`k${idx}`, raw]));
  const { context } = loadStorage(createMemoryStorage(initial));
  const customFallback = [{ id: "default" }];

  for (let idx = 0; idx < nonArrays.length; idx++) {
    assert.deepEqual(
      structuredClone(context.safeParseStorage(`k${idx}`)),
      [],
      `expected fallback for ${nonArrays[idx]}`,
    );
    assert.strictEqual(
      context.safeParseStorage(`k${idx}`, customFallback),
      customFallback,
      `expected custom fallback for ${nonArrays[idx]}`,
    );
  }
});

test("safeParseStorage returns fallback cleanly when localStorage.getItem throws", () => {
  const customFallback = ["safe"];
  const { context } = loadStorage({
    getItem() {
      throw makeStorageError("SecurityError");
    },
  });

  assert.deepEqual(structuredClone(context.safeParseStorage("cart")), []);
  assert.strictEqual(context.safeParseStorage("cart", customFallback), customFallback);
});

test("safeSetStorage writes value and returns true on success", () => {
  const { context, localStorage } = loadStorage();

  assert.equal(context.safeSetStorage("cart", '[{"name":"Watch"}]'), true);
  assert.equal(localStorage.getItem("cart"), '[{"name":"Watch"}]');
});

test("safeSetStorage returns false without throwing when localStorage.setItem fails", () => {
  for (const errorName of ["QuotaExceededError", "SecurityError"]) {
    const { context } = loadStorage({
      setItem() {
        throw makeStorageError(errorName);
      },
    });

    assert.equal(context.safeSetStorage("cart", "[]"), false);
  }
});

test("safeRemoveStorage removes key and returns true on success", () => {
  const { context, localStorage } = loadStorage(createMemoryStorage({ cart: "[]" }));

  assert.equal(context.safeRemoveStorage("cart"), true);
  assert.equal(localStorage.getItem("cart"), null);
});

test("safeRemoveStorage returns false without throwing when localStorage.removeItem throws", () => {
  const { context } = loadStorage({
    removeItem() {
      throw makeStorageError("SecurityError");
    },
  });

  assert.equal(context.safeRemoveStorage("cart"), false);
});

test("safeGetStorage returns the stored value on success", () => {
  const { context } = loadStorage(
    createMemoryStorage({ cart: '[{"name":"Watch"}]' }),
  );

  assert.equal(context.safeGetStorage("cart"), '[{"name":"Watch"}]');
});

test("safeGetStorage returns the fallback when the key is missing", () => {
  const { context } = loadStorage();

  assert.equal(context.safeGetStorage("missing"), null);
  assert.equal(context.safeGetStorage("missing", "fallback"), "fallback");
});

test("safeGetStorage returns the fallback cleanly when localStorage.getItem throws", () => {
  const { context } = loadStorage({
    getItem() {
      throw makeStorageError("SecurityError");
    },
  });

  assert.equal(context.safeGetStorage("cart"), null);
  assert.equal(context.safeGetStorage("cart", "safe"), "safe");
});
