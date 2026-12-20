import { AppShell } from "../../components/AppShell";
import { resolveHomepageMode } from "../../lib/config/homepage-mode";
import {
  loadSeedGraph,
  loadSeedLiveLogistics,
  loadSeedRankingSignals,
  loadSeedRoadOperations
} from "../../lib/data/seed-loader";
import { parseOperationsUrlState } from "../../lib/presentation/url-state";
import { buildRoadOperationsAcceptanceDataset } from "../../lib/road-operations/acceptance-fixtures";

interface AppPageProps {
  locale?: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function AppPage({ locale, searchParams }: AppPageProps) {
  const graph = loadSeedGraph();
  const liveLogisticsEvents = loadSeedLiveLogistics();
  const rankingSignals = loadSeedRankingSignals();
  const roadOperationsDataset = buildRoadOperationsAcceptanceDataset(loadSeedRoadOperations());
  const resolvedSearchParams = await searchParams;
  const initialUrlState = parseOperationsUrlState(resolvedSearchParams);
  const hasExplicitUrlState = ["theme", "layer", "mode", "view", "selected", "projection"].some((key) => {
    const value = resolvedSearchParams[key];

    return Array.isArray(value) ? value.some(Boolean) : Boolean(value);
  });
  const homepageMode = resolveHomepageMode(process.env.NEXT_PUBLIC_HOMEPAGE_MODE);
  const resolvedLocale = locale === "en" ? "en" : "ja";

  return (
    <AppShell
      graph={graph}
      hasExplicitUrlState={hasExplicitUrlState}
      homepageMode={homepageMode}
      initialUrlState={hasExplicitUrlState ? initialUrlState : { ...initialUrlState, projection: "3d" }}
      locale={resolvedLocale}
      liveLogisticsEvents={liveLogisticsEvents}
      rankingSignals={rankingSignals}
      roadOperationsDataset={roadOperationsDataset}
    />
  );
}
