import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "../server/server.mjs";
import { createOrdersStore } from "../server/orders-store.mjs";

let server;
let base;
let ordersFilePath;
let tempDir;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-orders-api-"));
  ordersFilePath = path.join(tempDir, "orders.json");
  server = createServer({ ordersFilePath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function validPayload(overrides = {}) {
  return {
    customerName: "Demo Shopper",
    address: "12 MG Road, Bengaluru",
    phone: "9876543210",
    items: [{ name: "Smart Watch", price: 4999, quantity: 2 }],
    ...overrides,
  };
}

async function postOrder(body, { raw = false, headers = {} } = {}) {
  const payload = raw ? body : JSON.stringify(body);
  return fetch(`${base}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: payload,
  });
}

test("POST /api/orders creates an order with server-side totals (#92)", async () => {
  const res = await postOrder(validPayload());
  assert.equal(res.status, 201);
  const order = await res.json();

  assert.equal(res.headers.get("location"), `/api/orders/${order.orderId}`);
  assert.match(order.orderId, /^ZT\d+$/);
  assert.equal(order.status, "confirmed");
  assert.equal(order.customerName, "Demo Shopper");
  assert.equal(order.address, "12 MG Road, Bengaluru");
  assert.equal(order.phone, "9876543210");
  assert.equal(order.subtotal, 9998);
  assert.equal(order.freeDelivery, true);
  assert.equal(order.total, 9998);
  assert.equal(typeof order.createdAt, "string");
  assert.ok(!Number.isNaN(Date.parse(order.createdAt)));
  assert.deepEqual(order.items, [{ name: "Smart Watch", price: 4999, quantity: 2 }]);
  assert.equal(fs.existsSync(ordersFilePath), true);
  assert.deepEqual(fs.readdirSync(tempDir), ["orders.json"]);
});

for (const stage of ["write", "rename"]) {
  test(`a failed ${stage} preserves the previous orders and removes the temporary file (#190)`, (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-save-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const filePath = path.join(dir, "orders.json");
    const store = createOrdersStore({ filePath });
    store.createOrder({ orderId: "ZT1" });
    const original = fs.readFileSync(filePath, "utf8");
    const failure = new Error(`simulated ${stage} failure`);

    if (stage === "write") {
      const write = fs.writeFileSync;
      t.mock.method(fs, "writeFileSync", (target) => {
        write(target, "partial");
        throw failure;
      });
    } else {
      t.mock.method(fs, "renameSync", (source, destination) => {
        assert.equal(path.dirname(source), dir);
        assert.match(source, /\.tmp$/);
        assert.equal(destination, filePath);
        assert.deepEqual(JSON.parse(fs.readFileSync(source, "utf8")).orders, [
          { orderId: "ZT1" }, { orderId: "ZT2" },
        ]);
        throw failure;
      });
    }

    assert.throws(() => store.createOrder({ orderId: "ZT2" }), (err) => err === failure);
    assert.equal(fs.readFileSync(filePath, "utf8"), original);
    assert.deepEqual(fs.readdirSync(dir), ["orders.json"]);
  });
}

test("POST /api/orders sets freeDelivery false below the ₹5,000 threshold (#92)", async () => {
  const res = await postOrder(
    validPayload({
      items: [{ name: "Headphones", price: 2999, quantity: 1 }],
    })
  );
  assert.equal(res.status, 201);
  const order = await res.json();
  assert.equal(order.subtotal, 2999);
  assert.equal(order.freeDelivery, false);
  assert.equal(order.total, 2999);
});

test("GET /api/orders lists persisted orders most recent first (#92)", async () => {
  const first = await (await postOrder(validPayload({ customerName: "First Buyer" }))).json();
  const second = await (await postOrder(validPayload({ customerName: "Second Buyer" }))).json();

  const res = await fetch(`${base}/api/orders`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.count >= 2);
  assert.equal(body.orders.length, body.count);
  assert.equal(body.orders[0].orderId, second.orderId);
  assert.ok(body.orders.some((order) => order.orderId === first.orderId));
});

test("GET /api/orders/:id returns one order or 404 (#92)", async () => {
  const created = await (await postOrder(validPayload({ customerName: "Lookup Buyer" }))).json();

  const ok = await fetch(`${base}/api/orders/${created.orderId}`);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).orderId, created.orderId);

  const missing = await fetch(`${base}/api/orders/does-not-exist`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Order not found" });
});

test("POST /api/orders rejects invalid payloads with 400 (#92)", async () => {
  const cases = [
    [{}, "customerName must be a non-empty string"],
    [validPayload({ customerName: "  " }), "customerName must be a non-empty string"],
    [validPayload({ address: "" }), "address must be a non-empty string"],
    [validPayload({ phone: "12345" }), "phone must be a 10-digit string"],
    [validPayload({ phone: "abcdefghij" }), "phone must be a 10-digit string"],
    [validPayload({ items: [] }), "items must be a non-empty array"],
    [
      validPayload({ items: [{ name: "", price: 10, quantity: 1 }] }),
      "each item requires a non-empty name",
    ],
    [
      validPayload({ items: [{ name: "X", price: -1, quantity: 1 }] }),
      "each item requires a finite price >= 0",
    ],
    [
      validPayload({ items: [{ name: "X", price: 10, quantity: 0 }] }),
      "each item requires a positive integer quantity >= 1",
    ],
  ];

  for (const [body, error] of cases) {
    const res = await postOrder(body);
    assert.equal(res.status, 400, error);
    assert.deepEqual(await res.json(), { error });
  }
});

test("POST /api/orders rejects invalid JSON with 400 (#92)", async () => {
  const res = await postOrder('{"customerName":', { raw: true });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Invalid JSON" });
});

test("POST /api/orders rejects oversized payloads with 413 (#92)", async () => {
  const huge = JSON.stringify({
    customerName: "Demo Shopper",
    address: "12 MG Road, Bengaluru",
    phone: "9876543210",
    items: [{ name: "X".repeat(70 * 1024), price: 1, quantity: 1 }],
  });
  assert.ok(Buffer.byteLength(huge) > 64 * 1024);

  const res = await postOrder(huge, { raw: true });
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: "Payload Too Large" });
});

test("unsupported methods on /api/orders return 405 (#92)", async () => {
  const res = await fetch(`${base}/api/orders`, { method: "PUT" });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET, HEAD, POST");
  assert.deepEqual(await res.json(), { error: "Method Not Allowed" });
});

test("GET /api/orders supports ?phone= filtering and ?page=/&limit= pagination (#189)", async () => {
  const targetPhone = "9123456789";
  await postOrder(validPayload({ customerName: "Phone A", phone: targetPhone }));
  await postOrder(validPayload({ customerName: "Phone B", phone: targetPhone }));
  await postOrder(validPayload({ customerName: "Other", phone: "9000000000" }));

  const filteredRes = await fetch(`${base}/api/orders?phone=${targetPhone}`);
  assert.equal(filteredRes.status, 200);
  const filteredBody = await filteredRes.json();
  assert.equal(filteredBody.count, 2);
  assert.ok(filteredBody.orders.every((order) => order.phone === targetPhone));

  const pageRes = await fetch(`${base}/api/orders?phone=${targetPhone}&page=2&limit=1`);
  assert.equal(pageRes.status, 200);
  const pageBody = await pageRes.json();
  assert.equal(pageBody.count, 1);
  assert.equal(pageBody.total, 2);
  assert.equal(pageBody.page, 2);
  assert.equal(pageBody.limit, 1);
  assert.equal(pageBody.totalPages, 2);
  assert.equal(pageBody.orders[0].customerName, "Phone A");

  const badPage = await fetch(`${base}/api/orders?page=0&limit=2`);
  assert.equal(badPage.status, 400);
  assert.deepEqual(await badPage.json(), {
    error: "page and limit must be positive integers",
  });
});

test("DELETE /api/orders/:id deletes an existing order and returns 404/405 properly (#188)", async () => {
  const created = await (await postOrder(validPayload({ customerName: "Delete Target" }))).json();

  const methodRes = await fetch(`${base}/api/orders/${created.orderId}`, { method: "PUT" });
  assert.equal(methodRes.status, 405);
  assert.equal(methodRes.headers.get("allow"), "GET, HEAD, DELETE");
  assert.deepEqual(await methodRes.json(), { error: "Method Not Allowed" });

  const delRes = await fetch(`${base}/api/orders/${created.orderId}`, { method: "DELETE" });
  assert.equal(delRes.status, 200);
  const body = await delRes.json();
  assert.equal(body.deleted, true);
  assert.equal(body.order.orderId, created.orderId);

  const afterGet = await fetch(`${base}/api/orders/${created.orderId}`);
  assert.equal(afterGet.status, 404);

  const missingDel = await fetch(`${base}/api/orders/${created.orderId}`, { method: "DELETE" });
  assert.equal(missingDel.status, 404);
  assert.deepEqual(await missingDel.json(), { error: "Order not found" });
});

test("GET/HEAD /api/orders/stats returns empty, populated, and malformed-safe summaries (#216)", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-orders-stats-"));
  const statsOrdersFile = path.join(dir, "orders.json");
  const statsServer = createServer({ ordersFilePath: statsOrdersFile });
  await new Promise((resolve) => statsServer.listen(0, "127.0.0.1", resolve));
  const statsBase = `http://127.0.0.1:${statsServer.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => statsServer.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // 1. Empty store
  const emptyRes = await fetch(`${statsBase}/api/orders/stats`);
  assert.equal(emptyRes.status, 200);
  assert.deepEqual(await emptyRes.json(), {
    totalOrders: 0,
    totalRevenue: 0,
    averageOrderValue: null,
    freeDeliveryOrders: 0,
    byStatus: {},
  });

  // 2. Populated store with orders above and below ₹5,000
  const postToStats = (payload) =>
    fetch(`${statsBase}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

  const o1 = await (await postToStats(validPayload({ items: [{ name: "iPhone 16", price: 79999, quantity: 1 }] }))).json();
  await postToStats(validPayload({ items: [{ name: "Camera", price: 42000, quantity: 1 }] }));
  await postToStats(validPayload({ items: [{ name: "Headphones", price: 2998, quantity: 1 }] }));

  const popRes = await fetch(`${statsBase}/api/orders/stats`);
  assert.equal(popRes.status, 200);
  assert.deepEqual(await popRes.json(), {
    totalOrders: 3,
    totalRevenue: 124997,
    averageOrderValue: 41666,
    freeDeliveryOrders: 2,
    byStatus: { confirmed: 3 },
  });

  // 3. HEAD returns 200 with empty body and matching JSON content-type
  const headRes = await fetch(`${statsBase}/api/orders/stats`, { method: "HEAD" });
  assert.equal(headRes.status, 200);
  assert.match(headRes.headers.get("content-type"), /application\/json/);
  assert.equal(await headRes.text(), "");

  // 4. Unsupported method returns 405 with Allow: GET, HEAD
  const postStats = await fetch(`${statsBase}/api/orders/stats`, { method: "POST" });
  assert.equal(postStats.status, 405);
  assert.equal(postStats.headers.get("allow"), "GET, HEAD");

  // 5. Normal GET /api/orders/:id still resolves order IDs
  const lookupRes = await fetch(`${statsBase}/api/orders/${o1.orderId}`);
  assert.equal(lookupRes.status, 200);
  assert.equal((await lookupRes.json()).orderId, o1.orderId);

  // 6. Malformed entries in orders.json do not crash stats
  fs.writeFileSync(
    statsOrdersFile,
    JSON.stringify({
      orders: [
        null,
        { orderId: "ZT1", total: 5000, freeDelivery: true, status: "shipped" },
        { orderId: "ZT2" },
        { orderId: "ZT3", total: "bad", freeDelivery: "yes", status: "  DELIVERED " },
      ],
    }),
    "utf8"
  );

  const malformedRes = await fetch(`${statsBase}/api/orders/stats`);
  assert.equal(malformedRes.status, 200);
  assert.deepEqual(await malformedRes.json(), {
    totalOrders: 3,
    totalRevenue: 5000,
    averageOrderValue: 1667,
    freeDeliveryOrders: 1,
    byStatus: { shipped: 1, unknown: 1, delivered: 1 },
  });
});
