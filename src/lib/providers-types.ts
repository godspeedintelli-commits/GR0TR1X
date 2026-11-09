export type ProviderModel = {
  id: string;
  label: string;
  contextLength?: number | null;
  pricing?: { prompt?: string; completion?: string; currency?: string } | null;
  source: "discovered" | "manual";
  reportedAt?: string;
};
