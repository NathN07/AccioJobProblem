import { redirect } from "next/navigation";
import { isOpsAuthenticated } from "@/server/auth/ops";
import BrandSettings from "@/components/dashboard/brand-settings";

export default async function BrandSettingsPage() {
  if (!(await isOpsAuthenticated())) redirect("/ops/login");
  return <BrandSettings />;
}
