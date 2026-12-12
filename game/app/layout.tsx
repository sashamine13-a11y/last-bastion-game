import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Последний бастион — выживание с видом сбоку",
  description:
    "2D side-view игра: случайная катастрофа, случайный капитал в рублях — копайте, стройте, проводите свет и выживайте.",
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
