import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Последний бастион — выживи в катастрофе",
  description:
    "2D игра-выживалка: случайное бедствие, случайный бюджет — строй базу и спаси поселенцев.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
