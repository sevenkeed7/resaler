"use client";

import { ChevronDown, Heart, MapPin, MessageCircle, Repeat2, Search, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { demoEvent } from "@/lib/demo";
import * as market from "@/lib/market";
import Home from "./home";
import Inbox from "./inbox";
import { EditListing, FavoritePage, ListingEditor, ListingPage, MyListings } from "./listings";
import { AuthPage, ProfilePage } from "./people";
import { authLink, Empty, MarketContext, Status, useLoad, useMarket } from "./shared";

export default function Marketplace({ section, id, detail }: { section: string; id?: string; detail?: string }) {
  const [viewer, setViewer] = useState<string | null | undefined>();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    let current = true;
    const stop = market.observeAccount(setViewer);
    market.account().then(id => { if (current) setViewer(id); }, () => { if (current) setViewer(null); });
    if (market.isDemo) {
      window.addEventListener(demoEvent, refresh);
      window.addEventListener("storage", refresh);
    }
    return () => {
      current = false;
      stop();
      window.removeEventListener(demoEvent, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);

  const saved = useLoad(String(viewer), async () => viewer ? market.favoriteIds(viewer) : [], revision);
  let page: ReactNode;
  if (section === "home" && !id) page = <Home />;
  else if (section === "auth" && !id) page = <AuthPage />;
  else if (section === "listing" && id && !detail) page = <ListingPage key={id} id={id} />;
  else if (section === "profile" && id && !detail) page = <ProfilePage key={id} id={id} />;
  else if (section === "profile" && !id) page = <Gate title="Профиль" to="/profile">
    {id => <ProfilePage key={id} id={id} />}
  </Gate>;
  else if (section === "favorites" && !id) page = <Gate title="Избранное" to="/favorites">
    {id => <FavoritePage viewer={id} />}
  </Gate>;
  else if (section === "messages" && !detail) page = <Gate title="Сообщения" to={id ? "/messages/" + id : "/messages"}>
    {user => <Inbox key={user} viewer={user} selected={id} />}
  </Gate>;
  else if (section === "my-listings") {
    const path = ["/my-listings", id, detail].filter(Boolean).join("/");
    page = <Gate title="Мои объявления" to={path}>{user =>
      id === "new" && !detail ? <ListingEditor key={user} viewer={user} />
        : id && detail === "edit" ? <EditListing key={id} id={id} viewer={user} />
        : !id ? <MyListings viewer={user} /> : <MissingPage />
    }</Gate>;
  } else page = <MissingPage />;

  return <MarketContext.Provider value={{ viewer, refresh, revision, favoriteIds: saved.data ?? [] }}>
    <Header section={section} />
    {saved.error && <div className="container"><Status error={saved.error} /></div>}
    {page}
    <footer className="footer"><div className="container">
      <Link href="/" className="wordmark"><BrandIcon />Resaler</Link>
      <span>Площадка частных объявлений</span>
      {market.isDemo && <span className="demo-label">Деморежим</span>}
    </div></footer>
  </MarketContext.Provider>;
}

function Gate({ title, to, children }: { title: string; to: string; children: (viewer: string) => ReactNode }) {
  const { viewer } = useMarket();
  if (viewer) return children(viewer);
  return <main className="container main"><h1>{title}</h1>
    {viewer === undefined ? <Status /> : <Empty title="Войдите в аккаунт">
      <Link className="button primary" href={authLink(to)}>Войти или зарегистрироваться</Link>
    </Empty>}
  </main>;
}

function MissingPage() {
  return <main className="container main"><Empty title="Страница не найдена"><Link href="/" className="button outline">В каталог</Link></Empty></main>;
}

function BrandIcon() {
  return <span className="brand-icon" aria-hidden="true"><Repeat2 size={26} strokeWidth={2.2} /></span>;
}

function Header({ section }: { section: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const [cityPicker, showCityPicker] = useState(false);
  const currentCity = section === "home" ? params.get("city") ?? "" : "";
  const currentQuery = section === "home" ? params.get("q") ?? "" : "";
  const actions = [
    { href: "/messages", name: "Сообщения", icon: MessageCircle },
    { href: "/favorites", name: "Избранное", icon: Heart },
    { href: "/profile", name: "Профиль", icon: UserRound },
  ];

  function catalogWith(field: string, value: string) {
    const next = section === "home" ? new URLSearchParams(params.toString()) : new URLSearchParams();
    next.delete("page");
    if (value) next.set(field, value);
    else next.delete(field);
    router.push("/" + (next.size ? "?" + next : "") + "#catalog");
  }

  return <header className="site-header">
    <div className="container header-content">
      <Link href="/" className="wordmark" aria-label="Resaler, главная"><BrandIcon />Resaler<span className="brand-period">.</span></Link>
      <div className="location-wrap">
        <button className="location-button" type="button" aria-expanded={cityPicker} onClick={() => showCityPicker(!cityPicker)}>
          <MapPin size={17} /><span>{currentCity || "Все города"}</span><ChevronDown size={14} />
        </button>
        {cityPicker && <form className="panel location-picker" onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          catalogWith("city", String(new FormData(event.currentTarget).get("city") || "").trim());
          showCityPicker(false);
        }}>
          <label>Город<input name="city" defaultValue={currentCity} maxLength={100} placeholder="Например, Москва" autoFocus /></label>
          <div className="form-actions"><button className="button primary" type="submit">Применить</button>
            <button type="button" className="text-button" onClick={() => { catalogWith("city", ""); showCityPicker(false); }}>Все города</button></div>
        </form>}
      </div>
      <form className="site-search" role="search" key={currentQuery} onSubmit={event => {
        event.preventDefault();
        catalogWith("q", String(new FormData(event.currentTarget).get("query") || "").trim());
      }}>
        <Search size={20} aria-hidden="true" />
        <input type="search" name="query" maxLength={150} aria-label="Поиск объявлений" placeholder="Что вы ищете?" defaultValue={currentQuery} />
        <button type="submit">Найти</button>
      </form>
      <nav className="header-actions" aria-label="Разделы сайта">
        {actions.map(({ href, name, icon: Icon }) => <Link className="nav-action" href={href} key={href}
          aria-current={"/" + section === href ? "page" : undefined} aria-label={name}>
          <Icon size={22} strokeWidth={1.75} /><span>{name}</span>
        </Link>)}
        <Link className="button primary my-link" href="/my-listings" aria-current={section === "my-listings" ? "page" : undefined}>
          Мои объявления
        </Link>
      </nav>
    </div>
  </header>;
}
