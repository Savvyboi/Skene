import { setRequestLocale } from "next-intl/server";
import type { SupportedLocale } from "@/config/brand";
import { AccessibilityFeedbackForm } from "@/components/editorial/AccessibilityFeedbackForm";

export default async function AccessibilityStatementPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as SupportedLocale;

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-8">
      <div className="border-b border-rule pb-4 space-y-2">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          Laki digitaalisten palvelujen tarjoamisesta (306/2019) &amp; EU Accessibility Act
        </p>
        <h1 className="font-serif text-4xl font-normal text-ink">
          {loc === "sv"
            ? "Tillgänglighetsutlåtande"
            : loc === "en"
              ? "Accessibility Statement"
              : "Saavutettavuusseloste"}
        </h1>
      </div>

      <section className="space-y-3 text-sm leading-relaxed text-ink">
        <h2 className="font-serif text-2xl">Vaatimustenmukaisuus</h2>
        <p className="text-graphite">
          Kulttuuriosuuskunta Skene pyrkii takaamaan digitaalisten lippupalvelujensa saavutettavuuden
          WCAG 2.1 -ohjeiston tason AA mukaisesti. Tämä seloste koskee Skene-lippukauppaa ja
          jäsenteatterien ostopolkua.
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-graphite">
          <li>
            <strong>Katsomokartan esteetön vaihtoehto:</strong> Jokaisessa varattavassa esityksessä
            on käytettävissä sekä näppäimistöohjattava SVG-katsomokartta että täysimääräinen
            esteetön listavalinta (automaattinen vierekkäisten paikkojen haku).
          </li>
          <li>
            <strong>Pyörätuolipaikat ja saattaja:</strong> Esteettömät paikat ja maksuton
            saattajalippu (0 €) on merkitty selkein symbolein ja tekstein (ei pelkällä värillä).
          </li>
          <li>
            <strong>Näppäimistö ja ruudunlukija:</strong> Ohita-linkki pääsisältöön, korkea
            kontrasti (&gt;= 4,5:1), selkeä kohdistusrengas sekä <code>aria-live</code>-ilmoitukset
            paikkavarauksen tilasta.
          </li>
        </ul>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-ink border-t border-rule pt-6">
        <h2 className="font-serif text-2xl">Valvontaviranomainen (Traficom)</h2>
        <p className="text-graphite">
          Jos huomaat sivustolla saavutettavuuspuutteen, anna ensin palautetta meille alla olevalla
          lomakkeella. Mikäli et ole tyytyväinen vastaukseen 14 päivän kuluessa, voit tehdä
          saavutettavuuskantelun Liikenne- ja viestintävirasto Traficomin digitaalisen esteettömyyden
          ja saavutettavuuden valvontayksikköön (<code>saavutettavuusvaatimukset.fi</code>).
        </p>
      </section>

      <AccessibilityFeedbackForm locale={loc} />
    </main>
  );
}
