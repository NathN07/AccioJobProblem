import { redirect } from "next/navigation";
import { isOpsAuthenticated } from "@/server/auth/ops";
import OpsDashboard from "@/components/dashboard/ops-dashboard";

// Auth depends on the request cookie, so never prerender this page at build time.
export const dynamic = "force-dynamic";

export default async function OpsPage() {
  if (!(await isOpsAuthenticated())) redirect("/ops/login");
  return <OpsDashboard />;
}
