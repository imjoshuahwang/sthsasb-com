import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Santa Teresa ASB",
  description:
    "Signup and volunteer-hours site for Santa Teresa High School ASB.",
};

export const viewport: Viewport = {
  themeColor: "#2c3e50",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // No server-side cookie read here on purpose (there used to be one, for
  // picking the first-paint <html> class from a theme cookie) — reading a
  // cookie is a Next.js "dynamic API" call, and using one in the ROOT
  // layout forced every single route in the app to render dynamically, even
  // pages with no per-user content at all (see the red-team audit's route-
  // staticness finding). next-themes already solves the same flash-of-
  // wrong-theme problem without any server involvement: ThemeProvider
  // injects a blocking inline script that sets the class from localStorage
  // before first paint, which is exactly what suppressHydrationWarning below
  // is for. See theme-provider.tsx and theme-toggle.tsx.
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
