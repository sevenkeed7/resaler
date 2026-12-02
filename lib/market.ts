import { createClient } from "@supabase/supabase-js";
import { changeDemo, demoAccounts, demoData, demoDigest, demoEvent, demoPassword, demoSession, now, setDemoSession } from "./demo";
import { interestScores, storeVisit } from "./interests";
import { categoryName, pageSize, type Category, type Filters, type Listing, type ListingInput, type Message, type Profile, type Review, type Thread } from "./types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const db = url && key ? createClient(url, key) : null;
export const isDemo = !db;
const uuid = () => crypto.randomUUID();

function result<T>(response: { data: T; error: { message: string } | null }): T {
  if (response.error) throw new Error(response.error.message);
  return response.data;
}

export async function account() {
  if (!db) return demoSession();
  const { data, error } = await db.auth.getSession();
  if (error) throw error;
  return data.session?.user.id ?? null;
}

export function observeAccount(listener: (id: string | null) => void) {
  if (!db) {
    const refresh = () => listener(demoSession());
    window.addEventListener(demoEvent, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(demoEvent, refresh);
      window.removeEventListener("storage", refresh);
    };
  }
  const { data } = db.auth.onAuthStateChange((_event, session) => listener(session?.user.id ?? null));
  return () => data.subscription.unsubscribe();
}

export async function auth(email: string, password: string, username: string | null) {
  email = email.trim().toLowerCase();
  if (db) {
    if (username !== null) {
      const signed = result(await db.auth.signUp({ email, password, options: {
        data: { username }, emailRedirectTo: new URL("/", window.location.origin).href,
      } }));
      return Boolean(signed.session);
    }
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return true;
  }
  if (username !== null) {
    const id = uuid();
    const salt = uuid();
    const digest = await demoDigest(password, salt);
    changeDemo(state => {
      if (Object.hasOwn(state.users, email)) throw new Error("Такой адрес уже зарегистрирован.");
      state.users[email] = id;
      (state.passwords ??= {})[id] = { salt, digest };
      state.profiles.push({ id, username, avatar_url: null, created_at: now() });
    });
    setDemoSession(id);
  } else {
    const state = demoData();
    const id = Object.hasOwn(state.users, email) ? state.users[email] : null;
    const saved = id ? state.passwords?.[id] : null;
    const valid = saved ? await demoDigest(password, saved.salt) === saved.digest
      : demoAccounts.some(user => user.email === email) && password === demoPassword;
    if (!id || !valid) throw new Error("Неверная почта или пароль.");
    setDemoSession(id);
  }
  return true;
}

export async function logout() {
  if (db) result({ data: null, ...(await db.auth.signOut()) });
  else setDemoSession(null);
}

export async function profile(id: string): Promise<Profile | null> {
  if (db) return result(await db.from("profiles").select("*").eq("id", id).maybeSingle());
  return demoData().profiles.find(person => person.id === id) ?? null;
}

export async function profiles(ids: string[]): Promise<Record<string, Profile>> {
  if (!ids.length) return {};
  const rows: Profile[] = db
    ? result(await db.from("profiles").select("*").in("id", [...new Set(ids)])) ?? []
    : demoData().profiles.filter(person => ids.includes(person.id));
  return Object.fromEntries(rows.map(person => [person.id, person]));
}

export async function saveProfile(id: string, username: string, avatar_url: string | null) {
  if (db) result(await db.from("profiles").update({ username, avatar_url }).eq("id", id).select("id").single());
  else changeDemo(state => {
    const person = state.profiles.find(row => row.id === id);
    if (!person) throw new Error("Профиль не найден.");
    Object.assign(person, { username, avatar_url });
  });
}

const pendingInterest = new Set<Promise<unknown>>();

export function recordInterest(userId: string | null, category: Category, listingId?: string) {
  if (!db || !userId) {
    storeVisit(userId, category, listingId);
    return;
  }
  const request = listingId
    ? db.rpc("record_listing_view", { p_listing: listingId })
    : db.rpc("record_category_visit", { p_category: category });
  const pending = Promise.resolve(request).catch(() => undefined);
  pendingInterest.add(pending);
  void pending.then(() => pendingInterest.delete(pending));
}

export async function catalog(filters: Filters, userId: string | null): Promise<Listing[]> {
  const { query, category, city, sort, offset, minPrice, maxPrice, withPhoto, activeOnly } = filters;
  if (db) {
    if (sort === "recommended" && pendingInterest.size) await Promise.all(pendingInterest);
    return result(await db.rpc("browse_listings", {
      p_query: query, p_category: category, p_city: city, p_sort: sort, p_offset: offset,
      p_min_price: minPrice, p_max_price: maxPrice, p_active_only: activeOnly, p_with_photo: withPhoto,
      p_guest_scores: userId || sort !== "recommended" ? null : interestScores(null),
    })) ?? [];
  }
  const clean = (value: string) => value.toLowerCase().replaceAll("ё", "е");
  const matches = clean(query).trim().split(/\s+/).filter(Boolean);
  const dataset = demoData();
  const likedIds = new Set(dataset.favorites.filter(row => row.user_id === userId).map(row => row.listing_id));
  const interests = interestScores(userId, dataset.listings.filter(row => likedIds.has(row.id)));
  const rows = dataset.listings.filter(row => row.status !== "closed"
    && (!activeOnly || row.status === "active")
    && (!withPhoto || row.images.length > 0)
    && (minPrice === null || Number(row.price) >= minPrice)
    && (maxPrice === null || Number(row.price) <= maxPrice)
    && (!category || row.category === category)
    && (!city || clean(row.location).includes(clean(city)))
    && matches.every(word => clean([row.title, row.description, row.location, categoryName(row.category)].join(" ")).includes(word)));
  const byTime = (a: Listing, b: Listing) => {
    const order = Date.parse(b.created_at) - Date.parse(a.created_at);
    return order || a.id.localeCompare(b.id);
  };
  rows.sort((a, b) => {
    if (sort === "cheap") return a.price - b.price || byTime(a, b);
    if (sort === "expensive") return b.price - a.price || byTime(a, b);
    if (sort === "recommended") {
      return Number(a.status === "reserved") - Number(b.status === "reserved")
        || interests[b.category] - interests[a.category] || byTime(a, b);
    }
    return byTime(a, b);
  });
  return rows.slice(offset, offset + pageSize + 1);
}

export async function listing(id: string, userId: string | null): Promise<Listing | null> {
  if (db) return result(await db.from("listings").select("*").eq("id", id).maybeSingle());
  return demoData().listings.find(row => row.id === id && (row.status !== "closed" || row.owner_id === userId)) ?? null;
}

export async function listingsBy(userId: string, own: boolean): Promise<Listing[]> {
  if (db) {
    let query = db.from("listings").select("*").eq("owner_id", userId).order("created_at", { ascending: false });
    if (!own) query = query.neq("status", "closed");
    return result(await query) ?? [];
  }
  return demoData().listings.filter(row => row.owner_id === userId && (own || row.status !== "closed"));
}

export async function saveListing(userId: string, input: ListingInput, id?: string): Promise<string> {
  if (db) {
    const query = id
      ? db.from("listings").update(input).eq("id", id).eq("owner_id", userId)
      : db.from("listings").insert({ ...input, owner_id: userId });
    const saved = result(await query.select("id").single());
    if (!saved) throw new Error("Не удалось сохранить объявление.");
    return saved.id;
  }
  const listingId = id ?? uuid();
  changeDemo(state => {
    if (id) {
      const existing = state.listings.find(row => row.id === id && row.owner_id === userId);
      if (!existing) throw new Error("Объявление недоступно для редактирования.");
      Object.assign(existing, input);
      return;
    }
    state.listings.unshift({ ...input, id: listingId, owner_id: userId, status: "active", created_at: now() });
  });
  return listingId;
}

export async function setListingClosed(id: string, userId: string, closed: boolean) {
  if (db) {
    result(await db.rpc("set_listing_closed", { p_listing: id, p_closed: closed }));
    return;
  }
  changeDemo(state => {
    const row = state.listings.find(item => item.id === id && item.owner_id === userId);
    if (!row) throw new Error("Объявление не найдено.");
    if (row.status === "reserved") throw new Error("Сначала отмените бронь.");
    row.status = closed ? "closed" : "active";
  });
}

export async function favoriteIds(userId: string): Promise<string[]> {
  if (db) {
    const rows = result(await db.from("favorites").select("listing_id").eq("user_id", userId)) ?? [];
    return rows.map(row => row.listing_id);
  }
  return demoData().favorites.filter(row => row.user_id === userId).map(row => row.listing_id);
}

export async function toggleFavorite(id: string, userId: string, selected: boolean) {
  if (db) {
    const query = selected
      ? db.from("favorites").upsert({ user_id: userId, listing_id: id }, { ignoreDuplicates: true })
      : db.from("favorites").delete().eq("listing_id", id).eq("user_id", userId);
    result(await query);
    return;
  }
  changeDemo(state => {
    state.favorites = state.favorites.filter(row => row.listing_id !== id || row.user_id !== userId);
    if (selected) state.favorites.push({ user_id: userId, listing_id: id });
  });
}

export async function reservationIds(userId: string): Promise<string[]> {
  if (db) {
    const rows = result(await db.from("reservations").select("listing_id").eq("buyer_id", userId)) ?? [];
    return rows.map(row => row.listing_id);
  }
  return demoData().reservations.filter(row => row.buyer_id === userId).map(row => row.listing_id);
}

export async function savedListings(ids: string[]): Promise<Listing[]> {
  if (!ids.length) return [];
  if (db) return result(await db.from("listings").select("*").in("id", ids).neq("status", "closed").order("created_at", { ascending: false })) ?? [];
  return demoData().listings.filter(row => ids.includes(row.id) && row.status !== "closed");
}

export async function reserve(id: string, userId: string, cancel: boolean) {
  if (db) {
    result(await db.rpc(cancel ? "cancel_reservation" : "reserve_listing", { p_listing: id }));
    return;
  }
  changeDemo(state => {
    const row = state.listings.find(item => item.id === id);
    if (!row) throw new Error("Объявление не найдено.");
    if (cancel) {
      const booking = state.reservations.find(item => item.listing_id === id);
      if (!booking || (booking.buyer_id !== userId && row.owner_id !== userId)) throw new Error("Бронь недоступна.");
      state.reservations = state.reservations.filter(item => item.listing_id !== id);
      row.status = "active";
      return;
    }
    if (row.owner_id === userId || row.status !== "active") throw new Error("Объявление недоступно для брони.");
    state.reservations.push({ listing_id: id, buyer_id: userId, created_at: now() });
    row.status = "reserved";
  });
}

export async function reviews(sellerId: string): Promise<Review[]> {
  if (db) return result(await db.from("reviews").select("*").eq("seller_id", sellerId).order("created_at", { ascending: false })) ?? [];
  return demoData().reviews.filter(row => row.seller_id === sellerId).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function saveReview(author_id: string, seller_id: string, rating: number, body: string, images: string[]) {
  if (db) {
    result(await db.from("reviews").upsert({ author_id, seller_id, rating, body, images }, { onConflict: "author_id,seller_id" }));
    return;
  }
  changeDemo(state => {
    const prior = state.reviews.find(row => row.seller_id === seller_id && row.author_id === author_id);
    if (prior) Object.assign(prior, { rating, body, images });
    else state.reviews.unshift({ id: uuid(), author_id, seller_id, rating, body, images, created_at: now() });
  });
}

export async function startThread(userId: string, otherId: string): Promise<string> {
  if (db) return result(await db.rpc("get_or_create_thread", { p_other: otherId }));
  const [user_a, user_b] = [userId, otherId].sort();
  const found = demoData().threads.find(row => row.user_a === user_a && row.user_b === user_b);
  if (found) return found.id;
  const id = uuid();
  changeDemo(state => state.threads.unshift({ id, user_a, user_b, updated_at: now() }));
  return id;
}

export async function threads(userId: string): Promise<Thread[]> {
  if (db) return result(await db.from("threads").select("*").order("updated_at", { ascending: false })) ?? [];
  return demoData().threads.filter(row => row.user_a === userId || row.user_b === userId).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function messages(threadId: string): Promise<Message[]> {
  if (!db) return demoData().messages.filter(row => row.thread_id === threadId)
    .map(row => ({ ...row, image_url: row.image_path ?? undefined }));
  const client = db;
  const rows: Message[] = result(await client.from("messages").select("*").eq("thread_id", threadId)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100)) ?? [];
  const paths = rows.flatMap(row => row.image_path ? [row.image_path] : []);
  if (!paths.length) return rows.reverse();
  const { data } = await client.storage.from("chat-media").createSignedUrls([...new Set(paths)], 3600);
  const signed = new Map(data?.map(image => [image.path, image.signedUrl]));
  return rows.reverse().map(row => ({ ...row, image_url: row.image_path ? signed.get(row.image_path) || undefined : undefined }));
}

export async function sendMessage(thread_id: string, sender_id: string, body: string, image_path: string | null) {
  if (db) {
    result(await db.from("messages").insert({ thread_id, sender_id, body, image_path }));
    return;
  }
  changeDemo(state => {
    const thread = state.threads.find(row => row.id === thread_id && (row.user_a === sender_id || row.user_b === sender_id));
    if (!thread) throw new Error("Диалог недоступен.");
    thread.updated_at = now();
    state.messages.push({ id: uuid(), thread_id, sender_id, body, image_path, created_at: thread.updated_at });
  });
}

export function observeMessages(listener: () => void) {
  if (!db) return () => {};
  const client = db;
  const subscription = client.channel("resaler-inbox-" + uuid())
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, listener)
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "threads" }, listener)
    .subscribe();
  return () => { void client.removeChannel(subscription); };
}

const imageTypes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function upload(file: File, userId: string, threadId?: string) {
  const ext = imageTypes[file.type];
  if (!ext || file.size > 5 * 1024 * 1024 || !file.size) throw new Error("Выберите изображение JPG, PNG или WebP до 5 МБ.");
  if (!db) {
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 850 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", 0.72);
    } finally { bitmap.close(); }
  }
  const bucket = db.storage.from(threadId ? "chat-media" : "market-media");
  const path = [threadId, userId, uuid() + "." + ext].filter(Boolean).join("/");
  result(await bucket.upload(path, file, { contentType: file.type }));
  return threadId ? path : bucket.getPublicUrl(path).data.publicUrl;
}
