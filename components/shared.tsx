"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Box, Camera, Heart, ImagePlus, MapPin, X } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import * as market from "@/lib/market";
import { categoryName, date, price, type Listing, type Profile } from "@/lib/types";

export const MarketContext = createContext<{
  viewer: string | null | undefined;
  favoriteIds: string[];
  refresh: () => void;
  revision: number;
}>({ viewer: undefined, favoriteIds: [], refresh: () => {}, revision: 0 });
export const useMarket = () => useContext(MarketContext);

export function useLoad<T>(key: string, fetchData: () => Promise<T>, revision: number): { data?: T; error?: string } {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    let current = true;
    fetchData().then(
      data => { if (current) setState({ key, data }); },
      error => { if (current) setState({ key, error: errorMessage(error) }); },
    );
    return () => { current = false; };
    // key identifies the query parameters; revision invalidates the current result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision]);
  return state?.key === key ? state : {};
}

export const errorMessage = (error: unknown) => {
  const message = error instanceof Error ? error.message : "Не удалось выполнить действие.";
  if (message === "Invalid login credentials") return "Неверная почта или пароль.";
  if (message === "Email not confirmed") return "Подтвердите адрес почты перед входом.";
  if (/invalid input syntax for type uuid/i.test(message)) return "Такой страницы нет.";
  return message;
};

export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return {
    busy, error, setError,
    run: async (action: () => Promise<void>) => {
      if (busy) return;
      setBusy(true);
      setError("");
      try { await action(); }
      catch (reason) { setError(errorMessage(reason)); }
      finally { setBusy(false); }
    },
  };
}

export function authLink(next: string) {
  return "/auth?next=" + encodeURIComponent(next);
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><Box size={28} strokeWidth={1.6} /><h3>{title}</h3>{children}</div>;
}

export function Status({ error, waiting = "Загружаем…" }: { error?: string; waiting?: string }) {
  return <div className={error ? "notice error" : "notice"} role={error ? "alert" : "status"}>{error || waiting}</div>;
}

export function ErrorNote({ error }: { error: string }) {
  return error ? <p className="error inline-error" role="alert">{error}</p> : null;
}

export function Avatar({ person, className = "" }: { person?: Profile | null; className?: string }) {
  const label = person?.username ?? "Пользователь";
  const initials = label.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  return <span className={"avatar " + className} aria-hidden="true">
    {person?.avatar_url ? <img src={person.avatar_url} alt="" /> : initials}
  </span>;
}

export function Picture({ source, alt = "" }: { source?: string; alt?: string }) {
  return source ? <img src={source} alt={alt} loading="lazy" decoding="async" />
    : <span className="photo-placeholder" aria-label="Без фото"><Camera size={30} strokeWidth={1.4} /></span>;
}

export function ListingTag({ status }: { status: Listing["status"] }) {
  if (status === "active") return null;
  return <span className="listing-tag">{status === "reserved" ? "Забронировано" : "Снято с публикации"}</span>;
}

export function FavoriteButton({ id, compact = false }: { id: string; compact?: boolean }) {
  const router = useRouter();
  const { viewer, refresh, favoriteIds } = useMarket();
  const selected = favoriteIds.includes(id);
  const task = useTask();
  const label = selected ? "Убрать из избранного" : "Добавить в избранное";
  return <>
    <button aria-pressed={selected} aria-label={label} title={label} type="button" disabled={task.busy || viewer === undefined}
      className={(compact ? "card-favorite" : "button outline") + (selected ? " liked" : "")}
      onClick={() => {
        if (!viewer) { router.push(authLink("/listing/" + id)); return; }
        void task.run(async () => { await market.toggleFavorite(id, viewer, !selected); refresh(); });
      }}>
      <Heart size={compact ? 19 : 18} fill={selected ? "currentColor" : "none"} />
      {!compact && (selected ? "В избранном" : "Добавить в избранное")}
    </button>
    <ErrorNote error={task.error} />
  </>;
}

export function ListingGrid({ rows, own = false }: { rows: Listing[]; own?: boolean }) {
  return <div className="listing-grid">
    {rows.map(item => <article className="listing-card" key={item.id}>
      <div className="card-media">
        <Link href={"/listing/" + item.id} tabIndex={-1} aria-hidden="true">
          <Picture source={item.images[0]} />
        </Link>
        <ListingTag status={item.status} />
        {item.status !== "closed" && !own && <FavoriteButton id={item.id} compact />}
      </div>
      <Link href={"/listing/" + item.id} className="card-copy">
        <span className="card-category">{categoryName(item.category)}</span>
        <h3>{item.title}</h3>
        <strong>{price(Number(item.price))}</strong>
        <span className="card-meta"><MapPin size={14} />{item.location}<span aria-hidden="true">·</span>{date(item.created_at)}</span>
      </Link>
      {own && <Link className="button outline card-edit" href={"/my-listings/" + item.id + "/edit"}>Редактировать</Link>}
    </article>)}
  </div>;
}

export function PhotoInputs({ images, onChange, limit, label = "Фотографии" }: {
  images: string[];
  onChange: (images: string[]) => void;
  limit: number;
  label?: string;
}) {
  const { viewer } = useMarket();
  const task = useTask();
  return <fieldset className="photos-field" disabled={task.busy}>
    <legend>{label}</legend>
    <div className="photos-list">
      {images.map((image, index) => <div className="photo-thumb" key={image + index}>
        <Picture source={image} alt={label + " " + (index + 1)} />
        <button type="button" className="icon-button" aria-label={"Убрать фото " + (index + 1)}
          onClick={() => onChange(images.filter((_, n) => n !== index))}><X size={15} /></button>
      </div>)}
      {images.length < limit && <label className="upload-button">
        <ImagePlus size={23} strokeWidth={1.6} />
        <span>{task.busy ? "Загрузка…" : "Добавить фото"}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple={limit - images.length > 1}
          onChange={event => {
            const files = Array.from(event.currentTarget.files ?? []).slice(0, limit - images.length);
            event.currentTarget.value = "";
            if (!viewer || !files.length) return;
            void task.run(async () => {
              const uploaded = await Promise.all(files.map(file => market.upload(file, viewer)));
              onChange(images.concat(uploaded));
            });
          }} />
      </label>}
    </div>
    <p className="field-note">JPG, PNG или WebP, до 5 МБ на фото</p>
    <ErrorNote error={task.error} />
  </fieldset>;
}

export function WriteButton({ otherId, next, label = "Написать", primary = true }: {
  otherId: string; next: string; label?: string; primary?: boolean;
}) {
  const router = useRouter();
  const { viewer, refresh } = useMarket();
  const task = useTask();
  return <>
    <button type="button" className={"button " + (primary ? "primary" : "outline")} disabled={task.busy || viewer === undefined}
      onClick={() => {
        if (!viewer) { router.push(authLink(next)); return; }
        void task.run(async () => {
          const id = await market.startThread(viewer, otherId);
          refresh();
          router.push("/messages/" + id);
        });
      }}>{task.busy ? "Открываем чат…" : label}</button>
    <ErrorNote error={task.error} />
  </>;
}
