import Papa from 'papaparse';

/** Latest ISO date (YYYY-MM-DD) among the given values, or null if none are valid. */
export function latestReviewed(dates: Array<string | undefined | null>): string | null {
  const valid = dates
    .map((d) => (d ?? '').trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)));
  return valid.length ? valid.sort().at(-1)! : null;
}

// sources.csv may not exist yet; the glob resolves to nothing in that case.
const files = import.meta.glob('../../data/sources.csv', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function loadLatestReviewed(): string | null {
  const csv = Object.values(files)[0];
  if (!csv) return null;
  const { data } = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  return latestReviewed(data.map((r) => r.last_reviewed_at));
}
