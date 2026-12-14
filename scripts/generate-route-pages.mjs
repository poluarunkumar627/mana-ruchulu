import { copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const root = process.cwd();
const outputDirectory = resolve(root, "dist");
const indexFile = resolve(outputDirectory, "index.html");
const sourceFile = await readFile(resolve(root, "src/data.ts"), "utf8");
const productIds = [...sourceFile.matchAll(/^\s*id:\s*"([^"]+)",?\s*$/gm)].map((match) => match[1]);

if (productIds.length === 0 || productIds.some((id) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) {
  throw new Error("Could not read valid product route IDs from src/data.ts.");
}

if (new Set(productIds).size !== productIds.length) {
  throw new Error("Product route IDs in src/data.ts must be unique.");
}

const routes = [
  "/about",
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

for (const route of routes) {
  const routeIndex = resolve(outputDirectory, `.${route}`, "index.html");
  await mkdir(dirname(routeIndex), { recursive: true });
  await copyFile(indexFile, routeIndex);
}

await copyFile(indexFile, resolve(outputDirectory, "404.html"));

console.log(`Generated static entry pages for ${routes.length + 1} routes.`);
