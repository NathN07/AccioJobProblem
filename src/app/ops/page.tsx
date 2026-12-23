import { redirect } from "next/navigation";
import { isOpsAuthenticated } from "@/server/auth/ops";
import OpsDashboard from "@/components/dashboard/ops-dashboard";

export default async function OpsPage() {
  if (!(await isOpsAuthenticated())) redirect("/ops/login");
  return <OpsDashboard />;
}
