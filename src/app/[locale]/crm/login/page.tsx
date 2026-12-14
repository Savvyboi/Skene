"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";

const DEMO_ACCOUNTS = [
  {
    label: "Kansallispaja Theatre Admin",
    email: "admin.kansallispaja@esimerkki.example",
    role: "theatre_admin",
  },
  {
    label: "Svenska Scenen Box Office",
    email: "kassa.svenska@esimerkki.example",
    role: "box_office",
  },
  {
    label: "Ovivalvonta (Door Scanner)",
    email: "ovi.kansallispaja@esimerkki.example",
    role: "door_scanner",
  },
  {
    label: "Osuuskunta Super-Admin",
    email: "osuuskunta@esimerkki.example",
    role: "coop_admin",
  },
];

export default function CrmLoginPage() {
  const router = useRouter();
  const routeParams = useParams<{ locale: string }>();
  const locale = routeParams?.locale ?? "fi";
  const [email, setEmail] = useState("admin.kansallispaja@esimerkki.example");
  const [password, setPassword] = useState("SkeneDemo2027!");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const res = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      setError("Kirjautuminen epäonnistui. Tarkista sähköposti ja salasana.");
      setLoading(false);
      return;
    }

    router.push(`/${locale}/crm`);
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-md px-4 py-14 space-y-6">
      <div className="border border-rule bg-ivory p-6 sm:p-8 space-y-5">
        <div className="border-b border-rule pb-3">
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            Skene Osuuskunta · Henkilökunta
          </p>
          <h1 className="font-serif text-3xl text-ink mt-1">
            Kirjaudu Teatteri-CRM:ään
          </h1>
        </div>

        {error && (
          <p role="alert" className="text-sm text-burgundy border border-burgundy p-3 bg-linen">
            {error}
          </p>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="crm-email" className="text-xs font-semibold uppercase tracking-wider text-graphite">
              Sähköposti
            </label>
            <input
              id="crm-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="crm-pw" className="text-xs font-semibold uppercase tracking-wider text-graphite">
              Salasana
            </label>
            <input
              id="crm-pw"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-ink hover:bg-burgundy text-ivory py-3 text-sm font-medium cursor-pointer"
          >
            {loading ? "Kirjaudutaan..." : "Kirjaudu sisään →"}
          </button>
        </form>

        <div className="border-t border-rule pt-4 space-y-2">
          <p className="text-xs uppercase tracking-wider text-graphite font-semibold">
            Demo-roolit (salasana: SkeneDemo2027!)
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("SkeneDemo2027!");
                }}
                className="text-left border border-rule bg-paper px-3 py-2 text-xs hover:border-ink cursor-pointer flex justify-between"
              >
                <span className="font-medium text-ink">{acc.label}</span>
                <span className="font-mono text-graphite">{acc.role}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
