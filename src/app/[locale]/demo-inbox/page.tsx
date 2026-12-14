import { desc } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import sanitizeHtml from "sanitize-html";
import { db } from "@/db/client";
import { mockMessages } from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function DemoInboxPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const messages = await db
    .select()
    .from(mockMessages)
    .orderBy(desc(mockMessages.createdAt))
    .limit(50);

  const emails = messages.filter((m) => m.channel === "email");
  const smsList = messages.filter((m) => m.channel === "sms");

  return (
    <main className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-8">
      <div className="border-b border-rule pb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-graphite">
          Demo Sandbox · Paikallinen sähköposti- ja SMS-seuranta
        </p>
        <h1 className="font-serif text-4xl font-normal text-ink mt-1">
          Demo-posti &amp; SMS-loki
        </h1>
      </div>

      <section className="space-y-4">
        <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
          Lähetetyt sähköpostit ({emails.length})
        </h2>
        <div className="space-y-4">
          {emails.map((msg) => {
            const safeHtml = sanitizeHtml(msg.htmlBody, {
              allowedTags: ["p", "strong", "em", "a", "code", "br", "ul", "li"],
              allowedAttributes: { a: ["href"] },
            });
            return (
              <article
                key={msg.id}
                className="border border-rule bg-ivory p-5 space-y-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule/70 pb-2 text-xs">
                  <div>
                    <span className="text-graphite">Vastaanottaja: </span>
                    <code className="font-mono text-ink">{msg.recipient}</code>
                  </div>
                  <span className="font-mono text-graphite">
                    {msg.createdAt.toISOString().slice(0, 16).replace("T", " ")}
                  </span>
                </div>
                <h3 className="font-serif text-xl text-ink">{msg.subject}</h3>
                <div
                  className="text-sm text-ink space-y-2 [&_a]:text-burgundy [&_a]:underline"
                  dangerouslySetInnerHTML={{ __html: safeHtml }}
                />
                {msg.attachmentsMetaJson.length > 0 && (
                  <div className="pt-2 border-t border-rule/60 flex flex-wrap gap-3 text-xs">
                    {msg.attachmentsMetaJson.map((att, idx) =>
                      att.href ? (
                        <a
                          key={idx}
                          href={att.href}
                          className="border border-rule bg-linen px-3 py-1.5 font-mono hover:border-ink"
                        >
                          📎 {att.name}
                        </a>
                      ) : (
                        <span key={idx} className="font-mono text-graphite">
                          📎 {att.name}
                        </span>
                      )
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-serif text-2xl text-ink border-b border-rule pb-2">
          Tekstiviestit / Demo-SMS ({smsList.length})
        </h2>
        <div className="divide-y divide-rule border border-rule bg-ivory">
          {smsList.length === 0 ? (
            <p className="p-4 text-sm text-graphite">Ei lähetettyjä tekstiviestejä.</p>
          ) : (
            smsList.map((s) => (
              <div key={s.id} className="p-4 space-y-1 text-sm">
                <div className="flex justify-between text-xs font-mono text-graphite">
                  <span>SMS → {s.recipient}</span>
                  <span>{s.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span>
                </div>
                <p className="text-ink">{s.htmlBody}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
