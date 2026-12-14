import "./load-env";
import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db, pool } from "./client";
import {
  user,
  account,
  theatres,
  theatreMemberships,
  venues,
  venueSeats,
  productions,
  performances,
  performanceSeats,
  cateringItems,
  seasonPassProducts,
  patronSeasonPasses,
  patrons,
  orders,
  orderItems,
  tickets,
  paymentTransactions,
  groupReservations,
  vouchers,
  emailCampaigns,
  postShowSurveys,
  surveyResponses,
  donorOpportunities,
  auditLogs,
  mockMessages,
} from "./schema";
import {
  DEMO_THEATRES,
  DEMO_PRODUCTIONS,
  buildKansallispajaSeats,
  buildSvenskaScenenSeats,
  buildTehtaanStudioSeats,
  buildSaimaaSeats,
} from "./seed-data";
import { createSignedTicketQr, hashKaikukorttiNumber, maskKaikukorttiNumber } from "@/lib/tickets/signer";
import { aggregateVatBreakdown } from "@/lib/vat";

function addDays(base: Date, days: number, hour: number, minute: number): Date {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour - 2, minute, 0, 0); // Europe/Helsinki UTC+2 winter offset
  return d;
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export async function seedDatabase(): Promise<{ summary: string }> {
  // Clean slate for deterministic idempotent reset
  await db.execute(sql`
    TRUNCATE TABLE
      mock_messages,
      audit_logs,
      donor_opportunities,
      survey_responses,
      post_show_surveys,
      email_campaigns,
      vouchers,
      payment_transactions,
      tickets,
      order_items,
      orders,
      patron_season_passes,
      season_pass_products,
      patrons,
      catering_items,
      performance_seats,
      group_reservations,
      performances,
      productions,
      venue_seats,
      venues,
      theatre_memberships,
      theatres,
      "twoFactor",
      session,
      account,
      verification,
      "user"
    RESTART IDENTITY CASCADE
  `);

  // 1. Create Theatres
  const insertedTheatres = await db
    .insert(theatres)
    .values(DEMO_THEATRES)
    .returning();
  const theatreBySlug = new Map(insertedTheatres.map((t) => [t.slug, t]));

  // 2. Demo Staff Users (password: "SkeneDemo2027!")
  const passwordHash = await hashPassword("SkeneDemo2027!");
  const demoUsers = [
    {
      id: "demo-user-coop-admin",
      name: "Aino Tuomisto (Osuuskunta)",
      email: "osuuskunta@esimerkki.example",
      role: "coop_admin" as const,
      theatreSlug: "kansallispaja",
    },
    {
      id: "demo-user-kp-admin",
      name: "Mikko Laine (Kansallispaja)",
      email: "admin.kansallispaja@esimerkki.example",
      role: "theatre_admin" as const,
      theatreSlug: "kansallispaja",
    },
    {
      id: "demo-user-ss-box",
      name: "Freja Lindholm (Svenska Scenen)",
      email: "kassa.svenska@esimerkki.example",
      role: "box_office" as const,
      theatreSlug: "svenska-scenen-abo",
    },
    {
      id: "demo-user-door",
      name: "Oskari Mäki (Ovivalvonta)",
      email: "ovi.kansallispaja@esimerkki.example",
      role: "door_scanner" as const,
      theatreSlug: "kansallispaja",
    },
  ];

  for (const u of demoUsers) {
    await db.insert(user).values({
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: true,
    });
    await db.insert(account).values({
      id: `acc-${u.id}`,
      accountId: u.id,
      providerId: "credential",
      userId: u.id,
      password: passwordHash,
    });
    const t = theatreBySlug.get(u.theatreSlug)!;
    await db.insert(theatreMemberships).values({
      userId: u.id,
      theatreId: t.id,
      role: u.role,
    });
  }

  // 3. Venues & Master Seats
  const kpMap = buildKansallispajaSeats();
  const ssMap = buildSvenskaScenenSeats();
  const tnMap = buildTehtaanStudioSeats();
  const srMap = buildSaimaaSeats();

  const venueDefinitions = [
    {
      key: "kp-main",
      theatreSlug: "kansallispaja",
      name: "Suuri näyttämö",
      seatingType: "reserved" as const,
      capacity: kpMap.seats.length,
      config: kpMap.config,
      seats: kpMap.seats,
    },
    {
      key: "ss-main",
      theatreSlug: "svenska-scenen-abo",
      name: "Huvudscenen",
      seatingType: "reserved" as const,
      capacity: ssMap.seats.length,
      config: ssMap.config,
      seats: ssMap.seats,
    },
    {
      key: "tn-studio",
      theatreSlug: "tehtaan-nayttamo",
      name: "Studionäyttämö",
      seatingType: "reserved" as const,
      capacity: tnMap.seats.length,
      config: tnMap.config,
      seats: tnMap.seats,
    },
    {
      key: "tn-ga",
      theatreSlug: "tehtaan-nayttamo",
      name: "Tehtaansali (Numeroimaton)",
      seatingType: "general_admission" as const,
      capacity: 80,
      config: tnMap.config,
      seats: [],
    },
    {
      key: "sr-summer",
      theatreSlug: "saimaan-rantateatteri",
      name: "Kesänäyttämö",
      seatingType: "reserved" as const,
      capacity: srMap.seats.length,
      config: srMap.config,
      seats: srMap.seats,
    },
  ];

  const venueByKey = new Map<
    string,
    { venueId: string; theatreId: string; seatRows: Array<typeof venueSeats.$inferSelect> }
  >();

  for (const vd of venueDefinitions) {
    const theatre = theatreBySlug.get(vd.theatreSlug)!;
    const [insertedVenue] = await db
      .insert(venues)
      .values({
        theatreId: theatre.id,
        name: vd.name,
        seatingType: vd.seatingType,
        capacity: vd.capacity,
        seatMapJson: vd.config,
      })
      .returning();

    let insertedSeats: Array<typeof venueSeats.$inferSelect> = [];
    if (vd.seats.length > 0) {
      insertedSeats = await db
        .insert(venueSeats)
        .values(
          vd.seats.map((s) => ({
            venueId: insertedVenue.id,
            theatreId: theatre.id,
            section: s.section,
            rowLabel: s.rowLabel,
            seatNumber: s.seatNumber,
            x: s.x,
            y: s.y,
            defaultTier: s.defaultTier,
            isWheelchair: s.isWheelchair,
            isCompanion: s.isCompanion,
            isRestrictedView: s.isRestrictedView,
            hasHearingLoop: s.hasHearingLoop,
          }))
        )
        .returning();
    }

    venueByKey.set(vd.key, {
      venueId: insertedVenue.id,
      theatreId: theatre.id,
      seatRows: insertedSeats,
    });
  }

  // 4. Catering Items
  const cateringByTheatre = new Map<string, Array<typeof cateringItems.$inferSelect>>();
  const kpTheatre = theatreBySlug.get("kansallispaja")!;
  const kpCatering = await db
    .insert(cateringItems)
    .values([
      {
        theatreId: kpTheatre.id,
        nameI18n: {
          fi: "Kahvi & kardemummapulla",
          sv: "Kaffe & kardemummabulle",
          en: "Filter coffee & cardamom bun",
        },
        descriptionI18n: {
          fi: "Vastajauhettua suodatinkahvia ja lämmin voisilmä-kardemummapulla (L).",
          sv: "Nybryggt kaffe och varm kardemummabulle (L).",
          en: "Freshly brewed Finnish filter coffee with a warm cardamom bun (L).",
        },
        priceCents: 750,
        vatRateBps: 1350,
        isAlcohol: false,
        dietaryTags: ["L"],
      },
      {
        theatreId: kpTheatre.id,
        nameI18n: {
          fi: "Karjalanpiirakka & munavoi",
          sv: "Karelsk pirog & äggsmör",
          en: "Karelian pasty & egg butter",
        },
        descriptionI18n: {
          fi: "Uunituore ruispiirakka ja perinteinen munavoi (L).",
          sv: "Ugnsvarm rågpirog med traditionellt äggsmör (L).",
          en: "Warm rye-crust Karelian pasty with traditional egg butter (L).",
        },
        priceCents: 650,
        vatRateBps: 1350,
        isAlcohol: false,
        dietaryTags: ["L"],
      },
      {
        theatreId: kpTheatre.id,
        nameI18n: {
          fi: "Vegaaninen suklaakakku",
          sv: "Vegansk chokladkaka",
          en: "Vegan dark chocolate cake",
        },
        descriptionI18n: {
          fi: "Täyteläinen tumma suklaaleivos vadelmakastikkeella (V, G, L).",
          sv: "Fyllig mörk chokladbakelse med hallonsås (V, G, L).",
          en: "Rich dark chocolate torte with raspberry coulis (V, GF, DF).",
        },
        priceCents: 850,
        vatRateBps: 1350,
        isAlcohol: false,
        dietaryTags: ["V", "G", "L"],
      },
      {
        theatreId: kpTheatre.id,
        nameI18n: {
          fi: "Kuohuviini 12 cl",
          sv: "Mousserande vin 12 cl",
          en: "Sparkling wine 12 cl",
        },
        descriptionI18n: {
          fi: "Kuiva luomukuohuviini (Cava Brut, ALV 25,5 %).",
          sv: "Torrt ekologiskt mousserande vin (ALV 25,5 %).",
          en: "Crisp organic Cava Brut (25.5% VAT).",
        },
        priceCents: 1100,
        vatRateBps: 2550,
        isAlcohol: true,
        dietaryTags: ["V", "G"],
      },
    ])
    .returning();
  cateringByTheatre.set(kpTheatre.id, kpCatering);

  for (const slug of ["svenska-scenen-abo", "tehtaan-nayttamo", "saimaan-rantateatteri"]) {
    const t = theatreBySlug.get(slug)!;
    const rows = await db
      .insert(cateringItems)
      .values([
        {
          theatreId: t.id,
          nameI18n: {
            fi: "Kahvi / haudutettu tee & leivos",
            sv: "Kaffe / te & bakverk",
            en: "Coffee / tea & seasonal pastry",
          },
          descriptionI18n: {
            fi: "Tarjoillaan väliajalla nimettyyn lämpiöpöytään (L, saatavilla G/V).",
            sv: "Serveras i pausen vid reserverat foajébord (L).",
            en: "Served at your numbered foyer table during intermission.",
          },
          priceCents: 790,
          vatRateBps: 1350,
          isAlcohol: false,
          dietaryTags: ["L"],
        },
        {
          theatreId: t.id,
          nameI18n: {
            fi: "Kuohuviini 12 cl",
            sv: "Mousserande vin 12 cl",
            en: "Sparkling wine 12 cl",
          },
          descriptionI18n: {
            fi: "Lasillinen kuohuviiniä väliajalla (ALV 25,5 %).",
            sv: "Ett glas mousserande i pausen (moms 25,5 %).",
            en: "Glass of sparkling wine served at intermission (25.5% VAT).",
          },
          priceCents: 1100,
          vatRateBps: 2550,
          isAlcohol: true,
          dietaryTags: ["V", "G"],
        },
      ])
      .returning();
    cateringByTheatre.set(t.id, rows);
  }

  // 5. Productions & Performances
  const prodBySlug = new Map<string, typeof productions.$inferSelect>();
  for (const p of DEMO_PRODUCTIONS) {
    const theatre = theatreBySlug.get(p.theatreSlug)!;
    const [insertedProd] = await db
      .insert(productions)
      .values({
        theatreId: theatre.id,
        slug: p.slug,
        titleI18n: p.titleI18n,
        subtitleI18n: p.subtitleI18n,
        synopsisI18n: p.synopsisI18n,
        genre: p.genre,
        durationMinutes: p.durationMinutes,
        intermissionMinutes: p.intermissionMinutes,
        ageRating: p.ageRating,
        languages: p.languages,
        subtitleLanguages: p.subtitleLanguages,
        contentWarningsI18n: p.contentWarningsI18n,
        creditsJson: p.creditsJson,
        posterThemeJson: p.posterThemeJson,
        isFeatured: p.isFeatured,
        status: "published",
      })
      .returning();
    prodBySlug.set(p.slug, insertedProd);
  }

  const now = new Date();
  const perfDefinitions: Array<{
    key: string;
    prodSlug: string;
    venueKey: string;
    dayOffset: number;
    hour: number;
    minute: number;
    status: "on_sale" | "sold_out";
    kaikukorttiQuota: number;
    kaikukorttiUsed: number;
    gaCapacity?: number;
    gaSoldCount?: number;
    soldRatio: number;
  }> = [
    {
      key: "pohjan-1",
      prodSlug: "pohjan-tahti",
      venueKey: "kp-main",
      dayOffset: 0,
      hour: 19,
      minute: 0,
      status: "on_sale",
      kaikukorttiQuota: 4,
      kaikukorttiUsed: 1,
      soldRatio: 0.65,
    },
    {
      key: "pohjan-2",
      prodSlug: "pohjan-tahti",
      venueKey: "kp-main",
      dayOffset: 2,
      hour: 19,
      minute: 0,
      status: "on_sale",
      kaikukorttiQuota: 4,
      kaikukorttiUsed: 0,
      soldRatio: 0.35,
    },
    {
      key: "pohjan-3",
      prodSlug: "pohjan-tahti",
      venueKey: "kp-main",
      dayOffset: 5,
      hour: 18,
      minute: 30,
      status: "on_sale",
      kaikukorttiQuota: 4,
      kaikukorttiUsed: 0,
      soldRatio: 0.25,
    },
    {
      key: "vinter-1",
      prodSlug: "vinterljus-talvivalo",
      venueKey: "ss-main",
      dayOffset: 0,
      hour: 19,
      minute: 0,
      status: "on_sale",
      kaikukorttiQuota: 4,
      kaikukorttiUsed: 1,
      soldRatio: 0.45,
    },
    {
      key: "vinter-2",
      prodSlug: "vinterljus-talvivalo",
      venueKey: "ss-main",
      dayOffset: 4,
      hour: 19,
      minute: 30,
      status: "on_sale",
      kaikukorttiQuota: 4,
      kaikukorttiUsed: 0,
      soldRatio: 0.22,
    },
    {
      key: "sahko-1",
      prodSlug: "sahkolinja",
      venueKey: "tn-studio",
      dayOffset: 1,
      hour: 19,
      minute: 30,
      status: "on_sale",
      kaikukorttiQuota: 6,
      kaikukorttiUsed: 2,
      soldRatio: 0.95, // 3 seats left!
    },
    {
      key: "sahko-ga",
      prodSlug: "sahkolinja",
      venueKey: "tn-ga",
      dayOffset: 6,
      hour: 20,
      minute: 0,
      status: "on_sale",
      kaikukorttiQuota: 6,
      kaikukorttiUsed: 1,
      gaCapacity: 80,
      gaSoldCount: 34,
      soldRatio: 0,
    },
    {
      key: "ketut-1",
      prodSlug: "kettujen-kuoro",
      venueKey: "kp-main",
      dayOffset: 3,
      hour: 14,
      minute: 0,
      status: "on_sale",
      kaikukorttiQuota: 6,
      kaikukorttiUsed: 1,
      soldRatio: 0.3,
    },
    {
      key: "kuu-1",
      prodSlug: "kuun-pimea-puoli",
      venueKey: "tn-studio",
      dayOffset: 1,
      hour: 21,
      minute: 0,
      status: "sold_out",
      kaikukorttiQuota: 4,
      kaikukorttiUsed: 4,
      soldRatio: 1.0,
    },
    {
      key: "kuu-2",
      prodSlug: "kuun-pimea-puoli",
      venueKey: "tn-studio",
      dayOffset: 7,
      hour: 21,
      minute: 0,
      status: "on_sale",
      kaikukorttiQuota: 4,
      kaikukorttiUsed: 0,
      soldRatio: 0.4,
    },
    {
      key: "jarvi-1",
      prodSlug: "jarven-salaisuus",
      venueKey: "sr-summer",
      dayOffset: 3,
      hour: 18,
      minute: 0,
      status: "on_sale",
      kaikukorttiQuota: 5,
      kaikukorttiUsed: 1,
      soldRatio: 0.52,
    },
  ];

  const perfByKey = new Map<
    string,
    {
      perf: typeof performances.$inferSelect;
      seats: Array<typeof performanceSeats.$inferSelect>;
      venueSeats: Array<typeof venueSeats.$inferSelect>;
    }
  >();

  for (const pd of perfDefinitions) {
    const prod = prodBySlug.get(pd.prodSlug)!;
    const prodSpec = DEMO_PRODUCTIONS.find((d) => d.slug === pd.prodSlug)!;
    const venueInfo = venueByKey.get(pd.venueKey)!;
    const startsAt = addDays(now, pd.dayOffset, pd.hour, pd.minute);
    const doorsOpenAt = new Date(startsAt.getTime() - 45 * 60 * 1000);

    const [insertedPerf] = await db
      .insert(performances)
      .values({
        theatreId: venueInfo.theatreId,
        productionId: prod.id,
        venueId: venueInfo.venueId,
        startsAt,
        doorsOpenAt,
        status: pd.status,
        kaikukorttiQuota: pd.kaikukorttiQuota,
        kaikukorttiUsed: pd.kaikukorttiUsed,
        gaCapacity: pd.gaCapacity ?? 0,
        gaSoldCount: pd.gaSoldCount ?? 0,
        gaLockedCount: 0,
        pricingTiersJson: prodSpec.pricing,
      })
      .returning();

    let insertedPerfSeats: Array<typeof performanceSeats.$inferSelect> = [];
    if (venueInfo.seatRows.length > 0) {
      const totalSeats = venueInfo.seatRows.length;
      const targetSold =
        pd.status === "sold_out"
          ? totalSeats
          : pd.key === "sahko-1"
            ? totalSeats - 3
            : Math.floor(totalSeats * pd.soldRatio);

      // Keep wheelchair + companion seats on row 10 available for Pohjan-1 demo!
      const rowsToInsert = venueInfo.seatRows.map((vs, index) => {
        let status: "available" | "sold" | "house_hold" = "available";
        let holdReason: "press" | "vip" | "technical" | null = null;

        if (pd.status === "sold_out") {
          status = "sold";
        } else if (pd.key === "sahko-1") {
          // Leave specifically row 4 seats 4,5,6 available (3 seats left!)
          const keepAvail = vs.rowLabel === "4" && (vs.seatNumber === 4 || vs.seatNumber === 5 || vs.seatNumber === 6);
          status = keepAvail ? "available" : "sold";
        } else if (!vs.isWheelchair && !vs.isCompanion) {
          if (pd.key === "pohjan-1" && vs.section === "Permanto" && vs.rowLabel === "2" && (vs.seatNumber === 1 || vs.seatNumber === 2)) {
            status = "house_hold";
            holdReason = "press";
          } else if ((index * 7 + 3) % totalSeats < targetSold) {
            status = "sold";
          }
        }

        return {
          performanceId: insertedPerf.id,
          venueSeatId: vs.id,
          theatreId: venueInfo.theatreId,
          priceTier: vs.defaultTier,
          status,
          holdReason,
        };
      });

      insertedPerfSeats = await db
        .insert(performanceSeats)
        .values(rowsToInsert)
        .returning();
    }

    perfByKey.set(pd.key, {
      perf: insertedPerf,
      seats: insertedPerfSeats,
      venueSeats: venueInfo.seatRows,
    });
  }

  // 6. Seed 35 Fictional Patrons (@esimerkki.example, RFC 2606) incl. 1 GDPR-anonymized
  const patronFirstNames = [
    "Aino", "Matti", "Sanna", "Juhani", "Liisa", "Mikko", "Katri", "Pekka", "Elina",
    "Timo", "Astrid", "Henrik", "Sofia", "Ville", "Emilia", "Antti", "Riikka", "Olli",
    "Marja", "Lauri", "Heidi", "Tuomas", "Noora", "Eero", "Linnea", "Kalle", "Hanna",
    "Janne", "Pirjo", "Vesa", "Iiris", "Riku", "Veera", "Juho",
  ];
  const patronLastNames = [
    "Korhonen", "Virtanen", "Mäkinen", "Nieminen", "Mäkelä", "Hämäläinen", "Laine",
    "Heikkinen", "Koskinen", "Järvinen", "Lehtonen", "Lehtinen", "Saarinen", "Salminen",
    "Heinonen", "Niemi", "Heikkilä", "Kinnunen", "Salonen", "Turunen", "Salo", "Laitinen",
    "Tuominen", "Rantanen", "Karjalainen", "Jokinen", "Mattila", "Savolainen", "Lahtinen",
    "Ahonen", "Ojala", "Leppänen", "Väisänen", "Holm",
  ];
  const tagPool = [
    "Kanta-asiakas",
    "Ensi-iltavieras",
    "Ryhmävaraaja",
    "Esteettömyys",
    "Lahjoittaja",
  ];

  const seededPatrons: Array<typeof patrons.$inferSelect> = [];
  const theatreList = insertedTheatres;

  for (let i = 0; i < 34; i++) {
    const t = theatreList[i % theatreList.length];
    const fullName = `${patronFirstNames[i]} ${patronLastNames[i]}`;
    const email = `${patronFirstNames[i].toLowerCase()}.${patronLastNames[i].toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o")}${i}@esimerkki.example`;
    const tags = [tagPool[i % tagPool.length]];
    if (i % 3 === 0) tags.push("Kanta-asiakas");

    const [p] = await db
      .insert(patrons)
      .values({
        theatreId: t.id,
        fullName,
        email,
        phone: `+358 40 ${String(1000000 + i * 12345).slice(0, 7)}`,
        preferredLocale: t.slug === "svenska-scenen-abo" ? "sv" : "fi",
        marketingTheatreOptIn: i % 2 === 0,
        marketingCoopOptIn: i % 4 === 0,
        consentUpdatedAt: new Date(now.getTime() - (i + 1) * 86400000),
        consentPolicyVersion: "2026-09-v1",
        accessibilityNotes:
          i % 7 === 0 ? "Toivoo käytäväpaikkaa tai induktiosilmukka-aluetta." : null,
        staffNotes:
          i % 5 === 0 ? "Pitkäaikainen tilaaja; suosii lauantain matineoita." : null,
        tags: Array.from(new Set(tags)),
      })
      .returning();
    seededPatrons.push(p);
  }

  // 35th Patron: GDPR Right-to-Erasure Anonymized Example
  const anonId = crypto.randomUUID();
  const [anonPatron] = await db
    .insert(patrons)
    .values({
      theatreId: kpTheatre.id,
      fullName: "Poistettu asiakas",
      email: `deleted-${anonId}@anonymized.invalid`,
      phone: null,
      preferredLocale: "fi",
      marketingTheatreOptIn: false,
      marketingCoopOptIn: false,
      consentUpdatedAt: new Date(now.getTime() - 10 * 86400000),
      consentPolicyVersion: "2026-09-v1",
      tags: [],
      anonymizedAt: new Date(now.getTime() - 5 * 86400000),
    })
    .returning();
  seededPatrons.push(anonPatron);

  // 7. Create Realistic Sample Orders, Tickets (with check-in ready QR), and Catering Pre-orders
  const pohjanData = perfByKey.get("pohjan-1")!;
  const kpPatrons = seededPatrons.filter(
    (p) => p.theatreId === kpTheatre.id && !p.anonymizedAt
  );
  const soldSeats = pohjanData.seats.filter((s) => s.status === "sold");

  // Order 1: Paid web order with Paytrail + Catering (Table #4)
  const sampleToken1 = "demo-lippu-pohjan-001";
  const order1Vat = aggregateVatBreakdown([
    { quantity: 2, unitPriceCents: 3600, vatRateBps: 1350 },
    { quantity: 2, unitPriceCents: 750, vatRateBps: 1350 },
    { quantity: 1, unitPriceCents: 150, vatRateBps: 2550 },
  ]);
  const [order1] = await db
    .insert(orders)
    .values({
      orderNumber: "SKN-2027-00101",
      theatreId: kpTheatre.id,
      patronId: kpPatrons[0].id,
      accessTokenHash: hashToken(sampleToken1),
      channel: "web",
      status: "paid",
      subtotalCents: 8700,
      coopFeeCents: 150,
      discountCents: 0,
      totalCents: 8850,
      vatBreakdownJson: order1Vat,
      foyerTableNumber: "Pöytä 4",
      paidAt: new Date(now.getTime() - 2 * 86400000),
    })
    .returning();

  const [item1Tickets] = await db
    .insert(orderItems)
    .values({
      orderId: order1.id,
      theatreId: kpTheatre.id,
      itemType: "ticket",
      description: "Pohjan tähti — Permanto (Peruslippu)",
      quantity: 2,
      unitPriceCents: 3600,
      vatRateBps: 1350,
      paytrailTargetMerchantId: kpTheatre.paytrailMerchantId,
      metadataJson: { performanceId: pohjanData.perf.id },
    })
    .returning();

  await db.insert(orderItems).values([
    {
      orderId: order1.id,
      theatreId: kpTheatre.id,
      itemType: "catering",
      description: "Kahvi & kardemummapulla",
      quantity: 2,
      unitPriceCents: 750,
      vatRateBps: 1350,
      paytrailTargetMerchantId: kpTheatre.cateringMerchantId!,
      metadataJson: { cateringItemId: kpCatering[0].id, dietaryTags: ["L"] },
    },
    {
      orderId: order1.id,
      theatreId: kpTheatre.id,
      itemType: "coop_fee",
      description: "Skene osuuskuntamaksu",
      quantity: 1,
      unitPriceCents: 150,
      vatRateBps: 2550,
      paytrailTargetMerchantId: process.env.COOP_COMMISSION_MERCHANT_ID ?? "695875",
      metadataJson: {},
    },
  ]);

  const t1Id = crypto.randomUUID();
  const t2Id = crypto.randomUUID();
  const t1Nonce = "seednonce1";
  const t2Nonce = "seednonce2";
  await db.insert(tickets).values([
    {
      id: t1Id,
      orderId: order1.id,
      orderItemId: item1Tickets.id,
      theatreId: kpTheatre.id,
      performanceId: pohjanData.perf.id,
      performanceSeatId: soldSeats[0].id,
      ticketType: "standard",
      attendeeName: kpPatrons[0].fullName,
      isPersonalBenefit: false,
      qrVersion: 1,
      qrNonce: t1Nonce,
      status: "valid",
    },
    {
      id: t2Id,
      orderId: order1.id,
      orderItemId: item1Tickets.id,
      theatreId: kpTheatre.id,
      performanceId: pohjanData.perf.id,
      performanceSeatId: soldSeats[1].id,
      ticketType: "standard",
      attendeeName: kpPatrons[0].fullName,
      isPersonalBenefit: false,
      qrVersion: 1,
      qrNonce: t2Nonce,
      status: "valid",
    },
  ]);

  await db.insert(paymentTransactions).values({
    orderId: order1.id,
    theatreId: kpTheatre.id,
    provider: "paytrail_mock",
    externalTxId: "pt-seed-00101",
    amountCents: 8850,
    status: "paid",
    idempotencyKey: "seed-pt-00101",
    rawMetadataJson: { bank: "OP", shopInShop: true },
    settledAt: new Date(now.getTime() - 2 * 86400000),
  });

  // Order 2: Split Epassi + Paytrail + Kaikukortti historical order + Anonymized patron historical order (6-yr Kirjanpitolaki preservation)
  const order2Vat = aggregateVatBreakdown([
    { quantity: 1, unitPriceCents: 3600, vatRateBps: 1350 },
    { quantity: 1, unitPriceCents: 1100, vatRateBps: 2550 },
    { quantity: 1, unitPriceCents: 150, vatRateBps: 2550 },
  ]);
  const [order2] = await db
    .insert(orders)
    .values({
      orderNumber: "SKN-2027-00102",
      theatreId: kpTheatre.id,
      patronId: kpPatrons[1].id,
      accessTokenHash: hashToken("demo-lippu-pohjan-002"),
      channel: "web",
      status: "paid",
      subtotalCents: 4700,
      coopFeeCents: 150,
      discountCents: 0,
      totalCents: 4850,
      vatBreakdownJson: order2Vat,
      foyerTableNumber: "Pöytä 7",
      paidAt: new Date(now.getTime() - 1 * 86400000),
    })
    .returning();

  const [item2Ticket] = await db
    .insert(orderItems)
    .values({
      orderId: order2.id,
      theatreId: kpTheatre.id,
      itemType: "ticket",
      description: "Pohjan tähti — Permanto (Epassi-henkilökohtainen)",
      quantity: 1,
      unitPriceCents: 3600,
      vatRateBps: 1350,
      paytrailTargetMerchantId: kpTheatre.paytrailMerchantId,
      metadataJson: { performanceId: pohjanData.perf.id },
    })
    .returning();

  await db.insert(orderItems).values([
    {
      orderId: order2.id,
      theatreId: kpTheatre.id,
      itemType: "catering",
      description: "Kuohuviini 12 cl",
      quantity: 1,
      unitPriceCents: 1100,
      vatRateBps: 2550,
      paytrailTargetMerchantId: kpTheatre.cateringMerchantId!,
      metadataJson: { cateringItemId: kpCatering[3].id, dietaryTags: ["V", "G"] },
    },
    {
      orderId: order2.id,
      theatreId: kpTheatre.id,
      itemType: "coop_fee",
      description: "Skene osuuskuntamaksu",
      quantity: 1,
      unitPriceCents: 150,
      vatRateBps: 2550,
      paytrailTargetMerchantId: process.env.COOP_COMMISSION_MERCHANT_ID ?? "695875",
      metadataJson: {},
    },
  ]);

  await db.insert(tickets).values({
    orderId: order2.id,
    orderItemId: item2Ticket.id,
    theatreId: kpTheatre.id,
    performanceId: pohjanData.perf.id,
    performanceSeatId: soldSeats[2].id,
    ticketType: "standard",
    attendeeName: kpPatrons[1].fullName,
    isPersonalBenefit: true,
    qrVersion: 1,
    qrNonce: "seednonce3",
    status: "valid",
  });

  await db.insert(paymentTransactions).values([
    {
      orderId: order2.id,
      theatreId: kpTheatre.id,
      provider: "epassi_mock",
      externalTxId: "ep-seed-00102",
      amountCents: 3600,
      status: "paid",
      idempotencyKey: "seed-ep-00102",
      rawMetadataJson: { personalBenefitOnly: true },
      settledAt: new Date(now.getTime() - 1 * 86400000),
    },
    {
      orderId: order2.id,
      theatreId: kpTheatre.id,
      provider: "paytrail_mock",
      externalTxId: "pt-seed-00102",
      amountCents: 1250,
      status: "paid",
      idempotencyKey: "seed-pt-00102",
      rawMetadataJson: { bank: "Nordea", splitRemainder: true },
      settledAt: new Date(now.getTime() - 1 * 86400000),
    },
  ]);

  // Historical Kaikukortti ticket + Anonymized patron accounting order
  const [anonOrder] = await db
    .insert(orders)
    .values({
      orderNumber: "SKN-2027-00089",
      theatreId: kpTheatre.id,
      patronId: anonPatron.id,
      accessTokenHash: hashToken("demo-anon-order-089"),
      channel: "web",
      status: "paid",
      subtotalCents: 2800,
      coopFeeCents: 150,
      discountCents: 0,
      totalCents: 2950,
      vatBreakdownJson: aggregateVatBreakdown([
        { quantity: 1, unitPriceCents: 2800, vatRateBps: 1350 },
        { quantity: 1, unitPriceCents: 150, vatRateBps: 2550 },
      ]),
      paidAt: new Date(now.getTime() - 14 * 86400000),
    })
    .returning();

  await db.insert(orderItems).values({
    orderId: anonOrder.id,
    theatreId: kpTheatre.id,
    itemType: "ticket",
    description: "Pohjan tähti — Parveke",
    quantity: 1,
    unitPriceCents: 2800,
    vatRateBps: 1350,
    paytrailTargetMerchantId: kpTheatre.paytrailMerchantId,
    metadataJson: {},
  });

  // 8. Two Active Unpaid Group Reservations
  const pohjan2Data = perfByKey.get("pohjan-2")!;
  const groupSeatsKp = pohjan2Data.seats.filter((s) => s.status === "available").slice(0, 22);
  const [grp1] = await db
    .insert(groupReservations)
    .values({
      theatreId: kpTheatre.id,
      performanceId: pohjan2Data.perf.id,
      organizationName: "Kallion lukio",
      contactName: "Sari Mäkinen (äidinkielen lehtori)",
      contactEmail: "kallion.lukio@esimerkki.example",
      invoiceReference: "KALLIO-2027-44",
      seatCount: groupSeatsKp.length,
      totalCents: groupSeatsKp.length * 1820,
      dueAt: addDays(now, 1, 16, 0),
      status: "active_hold",
    })
    .returning();

  for (const s of groupSeatsKp) {
    await db
      .update(performanceSeats)
      .set({
        status: "house_hold",
        holdReason: "group_hold",
        groupReservationId: grp1.id,
      })
      .where(sql`${performanceSeats.id} = ${s.id}`);
  }

  const ssTheatre = theatreBySlug.get("svenska-scenen-abo")!;
  const vinter2Data = perfByKey.get("vinter-2")!;
  const groupSeatsSs = vinter2Data.seats.filter((s) => s.status === "available").slice(0, 14);
  const [grp2] = await db
    .insert(groupReservations)
    .values({
      theatreId: ssTheatre.id,
      performanceId: vinter2Data.perf.id,
      organizationName: "Aurajoen kulttuuriseura ry",
      contactName: "Johan Holmberg",
      contactEmail: "aurajoki@esimerkki.example",
      invoiceReference: "AURA-2027-09",
      seatCount: groupSeatsSs.length,
      totalCents: groupSeatsSs.length * 3400,
      dueAt: addDays(now, 3, 16, 0),
      status: "active_hold",
    })
    .returning();

  for (const s of groupSeatsSs) {
    await db
      .update(performanceSeats)
      .set({
        status: "house_hold",
        holdReason: "group_hold",
        groupReservationId: grp2.id,
      })
      .where(sql`${performanceSeats.id} = ${s.id}`);
  }

  // 9. Vouchers & Season Passes
  await db.insert(vouchers).values([
    {
      theatreId: null, // Coop-wide gift card
      code: "LAHJAKORTTI-50",
      type: "gift_card",
      initialBalanceCents: 5000,
      remainingBalanceCents: 5000,
      percentOff: 0,
      expiresAt: addDays(now, 365, 23, 59),
      isActive: true,
    },
    {
      theatreId: null,
      code: "ENSI-ILTA10",
      type: "percent_promo",
      initialBalanceCents: 0,
      remainingBalanceCents: 0,
      percentOff: 10,
      expiresAt: addDays(now, 180, 23, 59),
      isActive: true,
    },
  ]);

  const [sp1, sp2] = await db
    .insert(seasonPassProducts)
    .values([
      {
        theatreId: kpTheatre.id,
        slug: "kansallispaja-sarjalippu-4",
        nameI18n: {
          fi: "Kansallispajan 4 esityksen sarjalippu",
          sv: "Kansallispajas seriebiljett (4 föreställningar)",
          en: "Kansallispaja 4-Show Serial Pass",
        },
        descriptionI18n: {
          fi: "Neljä vapaavalintaista lippua kaikkiin Kansallispajan omiin tuotantoihin vuoden ajan.",
          sv: "Fyra valfria biljetter till Kansallispajas egna produktioner under ett år.",
          en: "Four flexible admission credits redeemable on any Kansallispaja production for 12 months.",
        },
        totalCredits: 4,
        priceCents: 11200,
        vatRateBps: 1350,
        validDays: 365,
      },
      {
        theatreId: ssTheatre.id,
        slug: "svenska-scenen-kausikortti",
        nameI18n: {
          fi: "Svenska Scenenin kevään kausikortti (3 esitystä)",
          sv: "Svenska Scenens vårabonnemang (3 föreställningar)",
          en: "Svenska Scenen Spring Season Pass (3 shows)",
        },
        descriptionI18n: {
          fi: "Kolme A-kategorian paikkaa Turun kevätkauden esityksiin.",
          sv: "Tre A-kategorins platser till vårens föreställningar i Åbo.",
          en: "Three Category A admissions across the spring season in Turku.",
        },
        totalCredits: 3,
        priceCents: 9900,
        vatRateBps: 1350,
        validDays: 180,
      },
    ])
    .returning();

  await db.insert(patronSeasonPasses).values([
    {
      theatreId: kpTheatre.id,
      productId: sp1.id,
      patronId: kpPatrons[0].id,
      code: "SARJA-2027-KP01",
      holderName: kpPatrons[0].fullName,
      holderEmail: kpPatrons[0].email,
      remainingCredits: 3,
      expiresAt: addDays(now, 300, 23, 59),
    },
    {
      theatreId: ssTheatre.id,
      productId: sp2.id,
      patronId: seededPatrons.find((p) => p.theatreId === ssTheatre.id)?.id ?? null,
      code: "SARJA-2027-SS02",
      holderName: "Astrid Lindqvist",
      holderEmail: "astrid.demo@esimerkki.example",
      remainingCredits: 3,
      expiresAt: addDays(now, 150, 23, 59),
    },
  ]);

  // 10. Campaigns, Surveys, Donors, Audit Logs & Mock Inbox
  await db.insert(emailCampaigns).values([
    {
      theatreId: kpTheatre.id,
      subject: "Kevätkauden ensi-ilta: Pohjan tähti nyt myynnissä",
      bodyMarkdown:
        "Hyvä kanta-asiakkaamme,\n\nAino Korhosen ohjaama **Pohjan tähti** saa ensi-iltansa Kansallispajassa.\nVaraa paikkasi ajoissa suoraan ilman piilokuluja.",
      segmentTag: "Kanta-asiakas",
      recipientCount: 6,
      status: "sent",
      sentAt: new Date(now.getTime() - 4 * 86400000),
      createdBy: "demo-user-kp-admin",
    },
    {
      theatreId: ssTheatre.id,
      subject: "Vinterljus på Huvudscenen — textning på svenska & finska",
      bodyMarkdown:
        "Välkommen till vårens kammar­musikal i Åbo. Våra platser kan bokas direkt med Epassi eller Paytrail.",
      segmentTag: "Ensi-iltavieras",
      recipientCount: 4,
      status: "sent",
      sentAt: new Date(now.getTime() - 3 * 86400000),
      createdBy: "demo-user-ss-box",
    },
  ]);

  const pohjanProd = prodBySlug.get("pohjan-tahti")!;
  const vinterProd = prodBySlug.get("vinterljus-talvivalo")!;
  const [survey1, survey2] = await db
    .insert(postShowSurveys)
    .values([
      {
        theatreId: kpTheatre.id,
        productionId: pohjanProd.id,
        title: "Katsojapalaute: Pohjan tähti",
        questionPrompt: "Kuinka todennäköisesti suosittelisit esitystä ystävälle? (0–10)",
        sentCount: 18,
      },
      {
        theatreId: ssTheatre.id,
        productionId: vinterProd.id,
        title: "Publikrespons: Vinterljus",
        questionPrompt: "Hur sannolikt är det att du rekommenderar föreställningen? (0–10)",
        sentCount: 12,
      },
    ])
    .returning();

  await db.insert(surveyResponses).values([
    {
      theatreId: kpTheatre.id,
      surveyId: survey1.id,
      npsScore: 10,
      comment: "Upea näyttelijäntyö ja väliaikakahvit valmiina pöydässä ilman jonotusta!",
    },
    {
      theatreId: kpTheatre.id,
      surveyId: survey1.id,
      npsScore: 9,
      comment: "Tekstitys englanniksi toimi mainiosti ulkomaiselle vieraalleni.",
    },
    {
      theatreId: kpTheatre.id,
      surveyId: survey1.id,
      npsScore: 8,
      comment: "Hyvä äänenkuuluvuus induktiosilmukan alueella.",
    },
    {
      theatreId: ssTheatre.id,
      surveyId: survey2.id,
      npsScore: 10,
      comment: "Fantastisk stämning med cello och dragspel!",
    },
  ]);

  await db.insert(donorOpportunities).values([
    {
      theatreId: kpTheatre.id,
      patronId: kpPatrons[0].id,
      title: "Lastenteatterin koululaiskummius 2027",
      supporterName: "Helsingin Kulttuurisäätiö (Demo)",
      stage: "pledged",
      askAmountCents: 500000,
      pledgedAmountCents: 500000,
      notes: "Rahoittaa 200 koululaislippua Kettujen kuoro -tuotantoon.",
    },
    {
      theatreId: kpTheatre.id,
      patronId: kpPatrons[2]?.id ?? null,
      title: "Induktiosilmukan laajennus parvekkeelle",
      supporterName: "Katri Koskinen & perhe",
      stage: "ask",
      askAmountCents: 250000,
      pledgedAmountCents: 0,
      notes: "Hakemus jätetty esteettömyysrahastoon.",
    },
    {
      theatreId: kpTheatre.id,
      patronId: null,
      title: "Nuoren dramaturgin residenssituki",
      supporterName: "Pohjolan Taideystävät ry",
      stage: "conversation",
      askAmountCents: 350000,
      pledgedAmountCents: 0,
      notes: "Tapaaminen sovittu ensi viikolle.",
    },
    {
      theatreId: kpTheatre.id,
      patronId: null,
      title: "Kausilahjoittaja — Kanta-asiakaskummi",
      supporterName: "Matti Virtanen",
      stage: "thanked",
      askAmountCents: 50000,
      pledgedAmountCents: 50000,
      notes: "Kiitoskirje ja kutsu kenraaliharjoitukseen lähetetty.",
    },
    {
      theatreId: ssTheatre.id,
      patronId: null,
      title: "Tvåspråkig textningsteknik 2027",
      supporterName: "Åbo Skärgårdsstiftelse (Demo)",
      stage: "prospect",
      askAmountCents: 400000,
      pledgedAmountCents: 0,
      notes: "Ensimmäinen yhteydenotto kevään aikana.",
    },
  ]);

  await db.insert(auditLogs).values([
    {
      theatreId: kpTheatre.id,
      actorUserId: "demo-user-kp-admin",
      actorRole: "theatre_admin",
      action: "PATRON_GDPR_ANONYMIZED",
      targetType: "patron",
      targetId: anonPatron.id,
      metadataJson: { reason: "patron_erasure_request", preservedAccountingOrders: 1 },
      ipHash: "seed0001",
    },
    {
      theatreId: kpTheatre.id,
      actorUserId: "demo-user-kp-admin",
      actorRole: "theatre_admin",
      action: "SEAT_HOUSE_HOLD_SET",
      targetType: "performance",
      targetId: pohjanData.perf.id,
      metadataJson: { seatsCount: 2, reason: "press" },
      ipHash: "seed0001",
    },
  ]);

  const sampleQr1 = createSignedTicketQr({
    tid: t1Id,
    pid: pohjanData.perf.id,
    v: 1,
    nonce: t1Nonce,
  });

  await db.insert(mockMessages).values([
    {
      channel: "email",
      recipient: kpPatrons[0].email,
      subject: "Lippusi: Pohjan tähti (SKN-2027-00101)",
      htmlBody: `<p>Hei ${kpPatrons[0].fullName},</p><p>Kiitos tilauksestasi! Liput ja ALV-kuitti (13,5 % / 25,5 %) ovat valmiina.</p><p><strong>Väliaikatarjoilu:</strong> 2× Kahvi &amp; kardemummapulla odottaa paikassa <strong>Pöytä 4</strong>.</p><p><a href="/fi/liput/${sampleToken1}">Avaa liput ja lataa PDF →</a></p><p><code>${sampleQr1}</code></p>`,
      attachmentsMetaJson: [
        { name: "lippu-SKN-2027-00101.pdf", href: `/api/tickets/${t1Id}/pdf?token=${sampleToken1}` },
      ],
    },
    {
      channel: "sms",
      recipient: kpPatrons[0].phone ?? "+358401000000",
      subject: "Skene-lippu SKN-2027-00101",
      htmlBody: `Skene: Liput esitykseen Pohjan tähti tänään klo 19:00 (Kansallispaja). Avaa liput: /fi/liput/${sampleToken1}`,
      attachmentsMetaJson: [],
    },
  ]);

  // Keep lint happy about unused imported helpers if needed
  void hashKaikukorttiNumber;
  void maskKaikukorttiNumber;

  return {
    summary: `Seeded ${insertedTheatres.length} theatres, ${prodBySlug.size} productions, ${perfByKey.size} performances, ${seededPatrons.length} patrons.`,
  };
}

if (require.main === module) {
  seedDatabase()
    .then(async (res) => {
      console.log(res.summary);
      await pool.end();
    })
    .catch(async (err) => {
      console.error("Seed failed:", err);
      await pool.end();
      process.exit(1);
    });
}
