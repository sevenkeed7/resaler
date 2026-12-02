"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState, type FormEvent } from "react";
import { maxListingPrice, type Filters } from "@/lib/types";
import { ErrorNote } from "./shared";

export const catalogFilterFields = ["min", "max", "city", "available", "photo"] as const;
type FilterField = typeof catalogFilterFields[number];

export function readPrice(value: string | null): number | null {
  if (!value || !/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) return null;
  const amount = Number(value);
  return amount <= maxListingPrice ? amount : null;
}

export default function CatalogFilters({ filters, onApply, onReset }: {
  filters: Filters;
  onApply: (values: Record<FilterField, string>) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const applied = [filters.minPrice !== null || filters.maxPrice !== null, filters.city, filters.activeOnly, filters.withPhoto].filter(Boolean).length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (name: FilterField) => String(data.get(name) ?? "").trim();
    const min = readPrice(get("min")), max = readPrice(get("max"));
    if ((get("min") && min === null) || (get("max") && max === null)) {
      setError("Укажите цену в рублях с точностью до двух знаков после запятой.");
      return;
    }
    if (min !== null && max !== null && min > max) {
      setError("Минимальная цена должна быть меньше или равна максимальной.");
      return;
    }
    setError("");
    onApply({
      min: min === null ? "" : String(min), max: max === null ? "" : String(max),
      city: get("city"), available: get("available"), photo: get("photo"),
    });
    setOpen(false);
  }

  return <>
    <button className={"button outline filter-toggle" + (applied ? " filters-applied" : "")} type="button"
      aria-expanded={open} aria-controls="catalog-filters"
      onClick={() => { setOpen(!open); setError(""); }}>
      <SlidersHorizontal size={17} />Фильтры{applied > 0 && <span className="filter-count">{applied}</span>}
    </button>
    <div className="filter-drawer" id="catalog-filters" hidden={!open}>
      {open && <form className="panel filter-panel" onSubmit={submit}
        key={JSON.stringify([filters.minPrice, filters.maxPrice, filters.city, filters.activeOnly, filters.withPhoto])}>
        <fieldset className="price-fields">
          <legend>Цена, ₽</legend>
          <div className="price-inputs">
            <label>От<input name="min" type="number" min="0" max={maxListingPrice} step="0.01"
              inputMode="decimal" defaultValue={filters.minPrice ?? ""} placeholder="0" /></label>
            <label>До<input name="max" type="number" min="0" max={maxListingPrice} step="0.01"
              inputMode="decimal" defaultValue={filters.maxPrice ?? ""} placeholder="Любая" /></label>
          </div>
        </fieldset>
        <label className="filter-city">Город или район
          <input name="city" autoComplete="address-level2" maxLength={100} defaultValue={filters.city} placeholder="Все города" />
        </label>
        <div className="filter-options">
          <label><input name="available" type="checkbox" value="1" defaultChecked={filters.activeOnly} />Доступно для брони</label>
          <label><input name="photo" type="checkbox" value="1" defaultChecked={filters.withPhoto} />Только с фото</label>
        </div>
        <div className="filter-actions">
          <ErrorNote error={error} />
          <div className="form-actions">
            <button type="submit" className="button primary">Применить фильтры</button>
            {applied > 0 && <button type="button" className="button outline" onClick={() => {
              setError("");
              onReset();
              setOpen(false);
            }}>Сбросить</button>}
          </div>
        </div>
      </form>}
    </div>
  </>;
}
