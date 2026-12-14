# Skene — Kulttuuriosuuskunnan lippukauppa & Teatteri-CRM

**Skene** on suomalaisten teatterien ja tanssiryhmien osuuskuntaomisteinen, avoimen lähdekoodin (**AGPL-3.0**) lippukauppa ja Teatteri-CRM.

## Ominaisuudet
- **Monikielinen osuuskuntakauppa (`fi` / `sv` / `en`):** Yhteinen ohjelmistokalenteri, jäsen­teatterien omat mikrosivut (`/teatterit/[slug]`), upotettava widgetti (`/embed/[theatreSlug]` & `/embed-widget.js`), sarjaliput (`/sarjaliput`) ja läpinäkyvä `1,50 €` osuuskuntamaksu.
- **Saavutettava katsomokartta (WCAG 2.1 AA / Digipalvelulaki):** Zoomattava ja näppäimistöohjattava SVG-kartta, induktiosilmukkarajaus, pyörätuoli + maksuton `0 €` saattajapaikka, sekä automaattinen **Esteetön listavalinta**.
- **Suomalainen kulttuuri- & maksulogiikka:**
  - **Paytrail Shop-in-Shop** (HMAC-SHA256-allekirjoitettu demo-simulaattori + valmis sandbox-adapteri)
  - **Epassi Kulttuurietu** (Verohallinnon henkilökohtaisuussääntö + automaattinen Paytrail-split-maksu)
  - **Kaikukortti**-kiintiöt, **väliaikatarjoilut**, lahjakortit ja **2026 ALV-kannat** (`13,5 %` / `25,5 %` / `0 %`)
  - **Kryptografisesti allekirjoitetut QR-liput** + `@react-pdf/renderer` PDF-lippu ja ALV-kuitti + QR-koodin vaihtava lipunsiirto
- **Monen teatterin CRM (`/crm`):** PostgreSQL Row-Level Security (`skene_app`), salisuunnittelija (drag-and-drop), lippukassa & ryhmävaraukset, Asiakas 360° + GDPR-vienti ja 6 vuoden kirjanpitolain mukainen anonymisointi, tarjoilujen keittiölista, `html5-qrcode` ovivalvonta, uutiskirjeet, katsojakyselyt, tukijaputki, ALV/CSV-raportit ja tietoturvaloki.

## Paikallinen käynnistys

```bash
# 1. Asenna riippuvuudet
pnpm install

# 2. Kopioi ympäristömuuttujat
cp .env.example .env.local

# 3. Käynnistä PostgreSQL 16 (Docker)
docker compose up -d

# 4. Vie skeema, RLS-säännöt ja suomalainen demo-data
pnpm db:push
pnpm db:rls
pnpm db:seed

# 5. Käynnistä kehityspalvelin
pnpm dev
```

Avaa `http://localhost:3000/fi` (lippukauppa), `http://localhost:3000/fi/crm` (CRM) ja `http://localhost:3000/fi/demo-inbox` (sähköposti- ja SMS-loki).

### Demo-tunnukset & testikoodit
- **Lahjakortti:** `LAHJAKORTTI-50` (`50,00 €`)
- **Alennuskoodi:** `ENSI-ILTA10` (`-10 %`)
- **Sarjalippu:** `SARJA-2027-KP01` (Kansallispaja)
- **Kaikukortti:** `KAIKU-DEMO-001`
- **Henkilökunta (salasana `SkeneDemo2027!`):** `admin.kansallispaja@esimerkki.example`, `kassa.svenska@esimerkki.example`, `ovi.kansallispaja@esimerkki.example`, `osuuskunta@esimerkki.example` (tai käytä alakulman **Demo-työkalut**-valikkoa).

## Testit

```bash
pnpm typecheck
pnpm lint
pnpm test           # Yksikkötestit (ALV, HMAC, Epassi, QR, CSV, paikkajako)
pnpm test:security  # Tietokantatason RLS-, samanaikaisuus-, GDPR- ja ovivalvontatestit
pnpm test:e2e       # Playwright E2E + axe-core WCAG 2.1 AA -tarkistus
```

## Ilmainen EU-demojulkaisu (Vercel + Neon Frankfurt)
1. Luo ilmainen PostgreSQL-projekti [Neonissa](https://neon.tech) alueelle `AWS Europe (Frankfurt) — eu-central-1`.
2. Julkaise repo Verceliin, aseta Function Regioniksi `fra1` ja lisää `.env.example`:n muuttujat (vaihda `BETTER_AUTH_URL` omaan URL:ään).
3. Aja paikallisesti Neonin `DATABASE_URL`-yhteydellä: `pnpm db:push && pnpm db:rls && pnpm db:seed`.
