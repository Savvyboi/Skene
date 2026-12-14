import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ============================================================================
// Better Auth Core + Two-Factor Tables
// ============================================================================

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  twoFactorEnabled: boolean("twoFactorEnabled").default(false),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)]
);

export const twoFactor = pgTable(
  "twoFactor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backupCodes").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failedVerificationCount").default(0),
    lockedUntil: timestamp("lockedUntil", { withTimezone: true }),
  },
  (t) => [
    index("two_factor_secret_idx").on(t.secret),
    index("two_factor_user_id_idx").on(t.userId),
  ]
);

// ============================================================================
// Multi-Tenant Cooperative Core
// ============================================================================

export type LocalizedText = { fi: string; sv: string; en: string };

export const theatres = pgTable("theatres", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  businessId: text("business_id").notNull(), // Y-tunnus
  paytrailMerchantId: text("paytrail_merchant_id").notNull(),
  cateringMerchantId: text("catering_merchant_id"),
  epassiSiteId: text("epassi_site_id").notNull(),
  accentColor: text("accent_color").notNull().default("#7D1D2B"),
  defaultLocale: text("default_locale").notNull().default("fi"),
  address: text("address").notNull(),
  descriptionI18n: jsonb("description_i18n").$type<LocalizedText>().notNull(),
  accessibilityInfoJson: jsonb("accessibility_info_json")
    .$type<{
      wheelchairNote: LocalizedText;
      hearingLoopNote: LocalizedText;
      entranceNote: LocalizedText;
    }>()
    .notNull(),
  cooperativeFeeCents: integer("cooperative_fee_cents").notNull().default(150),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type TheatreRole =
  | "coop_admin"
  | "theatre_admin"
  | "box_office"
  | "door_scanner";

export const theatreMemberships = pgTable(
  "theatre_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    role: text("role").$type<TheatreRole>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("theatre_memberships_user_theatre_uniq").on(
      t.userId,
      t.theatreId
    ),
  ]
);

export interface VenueSeatMapConfig {
  viewBoxWidth: number;
  viewBoxHeight: number;
  stageRect: { x: number; y: number; width: number; height: number; label: string };
  hearingLoopPolygon?: string;
  sectionLabels: Array<{ name: string; x: number; y: number }>;
}

export const venues = pgTable("venues", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  seatingType: text("seating_type")
    .$type<"reserved" | "general_admission">()
    .notNull()
    .default("reserved"),
  capacity: integer("capacity").notNull(),
  seatMapJson: jsonb("seat_map_json").$type<VenueSeatMapConfig>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const venueSeats = pgTable(
  "venue_seats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    section: text("section").notNull(),
    rowLabel: text("row_label").notNull(),
    seatNumber: integer("seat_number").notNull(),
    x: integer("x").notNull(),
    y: integer("y").notNull(),
    defaultTier: text("default_tier").$type<"A" | "B" | "C">().notNull().default("A"),
    isWheelchair: boolean("is_wheelchair").notNull().default(false),
    isCompanion: boolean("is_companion").notNull().default(false),
    isRestrictedView: boolean("is_restricted_view").notNull().default(false),
    hasHearingLoop: boolean("has_hearing_loop").notNull().default(false),
  },
  (t) => [
    index("venue_seats_venue_idx").on(t.venueId),
    uniqueIndex("venue_seats_unique_pos").on(
      t.venueId,
      t.section,
      t.rowLabel,
      t.seatNumber
    ),
  ]
);

export interface PosterTheme {
  bg: string;
  fg: string;
  accent: string;
  motif: "archipelago" | "lighthouse" | "wire" | "foxes" | "lunar" | "lake";
  issueNo: string;
}

export const productions = pgTable("productions", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  titleI18n: jsonb("title_i18n").$type<LocalizedText>().notNull(),
  subtitleI18n: jsonb("subtitle_i18n").$type<LocalizedText>().notNull(),
  synopsisI18n: jsonb("synopsis_i18n").$type<LocalizedText>().notNull(),
  genre: text("genre").notNull(), // drama | musical | dance | children | experimental | comedy
  durationMinutes: integer("duration_minutes").notNull(),
  intermissionMinutes: integer("intermission_minutes").notNull().default(0),
  ageRating: text("age_rating").notNull().default("S"),
  languages: text("languages").array().notNull(),
  subtitleLanguages: text("subtitle_languages").array().notNull(),
  contentWarningsI18n: jsonb("content_warnings_i18n").$type<LocalizedText>(),
  creditsJson: jsonb("credits_json")
    .$type<Array<{ role: LocalizedText; name: string }>>()
    .notNull(),
  posterThemeJson: jsonb("poster_theme_json").$type<PosterTheme>().notNull(),
  isFeatured: boolean("is_featured").notNull().default(false),
  status: text("status")
    .$type<"draft" | "published" | "archived">()
    .notNull()
    .default("published"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export interface PerformancePricingTiers {
  tiers: {
    A: number; // cents
    B: number;
    C: number;
  };
  concessions: {
    seniorDiscountPercent: number;
    studentDiscountPercent: number;
    childPriceCents: number;
    professionalDiscountPercent: number;
  };
}

export const performances = pgTable(
  "performances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    productionId: uuid("production_id")
      .notNull()
      .references(() => productions.id, { onDelete: "cascade" }),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => venues.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    doorsOpenAt: timestamp("doors_open_at", { withTimezone: true }).notNull(),
    status: text("status")
      .$type<"on_sale" | "sold_out" | "cancelled">()
      .notNull()
      .default("on_sale"),
    kaikukorttiQuota: integer("kaikukortti_quota").notNull().default(4),
    kaikukorttiUsed: integer("kaikukortti_used").notNull().default(0),
    gaCapacity: integer("ga_capacity").notNull().default(0),
    gaSoldCount: integer("ga_sold_count").notNull().default(0),
    gaLockedCount: integer("ga_locked_count").notNull().default(0),
    pricingTiersJson: jsonb("pricing_tiers_json")
      .$type<PerformancePricingTiers>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("performances_starts_at_idx").on(t.startsAt),
    index("performances_theatre_idx").on(t.theatreId),
  ]
);

export const groupReservations = pgTable("group_reservations", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  performanceId: uuid("performance_id")
    .notNull()
    .references(() => performances.id, { onDelete: "cascade" }),
  organizationName: text("organization_name").notNull(),
  contactName: text("contact_name").notNull(),
  contactEmail: text("contact_email").notNull(),
  invoiceReference: text("invoice_reference").notNull(),
  seatCount: integer("seat_count").notNull(),
  totalCents: integer("total_cents").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  status: text("status")
    .$type<"active_hold" | "paid" | "released">()
    .notNull()
    .default("active_hold"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const performanceSeats = pgTable(
  "performance_seats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    performanceId: uuid("performance_id")
      .notNull()
      .references(() => performances.id, { onDelete: "cascade" }),
    venueSeatId: uuid("venue_seat_id")
      .notNull()
      .references(() => venueSeats.id, { onDelete: "cascade" }),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    priceTier: text("price_tier").$type<"A" | "B" | "C">().notNull().default("A"),
    status: text("status")
      .$type<"available" | "locked" | "sold" | "house_hold">()
      .notNull()
      .default("available"),
    holdReason: text("hold_reason").$type<
      "press" | "vip" | "technical" | "group_hold" | null
    >(),
    lockToken: uuid("lock_token"),
    lockExpiresAt: timestamp("lock_expires_at", { withTimezone: true }),
    groupReservationId: uuid("group_reservation_id").references(
      () => groupReservations.id,
      { onDelete: "set null" }
    ),
  },
  (t) => [
    index("perf_seats_perf_status_idx").on(t.performanceId, t.status),
    index("perf_seats_lock_exp_idx").on(t.lockExpiresAt),
    uniqueIndex("perf_seats_unique_seat").on(t.performanceId, t.venueSeatId),
  ]
);

export const cateringItems = pgTable("catering_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  nameI18n: jsonb("name_i18n").$type<LocalizedText>().notNull(),
  descriptionI18n: jsonb("description_i18n").$type<LocalizedText>().notNull(),
  priceCents: integer("price_cents").notNull(),
  vatRateBps: integer("vat_rate_bps").notNull(), // 1350 or 2550
  isAlcohol: boolean("is_alcohol").notNull().default(false),
  dietaryTags: text("dietary_tags").array().notNull(), // ['L', 'G', 'V']
  isActive: boolean("is_active").notNull().default(true),
});

export const seasonPassProducts = pgTable("season_pass_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  nameI18n: jsonb("name_i18n").$type<LocalizedText>().notNull(),
  descriptionI18n: jsonb("description_i18n").$type<LocalizedText>().notNull(),
  totalCredits: integer("total_credits").notNull(),
  priceCents: integer("price_cents").notNull(),
  vatRateBps: integer("vat_rate_bps").notNull().default(1350),
  validDays: integer("valid_days").notNull().default(365),
  isActive: boolean("is_active").notNull().default(true),
});

export const patrons = pgTable(
  "patrons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    preferredLocale: text("preferred_locale").notNull().default("fi"),
    marketingTheatreOptIn: boolean("marketing_theatre_opt_in")
      .notNull()
      .default(false),
    marketingCoopOptIn: boolean("marketing_coop_opt_in")
      .notNull()
      .default(false),
    consentUpdatedAt: timestamp("consent_updated_at", { withTimezone: true }),
    consentPolicyVersion: text("consent_policy_version"),
    accessibilityNotes: text("accessibility_notes"),
    staffNotes: text("staff_notes"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("patrons_theatre_email_active_uniq")
      .on(t.theatreId, t.email)
      .where(sql`${t.anonymizedAt} IS NULL`),
    index("patrons_theatre_idx").on(t.theatreId),
  ]
);

export const patronSeasonPasses = pgTable("patron_season_passes", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => seasonPassProducts.id, { onDelete: "cascade" }),
  patronId: uuid("patron_id").references(() => patrons.id, {
    onDelete: "set null",
  }),
  code: text("code").notNull().unique(),
  holderName: text("holder_name").notNull(),
  holderEmail: text("holder_email").notNull(),
  remainingCredits: integer("remaining_credits").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export interface OrderVatBreakdownItem {
  vatRateBps: number;
  vatPercentLabel: string;
  grossCents: number;
  netCents: number;
  vatCents: number;
}

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNumber: text("order_number").notNull().unique(),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    patronId: uuid("patron_id")
      .notNull()
      .references(() => patrons.id, { onDelete: "restrict" }),
    accessTokenHash: text("access_token_hash").notNull().unique(),
    channel: text("channel")
      .$type<"web" | "box_office" | "group_invoice">()
      .notNull()
      .default("web"),
    status: text("status")
      .$type<
        | "pending"
        | "partially_paid"
        | "paid"
        | "reserved_group"
        | "cancelled"
        | "refunded"
      >()
      .notNull()
      .default("pending"),
    subtotalCents: integer("subtotal_cents").notNull(),
    coopFeeCents: integer("coop_fee_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    vatBreakdownJson: jsonb("vat_breakdown_json")
      .$type<OrderVatBreakdownItem[]>()
      .notNull(),
    foyerTableNumber: text("foyer_table_number"),
    smsDeliveryRequested: boolean("sms_delivery_requested")
      .notNull()
      .default(false),
    invoiceDueAt: timestamp("invoice_due_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [
    index("orders_theatre_created_idx").on(t.theatreId, t.createdAt),
    index("orders_patron_idx").on(t.patronId),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    itemType: text("item_type")
      .$type<"ticket" | "catering" | "coop_fee" | "voucher" | "season_pass">()
      .notNull(),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    vatRateBps: integer("vat_rate_bps").notNull(),
    paytrailTargetMerchantId: text("paytrail_target_merchant_id").notNull(),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (t) => [index("order_items_order_idx").on(t.orderId)]
);

export type TicketType =
  | "standard"
  | "senior"
  | "student"
  | "child"
  | "professional"
  | "companion"
  | "kaikukortti"
  | "comp";

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    performanceId: uuid("performance_id")
      .notNull()
      .references(() => performances.id, { onDelete: "cascade" }),
    performanceSeatId: uuid("performance_seat_id").references(
      () => performanceSeats.id,
      { onDelete: "set null" }
    ),
    ticketType: text("ticket_type").$type<TicketType>().notNull(),
    attendeeName: text("attendee_name").notNull(),
    isPersonalBenefit: boolean("is_personal_benefit").notNull().default(false),
    kaikukorttiHash: text("kaikukortti_hash"),
    kaikukorttiMasked: text("kaikukortti_masked"),
    qrVersion: integer("qr_version").notNull().default(1),
    qrNonce: text("qr_nonce").notNull(),
    status: text("status")
      .$type<"valid" | "checked_in" | "cancelled" | "refunded">()
      .notNull()
      .default("valid"),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedInBy: text("checked_in_by"),
  },
  (t) => [
    // DB-level guarantee: never issue two active tickets for the same seat
    uniqueIndex("tickets_active_seat_uniq")
      .on(t.performanceId, t.performanceSeatId)
      .where(
        sql`${t.status} IN ('valid', 'checked_in') AND ${t.performanceSeatId} IS NOT NULL`
      ),
    index("tickets_perf_idx").on(t.performanceId),
    index("tickets_order_idx").on(t.orderId),
  ]
);

export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    provider: text("provider")
      .$type<
        | "paytrail_mock"
        | "paytrail"
        | "epassi_mock"
        | "epassi"
        | "voucher"
        | "season_pass"
        | "box_office_cash"
        | "box_office_card"
        | "invoice"
      >()
      .notNull(),
    externalTxId: text("external_tx_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status")
      .$type<"initiated" | "paid" | "failed" | "cancelled" | "refunded">()
      .notNull()
      .default("initiated"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    rawMetadataJson: jsonb("raw_metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [index("payment_tx_order_idx").on(t.orderId)]
);

export const vouchers = pgTable("vouchers", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id").references(() => theatres.id, {
    onDelete: "cascade",
  }), // null = cooperative-wide gift card
  code: text("code").notNull().unique(),
  type: text("type")
    .$type<"gift_card" | "percent_promo" | "fixed_promo">()
    .notNull(),
  initialBalanceCents: integer("initial_balance_cents").notNull().default(0),
  remainingBalanceCents: integer("remaining_balance_cents").notNull().default(0),
  percentOff: integer("percent_off").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
});

// ============================================================================
// CRM Campaigns, Surveys & Donor Pipeline
// ============================================================================

export const emailCampaigns = pgTable("email_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  subject: text("subject").notNull(),
  bodyMarkdown: text("body_markdown").notNull(),
  segmentTag: text("segment_tag"),
  recipientCount: integer("recipient_count").notNull().default(0),
  status: text("status").$type<"draft" | "sent">().notNull().default("draft"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const postShowSurveys = pgTable("post_show_surveys", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  productionId: uuid("production_id")
    .notNull()
    .references(() => productions.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  questionPrompt: text("question_prompt").notNull(),
  sentCount: integer("sent_count").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const surveyResponses = pgTable("survey_responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  surveyId: uuid("survey_id")
    .notNull()
    .references(() => postShowSurveys.id, { onDelete: "cascade" }),
  npsScore: integer("nps_score").notNull(), // 0-10
  comment: text("comment"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type DonorStage =
  | "prospect"
  | "conversation"
  | "ask"
  | "pledged"
  | "thanked";

export const donorOpportunities = pgTable("donor_opportunities", {
  id: uuid("id").primaryKey().defaultRandom(),
  theatreId: uuid("theatre_id")
    .notNull()
    .references(() => theatres.id, { onDelete: "cascade" }),
  patronId: uuid("patron_id").references(() => patrons.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  supporterName: text("supporter_name").notNull(),
  stage: text("stage").$type<DonorStage>().notNull().default("prospect"),
  askAmountCents: integer("ask_amount_cents").notNull().default(0),
  pledgedAmountCents: integer("pledged_amount_cents").notNull().default(0),
  notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// Audit Log & Demo Inbox (Email + SMS)
// ============================================================================

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    theatreId: uuid("theatre_id").references(() => theatres.id, {
      onDelete: "set null",
    }),
    actorUserId: text("actor_user_id"),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    metadataJson: jsonb("metadata_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_logs_theatre_created_idx").on(t.theatreId, t.createdAt)]
);

export const mockMessages = pgTable(
  "mock_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    channel: text("channel").$type<"email" | "sms">().notNull().default("email"),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    htmlBody: text("html_body").notNull(),
    attachmentsMetaJson: jsonb("attachments_meta_json")
      .$type<Array<{ name: string; href?: string }>>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mock_messages_created_idx").on(t.createdAt)]
);
