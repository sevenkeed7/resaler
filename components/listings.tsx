"use client";

import { ArrowLeft, BookmarkCheck, CalendarDays, MapPin, Pencil, Plus, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import * as market from "@/lib/market";
import { categories, categoryName, date, maxListingPrice, price, type Category, type Listing } from "@/lib/types";
import { authLink, Avatar, Empty, ErrorNote, FavoriteButton, ListingGrid, ListingTag, PhotoInputs, Picture, Status, useLoad, useMarket, useTask, WriteButton } from "./shared";

export function ListingPage({ id }: { id: string }) {
  const router = useRouter();
  const { viewer, revision, refresh } = useMarket();
  const task = useTask();
  const [picked, setPicked] = useState(0);
  const state = useLoad(id + ":" + viewer, async () => {
    const item = await market.listing(id, viewer ?? null);
    if (!item) return null;
    const [seller, reservations] = await Promise.all([
      market.profile(item.owner_id),
      viewer ? market.reservationIds(viewer) : Promise.resolve([] as string[]),
    ]);
    return { item, seller, mine: reservations.includes(id) };
  }, revision);
  const viewed = state.data?.item;
  const viewedId = viewed?.id;
  const viewedCategory = viewed?.category;
  const canRecord = viewer !== undefined && viewed?.owner_id !== viewer && viewed?.status !== "closed";
  useEffect(() => {
    if (canRecord && viewedId && viewedCategory && viewer !== undefined) market.recordInterest(viewer, viewedCategory, viewedId);
  }, [canRecord, viewedId, viewedCategory, viewer]);
  if (state.error || state.data === undefined) return <main className="container main"><Status error={state.error} /></main>;
  if (!state.data) return <main className="container main"><Empty title="Объявление недоступно"><Link href="/" className="button outline">В каталог</Link></Empty></main>;
  const { item, seller, mine } = state.data;
  const own = viewer === item.owner_id;
  const cancel = item.status === "reserved" && (own || mine);
  const currentImage = Math.min(picked, Math.max(item.images.length - 1, 0));
  return <main className="container main">
    <Link href="/" className="back-link"><ArrowLeft size={17} />Каталог</Link>
    <div className="detail-grid">
      <section>
        <div className="detail-photo"><Picture source={item.images[currentImage]} alt={item.title} /><ListingTag status={item.status} /></div>
        {item.images.length > 1 && <div className="detail-thumbnails">
          {item.images.map((image, index) => <button key={image + index} type="button" aria-label={"Фото " + (index + 1)}
            aria-pressed={currentImage === index} onClick={() => setPicked(index)}><Picture source={image} /></button>)}
        </div>}
      </section>
      <section className="detail-panel">
        <span className="detail-category"><Tag size={16} />{categoryName(item.category)}</span>
        <h1>{item.title}</h1>
        <strong className="detail-price">{price(Number(item.price))}</strong>
        <div className="detail-metadata"><span><MapPin size={17} />{item.location}</span><span><CalendarDays size={17} />{date(item.created_at)}</span></div>
        <div className="description"><h2>Описание</h2><p>{item.description}</p></div>
        {seller && <Link href={"/profile/" + seller.id} className="seller-link">
          <Avatar person={seller} /><div><strong>{seller.username}</strong><span>Профиль продавца</span></div>
        </Link>}
        <div className="detail-actions">
          {own && <Link className="button primary" href={"/my-listings/" + id + "/edit"}><Pencil size={17} />Редактировать</Link>}
          {!own && <>
            <WriteButton otherId={item.owner_id} next={"/listing/" + id} label="Написать продавцу" />
            <FavoriteButton id={id} />
          </>}
          {(cancel || (!own && item.status === "active")) && <button className="button outline" type="button"
            disabled={task.busy || viewer === undefined}
            onClick={() => {
              if (!viewer) { router.push(authLink("/listing/" + id)); return; }
              void task.run(async () => { await market.reserve(id, viewer, cancel); refresh(); });
            }}><BookmarkCheck size={18} />{cancel ? "Отменить бронь" : "Забронировать"}</button>}
        </div>
        <ErrorNote error={task.error} />
      </section>
    </div>
  </main>;
}

export function FavoritePage({ viewer }: { viewer: string }) {
  const { revision, favoriteIds } = useMarket();
  const params = useSearchParams();
  const reserved = params.get("tab") === "reserved";
  const state = useLoad(JSON.stringify([viewer, reserved, favoriteIds]), async () =>
    market.savedListings(reserved ? await market.reservationIds(viewer) : favoriteIds), revision);
  return <main className="container main">
    <h1>Избранное</h1>
    <div className="tabs">
      <Link href="/favorites" aria-current={!reserved ? "page" : undefined}>Понравившиеся</Link>
      <Link href="/favorites?tab=reserved" aria-current={reserved ? "page" : undefined}>Забронированные</Link>
    </div>
    {state.error && <Status error={state.error} />}
    {!state.data && !state.error && <Status />}
    {state.data?.length === 0 && <Empty title={reserved ? "Активных броней нет" : "Здесь будут понравившиеся объявления"}>
      <Link className="button outline" href="/">Смотреть каталог</Link>
    </Empty>}
    {!!state.data?.length && <ListingGrid rows={state.data} />}
  </main>;
}

export function MyListings({ viewer }: { viewer: string }) {
  const { revision } = useMarket();
  const state = useLoad(viewer, () => market.listingsBy(viewer, true), revision);
  return <main className="container main">
    <div className="section-heading page-heading"><h1>Мои объявления</h1>
      <Link href="/my-listings/new" className="button primary"><Plus size={19} />Создать объявление</Link>
    </div>
    {state.error && <Status error={state.error} />}
    {!state.data && !state.error && <Status />}
    {state.data?.length === 0 && <Empty title="У вас пока нет объявлений">
      <p>Добавьте фотографии и опишите вещь, которую хотите продать.</p>
    </Empty>}
    {!!state.data?.length && <ListingGrid rows={state.data} own />}
  </main>;
}

export function EditListing({ id, viewer }: { id: string; viewer: string }) {
  const { revision } = useMarket();
  const state = useLoad(viewer + "/" + id, () => market.listing(id, viewer), revision);
  if (state.error || state.data === undefined) return <main className="container main"><Status error={state.error} /></main>;
  return state.data?.owner_id === viewer
    ? <ListingEditor viewer={viewer} item={state.data} />
    : <main className="container main"><Empty title="Редактирование недоступно"><Link href="/my-listings" className="button outline">Мои объявления</Link></Empty></main>;
}

export function ListingEditor({ viewer, item }: { viewer: string; item?: Listing }) {
  const [images, setImages] = useState(item?.images ?? []);
  const task = useTask();
  const router = useRouter();
  const { refresh } = useMarket();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (event.currentTarget.querySelector(".photos-field:disabled")) {
      task.setError("Дождитесь загрузки фотографий.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "").trim();
    const title = get("title"), description = get("description"), location = get("location");
    if (title.length < 3 || description.length < 10 || location.length < 2) {
      task.setError("Укажите название (от 3 символов), описание (от 10) и город (от 2).");
      return;
    }
    void task.run(async () => {
      const id = await market.saveListing(viewer, {
        title, price: Number(get("price")), location, description, category: get("category") as Category, images,
      }, item?.id);
      refresh();
      router.push("/listing/" + id);
    });
  }

  return <main className="container main">
    <Link href="/my-listings" className="back-link"><ArrowLeft size={17} />Мои объявления</Link>
    <h1>{item ? "Редактировать объявление" : "Новое объявление"}</h1>
    <form className="panel edit-form" onSubmit={submit}>
      <PhotoInputs images={images} onChange={setImages} limit={6} />
      <label>Название<input name="title" defaultValue={item?.title} placeholder="Например, кроссовки New Balance 530" required minLength={3} maxLength={100} /></label>
      <div className="form-grid">
        <label>Категория<select name="category" required defaultValue={item?.category ?? ""}>
          <option value="" disabled>Выберите категорию</option>
          {categories.map(([value, name]) => <option value={value} key={value}>{name}</option>)}
        </select></label>
        <label>Цена, ₽<input name="price" type="number" step="0.01" required min="0" max={maxListingPrice} defaultValue={item ? Number(item.price) : undefined} placeholder="0" /></label>
      </div>
      <label>Город или район<input name="location" autoComplete="address-level2" required minLength={2} maxLength={100}
        defaultValue={item?.location} placeholder="Например, Москва, Сокол" /></label>
      <label>Описание<textarea name="description" rows={5} minLength={10} maxLength={3000} required
        defaultValue={item?.description} placeholder="Расскажите о состоянии и особенностях вещи" /></label>
      <ErrorNote error={task.error} />
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={task.busy}>{item ? "Сохранить изменения" : "Опубликовать"}</button>
        {item && item.status !== "reserved" && <button type="button" className="button outline" disabled={task.busy}
          onClick={() => void task.run(async () => {
            await market.setListingClosed(item.id, viewer, item.status !== "closed");
            refresh();
            router.push("/my-listings");
          })}>{item.status === "closed" ? "Вернуть в каталог" : "Снять с публикации"}</button>}
      </div>
    </form>
  </main>;
}
