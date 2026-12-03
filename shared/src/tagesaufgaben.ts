/**
 * Tagesaufgaben: Jeden Tag (deutsche Zeit, Wechsel um Mitternacht) drei Ziele mit Belohnung in Geld und EP.
 * Wer alle drei schafft, bekommt zusätzlich den Tagesbonus.
 *
 * - Die Auswahl hängt nur vom Tag, vom Rang und von den eigenen Wachenarten ab – Spieler mit gleichem Rang
 *   bekommen also dieselben Aufgaben (gut zum Austauschen im Discord).
 * - Gezählt werden nur Einsätze, die nach dem Erstellen der Aufgaben abgeschlossen werden.
 * - Die Belohnung wird wie eine Einsatz-Einnahme gebucht („Tagesaufgabe – …“). Die Beträge sind bewusst klein im
 *   Vergleich zu den Einsatz-Einnahmen, die Plausibilitätsprüfung des Servers greift daher wie bei allen Einnahmen.
 */
import type { EinsatzOrganisation, WachenArt } from './typen.js';
import type { FahrzeugBedarf } from './fahrzeuge.js';
import type { Saison } from './saison.js';
import { istSaison } from './saison.js';
import { deutscherTag } from './schichtzulage.js';

export type AufgabenArt =
  | 'einsaetze'
  | 'verdienen'
  | 'perfekt'
  | 'rettungsdienst'
  | 'feuerwehr'
  | 'brand'
  | 'technische-hilfe'
  | 'notarzt'
  | 'polizei'
  | 'winter';

export interface TagesAufgabe {
  art: AufgabenArt;
  titel: string;
  ziel: number;
  fortschritt: number;
  belohnung: number;
  xp: number;
  erledigt: boolean;
}

export interface TagesaufgabenStand {
  /** Kalendertag 'JJJJ-MM-TT' (deutsche Zeit) */
  tag: string;
  aufgaben: TagesAufgabe[];
  /** Tagesbonus für alle drei Aufgaben schon vergeben? */
  bonusErhalten: boolean;
}

/** Was in eine Aufgabe einfließt – aus einem abgeschlossenen Einsatz */
export interface AufgabenEinsatz {
  organization: EinsatzOrganisation;
  stichwort: string;
  reward: number;
  requiredVehicles: Pick<FahrzeugBedarf, 'category'>[];
  bewertung?: { punkte: number; bonus: number };
  /** Saison der Einsatzvorlage (Wintereinsätze) */
  saison?: Saison;
}

export interface AufgabenKontext {
  /** Rangstufe 1–7 */
  rangStufe: number;
  wachenArten: WachenArt[];
}

export const TAGESAUFGABEN = {
  anzahl: 3,
  /** Geld je Aufgabe nach Rangstufe (1–7) */
  belohnung: [1_500, 2_500, 4_000, 6_000, 8_000, 10_000, 12_000],
  /** EP je Aufgabe nach Rangstufe */
  xp: [30, 50, 80, 110, 150, 200, 250],
  /** Tagesbonus = so viele Aufgaben-Belohnungen */
  bonusFaktor: 2,
} as const;

interface AufgabenVorlage {
  art: AufgabenArt;
  /** Ziel bei Rangstufe 1–7 */
  ziele: readonly number[];
  titel: (ziel: number) => string;
  /** Schwierigkeit: Belohnung × Faktor */
  faktor: number;
  passt: (kontext: AufgabenKontext, jetzt: number) => boolean;
  zaehlt: (einsatz: AufgabenEinsatz) => number;
}

const hat = (art: WachenArt) => (kontext: AufgabenKontext) => kontext.wachenArten.includes(art);
const einsatzVerdienst = (einsatz: AufgabenEinsatz) => einsatz.reward + (einsatz.bewertung?.bonus ?? 0);
const geld = (betrag: number) => `${betrag.toLocaleString('de-DE')} €`;

const VORLAGEN: AufgabenVorlage[] = [
  {
    art: 'einsaetze',
    ziele: [5, 8, 12, 16, 22, 30, 40],
    titel: (n) => `Schließe ${n} Einsätze ab`,
    faktor: 1,
    passt: () => true,
    zaehlt: () => 1,
  },
  {
    art: 'verdienen',
    ziele: [2_000, 4_000, 8_000, 14_000, 22_000, 32_000, 45_000],
    titel: (n) => `Verdiene ${geld(n)} mit Einsätzen`,
    faktor: 1,
    passt: () => true,
    zaehlt: einsatzVerdienst,
  },
  {
    art: 'perfekt',
    ziele: [2, 3, 5, 7, 9, 12, 15],
    titel: (n) => `Schließe ${n} Einsätze mit voller Punktzahl ab`,
    faktor: 1.3,
    passt: () => true,
    zaehlt: (e) => ((e.bewertung?.punkte ?? 0) >= 100 ? 1 : 0),
  },
  {
    art: 'rettungsdienst',
    ziele: [4, 6, 8, 10, 14, 18, 24],
    titel: (n) => `Schließe ${n} Rettungsdienst-Einsätze ab`,
    faktor: 1,
    passt: hat('Rettungswache'),
    zaehlt: (e) => (e.organization === 'Rettungsdienst' ? 1 : 0),
  },
  {
    art: 'feuerwehr',
    ziele: [3, 5, 7, 9, 12, 16, 20],
    titel: (n) => `Schließe ${n} Feuerwehr-Einsätze ab`,
    faktor: 1.1,
    passt: hat('Feuerwache'),
    zaehlt: (e) => (e.organization === 'Feuerwehr' ? 1 : 0),
  },
  {
    art: 'brand',
    ziele: [2, 3, 4, 6, 8, 10, 14],
    titel: (n) => `Lösche ${n} Brände`,
    faktor: 1.2,
    passt: hat('Feuerwache'),
    zaehlt: (e) => (e.stichwort.startsWith('B ') ? 1 : 0),
  },
  {
    art: 'technische-hilfe',
    ziele: [2, 2, 3, 4, 5, 7, 9],
    titel: (n) => `Arbeite ${n} Einsätze der Technischen Hilfe (TH) ab`,
    faktor: 1.2,
    passt: hat('Feuerwache'),
    zaehlt: (e) => (e.stichwort.startsWith('TH') ? 1 : 0),
  },
  {
    art: 'notarzt',
    ziele: [1, 2, 3, 4, 6, 8, 10],
    titel: (n) => `Schließe ${n} Einsätze mit Notarzt (NEF) ab`,
    faktor: 1.2,
    // Das NEF gibt es ab Rang 2
    passt: (kontext) => kontext.rangStufe >= 2 && hat('Rettungswache')(kontext),
    zaehlt: (e) => (e.requiredVehicles.some((b) => b.category === 'NEF') ? 1 : 0),
  },
  {
    art: 'polizei',
    ziele: [3, 5, 7, 9, 12, 16, 20],
    titel: (n) => `Schließe ${n} Polizeieinsätze ab`,
    faktor: 1,
    passt: hat('Polizeiwache'),
    zaehlt: (e) => (e.organization === 'Polizei' ? 1 : 0),
  },
  {
    art: 'winter',
    ziele: [1, 2, 2, 3, 4, 5, 6],
    titel: (n) => `Arbeite ${n} Wintereinsätze ab (Glätte, Schnee, Kälte …)`,
    faktor: 1.3,
    passt: (_kontext, jetzt) => istSaison('winter', jetzt),
    zaehlt: (e) => (e.saison ? 1 : 0),
  },
];

/** Einfacher, reproduzierbarer Zufall aus einem Text (gleicher Tag = gleiche Aufgaben) */
function zufallAus(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const stufeIndex = (rangStufe: number) => Math.min(Math.max(Math.round(rangStufe), 1), 7) - 1;

/** Belohnung (Geld und EP) einer Aufgabe – auf 100 € gerundet */
const belohnungFuer = (vorlage: AufgabenVorlage, rangStufe: number) => ({
  belohnung: Math.round((TAGESAUFGABEN.belohnung[stufeIndex(rangStufe)] * vorlage.faktor) / 100) * 100,
  xp: Math.round(TAGESAUFGABEN.xp[stufeIndex(rangStufe)] * vorlage.faktor),
});

export const getTagesbonus = (rangStufe: number) => ({
  belohnung: TAGESAUFGABEN.belohnung[stufeIndex(rangStufe)] * TAGESAUFGABEN.bonusFaktor,
  xp: TAGESAUFGABEN.xp[stufeIndex(rangStufe)] * TAGESAUFGABEN.bonusFaktor,
});

/**
 * Drei Aufgaben für den Tag: die erste ist immer eine einfache (Einsätze oder Verdienst),
 * die anderen beiden passen zu den eigenen Wachen und sind verschieden.
 */
export function erstelleTagesaufgaben(jetzt: number, kontext: AufgabenKontext): TagesaufgabenStand {
  const tag = deutscherTag(jetzt);
  const zufall = zufallAus(`${tag}|${stufeIndex(kontext.rangStufe)}|${[...kontext.wachenArten].sort().join(',')}`);
  const moeglich = VORLAGEN.filter((vorlage) => vorlage.passt(kontext, jetzt));
  const einfach = moeglich.filter((v) => v.art === 'einsaetze' || v.art === 'verdienen');
  const erste = einfach[Math.floor(zufall() * einfach.length)];
  const rest = moeglich.filter((v) => v !== erste);
  const gewaehlt = [erste];
  while (gewaehlt.length < TAGESAUFGABEN.anzahl && rest.length > 0) {
    gewaehlt.push(rest.splice(Math.floor(zufall() * rest.length), 1)[0]);
  }
  return {
    tag,
    bonusErhalten: false,
    aufgaben: gewaehlt.map((vorlage) => {
      const ziel = vorlage.ziele[stufeIndex(kontext.rangStufe)];
      return { art: vorlage.art, titel: vorlage.titel(ziel), ziel, fortschritt: 0, erledigt: false, ...belohnungFuer(vorlage, kontext.rangStufe) };
    }),
  };
}

/** Neuer Tag (oder noch keine Aufgaben)? Dann neue Aufgaben, sonst bleibt alles, wie es ist. */
export function aktuelleTagesaufgaben(
  stand: TagesaufgabenStand | undefined,
  jetzt: number,
  kontext: AufgabenKontext,
): TagesaufgabenStand {
  return stand && stand.tag === deutscherTag(jetzt) ? stand : erstelleTagesaufgaben(jetzt, kontext);
}

export interface AufgabenFortschritt {
  stand: TagesaufgabenStand;
  /** Aufgaben, die durch diese Einsätze gerade erledigt wurden */
  neuErledigt: TagesAufgabe[];
  /** Tagesbonus gerade erreicht (Betrag und EP), sonst null */
  bonus: { belohnung: number; xp: number } | null;
}

/** Zählt abgeschlossene Einsätze auf die Tagesaufgaben an. Erledigte Aufgaben zählen nicht weiter. */
export function zaehleTagesaufgaben(
  stand: TagesaufgabenStand,
  einsaetze: AufgabenEinsatz[],
  rangStufe: number,
): AufgabenFortschritt {
  if (einsaetze.length === 0) return { stand, neuErledigt: [], bonus: null };
  const neuErledigt: TagesAufgabe[] = [];
  const aufgaben = stand.aufgaben.map((aufgabe) => {
    if (aufgabe.erledigt) return aufgabe;
    const vorlage = VORLAGEN.find((v) => v.art === aufgabe.art);
    if (!vorlage) return aufgabe;
    const zuwachs = einsaetze.reduce((summe, einsatz) => summe + vorlage.zaehlt(einsatz), 0);
    if (zuwachs === 0) return aufgabe;
    const fortschritt = Math.min(aufgabe.ziel, aufgabe.fortschritt + zuwachs);
    const erledigt = fortschritt >= aufgabe.ziel;
    const neu = { ...aufgabe, fortschritt, erledigt };
    if (erledigt) neuErledigt.push(neu);
    return neu;
  });
  if (neuErledigt.length === 0 && aufgaben.every((a, i) => a === stand.aufgaben[i])) return { stand, neuErledigt, bonus: null };
  const alleErledigt = aufgaben.every((aufgabe) => aufgabe.erledigt);
  const bonus = alleErledigt && !stand.bonusErhalten ? getTagesbonus(rangStufe) : null;
  return { stand: { ...stand, aufgaben, bonusErhalten: stand.bonusErhalten || bonus !== null }, neuErledigt, bonus };
}

export const TAGESAUFGABE_LABEL = 'Tagesaufgabe';
export const TAGESBONUS_LABEL = 'Tagesbonus – alle Tagesaufgaben erledigt';

const AUFGABEN_ARTEN = new Set<string>(VORLAGEN.map((v) => v.art));

/** Beschädigte oder manipulierte Tagesaufgaben verwerfen (Prüfung an der Lade-/Speichergrenze) */
export function istGueltigerTagesaufgabenStand(stand: unknown): stand is TagesaufgabenStand {
  if (!stand || typeof stand !== 'object') return false;
  const s = stand as TagesaufgabenStand;
  const bekannteBelohnung = Math.max(...TAGESAUFGABEN.belohnung) * 2;
  return typeof s.tag === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.tag)
    && typeof s.bonusErhalten === 'boolean'
    && Array.isArray(s.aufgaben) && s.aufgaben.length <= TAGESAUFGABEN.anzahl
    && s.aufgaben.every((a) => a && typeof a === 'object'
      && AUFGABEN_ARTEN.has(a.art) && typeof a.titel === 'string'
      && [a.ziel, a.fortschritt, a.belohnung, a.xp].every((wert) => Number.isFinite(wert) && wert >= 0)
      && a.belohnung <= bekannteBelohnung && a.xp <= 1_000
      && typeof a.erledigt === 'boolean');
}
