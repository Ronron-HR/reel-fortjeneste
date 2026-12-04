/**
 * Sider i lange tabeller. Forespørgslen har samme form som API-v1 (`page`, `pageSize` højst 100, `q`, `sort`, `dir`), så en
 * server kan svare i stedet for den lokale beregning uden at skærmene ændres: skærmene beder om én side og får rækkerne og det
 * samlede antal. Ukendt antal (null) er ikke 0: så vises der ingen sidetal.
 */
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 50;

export interface PageRequest {
  /** Fra 1. */
  page: number;
  pageSize: number;
}

export interface PageView<T> {
  rows: T[];
  /** Samlet antal rækker, der passer på søgning og filtre. */
  total: number;
  page: number;
  pages: number;
  /** Første og sidste rækkenummer på siden (fra 1), eller 0, når der ingen rækker er. */
  first: number;
  last: number;
}

const whole = (n: number, fallback: number): number => (Number.isFinite(n) ? Math.trunc(n) : fallback);

/** Den ønskede side af en allerede sorteret og filtreret liste. Sidetal uden for listen rettes til nærmeste gyldige side. */
export function pageOf<T>(sorted: readonly T[], request: PageRequest): PageView<T> {
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, whole(request.pageSize, DEFAULT_PAGE_SIZE)));
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const page = Math.min(pages, Math.max(1, whole(request.page, 1)));
  const start = (page - 1) * size;
  const rows = sorted.slice(start, start + size);
  return { rows, total: sorted.length, page, pages, first: rows.length ? start + 1 : 0, last: start + rows.length };
}
