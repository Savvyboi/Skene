"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { TheatreRole } from "@/db/schema";

interface CrmSidebarProps {
  locale: string;
  userName: string;
  userEmail: string;
  twoFactorEnabled: boolean;
  activeTheatre: {
    theatreId: string;
    theatreName: string;
    accentColor: string;
    role: TheatreRole;
  };
  memberships: Array<{
    theatreId: string;
    theatreName: string;
    role: TheatreRole;
  }>;
}

export function CrmSidebar({
  locale,
  userName,
  userEmail,
  twoFactorEnabled,
  activeTheatre,
  memberships,
}: CrmSidebarProps) {
  const t = useTranslations("crm");
  const pathname = usePathname() ?? `/${locale}/crm`;
  const router = useRouter();

  const role = activeTheatre.role;

  const allNavItems: Array<{
    href: string;
    label: string;
    roles: TheatreRole[];
  }> = [
    {
      href: `/${locale}/crm`,
      label: t("dashboard"),
      roles: ["coop_admin", "theatre_admin", "box_office"],
    },
    {
      href: `/${locale}/crm/esitykset`,
      label: t("productions"),
      roles: ["coop_admin", "theatre_admin", "box_office"],
    },
    {
      href: `/${locale}/crm/salit`,
      label: t("venues"),
      roles: ["coop_admin", "theatre_admin"],
    },
    {
      href: `/${locale}/crm/lippukassa`,
      label: t("boxOffice"),
      roles: ["coop_admin", "theatre_admin", "box_office"],
    },
    {
      href: `/${locale}/crm/asiakkaat`,
      label: t("patrons"),
      roles: ["coop_admin", "theatre_admin", "box_office"],
    },
    {
      href: `/${locale}/crm/tarjoilut`,
      label: t("catering"),
      roles: ["coop_admin", "theatre_admin", "box_office"],
    },
    {
      href: `/${locale}/crm/ovivalvonta`,
      label: t("scanner"),
      roles: ["coop_admin", "theatre_admin", "box_office", "door_scanner"],
    },
    {
      href: `/${locale}/crm/kampanjat`,
      label: t("campaigns"),
      roles: ["coop_admin", "theatre_admin"],
    },
    {
      href: `/${locale}/crm/kyselyt`,
      label: t("surveys"),
      roles: ["coop_admin", "theatre_admin"],
    },
    {
      href: `/${locale}/crm/lahjoittajat`,
      label: t("donors"),
      roles: ["coop_admin", "theatre_admin"],
    },
    {
      href: `/${locale}/crm/raportit`,
      label: t("reports"),
      roles: ["coop_admin", "theatre_admin"],
    },
    {
      href: `/${locale}/crm/lokit`,
      label: t("logs"),
      roles: ["coop_admin", "theatre_admin"],
    },
  ];
  const navItems = allNavItems.filter((item) => item.roles.includes(role));

  async function handleSwitchTheatre(theatreId: string) {
    await fetch("/api/crm/switch-theatre", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theatreId }),
    });
    router.refresh();
  }

  async function handleSignOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push(`/${locale}/crm/login`);
    router.refresh();
  }

  return (
    <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-rule bg-ivory p-4 space-y-5 no-print">
      <div
        className="border-b border-rule pb-4 space-y-2"
        style={{ borderTop: `3px solid ${activeTheatre.accentColor}`, paddingTop: "0.75rem" }}
      >
        <div className="text-[11px] font-mono uppercase tracking-wider text-graphite">
          {t("title")} · {role}
        </div>
        {memberships.length > 1 ? (
          <div>
            <label htmlFor="theatre-switch" className="visually-hidden">
              {t("activeTheatre")}
            </label>
            <select
              id="theatre-switch"
              value={activeTheatre.theatreId}
              onChange={(e) => handleSwitchTheatre(e.target.value)}
              className="w-full border border-rule bg-paper px-2.5 py-2 text-sm font-medium text-ink"
            >
              {memberships.map((m) => (
                <option key={m.theatreId} value={m.theatreId}>
                  {m.theatreName}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="font-serif text-xl text-ink">
            {activeTheatre.theatreName}
          </div>
        )}
      </div>

      <nav aria-label="CRM" className="space-y-1">
        {navItems.map((item) => {
          const isExact = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isExact ? "page" : undefined}
              className={`block px-3 py-2 text-sm transition-colors border-l-2 ${
                isExact
                  ? "border-burgundy bg-linen font-medium text-ink"
                  : "border-transparent text-graphite hover:text-ink hover:bg-paper"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-rule pt-4 space-y-2 text-xs text-graphite">
        <div className="font-medium text-ink">{userName}</div>
        <div className="font-mono truncate">{userEmail}</div>
        <div className="flex items-center justify-between pt-1">
          <span>TOTP 2FA: {twoFactorEnabled ? "Aktiivinen" : "Valinnainen"}</span>
        </div>
        <div className="flex items-center justify-between pt-2">
          <Link href={`/${locale}`} className="underline hover:text-ink">
            ← {t("backToStore")}
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="text-burgundy underline cursor-pointer"
          >
            Kirjaudu ulos
          </button>
        </div>
      </div>
    </aside>
  );
}
