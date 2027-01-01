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
  assert.equal(methodRes.headers.get("allow"), "GET, HEAD, PATCH, DELETE");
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

test("POST /api/orders enforces configurable in-memory rate limit and resets after window (#227)", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-rate-limit-"));
  let nowMs = 1_000_000;
  const limitedServer = createServer({
    ordersFilePath: path.join(dir, "orders.json"),
    orderRateLimit: { max: 2, windowMs: 1000, now: () => nowMs },
  });
  await new Promise((resolve) => limitedServer.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => limitedServer.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const limitedBase = `http://127.0.0.1:${limitedServer.address().port}`;
  const sendOrder = () =>
    fetch(`${limitedBase}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validPayload()),
    });

  assert.equal((await sendOrder()).status, 201);
  assert.equal((await sendOrder()).status, 201);

  const blocked = await sendOrder();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "1");
  assert.deepEqual(await blocked.json(), {
    error: "Too many order requests. Please try again later.",
  });

  // GET /api/orders remains available while POST is rate-limited.
  assert.equal((await fetch(`${limitedBase}/api/orders`)).status, 200);

  // Advance clock past windowMs -> requests succeed again.
  nowMs += 1000;
  assert.equal((await sendOrder()).status, 201);
});
test("PATCH updates order status (#215)", async () => {
  const created = await (await postOrder(validPayload())).json();

  const res = await fetch(`${base}/api/orders/${created.orderId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "processing" }),
  });

  assert.equal(res.status, 200);

  const updated = await res.json();

  assert.equal(updated.status, "processing");
  assert.equal(updated.orderId, created.orderId);
  assert.ok(updated.updatedAt);
});
test("PATCH rejects invalid status (#215)", async () => {
  const created = await (await postOrder(validPayload())).json();

  const res = await fetch(`${base}/api/orders/${created.orderId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "flying" }),
  });

  assert.equal(res.status, 400);
});
test("PATCH returns 404 for missing order (#215)", async () => {
  const res = await fetch(`${base}/api/orders/nonexistent`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "processing" }),
  });

  assert.equal(res.status, 404);
});
test("PATCH validates the request body and ID (#215)", async () => {
  const { orderId } = await (await postOrder(validPayload())).json();

  const patch = (id, body) => fetch(`${base}/api/orders/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body,
  });

  const valid = '{"status":"processing"}';

  assert.equal((await patch(orderId, "{}")).status, 400);
  assert.equal((await patch(orderId, "{")).status, 400);
  assert.equal((await patch("%ZZ", valid)).status, 400);
  assert.equal((await patch(orderId, valid + " ".repeat(65536))).status, 413);

  const cancel = '{"status":"cancelled"}';

  assert.equal((await patch(orderId, cancel)).status, 200);
  assert.equal((await patch(orderId, valid)).status, 400);
});

test("POST /api/orders enforces field length, item count, quantity, and subtotal bounds (#218)", async () => {
  const oversizedCases = [
    ["oversized customerName", validPayload({ customerName: "a".repeat(101) })],
    ["oversized address", validPayload({ address: "a".repeat(501) })],
    [
      "too many items",
      validPayload({
        items: Array.from({ length: 51 }, (_, i) => ({
          name: `Item ${i}`,
          price: 10,
          quantity: 1,
        })),
      }),
    ],
    [
      "oversized item name",
      validPayload({ items: [{ name: "a".repeat(151), price: 100, quantity: 1 }] }),
    ],
    [
      "quantity over 99",
      validPayload({ items: [{ name: "Smart Watch", price: 100, quantity: 100 }] }),
    ],
    [
      "unsafe subtotal overflow",
      validPayload({
        items: [{ name: "Smart Watch", price: Number.MAX_SAFE_INTEGER, quantity: 2 }],
      }),
    ],
  ];

  for (const [label, payload] of oversizedCases) {
    const res = await postOrder(payload);
    assert.equal(res.status, 400, `Expected 400 for ${label}, got ${res.status}`);
    const body = await res.json();
    assert.equal(typeof body.error, "string");
  }

  // Exact boundary values remain valid.
  const boundaryRes = await postOrder(
    validPayload({
      customerName: "a".repeat(100),
      address: "a".repeat(500),
      items: Array.from({ length: 50 }, (_, i) => ({
        name: `${"x".repeat(145)}-${i}`,
        price: 100,
        quantity: 99,
      })),
    })
  );
  assert.equal(boundaryRes.status, 201);
});

async function withIdempotencyServer(t, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-idempotency-"));
  const srv = createServer({
    ordersFilePath: path.join(dir, "orders.json"),
    orderRateLimit: false,
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => srv.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const srvBase = `http://127.0.0.1:${srv.address().port}`;
  const send = (body, headers = {}) =>
    fetch(`${srvBase}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  await fn({ base: srvBase, send });
}

test("POST /api/orders replays existing order for matching Idempotency-Key (#277)", async (t) => {
  await withIdempotencyServer(t, async ({ base: srvBase, send }) => {
    const key = "idem-order-key-001";
    const firstRes = await send(validPayload({ customerName: "Idempotent Buyer" }), {
      "Idempotency-Key": `  ${key}  `,
    });
    assert.equal(firstRes.status, 201);
    assert.equal(firstRes.headers.get("idempotent-replayed"), null);
    const firstOrder = await firstRes.json();
    assert.equal(firstRes.headers.get("location"), `/api/orders/${firstOrder.orderId}`);

    const beforeList = await (await fetch(`${srvBase}/api/orders`)).json();
    assert.equal(beforeList.count, 1);

    const replayRes = await send(validPayload({ customerName: "Idempotent Buyer" }), {
      "Idempotency-Key": key,
    });
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.headers.get("location"), `/api/orders/${firstOrder.orderId}`);
    assert.equal(replayRes.headers.get("idempotent-replayed"), "true");
    const replayOrder = await replayRes.json();
    assert.deepEqual(replayOrder, firstOrder);

    const afterList = await (await fetch(`${srvBase}/api/orders`)).json();
    assert.equal(afterList.count, 1);
  });
});

test("POST /api/orders creates distinct orders for distinct Idempotency-Key values (#277)", async (t) => {
  await withIdempotencyServer(t, async ({ send }) => {
    const firstRes = await send(validPayload({ customerName: "Key One" }), {
      "Idempotency-Key": "distinct-key-1",
    });
    const secondRes = await send(validPayload({ customerName: "Key Two" }), {
      "Idempotency-Key": "distinct-key-2",
    });

    assert.equal(firstRes.status, 201);
    assert.equal(secondRes.status, 201);
    const firstOrder = await firstRes.json();
    const secondOrder = await secondRes.json();
    assert.notEqual(firstOrder.orderId, secondOrder.orderId);
  });
});

test("POST /api/orders rejects blank or oversized Idempotency-Key headers with 400 (#277)", async (t) => {
  await withIdempotencyServer(t, async ({ send }) => {
    for (const invalidKey of ["", "   ", "k".repeat(129)]) {
      const res = await send(validPayload(), { "Idempotency-Key": invalidKey });
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: "Invalid Idempotency-Key header" });
    }

    // Exact 128-character key is accepted.
    const maxLenRes = await send(validPayload(), { "Idempotency-Key": "k".repeat(128) });
    assert.equal(maxLenRes.status, 201);
  });
});

test("POST /api/orders recreates order if cached Idempotency-Key order was deleted (#277)", async (t) => {
  await withIdempotencyServer(t, async ({ base: srvBase, send }) => {
    const key = "deleted-order-key";
    const firstRes = await send(validPayload({ customerName: "Ephemeral" }), {
      "Idempotency-Key": key,
    });
    assert.equal(firstRes.status, 201);
    const firstOrder = await firstRes.json();

    const delRes = await fetch(`${srvBase}/api/orders/${firstOrder.orderId}`, {
      method: "DELETE",
    });
    assert.equal(delRes.status, 200);

    const retryRes = await send(validPayload({ customerName: "Recreated" }), {
      "Idempotency-Key": key,
    });
    assert.equal(retryRes.status, 201);
    const retryOrder = await retryRes.json();
    assert.notEqual(retryOrder.orderId, firstOrder.orderId);
  });
});

// Uses its own server: the shared one has nearly spent its order rate limit by now.
async function startHistoryServer(t, orders = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-history-"));
  const filePath = path.join(dir, "orders.json");
  fs.writeFileSync(filePath, JSON.stringify({ orders }));
  const custom = createServer({ ordersFilePath: filePath, orderRateLimit: false });
  await new Promise((resolve) => custom.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => custom.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return `http://127.0.0.1:${custom.address().port}`;
}

test("GET /api/orders/:id/history returns the full status timeline (#326)", async (t) => {
  const customBase = await startHistoryServer(t);
  const headers = { "Content-Type": "application/json" };
  const createRes = await fetch(`${customBase}/api/orders`, {
    method: "POST",
    headers,
    body: JSON.stringify(validPayload()),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  const orderUrl = `${customBase}/api/orders/${created.orderId}`;

  const initial = await fetch(`${orderUrl}/history`);
  assert.equal(initial.status, 200);
  assert.deepEqual(await initial.json(), {
    orderId: created.orderId,
    currentStatus: "confirmed",
    history: [{ status: "confirmed", at: created.createdAt }],
  });

  const updated = [];
  for (const status of ["processing", "shipped"]) {
    const res = await fetch(orderUrl, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status }),
    });
    assert.equal(res.status, 200);
    updated.push(await res.json());
  }

  assert.deepEqual(await (await fetch(`${orderUrl}/history`)).json(), {
    orderId: created.orderId,
    currentStatus: "shipped",
    history: [
      { status: "confirmed", at: created.createdAt },
      { status: "processing", at: updated[0].updatedAt },
      { status: "shipped", at: updated[1].updatedAt },
    ],
  });
});

test("GET/HEAD /api/orders/:id/history support legacy orders without statusHistory (#326)", async (t) => {
  const createdAt = "2026-12-01T10:00:00.000Z";
  const customBase = await startHistoryServer(t, [
    { orderId: "ZT1", status: "confirmed", createdAt },
  ]);

  const get = await fetch(`${customBase}/api/orders/ZT1/history`);
  assert.equal(get.status, 200);
  assert.deepEqual(await get.json(), {
    orderId: "ZT1",
    currentStatus: "confirmed",
    history: [{ status: "confirmed", at: createdAt }],
  });

  const head = await fetch(`${customBase}/api/orders/ZT1/history`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.equal(head.headers.get("content-type"), get.headers.get("content-type"));
  assert.equal(head.headers.get("content-length"), get.headers.get("content-length"));
});

test("/api/orders/:id/history returns 400, 404 and 405 properly (#326)", async (t) => {
  const customBase = await startHistoryServer(t, [{ orderId: "ZT1", status: "confirmed" }]);

  const malformed = await fetch(`${customBase}/api/orders/%E0%A4%A/history`);
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: "Invalid order ID encoding" });

  const missing = await fetch(`${customBase}/api/orders/ZT404/history`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Order not found" });

  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const res = await fetch(`${customBase}/api/orders/ZT1/history`, { method });
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.get("allow"), "GET, HEAD");
    assert.deepEqual(await res.json(), { error: "Method Not Allowed" });
  }
});
