import type { Favorite, Listing, Message, Profile, Reservation, Review, Thread } from "./types";

export const demoAccounts = [
  { email: "alina@resaler.demo", id: "alina", username: "Алина В." },
  { email: "max@resaler.demo", id: "max", username: "Максим К." },
];
export const demoPassword = "Resaler2026!";
const published = (day: number) => new Date(Date.UTC(2026, 11, day, 9)).toISOString();

type DemoState = {
  users: Record<string, string>; passwords?: Record<string, { salt: string; digest: string }>; profiles: Profile[]; listings: Listing[];
  favorites: Favorite[]; reservations: Reservation[]; reviews: Review[];
  threads: Thread[]; messages: Message[];
};
export function seed(): DemoState {
  return {
    users: Object.fromEntries(demoAccounts.map(({ email, id }) => [email, id])),
    profiles: [
      ...demoAccounts.map(({ id, username }) => ({ id, username, avatar_url: null, created_at: published(1) })),
      { id: "olga", username: "Ольга С.", avatar_url: null, created_at: published(1) },
    ],
    listings: [
      { id: "sneakers", owner_id: "max", title: "Кроссовки New Balance 530", price: 5200, category: "clothing",
        location: "Москва", images: ["/market/sneakers.webp"], status: "active", created_at: published(2),
        description: "Размер 38, светло-бежевые с шалфейными вставками. Носила несколько раз, подошва чистая. Можно примерить при встрече." },
      { id: "camera", owner_id: "olga", title: "Цифровая камера Canon IXUS", price: 7800, category: "electronics",
        location: "Санкт-Петербург", images: ["/market/camera.webp"], status: "active", created_at: published(2),
        description: "Компактная камера в серебристом корпусе. В комплекте аккумулятор и зарядка. Всё работает, есть мелкие следы использования." },
      { id: "bag", owner_id: "alina", title: "Кожаная сумка через плечо", price: 3100, category: "clothing",
        location: "Казань", images: ["/market/bag.webp"], status: "active", created_at: published(1),
        description: "Шоколадная сумка из натуральной кожи. Ремешок регулируется, внутри карман на молнии. Размер 27 × 16 см." },
      { id: "headphones", owner_id: "max", title: "Беспроводные наушники Sony", price: 6400, category: "electronics",
        location: "Екатеринбург", images: ["/market/headphones.webp"], status: "active", created_at: published(1),
        description: "Беспроводные наушники с шумоподавлением. Амбушюры в хорошем состоянии, кабель для зарядки в комплекте." },
    ],
    favorites: [{ listing_id: "camera", user_id: "alina" }], reservations: [],
    reviews: [{ id: "review", author_id: "olga", seller_id: "max", rating: 5, body: "Договорились о встрече в тот же день. Вещь в отличном состоянии, спасибо!", images: [], created_at: published(1) }],
    threads: [{ id: "demo-chat", user_a: "alina", user_b: "max", updated_at: published(2) }],
    messages: [{ id: "demo-message", thread_id: "demo-chat", sender_id: "max", body: "Привет! Кроссовки ещё в продаже. Если интересно, могу прислать дополнительные фото.", image_path: null, created_at: published(2) }],
  };
}

let state: DemoState | undefined;
export const demoEvent = "resaler-demo-update";
export function demoData() {
  const stored = localStorage.getItem("resaler:market:v1");
  if (stored) state = JSON.parse(stored) as DemoState;
  return state ??= seed();
}
export function changeDemo(mutate: (current: DemoState) => void) {
  const current = structuredClone(demoData());
  mutate(current);
  localStorage.setItem("resaler:market:v1", JSON.stringify(current));
  state = current;
  window.dispatchEvent(new Event(demoEvent));
}
const sessionKey = "resaler:account";
export const demoSession = () => localStorage.getItem(sessionKey);
export function setDemoSession(id: string | null) {
  if (id) localStorage.setItem(sessionKey, id);
  else localStorage.removeItem(sessionKey);
  window.dispatchEvent(new Event(demoEvent));
}
export const now = () => new Date().toISOString();

export async function demoDigest(password: string, salt: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 120000 }, key, 256);
  return Array.from(new Uint8Array(bits)).map(byte => byte.toString(16).padStart(2, "0")).join("");
}
