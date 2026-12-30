import "./globals.css";

export const metadata = { title: "Echo", description: "Chat with Echo AI" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en"><body>{children}</body></html>;
}
