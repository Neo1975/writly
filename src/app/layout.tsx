import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { auth, signOut } from "@/auth";
import { EARLY_DIAG_SCRIPT } from "@/lib/client/early-diag";
import QuickCapture from "@/components/notes/QuickCapture";
import PwaSetup, { SignOutButton } from "@/components/ui/PwaSetup";
import SyncStatus from "@/components/ui/SyncStatus";
import "./globals.css";

export const metadata: Metadata = {
  title: "Writly",
  description: "Scrittura di racconti, romanzi e saghe, con le versioni su GitHub.",
  // iPad: aggiunta alla schermata Home, si apre a tutto schermo.
  appleWebApp: { capable: true, title: "Writly", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#f6f5f2" };

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/" });
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const session = await auth();
  // Il nonce della CSP (messo da proxy.ts) serve allo script di diagnostica in testa alla pagina.
  const nonce = /'nonce-([^']+)'/.exec((await headers()).get("content-security-policy") ?? "")?.[1];
  return (
    <html lang="it">
      <body>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: EARLY_DIAG_SCRIPT }} />
        <header className="topbar">
          <Link href="/" className="brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- piccolo SVG locale, niente da ottimizzare */}
            <img src="/icons/icon.svg" alt="" width={26} height={26} className="brand-mark" />
            Writly
          </Link>
          {session?.user && (
            <nav aria-label="Sezioni" className="topnav">
              <Link href="/">Libreria</Link>
              <Link href="/strutture">Strutture</Link>
              <Link href="/appunti">Appunti</Link>
            </nav>
          )}
          <span className="spacer" />
          {session?.user && <SyncStatus />}
          {session?.user && <QuickCapture />}
          {session?.user && (
            <>
              <span className="small muted">{session.login ?? session.user.name}</span>
              <SignOutButton signOutAction={signOutAction} />
            </>
          )}
        </header>
        <PwaSetup />
        {children}
      </body>
    </html>
  );
}
