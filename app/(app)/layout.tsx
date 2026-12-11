"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import Footer from "@/components/Footer";
import { LogoMark } from "@/components/Logo";
import {
  IconCalendar, IconHome, IconInfo, IconList, IconMenu, IconPie, IconScale, IconSettings, IconTag, IconTarget, IconWallet, IconX,
} from "@/components/Icons";
import { TourProvider, useTour } from "@/components/Tour";
import { Spinner } from "@/components/ui";
import { DataProvider, useData } from "@/lib/data";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { useSession } from "@/lib/useSession";

const NAV = [
  { section: "Overview" },
  { href: "/dashboard", label: "Dashboard", icon: IconHome },
  { href: "/transactions", label: "Transactions", icon: IconList },
  { href: "/accounts", label: "Accounts", icon: IconWallet },
  { section: "Plan" },
  { href: "/budgets", label: "Budgets", icon: IconPie },
  { href: "/bills", label: "Bills", icon: IconCalendar },
  { href: "/goals", label: "Goals", icon: IconTarget },
  { section: "Decide & save" },
  { href: "/evaluate", label: "Can I Buy This?", icon: IconScale, badge: "IQ" },
  { href: "/shopping", label: "Smart Shopping", icon: IconTag },
  { section: "" },
  { href: "/settings", label: "Settings", icon: IconSettings },
] as const;

export default function AppLayout({ children }: { children: ReactNode }) {
  const { session, loading } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!supabaseConfigured || (!loading && !session)) router.replace("/login");
  }, [loading, session, router]);

  if (loading || !session) return <Spinner />;
  return (
    <DataProvider userId={session.user.id}>
      <TourProvider>
        <Shell email={session.user.email ?? ""}>{children}</Shell>
      </TourProvider>
    </DataProvider>
  );
}

function Shell({ email, children }: { email: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, loading, error, reload } = useData();
  const [open, setOpen] = useState(false);
  const tour = useTour();

  useEffect(() => setOpen(false), [pathname]);

  const signOut = async () => {
    // "local": only this browser. The default ("global") would also sign out everyone else using the same (shared demo) account.
    await getSupabase().auth.signOut({ scope: "local" });
    router.replace("/login");
  };

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <Link href="/dashboard" className="brand">
          <LogoMark size={34} onDark />
          <span>Dollar<span className="iq">IQ</span></span>
        </Link>
        <nav className="nav" aria-label="Main">
          {NAV.map((item, i) =>
            "section" in item ? (
              item.section ? <div key={i} className="nav-section">{item.section}</div> : <div key={i} style={{ height: 14 }} />
            ) : (
              <Link key={item.href} href={item.href} className={pathname.startsWith(item.href) ? "on" : ""}>
                <item.icon />
                {item.label}
                {"badge" in item && <span className="nav-badge">{item.badge}</span>}
              </Link>
            ),
          )}
          <button className="nav-tour" onClick={tour.start}><IconInfo /> Take the tour</button>
        </nav>
        <div className="sidebar-foot">
          <div className="who">{profile?.display_name || "Signed in"}</div>
          <div className="tiny" style={{ color: "#8ea4bb", overflow: "hidden", textOverflow: "ellipsis" }}>{email}</div>
          <button className="sm" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <Link href="/dashboard" className="brand">
            <LogoMark size={30} onDark />
            <span>Dollar<span className="iq">IQ</span></span>
          </Link>
          <button className="icon-btn" style={{ color: "#fff" }} onClick={() => setOpen(!open)} aria-label="Menu">
            {open ? <IconX /> : <IconMenu />}
          </button>
        </header>
        <main className="content">
          {loading ? (
            <Spinner />
          ) : error ? (
            <div className="card">
              <h2>We couldn&apos;t load your data</h2>
              <p className="muted mt-8">{error}</p>
              <button className="primary mt-16" onClick={reload}>Try again</button>
            </div>
          ) : (
            children
          )}
        </main>
        <Footer />
      </div>
    </div>
  );
}
