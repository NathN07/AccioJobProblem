import { redirect } from "next/navigation";
import { isOpsAuthenticated } from "@/server/auth/ops";
import BrandSettings from "@/components/dashboard/brand-settings";

// Auth depends on the request cookie, so never prerender this page at build time.
export const dynamic = "force-dynamic";

export default async function BrandSettingsPage() {
  if (!(await isOpsAuthenticated())) redirect("/ops/login");
  return <BrandSettings />;
}
