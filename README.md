# Mana Ruchulu storefront

A React, TypeScript, Vite, and Tailwind storefront built around the existing Mana Ruchulu menu and food photography.

## Run locally

```sh
npm install
npm run dev
```

The first development start optimizes the source photographs into compressed, resized JPEGs under `public/images/`. The source files in `images/` are kept unchanged. Image preparation currently uses Windows PowerShell and System.Drawing. Build the production site with `npm run build`; preview it with `npm run preview`.

## GitHub Pages

The `main` branch deploys automatically to `https://poluarunkumar627.github.io/mana-ruchulu/` through `.github/workflows/deploy-pages.yml`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The workflow builds on Windows because image optimization uses PowerShell. The build creates static entry files for every app route (including product pages) so direct links return successfully, and publishes a `404.html` fallback for unknown routes. Run `npm run build:github-pages` to create the project-path production build locally.

## Routes

- `/` — home
- `/menu` and `/menu/:productId` — searchable, filterable menu and product details
- `/about` — about the brand
- `/kitchens` — Hyderabad service information and city selector
- `/contact` — validated contact form preview
- `/cart`, `/checkout`, `/confirmation` — persistent basket and explicitly non-ordering checkout preview
- `/privacy`, `/terms` — demo data and service disclosures

## Before launch

This is a front-end storefront. It does not submit orders or contact forms, calculate delivery or taxes, verify service coverage, or accept payments. Connect and test those services before describing the site as an ordering experience. Confirm every business detail, menu price, product image, opening hour, privacy/terms copy, and social profile with the business. Update the assumed GitHub Pages URL in `public/robots.txt` and `public/sitemap.xml` if you connect a custom domain.
