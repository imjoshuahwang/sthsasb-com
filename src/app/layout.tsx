import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { THEME_COOKIE, parseThemeCookie } from "@/lib/theme";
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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Read before render (not in a client effect) so the very first HTML byte
  // already carries the right class — see src/lib/theme.ts and
  // src/components/theme-provider.tsx for why a cookie instead of the
  // localStorage next-themes defaults to.
  const jar = await cookies();
  const theme = parseThemeCookie(jar.get(THEME_COOKIE)?.value);

  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased ${theme === "dark" ? "dark" : ""}`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider defaultTheme={theme}>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
