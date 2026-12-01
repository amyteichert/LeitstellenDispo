/**
 * Abzeichen: sichtbare Auszeichnungen neben dem Spielernamen (Profil, Bestenliste, Team).
 * Anders als Erfolge (Laufbahn, nur für einen selbst) sehen andere Spieler sie. Deshalb hängen sie nur an Werten,
 * die auch der Server kennt (Konto-Alter und die Bestenlisten-Kurzfassung), und sie gehen nie wieder verloren:
 * Einsätze und perfekte Einsätze zählen nur hoch.
 */
import { ALPHA_ENDE, istGruendungsSpieler, type Konto } from './konten.js';
import type { BestenlisteWerte } from './bestenliste.js';

/**
 * Ende der Beta (ISO-Zeitpunkt). Wer sich in der Beta registriert (nach `ALPHA_ENDE`), bekommt das Beta-Abzeichen.
 * `null`: Beta läuft noch.
 */
export const BETA_ENDE: string | null = null;

/** Werte, an denen die Abzeichen hängen (Teil der Bestenlisten-Kurzfassung) */
export type AbzeichenWerte = Pick<BestenlisteWerte, 'einsaetze' | 'perfekt'>;

export interface Abzeichen {
  id: string;
  symbol: string;
  titel: string;
  /** Wofür es das Abzeichen gibt */
  text: string;
  /**
   * Gruppe: Von einer Gruppe wird neben dem Namen nur das höchste erreichte Abzeichen gezeigt
   * (Bronze wird durch Silber ersetzt). Reihenfolge in `ABZEICHEN` = aufsteigend.
   */
  gruppe: string;
  /** `null`: hängt nicht an Spielwerten (z. B. Registrierungszeit) */
  erreicht: (konto: Pick<Konto, 'erstellt'>, werte: AbzeichenWerte | null) => boolean;
  /** Nur in einem festen Zeitraum zu bekommen (Registrierung in Alpha/Beta) – taucht nicht unter „noch zu holen“ auf */
  zeitlich?: boolean;
}

const istBetaSpieler = (konto: Pick<Konto, 'erstellt'>): boolean => {
  if (!ALPHA_ENDE || istGruendungsSpieler(konto)) return false;
  return BETA_ENDE === null || Date.parse(konto.erstellt) < Date.parse(BETA_ENDE);
};

const abWerten = (feld: keyof AbzeichenWerte, mindestens: number) =>
  (_konto: Pick<Konto, 'erstellt'>, werte: AbzeichenWerte | null) => (werte?.[feld] ?? 0) >= mindestens;

export const ABZEICHEN: Abzeichen[] = [
  {
    id: 'gruender', symbol: '🎖️', titel: 'Gründungs-Spieler', text: 'Schon in der Alpha dabei.',
    gruppe: 'gruender', zeitlich: true, erreicht: (konto) => istGruendungsSpieler(konto),
  },
  {
    id: 'beta', symbol: '🧪', titel: 'Beta-Spieler', text: 'In der Beta eingestiegen.',
    gruppe: 'beta', zeitlich: true, erreicht: (konto) => istBetaSpieler(konto),
  },
  { id: 'einsatz-bronze', symbol: '🥉', titel: 'Einsatz-Abzeichen Bronze', text: '250 Einsätze abgeschlossen.', gruppe: 'einsatz', erreicht: abWerten('einsaetze', 250) },
  { id: 'einsatz-silber', symbol: '🥈', titel: 'Einsatz-Abzeichen Silber', text: '1.000 Einsätze abgeschlossen.', gruppe: 'einsatz', erreicht: abWerten('einsaetze', 1000) },
  { id: 'einsatz-gold', symbol: '🥇', titel: 'Einsatz-Abzeichen Gold', text: '5.000 Einsätze abgeschlossen.', gruppe: 'einsatz', erreicht: abWerten('einsaetze', 5000) },
  { id: 'praezision', symbol: '🎯', titel: 'Präzisions-Abzeichen', text: '100 Einsätze mit voller Punktzahl.', gruppe: 'praezision', erreicht: abWerten('perfekt', 100) },
  { id: 'praezision-meister', symbol: '💎', titel: 'Meister der Präzision', text: '1.000 Einsätze mit voller Punktzahl.', gruppe: 'praezision', erreicht: abWerten('perfekt', 1000) },
];

/** Alle erreichten Abzeichen. Ohne `werte` (z. B. Team-Liste) nur die, die nicht an Spielwerten hängen. */
export const getErreichteAbzeichen = (konto: Pick<Konto, 'erstellt'>, werte: AbzeichenWerte | null = null): Abzeichen[] =>
  ABZEICHEN.filter((abzeichen) => abzeichen.erreicht(konto, werte));

/** Für die Anzeige neben dem Namen: je Gruppe nur das höchste erreichte Abzeichen */
export function getSichtbareAbzeichen(konto: Pick<Konto, 'erstellt'>, werte: AbzeichenWerte | null = null): Abzeichen[] {
  const hoechstes = new Map<string, Abzeichen>();
  for (const abzeichen of getErreichteAbzeichen(konto, werte)) hoechstes.set(abzeichen.gruppe, abzeichen);
  return [...hoechstes.values()];
}

/** Abzeichen, die man noch holen kann (für das eigene Profil) – zeitliche, die vorbei sind, fallen weg */
export const getOffeneAbzeichen = (konto: Pick<Konto, 'erstellt'>, werte: AbzeichenWerte): Abzeichen[] =>
  ABZEICHEN.filter((abzeichen) => !abzeichen.zeitlich && !abzeichen.erreicht(konto, werte));
