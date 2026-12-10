"use client";

import { cn } from "@/lib/utils";
import { Activity, AlertTriangle, Bug, Home, ServerCog, Settings2, Users } from "lucide-react";
import { useSession } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string; icon: typeof Home; adminOnly?: boolean };

const HOME: NavItem = { href: "/", label: "Home", icon: Home };

// Every page except Home. Admin-only pages sit in the same A-Z list (so
// Incident Management lands next to Incident Tracking) and carry an "Admin" tag.
const PAGES: NavItem[] = [
  { href: "/status", label: "Partner Status", icon: Activity },
  { href: "/cdxp-job-status", label: "CDXP Job Status", icon: ServerCog },
  { href: "/weekly-bug-report", label: "Weekly Bug Report", icon: Bug },
  { href: "/incident-tracking", label: "Incident Tracking", icon: AlertTriangle },
  { href: "/admin/incident-management", label: "Incident Management", icon: Settings2, adminOnly: true },
  { href: "/admin/users", label: "User Management", icon: Users, adminOnly: true },
];

// Home first, then the pages this user may see, alphabetical by label
// (new pages fall into place on their own).
function navItemsFor(isAdmin: boolean): NavItem[] {
  const visible = PAGES.filter((p) => isAdmin || !p.adminOnly);
  return [HOME, ...visible.sort((a, b) => a.label.localeCompare(b.label))];
}

export function AppSidebar({ userPanel }: { userPanel?: React.ReactNode }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const role = session?.user?.role ?? "Viewer";

  const navItems = navItemsFor(role === "Admin");

  return (
    <aside
      className={cn(
        "flex flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shrink-0 w-64 h-screen sticky top-0"
      )}
    >
      <div className="flex h-16 items-center px-4 pt-6 mb-5">
        <Link href="/">
          <Image src="/das-logo.svg" alt="DAS Technology" width={160} height={48} className="w-full h-auto object-contain object-left" />
        </Link>
      </div>
      <nav className="flex flex-col gap-1 p-2 pt-4 flex-1">
        {navItems.map(({ href, label, icon: Icon, adminOnly }) => {
          const isActive = pathname === href || (href !== "/" && pathname.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              title={label}
              className={cn(
                "flex items-center gap-3 rounded-lg px-2 py-1.5 text-md font-medium transition-colors",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon
                className={cn("shrink-0 h-4 w-4", isActive ? "text-sidebar-accent-foreground" : "")}
                aria-hidden="true"
              />
              <span className="truncate">{label}</span>
              {adminOnly && (
                <span className="ml-auto shrink-0 rounded-full border border-sidebar-border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Admin
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      {userPanel}
    </aside>
  );
}
