import { asc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { brands } from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";

export async function GET() {
  if (!(await isOpsAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const rows = await getDb()
    .select({
      id: brands.id,
      slug: brands.slug,
      name: brands.name,
      config: brands.config,
      updatedAt: brands.updatedAt,
    })
    .from(brands)
    .orderBy(asc(brands.name));

  return NextResponse.json({ brands: rows });
}
