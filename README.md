<div align="center">

<img src="assets/zentro-banner.svg" width="100%" alt="Zentro — India's Next Shopping Experience" />

# 🛒 Zentro

<a href="https://github.com/Ayaan-20-11/Zentro-">
  <img src="https://readme-typing-svg.demolab.com?font=Poppins&weight=600&size=20&duration=3000&pause=1000&color=00C2FF&background=0F172A&center=true&vCenter=true&width=640&height=44&lines=India%27s+Next+Shopping+Experience;Dark+Glassmorphic+E-Commerce+Prototype;HTML5+%E2%80%A2+CSS3+%E2%80%A2+Vanilla+JavaScript;Open-Source+%26+Beginner-Friendly" alt="Zentro animated typing tagline" />
</a>

**A dark, glassmorphic static e-commerce storefront prototype — built with HTML5, CSS3, and Vanilla JavaScript.**

> **Project Status:** Early-Stage Frontend Prototype — storefront flows run client-side using hardcoded HTML and browser `localStorage`. An optional, zero-dependency Node.js server also provides product and Orders JSON APIs. The project does not yet include a database, authentication, or real payment integration.

[![License: MIT](https://img.shields.io/badge/License-MIT-00c2ff?style=flat-square&labelColor=0f172a)](LICENSE)
[![Status: Frontend Prototype](https://img.shields.io/badge/Status-Frontend%20Prototype-312e81?style=flat-square&labelColor=0f172a)](https://github.com/Ayaan-20-11/Zentro-)
[![GitHub Stars](https://img.shields.io/github/stars/Ayaan-20-11/Zentro-?style=flat-square&labelColor=0f172a&color=00c2ff)](https://github.com/Ayaan-20-11/Zentro-/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/Ayaan-20-11/Zentro-?style=flat-square&labelColor=0f172a&color=7c3aed)](https://github.com/Ayaan-20-11/Zentro-/network/members)
[![GitHub Issues](https://img.shields.io/github/issues/Ayaan-20-11/Zentro-?style=flat-square&labelColor=0f172a&color=00c2ff)](https://github.com/Ayaan-20-11/Zentro-/issues)
[![Good First Issues](https://img.shields.io/github/issues/Ayaan-20-11/Zentro-/good%20first%20issue?style=flat-square&labelColor=0f172a&color=312e81&label=good%20first%20issues)](https://github.com/Ayaan-20-11/Zentro-/issues?q=is%3Aopen+label%3A%22good+first+issue%22)
[![Pull Requests Welcome](https://img.shields.io/badge/PRs-welcome-00c2ff?style=flat-square&labelColor=0f172a)](CONTRIBUTING.md)
[![Join Zentro Discord](https://img.shields.io/badge/Discord-Join%20Community-5865F2?style=flat-square&logo=discord&logoColor=white&labelColor=0f172a)](https://discord.gg/WnwdJS3HY)

<br />

<a href="https://discord.gg/WnwdJS3HY">
  <img src="https://img.shields.io/badge/Join%20the%20Official%20Zentro%20Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Join the Official Zentro Discord Server" />
</a>

**Contributors & SWoC 2027 participants — [join our Discord server](https://discord.gg/WnwdJS3HY) to get help, share PRs, and build Zentro together!**

[Community](#join-our-discord-community) • [About](#about-zentro) • [Features](#features) • [Getting Started](#getting-started) • [Limitations](#current-limitations) • [Roadmap](#planned-roadmap) • [Contributing](#contributing)

</div>

---

## Join Our Discord Community

> [!IMPORTANT]
> **New contributor or participating in SWoC 2027? Join the official Zentro Discord server!**
>
> [![Join Zentro on Discord](https://img.shields.io/badge/Join%20Zentro%20Discord-discord.gg%2FWnwdJS3HY-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/WnwdJS3HY)
>
> Connect directly with maintainers and fellow contributors:
> - **`#general-discussion`** — Introduce yourself and chat with the community
> - **`#swoc-2027`** — Social Winter of Code 2027 updates, timelines, and Q&A
> - **`#pull-request-discussion`** — Share your PR links for faster reviews and feedback
> - **`#help-and-support`** — Get help with Git, local setup, tests, or coding questions
> - **`#dev-call`** & **General** voice — Join developer calls and live collaboration

---

## About Zentro

**Zentro** (*"India's Next Shopping Experience"*) is an early-stage e-commerce web prototype designed around a dark slate (`#0f172a`) and electric cyan (`#00c2ff`) glassmorphic aesthetic.

The project demonstrates a complete client-side shopping journey across four connected pages:

1. **Interactive Entry (`index.html`)** — A glassmorphic welcome screen featuring an animated **Zentro Bot** mascot that reacts to user focus and typing.
2. **Storefront (`home.html`)** — A dark-themed storefront with live title search, animated stats counters, 16 product cards priced in INR (`₹`), a product quick-view modal, and a slide-out cart sidebar.
3. **Mock Checkout (`checkout.html`)** — A simulated checkout screen that captures order confirmation state locally.
4. **Order Confirmation (`success.html`)** — A receipt view summarizing the most recent simulated order from `localStorage`.

The optional Node.js server additionally exposes JSON APIs for product catalog access and order management. These APIs are documented separately and are not yet integrated into the storefront's mock checkout flow.

---

## Screenshots / Preview

Actual captures of the Zentro prototype running locally in a desktop browser (`index.html` → `home.html` → `checkout.html` → `success.html`):

| Landing Page (`index.html`) | Storefront & Product Catalog (`home.html`) |
| :---: | :---: |
| ![Zentro Landing Page](screenshots/landing-page.png) | ![Zentro Storefront](screenshots/storefront.png) |
| *Glassmorphic entry screen with the interactive Zentro Bot mascot and client-side form.* | *Sticky navbar with live search, animated stats, and 16-card dark storefront.* |

| Mock Checkout (`checkout.html`) | Order Confirmation (`success.html`) |
| :---: | :---: |
| ![Zentro Checkout](screenshots/checkout.png) | ![Zentro Order Confirmation](screenshots/order-confirmation.png) |
| *Simulated checkout form populated with demo values before placing an order.* | *Client-side receipt showing generated Order ID and `localStorage` order summary.* |

---

## Features

Zentro distinguishes clearly between **implemented client-side UI features** and **simulated prototype flows**:

### Implemented (Client-Side)

- **Multi-Page Storefront:** Four linked HTML pages (`index.html` → `home.html` → `checkout.html` → `success.html`) connected via browser navigation and `localStorage`.
- **Product Catalog:** 16 hardcoded product cards in `home.html` with product imagery, titles, and INR (`₹`) pricing.
- **Live Product Search:** Real-time, case-insensitive title filtering via `searchProducts()` in `home.html`.
- **Product Quick-View Modal:** Clicking any product card opens `#product-popup` with its title, image, price, and an **Add To Cart** button.
- **Shopping Cart with `localStorage` Persistence:** Slide-out `#cart-sidebar` that persists items across page reloads via `localStorage.getItem("cart")`.
- **Quantity Management:** Increment (`+`), decrement (`-`, removing items at `0`), clear cart (`Reset`), live navbar item count badge, and formatted total calculation (`₹`).
- **Free Delivery Progress Bar:** Cart sidebar shows how much more is needed to reach `₹5,000` for free delivery, with an animated progress bar that turns green once unlocked.
- **UI Animations & Dark Glassmorphic Design:**
  - Animated Zentro Bot (floating loop, blinking eyes, input focus/typing tilt), floating background particles, and cursor-follow glow on `index.html`.
  - Scroll reveal transitions (`.reveal`), card hover lift, `IntersectionObserver`-triggered stats counters (`10K+`, `500+`, `24/7`), and slide-in toast notifications on `home.html`.

### Simulated / Prototype Flows

- **Entry Screen (`index.html`):** Checks that Full Name is non-empty and Mobile Number has 10 digits, saves `userName` and `userPhone` to `localStorage`, and navigates to `home.html` (no OTP, password, or server verification).
- **Mock Checkout & Order Confirmation (`checkout.html` → `success.html`):** Moves `cart` to `lastOrder` in `localStorage`, clears `cart`, and renders a client-generated `ZT` order ID alongside a static delivery date on `success.html`. A demo-only payment method selector (Cash on Delivery, Demo UPI, Demo Card) saves the choice as `lastPaymentMethod`, and `success.html` shows it; no real payment is processed.

---

## Technology Stack

| Layer | Technology | Usage in Zentro |
| :--- | :--- | :--- |
| **Markup** | HTML5 | Semantic/static page structure across 4 HTML files |
| **Styling** | CSS3 | `style.css` + inline `<style>` blocks (dark glassmorphism, keyframe animations) |
| **Logic** | Vanilla JavaScript (ES6+) | `script.js` + inline `<script>` blocks (DOM updates, search, cart state) |
| **Persistence** | Browser `localStorage` | Stores `userName`, `userPhone`, `cart`, `customerName`, and `lastOrder` |
| **Backend (Optional)** | Node.js | Zero-dependency server providing static files and JSON API endpoints |
| **Order Storage (Optional)** | Local JSON file | Stores Orders API records in `server/data/orders.json` |
| **Typography** | [Google Fonts](https://fonts.google.com/specimen/Poppins) | `Poppins` font family loaded via CDN |
| **Product Images** | [Unsplash](https://unsplash.com/) | External product card image URLs in `home.html` |

---

## Project Structure

```text
Zentro-/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.yml           # Bug report form template
│   │   ├── config.yml               # Issue chooser configuration
│   │   ├── documentation.yml        # Documentation issue template
│   │   └── feature_request.yml      # Feature proposal template
│   └── PULL_REQUEST_TEMPLATE.md     # Standard pull request checklist
├── .vscode/
│   └── settings.json                # VS Code Live Server port configuration (5501)
├── .gitignore                       # Ignores OS metadata, temp/env/log files, and unused media
├── CODE_OF_CONDUCT.md               # Contributor Covenant v2.1 standards
├── CONTRIBUTING.md                  # Fork/branch/test/PR workflow for contributors
├── LICENSE                          # MIT License
├── README.md                        # Project overview and documentation
├── SECURITY.md                      # Security status and private vulnerability reporting
├── SUPPORT.md                       # Where to ask questions and report issues
├── docs/
│   ├── API.md                       # Product and general JSON API documentation
│   └── ORDERS_API.md                # Orders API endpoints, payloads, responses, and examples
├── index.html                       # Entry / simulated login page with Zentro Bot
├── home.html                        # Main storefront, 16 product cards, search, modal, cart
├── checkout.html                    # Mock checkout form
├── success.html                     # Client-side order confirmation page
├── style.css                        # Shared styles for cart sidebar, modal, reveal, footer, toast
├── script.js                        # User greeting, cart sidebar toggle, scroll reveal
├── server/
│   ├── server.mjs                   # Zero-dependency Node.js server (static files + JSON API)
│   ├── products.mjs                 # Product catalog served by GET /api/products
│   └── orders-store.mjs             # JSON-backed Orders API persistence
├── background.jpg                   # Background artwork used in index.html
├── hero-bg.jpg                      # Hero background artwork used in home.html
└── screenshots/                     # Application preview screenshots used in README.md
    ├── landing-page.png
    ├── storefront.png
    ├── checkout.png
    └── order-confirmation.png
```

---

## Getting Started

### Prerequisites

For the static storefront, you only need:

- [Git](https://git-scm.com/)
- A modern web browser (Chrome, Brave, Firefox, Safari, or Edge)
- [Visual Studio Code](https://code.visualstudio.com/) with **Live Server** (`ritwickdey.LiveServer`), *or* Python 3

To run the optional JSON API server, you also need [Node.js](https://nodejs.org/) with npm.

### 1. Clone the Repository

```bash
git clone https://github.com/Ayaan-20-11/Zentro-.git
cd Zentro-
```

### 2. Run Locally

- **Option A — VS Code Live Server (Recommended):**
  1. Open the cloned `Zentro-` folder in VS Code.
  2. [`.vscode/settings.json`](.vscode/settings.json) preconfigures Live Server to port `5501`.
  3. Open `index.html` and click **Go Live** (or right-click `index.html` → **Open with Live Server**).

- **Option B — Python Built-In HTTP Server:**

  ```bash
  python3 -m http.server 5501
  ```

  Then open [`http://localhost:5501/index.html`](http://localhost:5501/index.html) in your browser.

- **Option C — Built-In Node.js Server (static pages + JSON API):**

  ```bash
  npm start
  ```

  Serves the storefront and the API below on [`http://localhost:5501`](http://localhost:5501). Set `PORT` to use another port (for example `PORT=3000 npm start`). No `npm install` is needed. The static pages still work without this server.

### 3. Navigate the Prototype

Start at `index.html` (enter any name and 10-digit number) → browse, search, quick-view, and add products to your cart on `home.html` → proceed to `checkout.html` → view the simulated confirmation on `success.html`.

### 4. Try the JSON API (optional)

With `npm start` running:

- Full product API reference: [`docs/API.md`](docs/API.md)
- Full Orders API reference: [`docs/ORDERS_API.md`](docs/ORDERS_API.md)

| Endpoint | Description |
| :--- | :--- |
| `GET /api/health` | `200` with `{ "status": "ok", "service": "zentro", "timestamp": "<ISO>" }` |
| `GET /api/products` | `200` with `{ "count": <n>, "products": [...] }`. Optional `?q=<term>` (case-insensitive name match), `?category=<name>`, `?minPrice=<n>`, `?maxPrice=<n>`, and `?sort=price_asc\|price_desc\|name_asc\|name_desc` filters, which can be combined. Optional `?page=<n>` and `?limit=<n>` (whole numbers >= 1) paginate the filtered list and add `total`, `page`, `limit` and `totalPages` to the response; invalid values return `400` |
| `GET /api/products/price-range` | `200` with `{ "count": <n>, "categories": [{ "category": "<category>", "count": <n>, "minPrice": <n>, "maxPrice": <n>, "averagePrice": <n> }] }` sorted alphabetically from the active catalog (empty catalog returns `{ "count": 0, "categories": [] }`) |
| `GET /api/products/:id` | `200` with one product (for example `/api/products/macbook-air`), or `404` with `{ "error": "Product not found" }` |
| `GET /api/categories` | `200` with `{ "count": <n>, "categories": [{ "name": "<category>", "count": <n> }] }` sorted alphabetically from the active catalog (empty catalog returns `{ "count": 0, "categories": [] }`) |
| `GET /api/stats` | `200` with live catalog statistics `{ "totalProducts": <n>, "totalCategories": <n>, "minPrice": <n\|null>, "maxPrice": <n\|null>, "averagePrice": <n\|null> }` (prices are `null` for an empty catalog) |
| `POST /api/orders` | Creates an order after validating the request payload. Returns `201` with the created order and a `Location` header. |
| `GET/HEAD /api/orders` | Retrieves orders, optionally filtered by phone number or paginated using `page` and `limit`. Returns `200`. |
| `GET/HEAD /api/orders/:id` | Retrieves a specific order by its ID. Returns `200` if found or `404` if it does not exist. |

Example product API requests:

```bash
curl http://localhost:5501/api/health
curl "http://localhost:5501/api/products?q=watch"
curl http://localhost:5501/api/products/macbook-air
curl http://localhost:5501/api/categories
curl http://localhost:5501/api/stats
```

For Orders API request examples, payload requirements, response formats, validation errors, and storage details, see [`docs/ORDERS_API.md`](docs/ORDERS_API.md).

Unknown API routes return `404`. Unsupported HTTP methods return `405` with an `Allow` header listing the methods supported by that route. The server only serves the storefront pages and assets (not `package.json`, `tests/`, `.git/` and so on) and rejects path-traversal attempts such as `/../package.json` with `403`.

---

## Current Limitations

Because Zentro is an early-stage frontend prototype, the following limitations apply today:

- **Minimal Backend, No Database:** The optional `npm start` server provides static files, a read-only product API, and a JSON-backed Orders API. Orders API data is stored locally in `server/data/orders.json`, which is gitignored. There is no database or multi-user persistence. All storefront state (`cart`, `lastOrder`, `userName`, `userPhone`) continues to live in browser `localStorage` and is neither synced across devices nor isolated per user.
- **No Integration Between Mock Checkout and Orders API:** `checkout.html` still uses the client-side mock flow and does not submit orders to `POST /api/orders`.
- **No Real Authentication or OTP Verification:** `index.html` accepts any non-empty name and 10-digit number; `home.html`, `checkout.html`, and `success.html` are directly accessible without a verified session.
- **No Real Payment Gateway:** No payment integration, tax/shipping calculation, or payment processing exists.
- **Mock Checkout Behavior:** `checkout.html` does not display the cart summary or totals, performs no input validation, and discards the Address and Phone fields. `success.html` generates a new random `ZT` order ID on refresh and shows a hardcoded estimated delivery date.
- **Storefront Product & Order Data:** All 16 products are hardcoded in `home.html` with no categories, filters, sorting, or dedicated product pages. The wishlist (`❤️`) and profile (`👤`) navbar icons are currently static placeholders.
- **No Production-Grade Security:** Client-side prices can be altered in DevTools, and `home.html` / `success.html` currently interpolate `localStorage` fields with `innerHTML`. The optional Orders API is a local prototype API, not a production order-processing system. Do not deploy this prototype with sensitive user data or real transactions.

---

## Planned Roadmap

Planned milestones as Zentro evolves from a static prototype toward a full e-commerce application:

- **UI/UX Improvements**
  - Fix mobile responsiveness across `index.html`, `checkout.html`, `success.html`, `.stats`, and `#cart-sidebar`.
  - Add missing image `alt` attributes, form `<label>` associations, keyboard navigation, and deduplicate CSS/JS.
  - Replace unsafe `innerHTML` interpolation of `localStorage` values with safe DOM text rendering.
- **Shopping Experience**
  - Fix cart edge cases (repeat-add toast notification, empty-cart state after decrementing to zero, per-item remove button, empty search state).
  - Implement functional wishlist (`❤️`) and user profile (`👤`) views.
- **Product Catalog Improvements**
  - Move the 16 hardcoded HTML cards into a structured JS/JSON data model.
  - Add product categories, price/category filtering, sorting, and dedicated product detail views with descriptions and variants.
- **Backend & Database**
  - Introduce database-backed persistence for products, user carts, and order history, with server-side price/total verification and integration between the storefront and Orders API.
- **Authentication**
  - Implement real user authentication (such as Phone OTP or Email/Password), protected checkout/profile routes, and logout.
- **Payments & Order Management**
  - Integrate sandboxed payment processing, checkout validation, persistent order IDs, and order tracking.
- **Testing & Production Readiness**
  - Optimize local and remote media assets, add automated browser/unit tests, configure linting/CI, and prepare production hosting.

---

## Contributing

Contributions from both experienced developers and first-time open-source contributors are warmly welcomed!

- **Join our Discord community first:** Hop into the [Official Zentro Discord](https://discord.gg/WnwdJS3HY) (`#general-discussion`, `#swoc-2027`, `#pull-request-discussion`, and `#help-and-support`) to connect with maintainers and fellow contributors.
- Please read [`CONTRIBUTING.md`](CONTRIBUTING.md) for the fork, branch, manual testing, and pull request workflow.
- All participants are expected to follow our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
- **Discuss substantial changes first:** Before implementing large features, architectural refactors, or new dependencies, please [open an issue](https://github.com/Ayaan-20-11/Zentro-/issues/new/choose) to align with the maintainer.
- **Report bugs or request features:** Use our [Issue Templates](https://github.com/Ayaan-20-11/Zentro-/issues/new/choose).
- **Submit changes:** Open a [Pull Request](https://github.com/Ayaan-20-11/Zentro-/pulls) targeting `main` and complete [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).
- See [CHANGELOG.md](CHANGELOG.md) for project updates.

---

## Security

Zentro is currently an early-stage prototype without production security controls. **Please do not disclose security vulnerabilities in public issues or pull requests.**

See [`SECURITY.md`](SECURITY.md) for supported status and instructions on reporting vulnerabilities privately.

---

## Support

Need help running Zentro locally or have a question about the codebase? Ask live in **`#help-and-support`** on our [Official Zentro Discord](https://discord.gg/WnwdJS3HY), check [`SUPPORT.md`](SUPPORT.md), or search [existing GitHub Issues](https://github.com/Ayaan-20-11/Zentro-/issues) before opening a new one.

---

## Contributors

Thanks to everyone who has contributed to Zentro!

[View all contributors](https://github.com/Ayaan-20-11/Zentro-/graphs/contributors)

[![Contributors](https://contrib.rocks/image?repo=Ayaan-20-11/Zentro-)](https://github.com/Ayaan-20-11/Zentro-/graphs/contributors)

---

## License

This project is licensed under the **MIT License** — see the [`LICENSE`](LICENSE) file for details.

---

## Acknowledgements

- **Author & Maintainer:** [Ayaan Kapoor](https://github.com/Ayaan-20-11)
- **Typography:** [Poppins](https://fonts.google.com/specimen/Poppins) via Google Fonts
- **Product Photography:** [Unsplash](https://unsplash.com/)
- **Community Standards:** [Contributor Covenant v2.1](https://www.contributor-covenant.org/)

---

<div align="center">
  <img src="assets/zentro-footer.svg" width="100%" alt="Built by the Zentro Open-Source Community" />
</div>
