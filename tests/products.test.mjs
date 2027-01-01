import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { products } from "../server/products.mjs";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

test("products catalog and every entry are deeply frozen (#184)", () => {
  assert.equal(Object.isFrozen(products), true);
  assert.ok(products.length > 0);
  for (const product of products) {
    assert.equal(Object.isFrozen(product), true, `Expected ${product?.id} to be frozen`);
  }
});

test("products have unique kebab-case IDs and valid normalized fields (#184)", () => {
  const seenIds = new Set();

  for (const product of products) {
    assert.equal(typeof product.id, "string");
    assert.match(product.id, SLUG_RE);
    assert.equal(seenIds.has(product.id), false, `Duplicate product id: ${product.id}`);
    seenIds.add(product.id);

    assert.equal(typeof product.name, "string");
    assert.ok(product.name.length > 0 && product.name === product.name.trim(), `Invalid name on ${product.id}`);

    assert.ok(
      Number.isSafeInteger(product.price) && product.price > 0,
      `Expected positive safe integer price on ${product.id}`
    );

    assert.equal(typeof product.category, "string");
    assert.ok(
      product.category.length > 0 && product.category === product.category.trim().toLowerCase(),
      `Invalid category on ${product.id}`
    );

    assert.equal(typeof product.image, "string");
    const parsedUrl = new URL(product.image);
    assert.equal(parsedUrl.protocol, "https:");
  }
});

test("products catalog stays in sync with names, prices, and images in home.html (#184)", () => {
  const html = fs.readFileSync(new URL("../home.html", import.meta.url), "utf8");
  const cardRegex =
    /<div class="card product-card">([\s\S]*?)<\/div>\s*<\/div>/g;

    const htmlProducts = [...html.matchAll(cardRegex)].map((match) => {
    const card = match[1];
    const name = card.match(/<h3[^>]*>[\s\S]*?<button[^>]*>(.*?)<\/button>/)?.[1];
    const price = card.match(/onclick="addToCart\('[^']+',(\d+),this\)"/)?.[1];
    const displayedPrice = card.match(/<div class="price">₹([\d,]+)<\/div>/)?.[1];
    const image = card.match(/<img[^>]+src="([^"]+)"/)?.[1];

    return {
      name,
      price: Number(price),
      displayedPrice: Number(displayedPrice?.replaceAll(",", "")),
      image,
    };
  });

  assert.equal(htmlProducts.length, products.length);
  for (let i = 0; i < products.length; i += 1) {
    assert.equal(products[i].name, htmlProducts[i].name);
    assert.equal(products[i].price, htmlProducts[i].price);
    assert.equal(products[i].price, htmlProducts[i].displayedPrice);
    assert.equal(products[i].image, htmlProducts[i].image);
  }
});