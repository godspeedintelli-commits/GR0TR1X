import HomeClient from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ notebook?: string; module?: string; projectId?: string }>;
}) {
  const params = await searchParams;
  return (
    <HomeClient
      initialNotebookId={params.notebook ?? null}
      initialModule={params.module ?? null}
      initialProjectId={params.projectId ?? null}
    />
  );
}
