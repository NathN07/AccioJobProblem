import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { brands } from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";

const configSchema = z.object({
  tone: z.enum(["friendly", "professional", "concise", "warm"]).optional(),
  supportedLanguages: z
    .array(z.enum(["en", "hi", "hinglish", "ta"]))
    .max(4)
    .optional(),
  allowedActions: z
    .array(
      z.enum([
        "reattempt",
        "address_update",
        "prepaid",
        "rto",
        "opt_out",
      ]),
    )
    .max(5)
    .optional(),
  reminderEnabled: z.boolean().optional(),
});

const requestSchema = z.object({ config: configSchema });

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  if (!(await isOpsAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid brand configuration." },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const db = getDb();
  const [current] = await db
    .select()
    .from(brands)
    .where(eq(brands.id, id))
    .limit(1);

  if (!current) return NextResponse.json({ error: "Brand not found." }, { status: 404 });

  const [updated] = await db
    .update(brands)
    .set({
      config: { ...current.config, ...parsed.data.config },
      updatedAt: new Date(),
    })
    .where(eq(brands.id, id))
    .returning({
      id: brands.id,
      slug: brands.slug,
      name: brands.name,
      config: brands.config,
      updatedAt: brands.updatedAt,
    });

  return NextResponse.json({ brand: updated });
}
