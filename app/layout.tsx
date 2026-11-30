import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MARKET — объявления",
  description: "Бесплатная площадка объявлений",
  manifest: "/manifest.webmanifest"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
