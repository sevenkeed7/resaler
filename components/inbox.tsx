"use client";

import { ArrowLeft, ImagePlus, MessageCircle, Send, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import * as market from "@/lib/market";
import type { Profile } from "@/lib/types";
import { Avatar, Empty, ErrorNote, Picture, Status, useLoad, useMarket, useTask } from "./shared";

export default function Inbox({ viewer, selected }: { viewer: string; selected?: string }) {
  const { revision, refresh } = useMarket();
  const [streamRevision, update] = useState(0);
  useEffect(() => market.observeMessages(() => update(value => value + 1)), [viewer]);
  const state = useLoad(viewer + ":inbox", async () => {
    const threads = await market.threads(viewer);
    const getOther = (userA: string, userB: string) => userA === viewer ? userB : userA;
    const people = await market.profiles(threads.map(thread => getOther(thread.user_a, thread.user_b)));
    return threads.map(thread => ({ ...thread, person: people[getOther(thread.user_a, thread.user_b)] }));
  }, revision + streamRevision);
  const active = state.data?.find(thread => thread.id === selected);
  return <main className="container main">
    <h1>Сообщения</h1>
    <div className={"panel inbox " + (active ? "open-thread" : "")}>
      <nav className="inbox-sidebar" aria-label="Диалоги">
        <h2>Диалоги</h2>
        {state.error && <Status error={state.error} />}
        {!state.data && !state.error && <Status />}
        {state.data?.length === 0 && <p className="muted">У вас пока нет диалогов.</p>}
        {state.data?.map(thread => <Link key={thread.id} href={"/messages/" + thread.id} aria-current={thread.id === selected ? "page" : undefined}>
          <Avatar person={thread.person} /><strong>{thread.person?.username ?? "Пользователь"}</strong>
        </Link>)}
      </nav>
      {active ? <Chat key={active.id} id={active.id} viewer={viewer} person={active.person}
        revision={revision + streamRevision} onSend={refresh} /> : <div className="inbox-empty">
          <MessageCircle size={36} strokeWidth={1.4} /><h2>{selected && state.data ? "Диалог недоступен" : "Выберите диалог"}</h2>
          <p>Начать переписку можно из профиля или объявления продавца.</p>
        </div>}
    </div>
  </main>;
}

function Chat({ id, viewer, person, revision, onSend }: {
  id: string; viewer: string; person?: Profile; revision: number; onSend: () => void;
}) {
  const state = useLoad(id, () => market.messages(id), revision);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const task = useTask();
  const scroller = useRef<HTMLDivElement>(null);
  const last = state.data?.at(-1)?.id;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [last]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim() && !file) return;
    void task.run(async () => {
      const image = file ? await market.upload(file, viewer, id) : null;
      await market.sendMessage(id, viewer, body.trim(), image);
      setBody(""); setFile(null); onSend();
    });
  }

  return <section className="thread">
    <header>
      <Link className="mobile-back icon-button" href="/messages" aria-label="К диалогам"><ArrowLeft size={20} /></Link>
      <Avatar person={person} />
      {person ? <Link href={"/profile/" + person.id}>{person.username}</Link> : <strong>Пользователь</strong>}
    </header>
    <div className="messages-scroll" ref={scroller} role="log" aria-label="Переписка">
      {state.error && <Status error={state.error} />}
      {!state.data && !state.error && <Status />}
      {state.data?.length === 0 && <Empty title="Начните переписку" />}
      {state.data?.map(message => <div key={message.id} className={"message " + (message.sender_id === viewer ? "mine" : "")}>
        {message.image_url && <div className="message-photo"><Picture source={message.image_url} alt="Фото в сообщении" /></div>}
        {message.body && <p>{message.body}</p>}
        <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleTimeString("ru-RU", {
          hour: "2-digit", minute: "2-digit",
        })}</time>
      </div>)}
    </div>
    <form className="composer" onSubmit={submit}>
      {file && <div className="attachment"><span>{file.name}</span><button className="icon-button" disabled={task.busy} type="button"
        aria-label="Убрать вложение" onClick={() => setFile(null)}><X size={15} /></button></div>}
      <ErrorNote error={task.error} />
      <div className="composer-row">
        <label className="icon-button attach-button" title="Прикрепить фото">
          <ImagePlus size={23} strokeWidth={1.6} /><span className="sr-only">Прикрепить фото</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={task.busy} onChange={event => {
            setFile(event.currentTarget.files?.[0] ?? null);
            event.currentTarget.value = "";
          }} />
        </label>
        <textarea rows={1} maxLength={2000} aria-label="Сообщение" placeholder="Напишите сообщение…" value={body} disabled={task.busy}
          onChange={event => setBody(event.target.value)} />
        <button className="button primary send-button" type="submit" disabled={task.busy || (!body.trim() && !file)}
          aria-label="Отправить сообщение"><Send size={20} /></button>
      </div>
    </form>
  </section>;
}
