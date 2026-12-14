"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatEur, formatVatPercent } from "@/lib/vat";
import type { SupportedLocale } from "@/config/brand";
import type { TicketType } from "@/db/schema";

interface StoredCartPayload {
  performanceId: string;
  theatreId: string;
  theatreName: string;
  productionSlug: string;
  productionTitle: string;
  startsAt: string;
  venueName: string;
  seatingType: "reserved" | "general_admission";
  lockToken: string;
  lockExpiresAt: string;
  seats: Array<{
    performanceSeatId: string;
    section: string;
    rowLabel: string;
    seatNumber: number;
    priceTier: "A" | "B" | "C";
    ticketType: TicketType;
  }>;
  gaQuantity: number;
  gaTicketType: TicketType;
  catering: Array<{ cateringItemId: string; quantity: number }>;
}

interface QuoteResponse {
  ticketLines: Array<{
    id: string;
    description: string;
    ticketType: TicketType;
    quantity: number;
    unitPriceCents: number;
    vatRateBps: number;
  }>;
  cateringLines: Array<{
    cateringItemId: string;
    description: string;
    quantity: number;
    unitPriceCents: number;
    vatRateBps: number;
  }>;
  subtotalCents: number;
  coopFeeCents: number;
  discountCents: number;
  totalCents: number;
  vatBreakdown: Array<{
    vatRateBps: number;
    vatPercentLabel: string;
    grossCents: number;
    netCents: number;
    vatCents: number;
  }>;
  epassiSplit: {
    eligibleAmountCents: number;
    remainingPaytrailCents: number;
    requiresSplitPayment: boolean;
    reasonCode: string;
  };
  codeMessage: string | null;
}

export function CheckoutClient({
  locale,
  lockTokenParam,
  cancelled,
  pending,
}: {
  locale: SupportedLocale;
  lockTokenParam: string | null;
  cancelled: boolean;
  pending: boolean;
}) {
  const t = useTranslations("checkout");
  const router = useRouter();

  const [cart, setCart] = useState<StoredCartPayload | null>(null);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(600);
  const [voucherInput, setVoucherInput] = useState("");
  const [appliedVoucherCode, setAppliedVoucherCode] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [smsDeliveryRequested, setSmsDeliveryRequested] = useState(false);
  const [kaikukorttiNumber, setKaikukorttiNumber] = useState("");
  const [marketingTheatreOptIn, setMarketingTheatreOptIn] = useState(false);
  const [marketingCoopOptIn, setMarketingCoopOptIn] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"paytrail" | "epassi_split">("paytrail");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!lockTokenParam) return;
    const raw = sessionStorage.getItem(`skene_checkout_${lockTokenParam}`);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as StoredCartPayload;
      setCart(parsed);
    } catch {
      // ignore invalid JSON
    }
  }, [lockTokenParam]);

  useEffect(() => {
    if (!cart) return;
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(cart.lockExpiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [cart]);

  useEffect(() => {
    if (!cart) return;
    fetch("/api/checkout/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        performanceId: cart.performanceId,
        seats: cart.seats.map((s) => ({
          performanceSeatId: s.performanceSeatId,
          ticketType: s.ticketType,
        })),
        gaQuantity: cart.gaQuantity,
        gaTicketType: cart.gaTicketType,
        catering: cart.catering,
        voucherCode: appliedVoucherCode || undefined,
        locale,
      }),
    })
      .then((r) => r.json())
      .then((data: QuoteResponse) => setQuote(data))
      .catch(() => {});
  }, [cart, appliedVoucherCode, locale]);

  const hasKaikukortti = Boolean(
    cart &&
      ((cart.seatingType === "general_admission" &&
        cart.gaTicketType === "kaikukortti") ||
        cart.seats.some((s) => s.ticketType === "kaikukortti"))
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cart || secondsLeft === 0) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          performanceId: cart.performanceId,
          lockToken: cart.lockToken,
          seats: cart.seats.map((s) => ({
            performanceSeatId: s.performanceSeatId,
            ticketType: s.ticketType,
          })),
          gaQuantity: cart.gaQuantity,
          gaTicketType: cart.gaTicketType,
          catering: cart.catering,
          voucherCode: appliedVoucherCode || undefined,
          fullName,
          email,
          phone: phone || undefined,
          smsDeliveryRequested,
          kaikukorttiNumber: hasKaikukortti ? kaikukorttiNumber : undefined,
          marketingTheatreOptIn,
          marketingCoopOptIn,
          paymentMethod,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Tilauksen käsittely epäonnistui.");
        setSubmitting(false);
        return;
      }
      router.push(data.redirectUrl);
    } catch {
      setError("Verkkovirhe tilausta lähetettäessä.");
      setSubmitting(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  if (!cart) {
    return (
      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-12 space-y-6">
        <h1 className="font-serif text-4xl text-ink">{t("title")}</h1>
        {cancelled && (
          <p role="status" className="border border-seat-locked bg-ivory p-4 text-sm">
            Maksu peruutettiin. Voit valita paikat uudelleen esityssivulta.
          </p>
        )}
        {pending && (
          <p role="status" className="border border-seat-locked bg-ivory p-4 text-sm">
            Maksu on odottavassa tilassa. Tarkista sähköpostisi / Demo-posti hetken kuluttua.
          </p>
        )}
        <div className="border border-rule bg-ivory p-6 space-y-4">
          <p className="text-sm text-graphite">
            Ostoskorisi on tyhjä tai paikkavaraus ei ole aktiivinen tässä selainvälilehdessä.
          </p>
          <Link
            href={`/${locale}`}
            className="inline-block bg-ink text-ivory px-5 py-2.5 text-sm font-medium hover:bg-burgundy"
          >
            Selaa esityksiä →
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-rule pb-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-graphite">
            {cart.theatreName} · {cart.venueName}
          </p>
          <h1 className="font-serif text-4xl font-normal text-ink mt-1">
            {t("title")} — {cart.productionTitle}
          </h1>
        </div>

        <div
          aria-live={secondsLeft === 120 || secondsLeft === 0 ? "polite" : "off"}
          className={`border px-4 py-2 text-xs font-mono tabular-nums ${
            secondsLeft === 0
              ? "border-burgundy bg-ivory text-burgundy"
              : secondsLeft <= 120
                ? "border-seat-locked bg-ivory text-ink"
                : "border-rule bg-linen text-ink"
          }`}
        >
          {t("timerLabel")}: <strong>{mm}:{ss}</strong>
        </div>
      </div>

      {secondsLeft === 0 ? (
        <div role="alert" className="border border-burgundy bg-ivory p-6 space-y-4">
          <p className="text-sm text-burgundy font-medium">{t("expired")}</p>
          <Link
            href={`/${locale}/esitykset/${cart.productionSlug}?perf=${cart.performanceId}`}
            className="inline-block bg-ink text-ivory px-5 py-2.5 text-sm font-medium"
          >
            Palaa esityssivulle →
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
        >
          {/* Left Column: Guest Details, Kaikukortti, Consents & Payment Method */}
          <div className="lg:col-span-7 space-y-6">
            {error && (
              <div
                role="alert"
                className="border border-burgundy bg-ivory p-4 text-sm text-burgundy font-medium"
              >
                {error}
              </div>
            )}

            <section className="border border-rule bg-ivory p-6 space-y-4">
              <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
                {t("buyerHeading")}
              </h2>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="buyer-name"
                  className="text-xs font-semibold uppercase tracking-wider text-graphite"
                >
                  {t("fullName")} *
                </label>
                <input
                  id="buyer-name"
                  name="fullName"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="buyer-email"
                  className="text-xs font-semibold uppercase tracking-wider text-graphite"
                >
                  {t("email")} *
                </label>
                <input
                  id="buyer-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="buyer-phone"
                  className="text-xs font-semibold uppercase tracking-wider text-graphite"
                >
                  {t("phone")}
                </label>
                <input
                  id="buyer-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="border border-rule bg-paper px-3 py-2.5 text-sm min-h-11"
                />
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsDeliveryRequested}
                  onChange={(e) => setSmsDeliveryRequested(e.target.checked)}
                  className="accent-burgundy w-4 h-4"
                />
                {t("smsDelivery")}
              </label>

              {hasKaikukortti && (
                <div className="border-t border-rule pt-4 flex flex-col gap-1">
                  <label
                    htmlFor="kaiku-id"
                    className="text-xs font-semibold uppercase tracking-wider text-ink"
                  >
                    {t("kaikukorttiLabel")} *
                  </label>
                  <span id="kaiku-hint" className="text-xs text-graphite">
                    {t("kaikukorttiHint")}
                  </span>
                  <input
                    id="kaiku-id"
                    name="kaikukorttiNumber"
                    type="text"
                    required
                    aria-describedby="kaiku-hint"
                    placeholder="KAIKU-DEMO-001"
                    value={kaikukorttiNumber}
                    onChange={(e) => setKaikukorttiNumber(e.target.value)}
                    className="border border-rule bg-paper px-3 py-2.5 text-sm font-mono min-h-11"
                  />
                </div>
              )}

              <fieldset className="border-t border-rule pt-4 space-y-2.5">
                <legend className="text-xs font-semibold uppercase tracking-wider text-graphite">
                  {t("consentsLegend")}
                </legend>
                <label className="flex items-start gap-2.5 text-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marketingTheatreOptIn}
                    onChange={(e) => setMarketingTheatreOptIn(e.target.checked)}
                    className="accent-burgundy w-4 h-4 mt-0.5"
                  />
                  <span>{t("consentTheatre")}</span>
                </label>
                <label className="flex items-start gap-2.5 text-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marketingCoopOptIn}
                    onChange={(e) => setMarketingCoopOptIn(e.target.checked)}
                    className="accent-burgundy w-4 h-4 mt-0.5"
                  />
                  <span>{t("consentCoop")}</span>
                </label>
              </fieldset>
            </section>

            {/* Payment Method */}
            {quote && quote.totalCents > 0 && (
              <fieldset className="border border-rule bg-ivory p-6 space-y-4">
                <legend className="font-serif text-2xl text-ink px-1">
                  {t("paymentMethod")}
                </legend>

                <label className="flex items-start gap-3 border border-rule p-4 cursor-pointer bg-paper">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="paytrail"
                    checked={paymentMethod === "paytrail"}
                    onChange={() => setPaymentMethod("paytrail")}
                    className="accent-burgundy mt-1"
                  />
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-ink">
                      {t("paytrailOption")}
                    </div>
                    <div className="text-xs text-graphite">
                      Paytrail Shop-in-Shop tilittää suoraan teatterille.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 border p-4 cursor-pointer bg-paper ${
                    quote.epassiSplit.eligibleAmountCents === 0
                      ? "opacity-55 cursor-not-allowed border-rule"
                      : "border-rule"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="epassi_split"
                    disabled={quote.epassiSplit.eligibleAmountCents === 0}
                    checked={paymentMethod === "epassi_split"}
                    onChange={() => setPaymentMethod("epassi_split")}
                    className="accent-burgundy mt-1"
                  />
                  <div className="space-y-1.5">
                    <div className="text-sm font-medium text-ink">
                      {t("epassiOption")}
                    </div>
                    <p className="text-xs text-graphite leading-relaxed">
                      {t("epassiNote")}
                    </p>
                    {quote.epassiSplit.eligibleAmountCents > 0 && (
                      <div className="text-xs font-mono bg-linen border border-rule px-3 py-2 tabular-nums">
                        Epassi: <strong>{formatEur(quote.epassiSplit.eligibleAmountCents, locale)}</strong>
                        {quote.epassiSplit.remainingPaytrailCents > 0 && (
                          <>
                            {" "}
                            + Paytrail:{" "}
                            <strong>
                              {formatEur(quote.epassiSplit.remainingPaytrailCents, locale)}
                            </strong>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </label>
              </fieldset>
            )}
          </div>

          {/* Right Column: Voucher, Itemized 2026 VAT Breakdown & Submit */}
          <aside className="lg:col-span-5 border border-rule bg-ivory p-6 space-y-5">
            <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
              {t("vatHeading")}
            </h2>

            {/* Voucher / Gift Card / Season Pass */}
            <div className="space-y-2 pb-4 border-b border-rule">
              <label
                htmlFor="voucher-code"
                className="text-xs font-semibold uppercase tracking-wider text-graphite block"
              >
                {t("voucherLabel")}
              </label>
              <span className="text-xs text-graphite block">
                {t("voucherHint")}
              </span>
              <div className="flex gap-2">
                <input
                  id="voucher-code"
                  type="text"
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value)}
                  className="flex-1 border border-rule bg-paper px-3 py-2 text-sm font-mono uppercase min-h-10"
                />
                <button
                  type="button"
                  onClick={() => setAppliedVoucherCode(voucherInput)}
                  className="border border-ink px-4 py-2 text-xs font-medium hover:bg-ink hover:text-ivory cursor-pointer"
                >
                  {t("applyCode")}
                </button>
              </div>
              {quote?.codeMessage && (
                <p role="status" className="text-xs text-seat-available font-medium">
                  {quote.codeMessage}
                </p>
              )}
            </div>

            {quote ? (
              <div className="space-y-4 text-sm">
                <ul className="space-y-2 divide-y divide-rule/60">
                  {quote.ticketLines.map((tl) => (
                    <li key={tl.id} className="pt-2 first:pt-0 flex justify-between gap-2 tabular-nums">
                      <span>
                        {tl.quantity}× {tl.description}
                      </span>
                      <span className="font-mono">
                        {formatEur(tl.unitPriceCents * tl.quantity, locale)}
                      </span>
                    </li>
                  ))}
                  {quote.cateringLines.map((cl) => (
                    <li
                      key={cl.cateringItemId}
                      className="pt-2 flex justify-between gap-2 tabular-nums"
                    >
                      <span>
                        {cl.quantity}× {cl.description}{" "}
                        <span className="text-xs text-graphite">
                          (ALV {formatVatPercent(cl.vatRateBps)})
                        </span>
                      </span>
                      <span className="font-mono">
                        {formatEur(cl.unitPriceCents * cl.quantity, locale)}
                      </span>
                    </li>
                  ))}
                  {quote.coopFeeCents > 0 && (
                    <li className="pt-2 flex justify-between gap-2 tabular-nums text-graphite">
                      <span>Skene osuuskuntamaksu (ALV 25,5 %)</span>
                      <span className="font-mono">
                        {formatEur(quote.coopFeeCents, locale)}
                      </span>
                    </li>
                  )}
                  {quote.discountCents > 0 && (
                    <li className="pt-2 flex justify-between gap-2 tabular-nums text-seat-available font-medium">
                      <span>Alennus / Lahjakortti / Sarjalippu</span>
                      <span className="font-mono">
                        −{formatEur(quote.discountCents, locale)}
                      </span>
                    </li>
                  )}
                </ul>

                {/* VAT Table */}
                <div className="border-t border-rule pt-3 space-y-1 text-xs text-graphite tabular-nums">
                  {quote.vatBreakdown.map((v) => (
                    <div key={v.vatRateBps} className="flex justify-between">
                      <span>{t("vatRate", { rate: v.vatPercentLabel })}</span>
                      <span className="font-mono">
                        {t("net")} {formatEur(v.netCents, locale)} · {t("vat")}{" "}
                        {formatEur(v.vatCents, locale)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-ink pt-3 flex items-baseline justify-between tabular-nums">
                  <span className="font-serif text-xl text-ink">{t("gross")}</span>
                  <span className="font-mono text-2xl font-semibold text-ink">
                    {formatEur(quote.totalCents, locale)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-burgundy hover:bg-burgundy-hover text-ivory py-3.5 text-sm font-medium cursor-pointer disabled:opacity-60"
                >
                  {submitting
                    ? "Käsitellään..."
                    : quote.totalCents === 0
                      ? t("submitZero")
                      : t("submitPay", {
                          amount: formatEur(quote.totalCents, locale),
                        })}
                </button>
              </div>
            ) : (
              <p className="text-sm text-graphite">Lasketaan hintaerittelyä...</p>
            )}
          </aside>
        </form>
      )}
    </main>
  );
}
