import WorkspaceManagerClient from "@/components/WorkspaceManagerClient";

export const dynamic = "force-dynamic";

export default async function WorkspacesPage({
  searchParams,
}: {
  searchParams: Promise<{ module?: string; projectId?: string }>;
}) {
  const params = await searchParams;
  return (
    <WorkspaceManagerClient
      autoCreateModule={params.module ?? null}
      autoCreateProjectId={params.projectId ?? null}
    />
  );
}
