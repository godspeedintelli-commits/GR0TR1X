import WorkspaceDetailClient from "@/components/WorkspaceDetailClient";

export const dynamic = "force-dynamic";

export default async function WorkspaceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ addSources?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return (
    <WorkspaceDetailClient
      notebookId={id}
      initialOpenAddModal={query.addSources === "1"}
    />
  );
}
