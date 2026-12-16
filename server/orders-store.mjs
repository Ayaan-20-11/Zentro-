// JSON-backed order persistence for the Orders API (#92).
//
// Default file: server/data/orders.json (gitignored). Tests should pass a
// path under os.tmpdir() so the working tree stays clean.

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ORDERS_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "data",
  "orders.json",
);

function emptyStore() {
  return { orders: [] };
}

export function createOrdersStore(options = {}) {
  const filePath = path.resolve(options.filePath || DEFAULT_ORDERS_PATH);

  function ensureParentDir() {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }

  function readOrders() {
    let raw;
    try {
      raw = fs.readFileSync(filePath, "utf8");
    } catch (err) {
      if (err && err.code === "ENOENT") return emptyStore();
      throw err;
    }

    if (!raw.trim()) return emptyStore();

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return emptyStore();
    }

    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.orders)) {
      return emptyStore();
    }

    return { orders: parsed.orders };
  }

  function writeOrders(store) {
    ensureParentDir();
    const payload = `${JSON.stringify({ orders: store.orders }, null, 2)}\n`;
    // Keep the snapshot on the same filesystem so rename can replace it atomically.
    const tempPath = `${filePath}.${randomUUID()}.tmp`;
    const fd = fs.openSync(tempPath, "wx", 0o600);
    try {
      try {
        fs.writeFileSync(fd, payload, "utf8");
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tempPath, filePath);
    } catch (err) {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // A cleanup error should not hide the original save failure.
      }
      throw err;
    }
  }

  function listOrders() {
    // Most recent first.
    return [...readOrders().orders].reverse();
  }

  function getOrderById(orderId) {
    if (typeof orderId !== "string" || !orderId) return null;
    return readOrders().orders.find((order) => order && order.orderId === orderId) || null;
  }

  function createOrder(order) {
    const store = readOrders();
    store.orders.push(order);
    writeOrders(store);
    return order;
  }

  function updateOrderStatus(orderId, status) {
    if (typeof orderId !== "string" || !orderId) return null;
    const store = readOrders();
    const index = store.orders.findIndex((order) => order && order.orderId === orderId);
    if (index === -1) return null;
    const updated = {
      ...store.orders[index],
      status,
      updatedAt: new Date().toISOString(),
    };
    store.orders[index] = updated;
    writeOrders(store);
    return updated;
  }

  function deleteOrder(orderId) {
    if (typeof orderId !== "string" || !orderId) return null;
    const store = readOrders();
    const index = store.orders.findIndex((order) => order && order.orderId === orderId);
    if (index === -1) return null;
    const [removed] = store.orders.splice(index, 1);
    writeOrders(store);
    return removed;
  }

  return {
    filePath,
    listOrders,
    getOrderById,
    createOrder,
    updateOrderStatus,
    deleteOrder,
  };
}
