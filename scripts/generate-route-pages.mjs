import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const root = process.cwd();
const outputDirectory = resolve(root, "dist");
const indexFile = resolve(outputDirectory, "index.html");
const sourceFile = await readFile(resolve(root, "src/data.ts"), "utf8");
const products = [...sourceFile.matchAll(
  /\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*description:\s*"([^"]+)"/g,
)].map(([, id, name, description]) => ({ id, name, description }));
const productIds = products.map(({ id }) => id);

if (productIds.length === 0 || productIds.some((id) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) {
  throw new Error("Could not read valid product route IDs from src/data.ts.");
}

if (new Set(productIds).size !== productIds.length) {
  throw new Error("Product route IDs in src/data.ts must be unique.");
}

const routes = [
  "/about",
  "/admin",
  "/cart",
  "/checkout",
  "/confirmation",
  "/contact",
  "/kitchens",
  "/menu",
  "/privacy",
  "/terms",
  ...productIds.map((id) => `/menu/${id}`),
];

const siteUrl = "https://poluarunkumar627.github.io/mana-ruchulu";
const pageMetadata = new Map([
  ["/", {
    title: "Mana Ruchulu | Good Food, Beautifully Crafted",
    description: "Fresh, homestyle Indian food, thoughtfully prepared by Mana Ruchulu.",
  }],
  ["/about", {
    title: "Our Story | Mana Ruchulu",
    description: "Learn about the care and homestyle cooking behind Mana Ruchulu.",
  }],
  ["/admin", {
    title: "Staff Portal | Mana Ruchulu",
    description: "Secure staff portal for Mana Ruchulu operations.",
  }],
  ["/cart", {
    title: "Your Cart | Mana Ruchulu",
    description: "Review your Mana Ruchulu basket.",
  }],
  ["/checkout", {
    title: "Order via WhatsApp | Mana Ruchulu",
    description: "Review your order request and continue to WhatsApp to contact Mana Ruchulu.",
  }],
  ["/contact", {
    title: "Contact | Mana Ruchulu",
    description: "Get in touch with the Mana Ruchulu team in Hyderabad.",
  }],
  ["/confirmation", {
    title: "Order Preview | Mana Ruchulu",
    description: "Your demo checkout summary from Mana Ruchulu.",
  }],
  ["/kitchens", {
    title: "Our Kitchen | Mana Ruchulu",
    description: "Learn about Mana Ruchulu's Hyderabad service area and kitchen information.",
  }],
  ["/menu", {
    title: "Our Menu | Mana Ruchulu",
    description: "Explore freshly prepared Indian favourites, desserts, and drinks from Mana Ruchulu.",
  }],
  ["/privacy", {
    title: "Privacy | Mana Ruchulu",
    description: "Read the privacy information for Mana Ruchulu.",
  }],
  ["/terms", {
    title: "Terms | Mana Ruchulu",
    description: "Read the terms information for Mana Ruchulu.",
  }],
]);

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function metadataFor(route) {
  if (route.startsWith("/menu/")) {
    const product = products.find(({ id }) => route === `/menu/${id}`);
    if (product) {
      return {
        title: `${product.name} | Mana Ruchulu`,
        description: product.description,
      };
    }
  }
  return pageMetadata.get(route);
}

const indexHtml = await readFile(indexFile, "utf8");
const routeHtml = (route) => {
  const metadata = metadataFor(route);
  if (!metadata) throw new Error(`Missing page metadata for route: ${route}`);

  const canonicalUrl = `${siteUrl}${route === "/" ? "/" : route}`;
  const robots = ["/admin", "/cart", "/checkout", "/confirmation"].includes(route)
    ? '<meta name="robots" content="noindex, nofollow" />'
    : "";
  const replacements = [
    [/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(metadata.title)}</title>`],
    [/<meta name="description" content="[^"]*" \/>/i, `<meta name="description" content="${escapeHtml(metadata.description)}" />`],
    [/<meta property="og:title" content="[^"]*" \/>/i, `<meta property="og:title" content="${escapeHtml(metadata.title)}" />`],
    [/<meta property="og:description" content="[^"]*" \/>/i, `<meta property="og:description" content="${escapeHtml(metadata.description)}" />`],
    [/<meta property="og:image" content="[^"]*" \/>/i, `<meta property="og:image" content="${siteUrl}/images/hero/hero1.jpg" />`],
    [/<meta property="og:type" content="[^"]*" \/>/i, '<meta property="og:type" content="website" />'],
    [/<\/head>/i, `<link rel="canonical" href="${canonicalUrl}" />\n    <meta property="og:url" content="${canonicalUrl}" />\n    <meta name="twitter:card" content="summary_large_image" />\n    <meta name="twitter:title" content="${escapeHtml(metadata.title)}" />\n    <meta name="twitter:description" content="${escapeHtml(metadata.description)}" />\n    <meta name="twitter:image" content="${siteUrl}/images/hero/hero1.jpg" />\n    ${robots}\n  </head>`],
  ];

  return replacements.reduce((html, [pattern, replacement]) => {
    if (!pattern.test(html)) throw new Error(`Could not apply SEO metadata for route: ${route}`);
    return html.replace(pattern, replacement);
  }, indexHtml);
};

for (const route of ["/", ...routes]) {
  const routeIndex = resolve(outputDirectory, `.${route}`, "index.html");
  await mkdir(dirname(routeIndex), { recursive: true });
  await writeFile(routeIndex, routeHtml(route));
}

await copyFile(indexFile, resolve(outputDirectory, "404.html"));

console.log(`Generated static entry pages with route metadata for ${routes.length + 2} routes.`);
