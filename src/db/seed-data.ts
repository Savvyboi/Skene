import type {
  LocalizedText,
  PosterTheme,
  VenueSeatMapConfig,
  PerformancePricingTiers,
} from "./schema";

export interface SeatTemplate {
  section: string;
  rowLabel: string;
  seatNumber: number;
  x: number;
  y: number;
  defaultTier: "A" | "B" | "C";
  isWheelchair: boolean;
  isCompanion: boolean;
  isRestrictedView: boolean;
  hasHearingLoop: boolean;
}

/**
 * Generates 168 seats for Kansallispaja Suuri näyttämö:
 * - Permanto rows 1..10 x 12 seats = 120 seats (rows 2..6 have hearing loop; row 10 has 4 wheelchair + 4 companion)
 * - Parveke rows 1..4 x 12 seats = 48 seats (side seats 1 & 12 on rows 3..4 + row 4 ends = 6 restricted view)
 */
export function buildKansallispajaSeats(): {
  config: VenueSeatMapConfig;
  seats: SeatTemplate[];
} {
  const seats: SeatTemplate[] = [];

  for (let r = 1; r <= 10; r++) {
    const y = 115 + (r - 1) * 34;
    const hasLoop = r >= 2 && r <= 6;
    for (let s = 1; s <= 12; s++) {
      const aisleGap = s > 6 ? 26 : 0;
      const x = 90 + (s - 1) * 38 + aisleGap;
      const isWheelchair = r === 10 && (s === 1 || s === 3 || s === 10 || s === 12);
      const isCompanion = r === 10 && (s === 2 || s === 4 || s === 9 || s === 11);
      const defaultTier: "A" | "B" | "C" =
        r <= 6 ? "A" : r <= 9 ? "B" : "B";
      seats.push({
        section: "Permanto",
        rowLabel: String(r),
        seatNumber: s,
        x,
        y,
        defaultTier,
        isWheelchair,
        isCompanion,
        isRestrictedView: false,
        hasHearingLoop: hasLoop,
      });
    }
  }

  for (let r = 1; r <= 4; r++) {
    const y = 490 + (r - 1) * 34;
    for (let s = 1; s <= 12; s++) {
      const aisleGap = s > 6 ? 26 : 0;
      const x = 90 + (s - 1) * 38 + aisleGap;
      const isRestrictedView =
        (r >= 3 && (s === 1 || s === 12)) || (r === 4 && (s === 2 || s === 11));
      const defaultTier: "A" | "B" | "C" = isRestrictedView
        ? "C"
        : r <= 2
          ? "B"
          : "C";
      seats.push({
        section: "Parveke",
        rowLabel: `P${r}`,
        seatNumber: s,
        x,
        y,
        defaultTier,
        isWheelchair: false,
        isCompanion: false,
        isRestrictedView,
        hasHearingLoop: false,
      });
    }
  }

  return {
    config: {
      viewBoxWidth: 660,
      viewBoxHeight: 650,
      stageRect: { x: 110, y: 24, width: 440, height: 52, label: "NÄYTTÄMÖ" },
      hearingLoopPolygon: "72,130 588,130 588,310 72,310",
      sectionLabels: [
        { name: "Permanto", x: 330, y: 98 },
        { name: "Parveke", x: 330, y: 470 },
      ],
    },
    seats,
  };
}

/**
 * Generates 120 seats for Svenska Scenen Huvudscenen (horseshoe stalls + boxes).
 */
export function buildSvenskaScenenSeats(): {
  config: VenueSeatMapConfig;
  seats: SeatTemplate[];
} {
  const seats: SeatTemplate[] = [];
  // Parkett 8 rows x 12 seats = 96 seats
  for (let r = 1; r <= 8; r++) {
    const y = 120 + (r - 1) * 36;
    for (let s = 1; s <= 12; s++) {
      const aisleGap = s > 6 ? 24 : 0;
      const curveOffset = Math.round(Math.abs(s - 6.5) * 1.4);
      const x = 105 + (s - 1) * 36 + aisleGap;
      const isWheelchair = r === 8 && (s === 1 || s === 12);
      const isCompanion = r === 8 && (s === 2 || s === 11);
      seats.push({
        section: "Parkett",
        rowLabel: String(r),
        seatNumber: s,
        x,
        y: y + curveOffset,
        defaultTier: r <= 5 ? "A" : "B",
        isWheelchair,
        isCompanion,
        isRestrictedView: false,
        hasHearingLoop: r >= 2 && r <= 5,
      });
    }
  }
  // Loge / Aitio left & right: 2 boxes x 12 seats = 24 seats
  for (let side = 0; side < 2; side++) {
    const section = side === 0 ? "Vänster loge" : "Höger loge";
    const baseX = side === 0 ? 32 : 592;
    for (let i = 1; i <= 12; i++) {
      const col = (i - 1) % 2;
      const row = Math.floor((i - 1) / 2);
      seats.push({
        section,
        rowLabel: side === 0 ? "VL" : "HL",
        seatNumber: i,
        x: baseX + col * 26,
        y: 145 + row * 40,
        defaultTier: i > 8 ? "C" : "B",
        isWheelchair: false,
        isCompanion: false,
        isRestrictedView: i >= 11,
        hasHearingLoop: false,
      });
    }
  }

  return {
    config: {
      viewBoxWidth: 660,
      viewBoxHeight: 460,
      stageRect: { x: 140, y: 24, width: 380, height: 50, label: "SCEN" },
      hearingLoopPolygon: "90,136 570,136 570,295 90,295",
      sectionLabels: [
        { name: "Parkett", x: 330, y: 100 },
        { name: "Loger", x: 52, y: 120 },
      ],
    },
    seats,
  };
}

/**
 * Generates 64 seats for Tehtaan Näyttämö Studionäyttämö (8x8 black-box).
 */
export function buildTehtaanStudioSeats(): {
  config: VenueSeatMapConfig;
  seats: SeatTemplate[];
} {
  const seats: SeatTemplate[] = [];
  for (let r = 1; r <= 8; r++) {
    const y = 130 + (r - 1) * 38;
    for (let s = 1; s <= 8; s++) {
      const x = 150 + (s - 1) * 46;
      const isWheelchair = r === 1 && s === 1;
      const isCompanion = r === 1 && s === 2;
      seats.push({
        section: "Studio",
        rowLabel: String(r),
        seatNumber: s,
        x,
        y,
        defaultTier: r <= 4 ? "A" : "B",
        isWheelchair,
        isCompanion,
        isRestrictedView: false,
        hasHearingLoop: r >= 1 && r <= 4,
      });
    }
  }
  return {
    config: {
      viewBoxWidth: 600,
      viewBoxHeight: 470,
      stageRect: { x: 120, y: 26, width: 360, height: 54, label: "STUDIO / BLACK BOX" },
      hearingLoopPolygon: "130,115 470,115 470,275 130,275",
      sectionLabels: [{ name: "Studio", x: 300, y: 105 }],
    },
    seats,
  };
}

/**
 * Generates 110 semi-circular covered amphitheatre seats for Saimaan Rantateatteri.
 */
export function buildSaimaaSeats(): {
  config: VenueSeatMapConfig;
  seats: SeatTemplate[];
} {
  const seats: SeatTemplate[] = [];
  const rowCounts = [16, 18, 18, 19, 19, 20]; // sums to 110
  const centerX = 340;
  const centerY = 40;

  rowCounts.forEach((count, idx) => {
    const r = idx + 1;
    const radius = 120 + idx * 42;
    const arcSpan = Math.PI * 0.72;
    const startAngle = Math.PI / 2 - arcSpan / 2;

    for (let s = 1; s <= count; s++) {
      const t = count === 1 ? 0.5 : (s - 1) / (count - 1);
      const angle = startAngle + t * arcSpan;
      const x = Math.round(centerX - Math.cos(angle) * radius * 1.15);
      const y = Math.round(centerY + Math.sin(angle) * radius);
      const isWheelchair = r === 1 && (s === 1 || s === count);
      const isCompanion = r === 1 && (s === 2 || s === count - 1);
      seats.push({
        section: "Katettu katsomo",
        rowLabel: String(r),
        seatNumber: s,
        x,
        y,
        defaultTier: r <= 2 ? "A" : r <= 4 ? "B" : "C",
        isWheelchair,
        isCompanion,
        isRestrictedView: r >= 5 && (s === 1 || s === count),
        hasHearingLoop: r <= 3,
      });
    }
  });

  return {
    config: {
      viewBoxWidth: 680,
      viewBoxHeight: 450,
      stageRect: { x: 180, y: 20, width: 320, height: 50, label: "RANTANÄYTTÄMÖ" },
      hearingLoopPolygon: "150,120 530,120 560,260 120,260",
      sectionLabels: [{ name: "Katettu katsomo", x: 340, y: 98 }],
    },
    seats,
  };
}

export const DEMO_THEATRES: Array<{
  slug: string;
  name: string;
  city: string;
  businessId: string;
  paytrailMerchantId: string;
  cateringMerchantId: string;
  epassiSiteId: string;
  accentColor: string;
  defaultLocale: string;
  address: string;
  descriptionI18n: LocalizedText;
  accessibilityInfoJson: {
    wheelchairNote: LocalizedText;
    hearingLoopNote: LocalizedText;
    entranceNote: LocalizedText;
  };
}> = [
  {
    slug: "kansallispaja",
    name: "Kansallispaja-teatteri",
    city: "Helsinki",
    businessId: "0123456-1",
    paytrailMerchantId: "695874",
    cateringMerchantId: "695874",
    epassiSiteId: "kansallispaja-hki",
    accentColor: "#7D1D2B",
    defaultLocale: "fi",
    address: "Kalliokatu 14, 00530 Helsinki",
    descriptionI18n: {
      fi: "Helsinkiläinen taiteilijaomisteinen puhenäyttämö, joka tuo yhteen uuden kotimaisen draaman ja korkeatasoisen lastenteatterin.",
      sv: "En konstnärsägd talscen i Helsingfors som förenar ny inhemsk dramatik och högklassig barnteater.",
      en: "An artist-owned Helsinki repertory stage pairing bold contemporary Finnish drama with acclaimed family theatre.",
    },
    accessibilityInfoJson: {
      wheelchairNote: {
        fi: "Neljä esteetöntä pyörätuolipaikkaa permannon rivillä 10, kunkin vieressä maksuton saattajapaikka.",
        sv: "Fyra tillgängliga rullstolsplatser på parkett rad 10, med avgiftsfri ledsagarplats bredvid varje plats.",
        en: "Four wheelchair spaces on stalls row 10, each paired with a complimentary companion seat.",
      },
      hearingLoopNote: {
        fi: "Induktiosilmukka kattaa permannon rivit 2–6 (T-asento kuulolaitteessa).",
        sv: "Hörselslinga täcker parkett rad 2–6 (T-läge i hörapparaten).",
        en: "Induction hearing loop covers stalls rows 2–6 (T-coil setting).",
      },
      entranceNote: {
        fi: "Esteetön hissiyhteys kadulta aulaan ja permannolle; inva-WC lämpiössä.",
        sv: "Hiss från gatan till foajé och parkett; tillgänglig toalett i foajén.",
        en: "Step-free lift access from street level to foyer and stalls; accessible restroom in foyer.",
      },
    },
  },
  {
    slug: "svenska-scenen-abo",
    name: "Svenska Scenen i Åbo",
    city: "Turku",
    businessId: "0234567-2",
    paytrailMerchantId: "695876",
    cateringMerchantId: "695876",
    epassiSiteId: "svenska-scenen-abo",
    accentColor: "#1D4A5E",
    defaultLocale: "sv",
    address: "Auragatan 8, 20100 Åbo / Turku",
    descriptionI18n: {
      fi: "Kaksikielinen turkulainen kaupunginosa- ja musiikkiteatteri, jossa kaikki esitykset tekstitetään suomeksi ja ruotsiksi.",
      sv: "Tvåspråkig musik- och repertoarteater i Åbo där alla föreställningar textas på svenska och finska.",
      en: "Bilingual Turku chamber musical and repertory stage with Finnish and Swedish surtitles on every performance.",
    },
    accessibilityInfoJson: {
      wheelchairNote: {
        fi: "Pyörätuolipaikat parketin rivillä 8; maksuton saattajalippu varattavissa suoraan kartalta.",
        sv: "Rullstolsplatser på parkett rad 8; avgiftsfri ledsagarbiljett väljs direkt på kartan.",
        en: "Wheelchair spaces on stalls row 8 with complimentary companion seat selectable on the map.",
      },
      hearingLoopNote: {
        fi: "Induktiosilmukka riveillä 2–5 sekä tekstitysnäytöt näyttämön yläpuolella.",
        sv: "Hörselslinga på rad 2–5 samt textningsskärmar ovanför scenen.",
        en: "Hearing loop on rows 2–5 plus high-contrast surtitle displays above the stage.",
      },
      entranceNote: {
        fi: "Matala luiska pääsisäänkäynnin oikealla puolella.",
        sv: "Låg ramp till höger om huvudingången.",
        en: "Gentle ramp to the right of the main entrance.",
      },
    },
  },
  {
    slug: "tehtaan-nayttamo",
    name: "Tehtaan Näyttämö",
    city: "Tampere",
    businessId: "0345678-3",
    paytrailMerchantId: "695877",
    cateringMerchantId: "695877",
    epassiSiteId: "tehtaan-nayttamo-tre",
    accentColor: "#8C4A1C",
    defaultLocale: "fi",
    address: "Finlaysoninkuja 5, 33210 Tampere",
    descriptionI18n: {
      fi: "Tamperelainen nykytanssin ja kokeellisen teatterin studionäyttämö historiallisessa tehdassalissa.",
      sv: "Tammerforsstudion för nutida dans och experimentell teater i en historisk fabrikssal.",
      en: "Tampere studio stage dedicated to contemporary dance and experimental theatre in a historic textile mill.",
    },
    accessibilityInfoJson: {
      wheelchairNote: {
        fi: "Etupenkissä tilavat pyörätuolipaikat; numeroimattomissa esityksissä varataan erillinen esteetön paikka.",
        sv: "Rymliga rullstolsplatser på första raden; vid onumrerade föreställningar reserveras plats vid ankomst.",
        en: "Front-row wheelchair spaces; dedicated accessible seating reserved on general admission nights.",
      },
      hearingLoopNote: {
        fi: "Induktiosilmukka riveillä 1–4.",
        sv: "Hörselslinga på rad 1–4.",
        en: "Hearing loop covers rows 1–4.",
      },
      entranceNote: {
        fi: "Tavarahissi pyörätuolin käyttäjille henkilökunnan saattamana (ilmoita kassalla).",
        sv: "Tillgänglig hiss med personalens hjälp.",
        en: "Step-free lift access via courtyard entrance.",
      },
    },
  },
  {
    slug: "saimaan-rantateatteri",
    name: "Saimaan Rantateatteri",
    city: "Savonlinna",
    businessId: "0456789-4",
    paytrailMerchantId: "695878",
    cateringMerchantId: "695878",
    epassiSiteId: "saimaa-rantateatteri",
    accentColor: "#2D5A3E",
    defaultLocale: "fi",
    address: "Linnankatu 22, 57130 Savonlinna",
    descriptionI18n: {
      fi: "Katettu järvenrantanäyttämö Saimaan äärellä — kesäkomedioita, musiikkinäytelmiä ja ryhmäiltoja.",
      sv: "En täckt sjöscen vid Saimen — sommarkomedier, musikteater och gruppkvällar.",
      en: "Covered lakeside amphitheatre on Lake Saimaa known for ensemble comedies and lively summer evenings.",
    },
    accessibilityInfoJson: {
      wheelchairNote: {
        fi: "Esteetön pääsy katsomon eturiville suoraan rannan kulkureitiltä.",
        sv: "Stegfri tillgång till första raden direkt från strandpromenaden.",
        en: "Level step-free access directly to row 1 from the lakeside walkway.",
      },
      hearingLoopNote: {
        fi: "Induktiosilmukka riveillä 1–3.",
        sv: "Hörselslinga på rad 1–3.",
        en: "Induction loop covers rows 1–3.",
      },
      entranceNote: {
        fi: "Katsomo on kokonaan katettu; viltejä lainattavissa maksutta.",
        sv: "Läktaren är helt täckt; filtar lånas ut gratis.",
        en: "Fully covered amphitheatre; complimentary wool blankets available.",
      },
    },
  },
];

export const DEMO_PRODUCTIONS: Array<{
  theatreSlug: string;
  slug: string;
  titleI18n: LocalizedText;
  subtitleI18n: LocalizedText;
  synopsisI18n: LocalizedText;
  genre: string;
  durationMinutes: number;
  intermissionMinutes: number;
  ageRating: string;
  languages: string[];
  subtitleLanguages: string[];
  contentWarningsI18n: LocalizedText;
  creditsJson: Array<{ role: LocalizedText; name: string }>;
  posterThemeJson: PosterTheme;
  isFeatured: boolean;
  pricing: PerformancePricingTiers;
}> = [
  {
    theatreSlug: "kansallispaja",
    slug: "pohjan-tahti",
    titleI18n: {
      fi: "Pohjan tähti",
      sv: "Nordstjärnan",
      en: "The North Star",
    },
    subtitleI18n: {
      fi: "Mustan huumorin sävyttämä saaristodraama suvusta, joka unohti laskuveden",
      sv: "Ett skärgårdsdrama med svart humor om en släkt som glömde lågvattnet",
      en: "A darkly humorous archipelago family drama about an inheritance that refuses to stay buried",
    },
    synopsisI18n: {
      fi: "Kun entinen majakanvartija Aarne kutsuu kolme aikuista lastaan marraskuiseen ulkosaaristoon jakamaan kesähuvilan avaimet, nouseva myrsky katkaisee lauttayhteyden kahdeksi vuorokaudeksi. Keittiönpöydän ääressä vanhat velkakirjat, vaietut kirjeet ja yllättävä vieras pakottavat jokaisen paljastamaan todelliset aikomuksensa.",
      sv: "När den före detta fyrvaktaren Aarne samlar sina tre vuxna barn i ytterskärgården i november bryter en storm färjeförbindelsen i två dygn. Kring köksbordet tvingar gamla skuldebrev och en oväntad gäst fram sanningen.",
      en: "When former lighthouse keeper Aarne summons his three adult children to an outer archipelago island in November, an autumn gale cuts off the ferry for forty-eight hours—forcing decades of unspoken debts onto the kitchen table.",
    },
    genre: "drama",
    durationMinutes: 135,
    intermissionMinutes: 20,
    ageRating: "12+",
    languages: ["fi"],
    subtitleLanguages: ["sv", "en"],
    contentWarningsI18n: {
      fi: "Sisältää voimakasta kielenkäyttöä ja kuvauksia perheriidoista.",
      sv: "Innehåller starkt språk och skildring av familjekonflikter.",
      en: "Contains strong language and depictions of intense family conflict.",
    },
    creditsJson: [
      { role: { fi: "Ohjaus", sv: "Regi", en: "Direction" }, name: "Aino Korhonen" },
      { role: { fi: "Teksti", sv: "Text", en: "Playwright" }, name: "Mikko Väisänen" },
      { role: { fi: "Lavastus", sv: "Scenografi", en: "Scenography" }, name: "Saara Lindqvist" },
      { role: { fi: "Rooleissa", sv: "I rollerna", en: "Cast" }, name: "Eero Mäkelä, Linnea Holm, Olli Kumpulainen, Pinja Rantanen" },
    ],
    posterThemeJson: {
      bg: "#1B232B",
      fg: "#F4EFE6",
      accent: "#C87A55",
      motif: "archipelago",
      issueNo: "01 / 2027",
    },
    isFeatured: true,
    pricing: {
      tiers: { A: 3600, B: 2800, C: 2100 },
      concessions: {
        seniorDiscountPercent: 15,
        studentDiscountPercent: 35,
        childPriceCents: 1800,
        professionalDiscountPercent: 40,
      },
    },
  },
  {
    theatreSlug: "svenska-scenen-abo",
    slug: "vinterljus-talvivalo",
    titleI18n: {
      fi: "Vinterljus / Talvivalo",
      sv: "Vinterljus",
      en: "Winter Light",
    },
    subtitleI18n: {
      fi: "Kaksikielinen kamari-musikaali majakkasaaren viimeisestä talvesta",
      sv: "Tvåspråkig kammar­musikal om fyröns sista vinter",
      en: "An atmospheric bilingual chamber musical about two lighthouse keepers during the final winter before automation",
    },
    synopsisI18n: {
      fi: "Vuonna 1974 Utön edustalla kaksi eri sukupolvea edustavaa majakanvartijaa pitää tulta yllä viimeisen miehitetyn talven ajan. Sellon, harmonikan ja merituulen säestämä teos kulkee sujuvasti ruotsin ja suomen välillä.",
      sv: "År 1974 håller två fyrvaktare från olika generationer ljuset brinnande under den sista bemannade vintern. Ackompanjerat av cello och dragspel vävs svenska och finska samman.",
      en: "In 1974, two keepers from different generations tend the last staffed winter on a Baltic lighthouse island, weaving Swedish and Finnish lyrics over live cello and accordion.",
    },
    genre: "musical",
    durationMinutes: 150,
    intermissionMinutes: 20,
    ageRating: "10+",
    languages: ["sv", "fi"],
    subtitleLanguages: ["fi", "sv", "en"],
    contentWarningsI18n: {
      fi: "Hämärää näyttämövalaistusta ja äänitehosteita.",
      sv: "Svag scenbelysning och ljudeffekter.",
      en: "Low stage lighting and atmospheric sound effects.",
    },
    creditsJson: [
      { role: { fi: "Sävellys", sv: "Musik", en: "Music" }, name: "Henrik Bergström" },
      { role: { fi: "Ohjaus", sv: "Regi", en: "Direction" }, name: "Astrid Lindholm" },
      { role: { fi: "Kapellimestari", sv: "Kapellmästare", en: "Music Director" }, name: "Tuomas Heikkinen" },
    ],
    posterThemeJson: {
      bg: "#17323F",
      fg: "#F5F2EB",
      accent: "#D9A84E",
      motif: "lighthouse",
      issueNo: "02 / 2027",
    },
    isFeatured: false,
    pricing: {
      tiers: { A: 4200, B: 3400, C: 2500 },
      concessions: {
        seniorDiscountPercent: 15,
        studentDiscountPercent: 30,
        childPriceCents: 2000,
        professionalDiscountPercent: 35,
      },
    },
  },
  {
    theatreSlug: "tehtaan-nayttamo",
    slug: "sahkolinja",
    titleI18n: {
      fi: "Sähkölinja",
      sv: "Kraftledning",
      en: "High Tension",
    },
    subtitleI18n: {
      fi: "Kineettinen nykytanssiteos valosta, jännitteestä ja tehdashallin kaiuista",
      sv: "Ett kinetiskt nutida dansverk om ljus, spänning och fabrikshallens eko",
      en: "A kinetic non-verbal contemporary dance work tracing rhythm and resonance inside a former textile mill",
    },
    synopsisI18n: {
      fi: "Viisi tanssijaa ja livenä soitettu modulaarisyntetisaattori tutkivat ihmiskehon ja teollisen arkkitehtuurin välistä jännitettä. Sanaton teos sopii erinomaisesti myös ei-suomenkielisille katsojille.",
      sv: "Fem dansare och en live-spelad modulärsynt utforskar spänningen mellan kropp och industriarkitektur. Ett ordlöst verk tillgängligt oavsett språk.",
      en: "Five dancers and a live modular synthesizer map the pulse between human bodies and industrial ironwork. Fully non-verbal.",
    },
    genre: "dance",
    durationMinutes: 70,
    intermissionMinutes: 0,
    ageRating: "12+",
    languages: ["nonverbal"],
    subtitleLanguages: [],
    contentWarningsI18n: {
      fi: "Sisältää ajoittaista strobo-valoa ja voimakkaita bassotaajuuksia.",
      sv: "Innehåller stroboskopljus och starka basfrekvenser.",
      en: "Contains brief strobe lighting and deep sub-bass audio.",
    },
    creditsJson: [
      { role: { fi: "Koreografia", sv: "Koreografi", en: "Choreography" }, name: "Kerttu Virtanen" },
      { role: { fi: "Äänisuunnittelu", sv: "Ljuddesign", en: "Sound Design" }, name: "Joona Salonen" },
    ],
    posterThemeJson: {
      bg: "#261E19",
      fg: "#F6F1EA",
      accent: "#D96B27",
      motif: "wire",
      issueNo: "03 / 2027",
    },
    isFeatured: false,
    pricing: {
      tiers: { A: 2600, B: 2200, C: 1800 },
      concessions: {
        seniorDiscountPercent: 20,
        studentDiscountPercent: 40,
        childPriceCents: 1400,
        professionalDiscountPercent: 45,
      },
    },
  },
  {
    theatreSlug: "kansallispaja",
    slug: "kettujen-kuoro",
    titleI18n: {
      fi: "Kettujen kuoro",
      sv: "Rävarnas kör",
      en: "Choir of Foxes",
    },
    subtitleI18n: {
      fi: "Lämminhenkinen musiikkinäytelmä koko perheelle (4+)",
      sv: "En varm musikteaterföreställning för hela familjen (4+)",
      en: "A joyful acoustic musical fable for children aged 4+ and their grown-ups",
    },
    synopsisI18n: {
      fi: "Kaupungin laidalla sijaitseva vanha puisto herää eloon iltahämärässä, kun nuori kettu oppii kuuntelemaan tuulen ja kaupungin ääniä. Vaunuparkki lämpiössä.",
      sv: "En gammal park i utkanten av staden vaknar till liv i skymningen när en ung räv lär sig lyssna till vindens och stadens sång.",
      en: "At dusk on the edge of town, a curious young fox discovers an abandoned bandstand and assembles an unlikely woodland choir.",
    },
    genre: "children",
    durationMinutes: 55,
    intermissionMinutes: 0,
    ageRating: "4+",
    languages: ["fi"],
    subtitleLanguages: ["sv"],
    contentWarningsI18n: {
      fi: "Ei sisältövaroituksia; lempeä valaistus ja lapsiystävällinen äänitaso.",
      sv: "Inga innehållsvarningar; mjuk belysning och barnvänlig ljudnivå.",
      en: "Gentle lighting and child-friendly sound levels throughout.",
    },
    creditsJson: [
      { role: { fi: "Ohjaus", sv: "Regi", en: "Direction" }, name: "Venla Koskinen" },
      { role: { fi: "Musiikki", sv: "Musik", en: "Music" }, name: "Antti Lehtonen" },
    ],
    posterThemeJson: {
      bg: "#7D1D2B",
      fg: "#FAF6F0",
      accent: "#E3B261",
      motif: "foxes",
      issueNo: "04 / 2027",
    },
    isFeatured: false,
    pricing: {
      tiers: { A: 2000, B: 1700, C: 1400 },
      concessions: {
        seniorDiscountPercent: 20,
        studentDiscountPercent: 30,
        childPriceCents: 1400,
        professionalDiscountPercent: 30,
      },
    },
  },
  {
    theatreSlug: "tehtaan-nayttamo",
    slug: "kuun-pimea-puoli",
    titleI18n: {
      fi: "Kuun pimeä puoli",
      sv: "Månens mörka sida",
      en: "Far Side of the Moon",
    },
    subtitleI18n: {
      fi: "Intiimi myöhäisillan esitys yksinäisyydestä ja yövuoroista",
      sv: "En intim senkvällsföreställning om ensamhet och nattskift",
      en: "An intimate late-night experimental drama set inside a 24-hour radio dispatch room",
    },
    synopsisI18n: {
      fi: "Kaksi yövuorolaista käy läpi kadonneiden tavaroiden ja katkenneiden puheluiden arkistoa aamuneljään saakka. Tiivis kahden näyttelijän studioilta.",
      sv: "Två nattskiftarbetare går igenom ett arkiv av borttappade föremål och avbrutna samtal fram till klockan fyra på morgonen.",
      en: "Two night-shift dispatchers sort through an archive of lost objects and unfinished phone calls until dawn.",
    },
    genre: "experimental",
    durationMinutes: 100,
    intermissionMinutes: 0,
    ageRating: "15+",
    languages: ["fi", "en"],
    subtitleLanguages: ["en"],
    contentWarningsI18n: {
      fi: "Teatterisavua ja hiljaisia kohtauksia pimeässä.",
      sv: "Teaterrök och tysta scener i mörker.",
      en: "Theatrical haze and extended low-light scenes.",
    },
    creditsJson: [
      { role: { fi: "Ohjaus & teksti", sv: "Regi & text", en: "Written & Directed by" }, name: "Lumi Järvinen" },
    ],
    posterThemeJson: {
      bg: "#151412",
      fg: "#EFECE5",
      accent: "#9BA7B8",
      motif: "lunar",
      issueNo: "05 / 2027",
    },
    isFeatured: false,
    pricing: {
      tiers: { A: 2400, B: 2000, C: 1600 },
      concessions: {
        seniorDiscountPercent: 20,
        studentDiscountPercent: 40,
        childPriceCents: 1600,
        professionalDiscountPercent: 45,
      },
    },
  },
  {
    theatreSlug: "saimaan-rantateatteri",
    slug: "jarven-salaisuus",
    titleI18n: {
      fi: "Järven salaisuus",
      sv: "Sjöns hemlighet",
      en: "The Lake's Secret",
    },
    subtitleI18n: {
      fi: "Hyväntuulinen ensemblekomedia kadonneesta kesäjuhlien pokaalista",
      sv: "En varmhjärtad ensemblekomedi om en försvunnen sommarpokal",
      en: "A brisk lakeside ensemble comedy about a missing regatta trophy and a town council election",
    },
    synopsisI18n: {
      fi: "Kun pitäjän perinteinen soutukilpailun hopeapokaali katoaa juuri ennen satavuotisjuhlaa, rantakioskin pitäjä ja kunnanvaltuuston sihteeri joutuvat epätodennäköiseen yhteistyöhön.",
      sv: "När socknens traditionella roddpokal försvinner strax före hundraårsjubileet tvingas strandkioskens ägare och kommunsekreteraren samarbeta.",
      en: "When the parish regatta's century-old silver trophy vanishes hours before the summer festival, a kiosk owner and the town clerk form an unlikely alliance.",
    },
    genre: "comedy",
    durationMinutes: 120,
    intermissionMinutes: 20,
    ageRating: "7+",
    languages: ["fi"],
    subtitleLanguages: ["en"],
    contentWarningsI18n: {
      fi: "Soveltuu kaikenikäisille.",
      sv: "Lämplig för alla åldrar.",
      en: "Suitable for general audiences.",
    },
    creditsJson: [
      { role: { fi: "Ohjaus", sv: "Regi", en: "Direction" }, name: "Timo Turunen" },
      { role: { fi: "Dramaturgia", sv: "Dramaturgi", en: "Dramaturgy" }, name: "Maija-Liisa Hämäläinen" },
    ],
    posterThemeJson: {
      bg: "#1F3B2C",
      fg: "#F7F5F0",
      accent: "#D4A359",
      motif: "lake",
      issueNo: "06 / 2027",
    },
    isFeatured: false,
    pricing: {
      tiers: { A: 3000, B: 2500, C: 1900 },
      concessions: {
        seniorDiscountPercent: 15,
        studentDiscountPercent: 30,
        childPriceCents: 1500,
        professionalDiscountPercent: 35,
      },
    },
  },
];
