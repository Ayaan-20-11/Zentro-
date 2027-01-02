# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Added side-by-side comparison of up to 3 products, with a sticky compare bar and modal (#43).
- Added a Node.js backend server and JSON API endpoints for health checks, products, categories, related products, and catalog statistics.
- Added product search highlighting and improved catalog interactions.
- Added a free-shipping progress indicator and a quick-view quantity selector.
- Added API documentation and a branded 404 page.
- Added cross-tab cart synchronization.
- Added static asset caching with ETag and Cache-Control support.

### Fixed
- Improved cart and checkout handling, including empty-cart states and quantity validation.
- Improved form validation, keyboard navigation, modal accessibility, and focus management.
- Added safeguards for malformed cart, order, and product data.
- Improved storage handling to prevent invalid localStorage data from crashing the application.
- Fixed cart and order rendering so product names are displayed safely as text.
- Improved shipping progress accessibility and product filtering behavior.

### Security
- Added safe parsing and validation of cart and order data retrieved from localStorage.
- Replaced unsafe HTML interpolation of cart and order item names with safe DOM text rendering.
- Added safeguards against malformed input and unsafe data handling in cart-related functionality.