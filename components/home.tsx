"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { ArrowDownUp, Baby, ChevronDown, Grid2X2, House, Laptop, Palette, Shirt, Volleyball } from "lucide-react";
import * as market from "@/lib/market";
import { categories, pageSize, type Filters, type Sort } from "@/lib/types";
import { Empty, ListingGrid, Status, useLoad, useMarket } from "./shared";
import CatalogFilters, { catalogFilterFields, readPrice } from "./catalog-filters";

export const categoryIcons = { clothing: Shirt, electronics: Laptop, home: House, sport: Volleyball, hobbies: Palette, kids: Baby, other: Grid2X2 };
const sortValues: Sort[] = ["recommended", "newest", "cheap", "expensive"];

export default function Home() {
  const params = useSearchParams();
  const router = useRouter();
  const { viewer, revision } = useMarket();
  const selected = params.get("sort") as Sort;
  const page = Math.max(1, Math.min(10000, Math.floor(Number(params.get("page"))) || 1));
  const category = categories.find(([value]) => value === params.get("category"))?.[0] ?? "";
  useEffect(() => {
    if (category && viewer !== undefined) market.recordInterest(viewer, category);
  }, [category, viewer]);
  const filters: Filters = {
    query: (params.get("q") || "").trim().slice(0, 150),
    category,
    city: (params.get("city") || "").trim().slice(0, 100),
    sort: sortValues.includes(selected) ? selected : "recommended",
    offset: (page - 1) * pageSize,
    minPrice: readPrice(params.get("min")),
    maxPrice: readPrice(params.get("max")),
    activeOnly: params.get("available") === "1",
    withPhoto: params.get("photo") === "1",
  };
  const filtered = Boolean(filters.query || filters.category || filters.city || filters.activeOnly || filters.withPhoto
    || filters.minPrice !== null || filters.maxPrice !== null);
  const state = useLoad(JSON.stringify([filters, String(viewer)]), async () =>
    viewer === undefined ? undefined : market.catalog(filters, viewer), revision);
  const href = (values: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    if (!Object.hasOwn(values, "page")) next.delete("page");
    for (const [name, value] of Object.entries(values)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    return "/" + (next.size ? "?" + next : "") + "#catalog";
  };
  return <main className="container main home-main">
    {!filtered && page === 1 && <section className="hero">
      <div className="hero-content">
        <h1>Хорошим вещам —<br />новая история</h1>
        <p>Покупайте и продавайте одежду, технику<br className="wide-only" /> и другие вещи рядом с вами.</p>
        <a className="button primary hero-button" href="#catalog">Смотреть объявления</a>
      </div>
      <div className="hero-visual"><img src="/market/hero.webp" alt="" fetchPriority="high" /></div>
    </section>}
    <section className="catalog" id="catalog">
      <div className="category-row" aria-label="Категории">
        <Link className={"category-chip " + (!filters.category ? "selected" : "")} href={href({ category: "" })}>
          <Grid2X2 size={17} />Все
        </Link>
        {categories.map(([value, name]) => {
          const Icon = categoryIcons[value];
          return <Link key={value} href={href({ category: value })} className={"category-chip " + (value === filters.category ? "selected" : "")}
            aria-current={value === filters.category ? "true" : undefined}><Icon size={17} />{name}</Link>;
        })}
      </div>
      <div className="section-heading catalog-heading">
        <h2>{filters.query ? "Результаты поиска" : filtered ? "Объявления" : "Рекомендации"}</h2>
        <div className="catalog-controls">
          <CatalogFilters filters={filters} onApply={values => router.push(href(values))}
            onReset={() => router.push(href(Object.fromEntries(catalogFilterFields.map(name => [name, ""]))))} />
          <label className="sort">
            <ArrowDownUp size={17} />
            <select aria-label="Сортировка" value={filters.sort}
              onChange={event => router.push(href({ sort: event.target.value === "recommended" ? "" : event.target.value }))}>
              <option value="recommended">Рекомендуемые</option>
              <option value="newest">Сначала новые</option>
              <option value="cheap">Сначала дешевле</option>
              <option value="expensive">Сначала дороже</option>
            </select>
            <ChevronDown size={16} className="select-chevron" />
          </label>
        </div>
      </div>
      {filters.query && <p className="result-query">По запросу «{filters.query}»</p>}
      {state.error && <Status error={state.error} />}
      {!state.data && !state.error && <div className="listing-grid" aria-label="Загружаем объявления" role="status">
        {Array.from({ length: 4 }, (_, n) => <div key={n} className="skeleton" />)}
      </div>}
      {state.data?.length === 0 && <Empty title="Объявлений пока нет">
        <p>{filtered ? "Попробуйте изменить запрос или сбросить фильтры." : "Опубликуйте первое объявление на Resaler."}</p>
        {filtered && <Link className="button outline" href="/#catalog">Сбросить фильтры</Link>}
      </Empty>}
      {!!state.data?.length && <ListingGrid rows={state.data.slice(0, pageSize)} />}
      {(page > 1 || (state.data?.length ?? 0) > pageSize) && <div className="pagination">
        {page > 1 && <Link className="button outline" href={href({ page: page === 2 ? "" : String(page - 1) })}>Предыдущая</Link>}
        <span>Страница {page}</span>
        {(state.data?.length ?? 0) > pageSize && <Link className="button outline" href={href({ page: String(page + 1) })}>Следующая</Link>}
      </div>}
    </section>
  </main>;
}
