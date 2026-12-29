# Accessibility Guide

This guide documents Zentro's existing accessibility patterns and provides a
quick checklist so new contributions preserve keyboard, screen-reader, and
contrast support.

## 1. Document Structure & Landmarks

- Every page declares `<html lang="en">`.
- Keep one `<h1>` per page to maintain a clear heading hierarchy:
  - `index.html`: `<h1>Zentro</h1>` inside `<main class="login-box">`
  - `home.html`: `<h1>Shop Smarter With Zentro</h1>` inside `<main id="main-content" tabindex="-1">`
- Use semantic landmarks (`<nav>`, `<main>`, `<footer>`) and include the skip
  link before navigation on storefront pages:
  ```html
  <a href="#main-content" class="skip-link">Skip to main content</a>
  ```
- Styling for `.skip-link` and `.skip-link:focus` lives in `style.css`.

## 2. Dialogs, Drawers & Focus Management

Zentro's cart drawer (`#cart-sidebar`) and product modal (`#product-popup`)
in `home.html` follow the dialog pattern:

```html
<div id="cart-sidebar" role="dialog" aria-modal="true" aria-labelledby="cart-title" aria-hidden="true">
```

When opening or closing a dialog in `script.js`:

1. Save the element that triggered the dialog (`document.activeElement`) before opening.
2. Set `aria-hidden="false"` on open and move focus into the dialog (for example, the close button).
3. Trap `Tab` and `Shift+Tab` inside the visible focusable elements using `getModalFocusableElements(dialog)`.
4. Close the dialog on `Escape`.
5. Set `aria-hidden="true"` on close and restore focus to the saved trigger element if it is still connected to the DOM.

## 3. Live Regions & Status Announcements

Use the existing live regions for dynamic updates instead of silent DOM changes:

| Selector | Attributes | Purpose |
| --- | --- | --- |
| `#toast` (`home.html`) | `role="status" aria-live="polite" aria-atomic="true"` | Transient feedback (e.g., item added to cart) |
| `#cart-count` (`home.html`) | `aria-live="polite"` | Cart badge count updates |
| `#search-status` (`home.html`) | `class="sr-only" role="status" aria-live="polite" aria-atomic="true"` | Search result count announcements |
| `#no-results` (`home.html`) | `role="status"` | Empty search results message |
| `#login-error` (`index.html`) | `role="alert" aria-live="assertive"` | Login validation errors |

## 4. Forms, Buttons, Images & Decorative Elements

- Pair every form control with a visible label or a `.sr-only` `<label for="...">` (for example, `#searchInput` in `home.html`, `#nameInput` and `#phoneInput` in `index.html`).
- Use explicit `type="button"` on non-submit buttons (such as the cart button and modal close buttons).
- Provide descriptive `aria-label` values on icon-only controls (e.g., `aria-label="Open cart"`, `aria-label="Close"`).
- Mark purely decorative visuals (particles, ambient glow, avatar decoration, redundant badges) with `aria-hidden="true"`.
- Give star ratings a concise text summary via `role="img"` and `aria-label` (e.g., `Rated 4.8 out of 5 from 128 reviews`).
- Preserve visible `:focus-visible` outlines (such as `2px solid #00c2ff` with `outline-offset: 3px` in `style.css`).

## 5. Five-Minute Manual Keyboard Checklist

Before opening a UI pull request, navigate the changed flow using only the keyboard:

- [ ] **`Tab` on page load (`home.html`):** the `.skip-link` becomes visible and moves focus to `#main-content` when activated.
- [ ] **`Tab` / `Shift+Tab`:** focus order follows visual reading order and every interactive element shows a visible focus ring.
- [ ] **`Enter` / `Space`:** buttons and links activate without requiring a mouse.
- [ ] **Cart drawer & product modal:** opening moves focus inside the dialog; `Tab` / `Shift+Tab` wrap within the dialog and do not leak to background elements.
- [ ] **`Escape`:** closes open dialogs and restores focus to the trigger button.
- [ ] **Forms & search:** submitting invalid login input updates `#login-error`; typing in `#searchInput` updates `#search-status`.

## 6. Local Checks

Run the repository checks before submitting a PR:

```bash
npm run validate
npm test
git diff --check
```
