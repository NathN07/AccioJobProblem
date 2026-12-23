import { z } from "zod";

const customerSchema = z.object({
  name: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  preferred_language: z.string().nullable().optional(),
}).passthrough();

const addressSchema = z.object({
  line1: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  pincode: z.string().nullable().optional(),
  landmark: z.string().nullable().optional(),
}).passthrough();

export const ndrEventSchema = z.object({
  ndr_id: z.string(),
  awb: z.string(),
  brand: z.string().optional(),
  reason_code: z.string(),
  courier_remark: z.string().nullable().optional(),
  attempt_no: z.number().int().optional(),
  attempted_at: z.string().optional(),
  payment_mode: z.string().optional(),
  cod_amount: z.union([z.number(), z.string()]).optional(),
  customer: customerSchema.optional(),
  address: addressSchema.optional(),
  items: z.array(z.record(z.string(), z.unknown())).optional(),
}).passthrough();

export type NdrEvent = z.infer<typeof ndrEventSchema>;
export type TmsShipment = Record<string, unknown>;
