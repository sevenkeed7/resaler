import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Resaler — вещи с новой историей",
  description: "Покупайте, продавайте и находите вещи рядом с вами на Resaler.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
