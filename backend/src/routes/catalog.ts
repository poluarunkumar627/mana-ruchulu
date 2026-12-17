import { Router } from "express";
import { z } from "zod";
import { ApiError, asyncHandler } from "../errors.js";
import type { Queryable } from "../db/types.js";

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const querySchema = z.object({
  category: slugSchema.optional(),
  search: z.string().trim().max(80).optional(),
});

type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
};

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  dietary_type: string;
  ingredients: string[];
  allergen_information: string[];
  image_url: string | null;
  category: { slug: string; name: string };
  variants: Array<{
    id: string;
    name: string;
    portionDescription: string | null;
    pricePaise: number;
  }>;
};

const productSelect = `
  SELECT
    p.id,
    p.slug,
    p.name,
    p.description,
    p.dietary_type,
    p.ingredients,
    p.allergen_information,
    p.image_url,
    json_build_object('slug', c.slug, 'name', c.name) AS category,
    COALESCE(
      json_agg(
        json_build_object(
          'id', v.id,
          'name', v.name,
          'portionDescription', v.portion_description,
          'pricePaise', v.price_paise
        ) ORDER BY v.name
      ) FILTER (WHERE v.id IS NOT NULL),
      '[]'::json
    ) AS variants
  FROM public.products p
  JOIN public.categories c ON c.id = p.category_id
  JOIN public.product_variants v ON v.product_id = p.id AND v.is_available = true
  WHERE p.is_active = true
    AND p.is_available = true
    AND c.is_active = true
`;

export function createCatalogRouter(database: Queryable): Router {
  const router = Router();

  router.get("/categories", asyncHandler(async (_request, response) => {
    const result = await database.query<CategoryRow>(`
      SELECT id, slug, name, description, sort_order
      FROM public.categories
      WHERE is_active = true
      ORDER BY sort_order, name
    `);
    response.json({ categories: result.rows });
  }));

  router.get("/products", asyncHandler(async (request, response) => {
    const parsedQuery = querySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      throw new ApiError(400, "INVALID_QUERY", "The product filters are invalid.");
    }

    const { category, search } = parsedQuery.data;
    const result = await database.query<ProductRow>(
      `${productSelect}
        AND ($1::text IS NULL OR c.slug = $1)
        AND (
          $2::text IS NULL
          OR position(lower($2) in lower(p.name || ' ' || p.description)) > 0
        )
      GROUP BY p.id, c.id
      ORDER BY c.sort_order, p.sort_order, p.name
    `,
      [category ?? null, search || null],
    );
    response.json({ products: result.rows });
  }));

  router.get("/products/:slug", asyncHandler(async (request, response) => {
    const parsedSlug = slugSchema.safeParse(request.params.slug);
    if (!parsedSlug.success) {
      throw new ApiError(400, "INVALID_PRODUCT_SLUG", "The product identifier is invalid.");
    }

    const result = await database.query<ProductRow>(
      `${productSelect}
        AND p.slug = $1
      GROUP BY p.id, c.id
      LIMIT 1
    `,
      [parsedSlug.data],
    );
    if (!result.rows[0]) {
      throw new ApiError(404, "PRODUCT_NOT_FOUND", "This product is not available.");
    }
    response.json({ product: result.rows[0] });
  }));

  return router;
}
