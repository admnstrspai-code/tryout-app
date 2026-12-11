import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// 1. Kita tambahkan metadata yang lebih rapi
export const metadata: Metadata = {
  title: "Aplikasi Tryout",
  description: "Sistem Informasi Tryout Online",
};

// 2. INI KUNCI UTAMANYA: Pengaturan Viewport untuk HP
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* 3. Saya tambahkan bg-gray-50 agar background tidak terlalu putih menyilaukan */}
      <body className="min-h-full flex flex-col bg-gray-50">{children}</body>
    </html>
  );
}