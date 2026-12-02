"use client";

import { LogOut, Pencil, Star, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { demoAccounts, demoPassword } from "@/lib/demo";
import * as market from "@/lib/market";
import { date, type Profile, type Review } from "@/lib/types";
import { authLink, Avatar, Empty, ErrorNote, ListingGrid, PhotoInputs, Picture, Status, useLoad, useMarket, useTask, WriteButton } from "./shared";

export function AuthPage() {
  const params = useSearchParams();
  const router = useRouter();
  const task = useTask();
  const { viewer } = useMarket();
  const [signup, setSignup] = useState(false);
  const [sent, setSent] = useState(false);
  const returnTo = params.get("next") || "/profile";
  const safeNext = /^\/(?!\/)[^\\\u0000-\u0020]*$/.test(returnTo) ? returnTo : "/profile";

  function logIn(email: string, password: string, username: string | null) {
    void task.run(async () => {
      if (username !== null && username.length < 2) throw new Error("Никнейм должен содержать минимум два символа.");
      const entered = await market.auth(email, password, username);
      if (entered) router.replace(safeNext);
      else setSent(true);
    });
  }

  return <main className="container main auth-layout">
    <section className="panel auth-panel">
      <span className="auth-icon"><UserRound size={25} /></span>
      <h1>{signup ? "Создать аккаунт" : "Войти в Resaler"}</h1>
      {viewer ? <Link className="button primary" href={safeNext}>Продолжить</Link>
        : sent ? <Status waiting="Мы отправили письмо. Подтвердите адрес, затем войдите в аккаунт." />
        : <form onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          logIn(String(form.get("email")), String(form.get("password")), signup ? String(form.get("username")).trim() : null);
        }}>
          {signup && <label>Никнейм<input name="username" required minLength={2} maxLength={40} autoComplete="nickname" /></label>}
          <label>Электронная почта<input type="email" name="email" required autoComplete="email" placeholder="name@example.com" /></label>
          <label>Пароль<input type="password" name="password" required minLength={signup ? 8 : undefined} autoComplete={signup ? "new-password" : "current-password"} /></label>
          <ErrorNote error={task.error} />
          <button type="submit" className="button primary" disabled={task.busy}>{signup ? "Зарегистрироваться" : "Войти"}</button>
        </form>}
      {!viewer && <button className="text-button" type="button" onClick={() => {
        setSignup(!signup); setSent(false); task.setError("");
      }}>{signup ? "Уже есть аккаунт? Войти" : "Создать аккаунт"}</button>}
      {market.isDemo && !viewer && <div className="demo-options">
        <p>Демоаккаунты</p>
        <div>{demoAccounts.map(person => <button className="button outline" type="button" key={person.id}
          disabled={task.busy} onClick={() => logIn(person.email, demoPassword, null)}>{person.username}</button>)}</div>
      </div>}
    </section>
  </main>;
}

const countRules = new Intl.PluralRules("ru");
const ratingWord = (count: number) => ({ one: "оценка", few: "оценки", many: "оценок", other: "оценок", zero: "оценок", two: "оценки" })[countRules.select(count)];

export function ProfilePage({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { viewer, revision, refresh } = useMarket();
  const [editing, setEditing] = useState(false);
  const task = useTask();
  const own = viewer === id;
  const reviewsTab = params.get("tab") === "reviews";
  const path = own ? "/profile" : "/profile/" + id;
  const state = useLoad(id + ":" + own, async () => {
    const [person, listings, reviews] = await Promise.all([market.profile(id), market.listingsBy(id, own), market.reviews(id)]);
    const authors = await market.profiles(reviews.map(review => review.author_id));
    return { person, listings, reviews, authors };
  }, revision);
  if (!state.data) return <main className="container main"><Status error={state.error} /></main>;
  const { person, listings, reviews, authors } = state.data;
  if (!person) return <main className="container main"><Empty title="Профиль не найден" /></main>;
  const average = reviews.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) : "";
  const previous = reviews.find(review => review.author_id === viewer);

  return <main className="container main">
    <div className="panel profile-banner">
      <Avatar person={person} className="profile-avatar" />
      <div className="profile-identity">
        <h1>{person.username}</h1>
        <div>{average ? <span className="rating"><Star size={16} fill="currentColor" />{average} <span>· {reviews.length} {ratingWord(reviews.length)}</span></span> : <span className="muted">Пока без оценок</span>}</div>
      </div>
      <div className="profile-actions">
        {own ? <>
          <button type="button" className="button outline" onClick={() => setEditing(!editing)}><Pencil size={17} />{editing ? "Закрыть" : "Редактировать"}</button>
          <button type="button" className="button outline" disabled={task.busy}
            onClick={() => void task.run(async () => { await market.logout(); router.push("/"); })}><LogOut size={17} />Выйти</button>
        </> : <WriteButton otherId={id} next={path} />}
        <ErrorNote error={task.error} />
      </div>
    </div>
    {own && editing && <ProfileEditor person={person} onSave={() => { refresh(); setEditing(false); }} />}
    <div className="tabs">
      <Link href={path} aria-current={!reviewsTab ? "page" : undefined}>Объявления</Link>
      <Link href={path + "?tab=reviews"} aria-current={reviewsTab ? "page" : undefined}>Отзывы <span>{reviews.length}</span></Link>
    </div>
    {!reviewsTab && (listings.length ? <ListingGrid rows={listings} own={own} /> : <Empty title="Пока нет объявлений" />)}
    {reviewsTab && <section className="profile-reviews">
      {!own && (viewer
        ? <ReviewForm key={id + ":" + viewer} seller={id} viewer={viewer} previous={previous} />
        : <Link className="button primary" href={authLink(path + "?tab=reviews")}>Войти и оставить отзыв</Link>)}
      {!reviews.length && <Empty title="Пока нет отзывов" />}
      {reviews.map(review => <article key={review.id} className="panel review">
        <div className="review-author">
          <Avatar person={authors[review.author_id]} />
          <div><Link href={"/profile/" + review.author_id}>{authors[review.author_id]?.username ?? "Пользователь"}</Link><span>{date(review.created_at)}</span></div>
          <span className="rating" aria-label={"Оценка " + review.rating + " из 5"}><Star size={17} fill="currentColor" />{review.rating}</span>
        </div>
        <p>{review.body}</p>
        {!!review.images.length && <div className="review-images">{review.images.map((image, index) => <a href={image.startsWith("data:") ? undefined : image}
          key={image + index} target="_blank" rel="noreferrer"><Picture source={image} alt={"Фото к отзыву " + (index + 1)} /></a>)}</div>}
      </article>)}
    </section>}
  </main>;
}

function ProfileEditor({ person, onSave }: { person: Profile; onSave: () => void }) {
  const task = useTask();
  const [images, setImages] = useState(person.avatar_url ? [person.avatar_url] : []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (event.currentTarget.querySelector(".photos-field:disabled")) { task.setError("Дождитесь загрузки фотографии."); return; }
    const username = String(new FormData(event.currentTarget).get("username") || "").trim();
    void task.run(async () => {
      if (username.length < 2) throw new Error("Никнейм должен содержать минимум два символа.");
      await market.saveProfile(person.id, username, images[0] ?? null);
      onSave();
    });
  }
  return <form className="panel edit-form profile-edit" onSubmit={submit}>
    <label>Никнейм<input name="username" defaultValue={person.username} required minLength={2} maxLength={40} /></label>
    <PhotoInputs images={images} onChange={setImages} limit={1} label="Аватар" />
    <ErrorNote error={task.error} />
    <button className="button primary" type="submit" disabled={task.busy}>Сохранить профиль</button>
  </form>;
}

function ReviewForm({ seller, viewer, previous }: { seller: string; viewer: string; previous?: Review }) {
  const [opened, setOpened] = useState(false);
  const [rating, setRating] = useState(previous?.rating ?? 5);
  const [images, setImages] = useState(previous?.images ?? []);
  const { refresh } = useMarket();
  const task = useTask();
  if (!opened) return <button className="button primary" type="button" onClick={() => { setRating(previous?.rating ?? 5); setImages(previous?.images ?? []); setOpened(true); }}>
    {previous ? "Редактировать мой отзыв" : "Оставить отзыв"}
  </button>;

  return <form className="panel edit-form review-form" onSubmit={event => {
    event.preventDefault();
    if (event.currentTarget.querySelector(".photos-field:disabled")) { task.setError("Дождитесь загрузки фотографий."); return; }
    const body = String(new FormData(event.currentTarget).get("body") || "").trim();
    void task.run(async () => {
      if (!body) throw new Error("Напишите текст отзыва.");
      await market.saveReview(viewer, seller, rating, body, images);
      refresh();
      setOpened(false);
    });
  }}>
    <h2>{previous ? "Редактировать отзыв" : "Новый отзыв"}</h2>
    <fieldset className="rating-picker">
      <legend>Оценка</legend>
      {[1, 2, 3, 4, 5].map(value => <label key={value} title={String(value)}>
        <input type="radio" name="rating" aria-label={String(value)} value={value} checked={rating === value}
          onChange={() => setRating(value)} />
        <Star size={26} fill={value <= rating ? "currentColor" : "none"} />
      </label>)}
    </fieldset>
    <label>Отзыв<textarea name="body" rows={3} maxLength={2000} required defaultValue={previous?.body} /></label>
    <PhotoInputs images={images} onChange={setImages} limit={4} label="Фото к отзыву" />
    <ErrorNote error={task.error} />
    <div className="form-actions"><button className="button primary" type="submit" disabled={task.busy}>Сохранить отзыв</button>
      <button className="button outline" type="button" onClick={() => {
        setRating(previous?.rating ?? 5); setImages(previous?.images ?? []); setOpened(false);
      }}>Отмена</button></div>
  </form>;
}
