"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { TheatrePoster } from "./TheatrePoster";
import { FeeTransparencyDialog } from "./FeeTransparencyDialog";
import { formatEur } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";
import type { DiscoveryPerformanceItem } from "@/lib/queries/storefront";
import type { LocalizedText } from "@/db/schema";

interface DiscoveryClientProps {
  locale: SupportedLocale;
  performances: DiscoveryPerformanceItem[];
  theatres: Array<{ id: string; slug: string; name: string; city: string; accentColor: string }>;
}

function getText(obj: LocalizedText, locale: SupportedLocale): string {
  return obj[locale] || obj.fi || obj.en || obj.sv || "";
}

function formatHelsinkiDate(iso: string, locale: SupportedLocale): string {
  const intlLoc = locale === "sv" ? "sv-FI" : locale === "en" ? "en-GB" : "fi-FI";
  return new Intl.DateTimeFormat(intlLoc, {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    timeZone: "Europe/Helsinki",
  }).format(new Date(iso));
}

function formatHelsinkiTime(iso: string, locale: SupportedLocale): string {
  const intlLoc = locale === "sv" ? "sv-FI" : locale === "en" ? "en-GB" : "fi-FI";
  return new Intl.DateTimeFormat(intlLoc, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Helsinki",
  }).format(new Date(iso));
}

function helsinkiDayKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Helsinki",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function DiscoveryClient({
  locale,
  performances,
  theatres,
}: DiscoveryClientProps) {
  const tHome = useTranslations("home");
  const tGenres = useTranslations("genres");

  const [selectedCity, setSelectedCity] = useState<string>("all");
  const [selectedTheatre, setSelectedTheatre] = useState<string>("all");
  const [selectedGenre, setSelectedGenre] = useState<string>("all");
  const [selectedDatePreset, setSelectedDatePreset] = useState<
    "all" | "today" | "tomorrow" | "weekend"
  >("all");
  const [selectedLanguage, setSelectedLanguage] = useState<string>("all");
  const [requireSurtitles, setRequireSurtitles] = useState(false);
  const [requireKaikukortti, setRequireKaikukortti] = useState(false);
  const [requireWheelchair, setRequireWheelchair] = useState(false);
  const [requireHearingLoop, setRequireHearingLoop] = useState(false);

  const cities = useMemo(
    () => Array.from(new Set(theatres.map((t) => t.city))),
    [theatres]
  );

  const featured = useMemo(() => {
    return (
      performances.find((p) => p.production.isFeatured) ??
      performances[0] ??
      null
    );
  }, [performances]);

  const filteredPerformances = useMemo(() => {
    const now = new Date();
    const todayKey = helsinkiDayKey(now);
    const tomorrow = new Date(now.getTime() + 86400000);
    const tomorrowKey = helsinkiDayKey(tomorrow);

    return performances.filter((item) => {
      if (selectedCity !== "all" && item.theatre.city !== selectedCity)
        return false;
      if (selectedTheatre !== "all" && item.theatre.slug !== selectedTheatre)
        return false;
      if (selectedGenre !== "all" && item.production.genre !== selectedGenre)
        return false;
      if (
        selectedLanguage !== "all" &&
        !item.production.languages.includes(selectedLanguage)
      ) {
        return false;
      }
      if (requireSurtitles && item.production.subtitleLanguages.length === 0)
        return false;
      if (requireKaikukortti && item.kaikukorttiRemaining <= 0) return false;
      if (requireWheelchair && !item.venue.hasWheelchair) return false;
      if (requireHearingLoop && !item.venue.hasHearingLoop) return false;

      if (selectedDatePreset !== "all") {
        const itemDate = new Date(item.startsAt);
        const itemKey = helsinkiDayKey(itemDate);
        if (selectedDatePreset === "today" && itemKey !== todayKey)
          return false;
        if (selectedDatePreset === "tomorrow" && itemKey !== tomorrowKey)
          return false;
        if (selectedDatePreset === "weekend") {
          const day = itemDate.getDay();
          if (day !== 5 && day !== 6 && day !== 0) return false;
        }
      }
      return true;
    });
  }, [
    performances,
    selectedCity,
    selectedTheatre,
    selectedGenre,
    selectedDatePreset,
    selectedLanguage,
    requireSurtitles,
    requireKaikukortti,
    requireWheelchair,
    requireHearingLoop,
  ]);

  // Unique productions matching current filters for the 3-column repertoire grid
  const repertoireProductions = useMemo(() => {
    const map = new Map<string, DiscoveryPerformanceItem>();
    for (const item of filteredPerformances) {
      if (!map.has(item.production.id)) {
        map.set(item.production.id, item);
      }
    }
    return Array.from(map.values());
  }, [filteredPerformances]);

  const genreLabel = (g: string) => {
    const keys = ["drama", "musical", "dance", "children", "experimental", "comedy"];
    return keys.includes(g) ? tGenres(g as "drama") : g;
  };

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-12 space-y-14">
      {/* 1. Featured Premiere Asymmetric 60/40 Editorial Split */}
      {featured && (
        <section
          aria-labelledby="featured-title"
          className="grid grid-cols-1 lg:grid-cols-12 border border-rule bg-ivory"
        >
          <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-rule aspect-[4/3] overflow-hidden">
            <TheatrePoster
              title={getText(featured.production.title, locale)}
              theatreName={featured.theatre.name}
              genreLabel={genreLabel(featured.production.genre)}
              theme={featured.production.posterTheme}
              aspect="landscape"
            />
          </div>
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.12em] text-graphite tabular-nums">
                <span className="text-burgundy font-semibold">
                  {tHome("featuredBadge")}
                </span>
                <span>·</span>
                <span>{formatHelsinkiDate(featured.startsAt, locale)}</span>
              </div>
              <p className="text-sm text-graphite">
                <Link
                  href={`/${locale}/teatterit/${featured.theatre.slug}`}
                  className="underline decoration-rule underline-offset-4 hover:text-ink"
                >
                  {featured.theatre.name}
                </Link>{" "}
                · {featured.venue.name}
              </p>
              <h1
                id="featured-title"
                className="font-serif text-4xl sm:text-5xl font-normal tracking-tight text-ink leading-[1.08]"
              >
                {getText(featured.production.title, locale)}
              </h1>
              <p className="text-sm sm:text-base leading-relaxed text-graphite">
                {getText(featured.production.subtitle, locale)}
              </p>
            </div>

            <div className="pt-4 border-t border-rule flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs uppercase tracking-wider text-graphite block">
                  {tHome("fromPrice")}
                </span>
                <span className="font-mono text-lg font-medium tabular-nums text-ink">
                  {formatEur(featured.minPriceCents, locale)}
                </span>
              </div>
              <Link
                href={`/${locale}/esitykset/${featured.production.slug}?perf=${featured.performanceId}`}
                className="bg-burgundy hover:bg-burgundy-hover text-ivory px-5 py-3 text-sm font-medium transition-colors"
              >
                {tHome("chooseSeats")} →
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 2. Search & Cultural Calendar Filters */}
      <section id="kalenteri" aria-labelledby="calendar-heading" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-rule pb-4">
          <h2
            id="calendar-heading"
            className="font-serif text-3xl font-normal tracking-tight text-ink"
          >
            {tHome("todayAndWeek")}
          </h2>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCity("all")}
              aria-pressed={selectedCity === "all"}
              className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                selectedCity === "all"
                  ? "bg-ink text-ivory border-ink"
                  : "bg-ivory text-ink border-rule hover:bg-linen"
              }`}
            >
              {tHome("allCities")}
            </button>
            {cities.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => setSelectedCity(city)}
                aria-pressed={selectedCity === city}
                className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                  selectedCity === city
                    ? "bg-ink text-ivory border-ink"
                    : "bg-ivory text-ink border-rule hover:bg-linen"
                }`}
              >
                {city}
              </button>
            ))}
          </div>
        </div>

        <search aria-label={tHome("filterLabel")}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-linen border border-rule p-4">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-theatre"
                className="text-xs font-semibold uppercase tracking-wider text-graphite"
              >
                {tHome("allTheatres")}
              </label>
              <select
                id="filter-theatre"
                value={selectedTheatre}
                onChange={(e) => setSelectedTheatre(e.target.value)}
                className="bg-ivory border border-rule px-3 py-2 text-sm text-ink min-h-10"
              >
                <option value="all">{tHome("allTheatres")}</option>
                {theatres.map((th) => (
                  <option key={th.id} value={th.slug}>
                    {th.name} ({th.city})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-genre"
                className="text-xs font-semibold uppercase tracking-wider text-graphite"
              >
                {tHome("allGenres")}
              </label>
              <select
                id="filter-genre"
                value={selectedGenre}
                onChange={(e) => setSelectedGenre(e.target.value)}
                className="bg-ivory border border-rule px-3 py-2 text-sm text-ink min-h-10"
              >
                <option value="all">{tHome("allGenres")}</option>
                <option value="drama">{tGenres("drama")}</option>
                <option value="musical">{tGenres("musical")}</option>
                <option value="dance">{tGenres("dance")}</option>
                <option value="children">{tGenres("children")}</option>
                <option value="experimental">{tGenres("experimental")}</option>
                <option value="comedy">{tGenres("comedy")}</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-date"
                className="text-xs font-semibold uppercase tracking-wider text-graphite"
              >
                {tHome("allDates")}
              </label>
              <select
                id="filter-date"
                value={selectedDatePreset}
                onChange={(e) =>
                  setSelectedDatePreset(
                    e.target.value as "all" | "today" | "tomorrow" | "weekend"
                  )
                }
                className="bg-ivory border border-rule px-3 py-2 text-sm text-ink min-h-10"
              >
                <option value="all">{tHome("allDates")}</option>
                <option value="today">{tHome("today")}</option>
                <option value="tomorrow">{tHome("tomorrow")}</option>
                <option value="weekend">{tHome("weekend")}</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-lang"
                className="text-xs font-semibold uppercase tracking-wider text-graphite"
              >
                {tHome("allLanguages")}
              </label>
              <select
                id="filter-lang"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className="bg-ivory border border-rule px-3 py-2 text-sm text-ink min-h-10"
              >
                <option value="all">{tHome("allLanguages")}</option>
                <option value="fi">Suomi (FI)</option>
                <option value="sv">Svenska (SV)</option>
                <option value="en">English (EN)</option>
                <option value="nonverbal">Sanaton / Non-verbal</option>
              </select>
            </div>

            <fieldset className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 border-t border-rule/70">
              <legend className="visually-hidden">
                {tHome("accessibilityFilters")}
              </legend>
              <span className="text-xs font-semibold uppercase tracking-wider text-graphite">
                {tHome("accessibilityFilters")}:
              </span>
              <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireSurtitles}
                  onChange={(e) => setRequireSurtitles(e.target.checked)}
                  className="accent-burgundy w-4 h-4"
                />
                {tHome("surtitles")}
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireWheelchair}
                  onChange={(e) => setRequireWheelchair(e.target.checked)}
                  className="accent-burgundy w-4 h-4"
                />
                {tHome("wheelchair")}
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireHearingLoop}
                  onChange={(e) => setRequireHearingLoop(e.target.checked)}
                  className="accent-burgundy w-4 h-4"
                />
                {tHome("hearingLoop")}
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireKaikukortti}
                  onChange={(e) => setRequireKaikukortti(e.target.checked)}
                  className="accent-burgundy w-4 h-4"
                />
                {tHome("kaikukortti")}
              </label>
            </fieldset>
          </div>
        </search>

        {/* Chronological Timetable Strip */}
        <div className="border-t border-b border-rule divide-y divide-rule bg-ivory">
          {filteredPerformances.length === 0 ? (
            <p className="p-6 text-sm text-graphite">{tHome("noResults")}</p>
          ) : (
            filteredPerformances.map((item) => {
              const isSoldOut = item.status === "sold_out" || item.availableSeats === 0;
              return (
                <div
                  key={item.performanceId}
                  className="px-4 py-3.5 grid grid-cols-1 md:grid-cols-12 items-center gap-3 hover:bg-paper transition-colors"
                >
                  <div className="md:col-span-2 flex items-baseline gap-3 tabular-nums">
                    <span className="font-mono text-sm font-medium text-ink">
                      {formatHelsinkiTime(item.startsAt, locale)}
                    </span>
                    <span className="text-xs text-graphite">
                      {formatHelsinkiDate(item.startsAt, locale)}
                    </span>
                  </div>

                  <div className="md:col-span-4">
                    <Link
                      href={`/${locale}/esitykset/${item.production.slug}?perf=${item.performanceId}`}
                      className="font-serif text-lg font-medium text-ink hover:text-burgundy transition-colors"
                    >
                      {getText(item.production.title, locale)}
                    </Link>
                    {item.production.subtitleLanguages.length > 0 && (
                      <span className="ml-2 text-[11px] uppercase tracking-wider text-graphite">
                        ({item.production.subtitleLanguages.join("/")} tekst.)
                      </span>
                    )}
                  </div>

                  <div className="md:col-span-3 text-sm text-graphite">
                    <Link
                      href={`/${locale}/teatterit/${item.theatre.slug}`}
                      className="hover:text-ink underline decoration-rule underline-offset-2"
                    >
                      {item.theatre.name}
                    </Link>
                    <span className="text-xs block">
                      {item.venue.name} · {item.theatre.city}
                    </span>
                  </div>

                  <div className="md:col-span-2 text-xs tabular-nums">
                    {isSoldOut ? (
                      <span className="inline-block px-2 py-0.5 bg-linen text-graphite font-medium">
                        {tHome("soldOut")}
                      </span>
                    ) : item.isGeneralAdmission ? (
                      <span className="text-seat-available font-medium">
                        {tHome("seatsGeneral", { count: item.availableSeats })}
                      </span>
                    ) : (
                      <span
                        className={
                          item.availableSeats <= 5
                            ? "text-burgundy font-semibold"
                            : "text-seat-available font-medium"
                        }
                      >
                        {tHome("seatsLeft", { count: item.availableSeats })}
                      </span>
                    )}
                  </div>

                  <div className="md:col-span-1 flex justify-end">
                    <Link
                      href={`/${locale}/esitykset/${item.production.slug}?perf=${item.performanceId}`}
                      aria-label={`${getText(item.production.title, locale)} — ${tHome("chooseSeats")}`}
                      className="border border-rule px-3 py-1.5 text-xs font-medium text-ink hover:border-ink hover:bg-linen transition-colors tabular-nums"
                    >
                      {formatEur(item.minPriceCents, locale)} →
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 3. Repertoire 3-Column Editorial Poster Grid */}
      <section aria-labelledby="repertoire-heading" className="space-y-6">
        <h2
          id="repertoire-heading"
          className="font-serif text-3xl font-normal tracking-tight text-ink border-b border-rule pb-3"
        >
          {tHome("repertoire")}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
          {repertoireProductions.map((item) => (
            <article key={item.production.id} className="group flex flex-col">
              <Link
                href={`/${locale}/esitykset/${item.production.slug}`}
                className="block border border-rule aspect-[3/4] overflow-hidden mb-3"
              >
                <TheatrePoster
                  title={getText(item.production.title, locale)}
                  theatreName={item.theatre.name}
                  genreLabel={genreLabel(item.production.genre)}
                  theme={item.production.posterTheme}
                  aspect="portrait"
                />
              </Link>
              <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.1em] text-graphite mb-1">
                <span>
                  {genreLabel(item.production.genre)} · {item.theatre.city}
                </span>
                <span className="font-mono">
                  {item.production.languages.join("/").toUpperCase()}
                </span>
              </div>
              <h3 className="font-serif text-2xl font-normal text-ink group-hover:text-burgundy transition-colors">
                <Link href={`/${locale}/esitykset/${item.production.slug}`}>
                  {getText(item.production.title, locale)}
                </Link>
              </h3>
              <p className="text-sm text-graphite mt-1 line-clamp-2">
                {getText(item.production.subtitle, locale)}
              </p>
              <div className="mt-3 pt-2 border-t border-rule flex items-center justify-between text-xs text-graphite tabular-nums">
                <span>{item.theatre.name}</span>
                <span className="font-mono text-ink font-medium">
                  {tHome("fromPrice")} {formatEur(item.minPriceCents, locale)}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 4. Cooperative Member Theatres Strip */}
      <section id="teatterit" aria-labelledby="theatres-heading" className="space-y-4">
        <div className="flex items-baseline justify-between border-b border-rule pb-3">
          <h2
            id="theatres-heading"
            className="font-serif text-3xl font-normal tracking-tight text-ink"
          >
            {tHome("allTheatres")}
          </h2>
          <FeeTransparencyDialog
            locale={locale}
            triggerLabel={tHome("transparencyLink")}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {theatres.map((th) => (
            <Link
              key={th.id}
              href={`/${locale}/teatterit/${th.slug}`}
              className="border border-rule bg-ivory p-5 hover:border-ink transition-colors flex flex-col justify-between gap-4"
            >
              <div>
                <div
                  className="h-1 w-10 mb-3"
                  style={{ backgroundColor: th.accentColor }}
                  aria-hidden="true"
                />
                <h3 className="font-serif text-xl font-medium text-ink">
                  {th.name}
                </h3>
                <p className="text-xs uppercase tracking-wider text-graphite mt-1">
                  {th.city}
                </p>
              </div>
              <span className="text-xs font-medium text-burgundy">
                {tHome("repertoire")} →
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
