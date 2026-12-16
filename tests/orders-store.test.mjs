import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createOrdersStore } from "../server/orders-store.mjs";

function createTempStore(t, fileName = "orders.json") {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "zentro-orders-store-")
  );
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));

  const filePath = path.join(tempDir, fileName);
  return { store: createOrdersStore({ filePath }), filePath, tempDir };
}

test("missing orders file returns an empty list and null for an unknown ID", (t) => {
  const { store, filePath } = createTempStore(t);

  assert.equal(fs.existsSync(filePath), false);
  assert.deepEqual(store.listOrders(), []);
  assert.equal(store.getOrderById("ZT404"), null);
  assert.equal(fs.existsSync(filePath), false);
});

test("createOrder automatically creates nested parent directories", (t) => {
  const { store, filePath } = createTempStore(
    t,
    path.join("nested", "directories", "orders.json")
  );

  const order = { orderId: "ZT1", customerName: "Demo Shopper" };

  assert.deepEqual(store.createOrder(order), order);
  assert.equal(fs.existsSync(filePath), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(filePath, "utf8")), {
    orders: [order],
  });
});

for (const [description, contents] of [
  ["an empty file", ""],
  ["a whitespace-only file", " \n\t  "],
  ["malformed JSON", "{broken"],
  ["valid JSON with a non-array orders property", '{"orders":"not-an-array"}'],
]) {
  test(`${description} is recovered as an empty store`, (t) => {
    const { store, filePath } = createTempStore(t);
    fs.writeFileSync(filePath, contents, "utf8");

    assert.deepEqual(store.listOrders(), []);
    assert.equal(store.getOrderById("ZT1"), null);
  });
}

test("listOrders returns newest first without mutating stored order sequence", (t) => {
  const { store, filePath } = createTempStore(t);
  const first = { orderId: "ZT1" };
  const second = { orderId: "ZT2" };
  const third = { orderId: "ZT3" };

  store.createOrder(first);
  store.createOrder(second);
  store.createOrder(third);

  assert.deepEqual(store.listOrders(), [third, second, first]);
  assert.deepEqual(store.listOrders(), [third, second, first]);

  const persisted = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.deepEqual(persisted.orders, [first, second, third]);
});

test("orders persist across separate createOrdersStore instances", (t) => {
  const { store: firstStore, filePath } = createTempStore(t);
  const order = {
    orderId: "ZT1",
    customerName: "Persistent Shopper",
    total: 9998,
  };

  firstStore.createOrder(order);

  const secondStore = createOrdersStore({ filePath });

  assert.deepEqual(secondStore.listOrders(), [order]);
  assert.deepEqual(secondStore.getOrderById("ZT1"), order);
});

test("getOrderById returns null for invalid and unknown IDs", (t) => {
  const { store } = createTempStore(t);
  store.createOrder({ orderId: "ZT1" });

  for (const invalidId of [null, "", 123, undefined, {}, true]) {
    assert.equal(store.getOrderById(invalidId), null);
  }

  assert.equal(store.getOrderById("ZT404"), null);
});

test("getOrderById returns the exact matching order", (t) => {
  const { store } = createTempStore(t);
  const first = { orderId: "ZT1", customerName: "First Shopper" };
  const second = { orderId: "ZT2", customerName: "Second Shopper" };

  store.createOrder(first);
  store.createOrder(second);

  assert.deepEqual(store.getOrderById("ZT2"), second);
});

test("updateOrderStatus updates status, sets ISO updatedAt, and persists atomically (#215)", (t) => {
  const { store, filePath } = createTempStore(t);
  store.createOrder({ orderId: "ZT1", status: "confirmed", total: 5000 });

  assert.equal(store.updateOrderStatus("", "processing"), null);
  assert.equal(store.updateOrderStatus(null, "processing"), null);
  assert.equal(store.updateOrderStatus("ZT404", "processing"), null);

  const updated = store.updateOrderStatus("ZT1", "processing");
  assert.equal(updated.orderId, "ZT1");
  assert.equal(updated.status, "processing");
  assert.equal(typeof updated.updatedAt, "string");
  assert.ok(!Number.isNaN(Date.parse(updated.updatedAt)));

  const reloaded = createOrdersStore({ filePath }).getOrderById("ZT1");
  assert.deepEqual(reloaded, updated);
});
