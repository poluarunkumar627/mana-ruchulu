import { z } from "zod";

const mobileSchema = z.string().trim().transform((value) => {
  const compact = value.replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(compact)) return `+91${compact}`;
  return compact;
}).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Enter a valid mobile number."));

const optionalEmailSchema = z.union([
  z.string().trim().max(254).email(),
  z.literal(""),
]).optional().transform((value) => value || null);

export const createOrderSchema = z.object({
  trackingToken: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
  customer: z.object({
    name: z.string().trim().min(1).max(120),
    mobile: mobileSchema,
    email: optionalEmailSchema,
  }).strict(),
  address: z.object({
    addressLine: z.string().trim().min(5).max(300),
    landmark: z.string().trim().max(160).optional(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().min(1).max(100),
    pincode: z.string().regex(/^[1-9]\d{5}$/),
    deliveryInstructions: z.string().trim().max(500).optional(),
  }).strict(),
  items: z.array(z.object({
    variantId: z.string().uuid().transform((value) => value.toLowerCase()),
    quantity: z.number().int().min(1).max(99),
  }).strict()).min(1).max(30).refine(
    (items) => new Set(items.map((item) => item.variantId)).size === items.length,
    "Each product variant can only appear once.",
  ),
  paymentMethod: z.enum(["cod", "razorpay"]),
  couponCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/).optional(),
}).strict();

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const orderNumberSchema = z.string().regex(/^MR\d{8}[A-F0-9]{8}$/);
