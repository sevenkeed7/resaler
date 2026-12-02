import { categories, type Category, type Listing } from "./types";

type Visit = { category: Category; at: number; listingId?: string };
export type InterestScores = Record<Category, number>;

const month = 30 * 24 * 60 * 60 * 1000;
const halfHour = 30 * 60 * 1000;
const storageKey = (viewer: string | null) => "resaler:interests:" + (viewer ?? "guest");

function recentVisits(viewer: string | null, now: number): Visit[] {
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey(viewer)) ?? "[]") as Visit[];
    return entries.filter(row => row.at >= now - month && row.at <= now);
  } catch {
    return [];
  }
}

export function storeVisit(viewer: string | null, category: Category, listingId?: string) {
  const now = Date.now();
  const bucket = Math.floor(now / halfHour) * halfHour;
  const rows = recentVisits(viewer, now).filter(row => listingId
    ? row.listingId !== listingId
    : Boolean(row.listingId) || row.category !== category || row.at !== bucket);
  rows.push({ category, at: listingId ? now : bucket, listingId });
  try {
    localStorage.setItem(storageKey(viewer), JSON.stringify(rows.slice(-500)));
  } catch {
    // The catalog remains usable when browser storage is disabled or full.
  }
}

export function interestScores(viewer: string | null, favorites: Listing[] = []) {
  const visits = recentVisits(viewer, Date.now());
  const scores = {} as InterestScores;
  for (const [category] of categories) {
    const favoriteCount = favorites.filter(row => row.category === category && row.status !== "closed").length;
    const viewed = visits.filter(row => row.category === category && row.listingId).length;
    const browsed = visits.filter(row => row.category === category && !row.listingId).length;
    scores[category] = 4 * Math.min(favoriteCount, 5) + 2 * Math.min(viewed, 8) + Math.min(browsed, 8);
  }
  return scores;
}
