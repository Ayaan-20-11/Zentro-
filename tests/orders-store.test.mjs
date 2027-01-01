import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createOrdersStore, getStatusHistory } from "../server/orders-store.mjs";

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
test("Status persists and terminal orders stay unchanged (#215)", (t) => {
  const { store, filePath } = createTempStore(t);

  store.createOrder({ orderId: "A", status: "confirmed" });

  const updated = store.updateOrderStatus("A", "processing");

  assert.equal(updated.status, "processing");
  assert.equal(new Date(updated.updatedAt).toISOString(), updated.updatedAt);

  const reopened = createOrdersStore({ filePath });

  assert.deepEqual(reopened.getOrderById("A"), updated);

  for (const status of ["delivered", "cancelled"]) {
    const order = { orderId: status, status };

    store.createOrder(order);

    assert.throws(() => store.updateOrderStatus(status, "processing"), {
      code: "INVALID_STATUS_TRANSITION",
    });

    assert.deepEqual(reopened.getOrderById(status), order);
  }
});

test("statusHistory records creation and every valid transition on disk (#326)", (t) => {
  const { store, filePath } = createTempStore(t);
  const createdAt = "2026-12-01T10:00:00.000Z";

  const created = store.createOrder({ orderId: "ZT1", status: "confirmed", createdAt });
  assert.deepEqual(created.statusHistory, [{ status: "confirmed", at: createdAt }]);

  for (const status of ["processing", "shipped", "delivered"]) {
    const updated = store.updateOrderStatus("ZT1", status);
    assert.deepEqual(updated.statusHistory.at(-1), { status, at: updated.updatedAt });
  }

  const { statusHistory } = createOrdersStore({ filePath }).getOrderById("ZT1");
  assert.deepEqual(
    statusHistory.map((entry) => entry.status),
    ["confirmed", "processing", "shipped", "delivered"]
  );
  const times = statusHistory.map((entry) => Date.parse(entry.at));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test("a rejected transition leaves statusHistory unchanged (#326)", (t) => {
  const { store } = createTempStore(t);
  const { statusHistory } = store.createOrder({ orderId: "ZT1", status: "confirmed" });
  assert.equal(new Date(statusHistory[0].at).toISOString(), statusHistory[0].at);

  assert.throws(() => store.updateOrderStatus("ZT1", "delivered"), {
    code: "INVALID_STATUS_TRANSITION",
  });
  assert.deepEqual(store.getOrderById("ZT1").statusHistory, statusHistory);
});

test("updating a legacy order keeps its previous status in statusHistory (#326)", (t) => {
  const { store, filePath } = createTempStore(t);
  const createdAt = "2026-12-01T10:00:00.000Z";
  const updatedAt = "2026-12-02T10:00:00.000Z";
  fs.writeFileSync(
    filePath,
    JSON.stringify({
      orders: [
        { orderId: "ZT1", status: "confirmed", createdAt },
        { orderId: "ZT2", status: "processing", createdAt, updatedAt },
      ],
    })
  );

  const first = store.updateOrderStatus("ZT1", "processing");
  assert.deepEqual(first.statusHistory, [
    { status: "confirmed", at: createdAt },
    { status: "processing", at: first.updatedAt },
  ]);

  const second = store.updateOrderStatus("ZT2", "shipped");
  assert.deepEqual(second.statusHistory, [
    { status: "processing", at: updatedAt },
    { status: "shipped", at: second.updatedAt },
  ]);
});

test("getStatusHistory synthesizes an entry for legacy orders (#326)", () => {
  const status = "processing";
  const createdAt = "2026-12-01T10:00:00.000Z";
  const updatedAt = "2026-12-02T10:00:00.000Z";

  assert.deepEqual(getStatusHistory({ status, createdAt, updatedAt }), [{ status, at: updatedAt }]);
  assert.deepEqual(getStatusHistory({ status, createdAt }), [{ status, at: createdAt }]);
  assert.deepEqual(getStatusHistory({ status }), [{ status, at: null }]);
  assert.deepEqual(getStatusHistory({ status, createdAt, statusHistory: "invalid" }), [
    { status, at: createdAt },
  ]);
  assert.deepEqual(getStatusHistory({ orderId: "ZT1" }), []);
});
