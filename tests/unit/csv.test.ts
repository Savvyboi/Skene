import { describe, it, expect } from "vitest";
import { escapeCsvCell, buildCsv } from "@/lib/csv";

describe("Formula-Safe CSV Builder", () => {
  it("neutralizes Excel formula injection prefixes", () => {
    expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-10")).toBe("'-10");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
  });

  it("quotes cells containing commas or quotes and includes UTF-8 BOM", () => {
    const csv = buildCsv(["Nimi", "Summa"], [["Kallio, Aino", "28,50 €"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Kallio, Aino"');
  });
});
