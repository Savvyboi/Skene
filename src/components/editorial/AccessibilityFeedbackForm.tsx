"use client";

import { useState } from "react";
import type { SupportedLocale } from "@/config/brand";

export function AccessibilityFeedbackForm({ locale }: { locale: SupportedLocale }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSent(true);
  }

  return (
    <section className="border border-rule bg-ivory p-6 space-y-4">
      <h2 className="font-serif text-2xl text-ink">
        {locale === "en"
          ? "Report an accessibility barrier"
          : locale === "sv"
            ? "Rapportera tillgänglighetsbrist"
            : "Anna saavutettavuuspalautetta"}
      </h2>

      {sent ? (
        <p role="status" className="text-sm text-seat-available border border-seat-available/40 bg-paper p-4">
          Kiitos palautteestasi! Saavutettavuusvastaavamme käsittelee ilmoituksen 2 arkipäivän kuluessa.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="a11y-name" className="text-xs font-semibold uppercase tracking-wider text-graphite">
              Nimi
            </label>
            <input
              id="a11y-name"
              name="name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm min-h-11"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="a11y-email" className="text-xs font-semibold uppercase tracking-wider text-graphite">
              Sähköposti
            </label>
            <input
              id="a11y-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm min-h-11"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="a11y-msg" className="text-xs font-semibold uppercase tracking-wider text-graphite">
              Kuvaus havainnosta
            </label>
            <textarea
              id="a11y-msg"
              name="message"
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="border border-rule bg-paper px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="bg-ink hover:bg-burgundy text-ivory px-5 py-2.5 text-sm font-medium cursor-pointer"
          >
            Lähetä saavutettavuuspalaute
          </button>
        </form>
      )}
    </section>
  );
}
