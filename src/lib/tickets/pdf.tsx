import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
  renderToBuffer,
} from "@react-pdf/renderer";
import QRCode from "qrcode";
import { formatEur } from "@/lib/vat";
import type { OrderVatBreakdownItem } from "@/db/schema";

export interface TicketPdfInput {
  orderNumber: string;
  theatreName: string;
  theatreBusinessId: string;
  theatreAddress: string;
  foyerTableNumber: string | null;
  paidAtIso: string;
  totalCents: number;
  vatBreakdown: OrderVatBreakdownItem[];
  tickets: Array<{
    id: string;
    productionTitle: string;
    venueName: string;
    startsAtIso: string;
    seatLabel: string;
    ticketTypeLabel: string;
    attendeeName: string;
    isPersonalBenefit: boolean;
    signedQrToken: string;
  }>;
  cateringLines: Array<{
    description: string;
    quantity: number;
    unitPriceCents: number;
  }>;
}

const styles = StyleSheet.create({
  page: {
    padding: 36,
    backgroundColor: "#F7F5F0",
    color: "#151412",
    fontFamily: "Helvetica",
    fontSize: 10,
  },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: "#DDD8CE",
    paddingBottom: 12,
    marginBottom: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  brand: {
    fontSize: 20,
    fontWeight: "bold",
    letterSpacing: 2,
  },
  meta: {
    fontSize: 8,
    color: "#5C5852",
    textAlign: "right",
  },
  ticketCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DDD8CE",
    padding: 16,
    marginBottom: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  ticketInfo: {
    flex: 1,
  },
  showTitle: {
    fontSize: 15,
    fontWeight: "bold",
    marginBottom: 4,
  },
  line: {
    fontSize: 9.5,
    marginBottom: 3,
    color: "#151412",
  },
  muted: {
    fontSize: 8.5,
    color: "#5C5852",
  },
  qrBox: {
    width: 96,
    alignItems: "center",
  },
  qrImg: {
    width: 88,
    height: 88,
  },
  receiptBox: {
    marginTop: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DDD8CE",
    padding: 14,
  },
  receiptHeading: {
    fontSize: 11,
    fontWeight: "bold",
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#DDD8CE",
    paddingBottom: 4,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 3,
    fontSize: 9,
  },
});

export async function generateTicketsPdfBuffer(
  input: TicketPdfInput
): Promise<Buffer> {
  const qrDataUrls = await Promise.all(
    input.tickets.map((t) =>
      QRCode.toDataURL(t.signedQrToken, {
        width: 220,
        margin: 1,
        color: { dark: "#151412", light: "#FFFFFF" },
      })
    )
  );

  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>SKENE</Text>
            <Text style={styles.muted}>{input.theatreName}</Text>
          </View>
          <View style={styles.meta}>
            <Text>Tilaus / Order: {input.orderNumber}</Text>
            <Text>Y-tunnus: {input.theatreBusinessId}</Text>
            <Text>{input.theatreAddress}</Text>
          </View>
        </View>

        {input.tickets.map((t, idx) => (
          <View key={t.id} style={styles.ticketCard}>
            <View style={styles.ticketInfo}>
              <Text style={styles.showTitle}>{t.productionTitle}</Text>
              <Text style={styles.line}>
                Näyttämö / Venue: {t.venueName}
              </Text>
              <Text style={styles.line}>
                Aika / Showtime:{" "}
                {new Intl.DateTimeFormat("fi-FI", {
                  dateStyle: "short",
                  timeStyle: "short",
                  timeZone: "Europe/Helsinki",
                }).format(new Date(t.startsAtIso))}
              </Text>
              <Text style={styles.line}>Paikka / Seat: {t.seatLabel}</Text>
              <Text style={styles.line}>
                Lipputyyppi: {t.ticketTypeLabel} · Haltija: {t.attendeeName}
              </Text>
              {t.isPersonalBenefit && (
                <Text style={styles.muted}>
                  Henkilökohtainen kulttuurietulippu (Epassi) — ei siirrettävissä
                </Text>
              )}
            </View>
            <View style={styles.qrBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={qrDataUrls[idx]} style={styles.qrImg} />
              <Text style={styles.muted}>{t.id.slice(0, 8)}</Text>
            </View>
          </View>
        ))}

        {input.cateringLines.length > 0 && (
          <View style={styles.receiptBox}>
            <Text style={styles.receiptHeading}>
              Väliaikatarjoilu — {input.foyerTableNumber ?? "Lämpiö"}
            </Text>
            {input.cateringLines.map((c, i) => (
              <View key={i} style={styles.row}>
                <Text>
                  {c.quantity}x {c.description}
                </Text>
                <Text>{formatEur(c.quantity * c.unitPriceCents, "fi")}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.receiptBox}>
          <Text style={styles.receiptHeading}>
            Kuitti / Kirjanpitotosite (ALV-erittely 2026)
          </Text>
          {input.vatBreakdown.map((v) => (
            <View key={v.vatRateBps} style={styles.row}>
              <Text>ALV {v.vatPercentLabel}</Text>
              <Text>
                Veroton {formatEur(v.netCents, "fi")} · ALV{" "}
                {formatEur(v.vatCents, "fi")} · Yht.{" "}
                {formatEur(v.grossCents, "fi")}
              </Text>
            </View>
          ))}
          <View style={[styles.row, { marginTop: 6, fontWeight: "bold" }]}>
            <Text>Maksettu yhteensä</Text>
            <Text>{formatEur(input.totalCents, "fi")}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );

  return renderToBuffer(doc);
}
