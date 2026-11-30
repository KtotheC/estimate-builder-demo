import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { StagingBanner } from "@/components/staging-banner";
import { appEnvironmentName } from "@/lib/app-environment";
import { isStagingEnvironment, supabaseEnvStatus } from "@/lib/supabase/browser";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Estimate Builder Demo",
  description: "Event estimate planning workspace for Demo Event Services.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const env = supabaseEnvStatus();
  const environmentName = appEnvironmentName(env.configured, isStagingEnvironment());

  return (
    <html
      lang="en"
      data-env={environmentName}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex h-full flex-col overflow-hidden print:h-auto print:overflow-visible">
        <StagingBanner />
        {children}
      </body>
    </html>
  );
}
