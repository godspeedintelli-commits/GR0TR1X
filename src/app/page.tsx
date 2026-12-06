import { redirect } from "next/navigation";
import LaunchpadClient from "@/components/LaunchpadClient";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ notebook?: string; module?: string; projectId?: string; addSources?: string }>;
}) {
  const params = await searchParams;
  if (params.notebook) {
    redirect(
      params.addSources === "1"
        ? `/workspaces/${encodeURIComponent(params.notebook)}?addSources=1`
        : `/workspaces/${encodeURIComponent(params.notebook)}`,
    );
  }
  if (params.module && params.projectId) {
    redirect(
      `/workspaces?module=${encodeURIComponent(params.module)}&projectId=${encodeURIComponent(params.projectId)}`,
    );
  }
  return <LaunchpadClient />;
}
