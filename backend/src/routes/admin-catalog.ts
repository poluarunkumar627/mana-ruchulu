import { Router } from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import { ApiError, asyncHandler } from "../errors.js";
import type { TransactionalDatabase } from "../db/types.js";

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const uuidSchema = z.string().uuid();
const categorySchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(1).max(80),
  description: z.string().max(1000).default(""),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
  isActive: z.boolean().default(false),
}).strict();

const variantSchema = z.object({
  id: uuidSchema.optional(),
  sku: z.string().trim().max(80).optional(),
  name: z.string().trim().min(1).max(80),
  portionDescription: z.string().trim().max(200).nullable().default(null),
  pricePaise: z.number().int().min(0).max(2_147_483_647),
  isAvailable: z.boolean().default(false),
  trackInventory: z.boolean().default(false),
  inventoryQuantity: z.number().int().min(0).nullable().default(null),
}).strict().refine(
  (variant) => !variant.trackInventory || variant.inventoryQuantity !== null,
  "Tracked inventory requires an inventory quantity.",
);

const productSchema = z.object({
  categoryId: uuidSchema,
  slug: slugSchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).default(""),
  dietaryType: z.enum(["veg", "non_veg", "egg", "unspecified"]).default("unspecified"),
  ingredients: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  allergenInformation: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  imageUrl: z.string().url().refine((value) => new URL(value).protocol === "https:").nullable().default(null),
  isActive: z.boolean().default(false),
  isAvailable: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
  variants: z.array(variantSchema).min(1).max(20),
}).strict();

type ProductRow = {
  id: string;
  category_id: string;
  slug: string;
  name: string;
  description: string;
  dietary_type: string;
  ingredients: string[];
  allergen_information: string[];
  image_url: string | null;
  is_active: boolean;
  is_available: boolean;
  sort_order: number;
  variants: Array<Record<string, unknown>>;
};

export function createAdminCatalogRouter(
  database: TransactionalDatabase,
): Router {
  const router = Router();

  router.get("/categories", asyncHandler(async (_request, response) => {
    const result = await database.query(`
      SELECT id, slug, name, description, sort_order, is_active, created_at, updated_at
      FROM public.categories ORDER BY sort_order, name
    `);
    response.json({ categories: result.rows });
  }));

  router.post("/categories", requireManager, asyncHandler(async (request, response) => {
    const category = parseBody(categorySchema, request.body);
    const result = await database.query(`
      INSERT INTO public.categories (slug, name, description, sort_order, is_active)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, slug, name, description, sort_order, is_active
    `, [category.slug, category.name, category.description, category.sortOrder, category.isActive]);
    response.status(201).json({ category: result.rows[0] });
  }));

  router.put("/categories/:id", requireManager, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const category = parseBody(categorySchema, request.body);
    const result = await database.query(`
      UPDATE public.categories
      SET slug = $2, name = $3, description = $4, sort_order = $5, is_active = $6, updated_at = now()
      WHERE id = $1
      RETURNING id, slug, name, description, sort_order, is_active
    `, [id, category.slug, category.name, category.description, category.sortOrder, category.isActive]);
    if (!result.rows[0]) throw new ApiError(404, "CATEGORY_NOT_FOUND", "Category not found.");
    response.json({ category: result.rows[0] });
  }));

  router.delete("/categories/:id", requireManager, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const result = await database.query(`
      UPDATE public.categories SET is_active = false, updated_at = now()
      WHERE id = $1 RETURNING id
    `, [id]);
    if (!result.rows[0]) throw new ApiError(404, "CATEGORY_NOT_FOUND", "Category not found.");
    response.status(204).end();
  }));

  router.get("/products", asyncHandler(async (_request, response) => {
    const result = await database.query<ProductRow>(`
      SELECT
        p.id, p.category_id, p.slug, p.name, p.description, p.dietary_type,
        p.ingredients, p.allergen_information, p.image_url, p.is_active,
        p.is_available, p.sort_order,
        COALESCE(
          json_agg(json_build_object(
            'id', v.id,
            'sku', v.sku,
            'name', v.name,
            'portionDescription', v.portion_description,
            'pricePaise', v.price_paise,
            'isAvailable', v.is_available,
            'trackInventory', v.track_inventory,
            'inventoryQuantity', v.inventory_quantity
          ) ORDER BY v.name) FILTER (WHERE v.id IS NOT NULL),
          '[]'::json
        ) AS variants
      FROM public.products p
      LEFT JOIN public.product_variants v ON v.product_id = p.id
      GROUP BY p.id
      ORDER BY p.sort_order, p.name
    `);
    response.json({ products: result.rows });
  }));

  router.post("/products", requireManager, asyncHandler(async (request, response) => {
    const product = parseBody(productSchema, request.body);
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const category = await client.query("SELECT id FROM public.categories WHERE id = $1 FOR SHARE", [product.categoryId]);
        if (!category.rows[0]) throw new ApiError(422, "CATEGORY_NOT_FOUND", "Select an existing category.");
        const created = await client.query<{ id: string }>(`
          INSERT INTO public.products (
            category_id, slug, name, description, dietary_type, ingredients,
            allergen_information, image_url, is_active, is_available, sort_order
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          RETURNING id
        `, [
          product.categoryId,
          product.slug,
          product.name,
          product.description,
          product.dietaryType,
          product.ingredients,
          product.allergenInformation,
          product.imageUrl,
          product.isActive,
          product.isActive && product.isAvailable,
          product.sortOrder,
        ]);
        const productId = created.rows[0]?.id;
        if (!productId) throw new Error("Product record was not created.");
        for (const variant of product.variants) {
          await insertVariant(client, productId, variant, product.isActive && product.isAvailable);
        }
        await client.query("COMMIT");
        response.status(201).json({ product: { id: productId } });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.put("/products/:id", requireManager, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const product = parseBody(productSchema, request.body);
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const category = await client.query("SELECT id FROM public.categories WHERE id = $1 FOR SHARE", [product.categoryId]);
        if (!category.rows[0]) throw new ApiError(422, "CATEGORY_NOT_FOUND", "Select an existing category.");
        const updated = await client.query(`
          UPDATE public.products
          SET category_id = $2, slug = $3, name = $4, description = $5,
              dietary_type = $6, ingredients = $7, allergen_information = $8,
              image_url = $9, is_active = $10, is_available = $11,
              sort_order = $12, updated_at = now()
          WHERE id = $1
          RETURNING id
        `, [
          id,
          product.categoryId,
          product.slug,
          product.name,
          product.description,
          product.dietaryType,
          product.ingredients,
          product.allergenInformation,
          product.imageUrl,
          product.isActive,
          product.isActive && product.isAvailable,
          product.sortOrder,
        ]);
        if (!updated.rows[0]) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");

        const variantIds: string[] = [];
        for (const variant of product.variants) {
          if (variant.id) {
            const result = await client.query<{ id: string }>(`
              UPDATE public.product_variants
              SET sku = $3, name = $4, portion_description = $5, price_paise = $6,
                  is_available = $7, track_inventory = $8, inventory_quantity = $9,
                  updated_at = now()
              WHERE id = $1 AND product_id = $2
              RETURNING id
            `, [
              variant.id,
              id,
              variant.sku ?? null,
              variant.name,
              variant.portionDescription,
              variant.pricePaise,
              product.isActive && product.isAvailable && variant.isAvailable,
              variant.trackInventory,
              variant.inventoryQuantity,
            ]);
            if (!result.rows[0]) throw new ApiError(404, "VARIANT_NOT_FOUND", "A product variant was not found.");
            variantIds.push(variant.id);
          } else {
            variantIds.push(await insertVariant(client, id, variant, product.isActive && product.isAvailable));
          }
        }
        await client.query(`
          UPDATE public.product_variants
          SET is_available = false, updated_at = now()
          WHERE product_id = $1 AND NOT (id = ANY($2::uuid[]))
        `, [id, variantIds]);
        await client.query("COMMIT");
        response.json({ product: { id } });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.delete("/products/:id", requireManager, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const result = await client.query(`
          UPDATE public.products
          SET is_active = false, is_available = false, updated_at = now()
          WHERE id = $1 RETURNING id
        `, [id]);
        if (!result.rows[0]) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
        await client.query(`
          UPDATE public.product_variants SET is_available = false, updated_at = now()
          WHERE product_id = $1
        `, [id]);
        await client.query("COMMIT");
        response.status(204).end();
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  return router;
}

const requireManager: RequestHandler = (request, _response, next) => {
  if (!["owner", "manager"].includes(request.adminRole ?? "")) {
    next(new ApiError(403, "CATALOG_PERMISSION_DENIED", "Only an owner or manager can change the catalog."));
    return;
  }
  next();
};

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "INVALID_CATALOG_DATA", "Review the category or product details.");
  return parsed.data;
}

function parseUuid(value: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.");
  return parsed.data;
}

async function insertVariant(
  client: Awaited<ReturnType<TransactionalDatabase["connect"]>>,
  productId: string,
  variant: z.infer<typeof variantSchema>,
  productAvailable: boolean,
): Promise<string> {
  const result = await client.query<{ id: string }>(`
    INSERT INTO public.product_variants (
      product_id, sku, name, portion_description, price_paise,
      is_available, track_inventory, inventory_quantity
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING id
  `, [
    productId,
    variant.sku ?? null,
    variant.name,
    variant.portionDescription,
    variant.pricePaise,
    productAvailable && variant.isAvailable,
    variant.trackInventory,
    variant.inventoryQuantity,
  ]);
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Product variant was not created.");
  return id;
}
