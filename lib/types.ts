export const categories = [
  ["clothing", "Одежда"], ["electronics", "Техника"], ["home", "Дом и интерьер"],
  ["sport", "Спорт"], ["hobbies", "Хобби"], ["kids", "Детское"], ["other", "Другое"],
] as const;

export type Category = typeof categories[number][0];
export type Sort = "recommended" | "newest" | "cheap" | "expensive";
export type Filters = {
  query: string; category: Category | ""; city: string; sort: Sort; offset: number;
  minPrice: number | null; maxPrice: number | null; activeOnly: boolean; withPhoto: boolean;
};

export const maxListingPrice = 9999999999.99;

export type Profile = { id: string; username: string; avatar_url: string | null; created_at: string };
export type Listing = {
  id: string; owner_id: string; title: string; price: number; category: Category;
  description: string; location: string; images: string[];
  status: "active" | "reserved" | "closed"; created_at: string;
};
export type ListingInput = Pick<Listing, "title" | "price" | "category" | "description" | "location" | "images">;
export type Review = {
  id: string; author_id: string; seller_id: string; rating: number; body: string;
  images: string[]; created_at: string;
};
export type Reservation = { listing_id: string; buyer_id: string; created_at: string };
export type Favorite = { listing_id: string; user_id: string };
export type Thread = { id: string; user_a: string; user_b: string; updated_at: string };
export type Message = {
  id: string; thread_id: string; sender_id: string; body: string;
  image_path: string | null; image_url?: string; created_at: string;
};

export const date = (value: string) => new Date(value).toLocaleDateString("ru-RU", {
  day: "numeric", month: "short", timeZone: "Europe/Moscow",
});
export const price = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value) + " ₽";
export const categoryName = (value: string) => categories.find(([key]) => key === value)?.[1] ?? "Другое";
export const pageSize = 24;
