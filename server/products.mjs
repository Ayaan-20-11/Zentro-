// Product catalog served by the backend (GET /api/products).
//
// This mirrors the 16 product cards hardcoded in home.html. `id` is a stable
// URL-safe slug and `category` is used by the ?category= filter; neither
// exists in the HTML yet. Prices are plain numbers in INR (rupees).
// When data/products.json lands (issue #88), this module can load it instead.

export const products = Object.freeze(
  [
    {
      id: "iphone-16",
      name: "iPhone 16",
      price: 79999,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9",
    },
    {
      id: "smart-watch",
      name: "Smart Watch",
      price: 4999,
      category: "watches",
      image: "https://images.unsplash.com/photo-1546868871-7041f2a55e12",
    },
    {
      id: "headphones",
      name: "Headphones",
      price: 2999,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e",
    },
    {
      id: "sneakers",
      name: "Sneakers",
      price: 5499,
      category: "footwear",
      image: "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a",
    },
    {
      id: "apple-watch",
      name: "Apple Watch",
      price: 34999,
      category: "watches",
      image: "https://images.unsplash.com/photo-1624096104992-9b4fa3a279dd",
    },
    {
      id: "nike-shoes",
      name: "Nike Shoes",
      price: 6999,
      category: "footwear",
      image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff",
    },
    {
      id: "laptop",
      name: "Laptop",
      price: 59999,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1770278881151-7cd11eb115b0",
    },
    {
      id: "camera",
      name: "Camera",
      price: 45999,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f",
    },
    {
      id: "gaming-mouse",
      name: "Gaming Mouse",
      price: 1999,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7",
    },
    {
      id: "mechanical-keyboard",
      name: "Mechanical Keyboard",
      price: 3499,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1618384887929-16ec33fab9ef",
    },
    {
      id: "macbook-air",
      name: "MacBook Air",
      price: 99999,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1717865499857-ec35ce6e65fa",
    },
    {
      id: "bluetooth-speaker",
      name: "Bluetooth Speaker",
      price: 2499,
      category: "electronics",
      image: "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1",
    },
    {
      id: "sunglasses",
      name: "Sunglasses",
      price: 1499,
      category: "fashion",
      image: "https://images.unsplash.com/photo-1572635196237-14b3f281503f",
    },
    {
      id: "t-shirt",
      name: "T-Shirt",
      price: 799,
      category: "fashion",
      image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab",
    },
    {
      id: "running-shoes",
      name: "Running Shoes",
      price: 5499,
      category: "footwear",
      image: "https://images.unsplash.com/photo-1597892657493-6847b9640bac",
    },
    {
      id: "luxury-watch",
      name: "Luxury Watch",
      price: 12999,
      category: "watches",
      image: "https://images.unsplash.com/photo-1670177257750-9b47927f68eb",
    },
  ].map((product) => Object.freeze(product))
);
