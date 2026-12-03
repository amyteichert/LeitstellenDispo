/**
 * Jahreszeiten: Manche Einsätze gibt es nur zu bestimmten Zeiten im Jahr (Eis, Schnee, Weihnachtsbaum, Silvester).
 * Es zählt das echte Datum in Deutschland – das Spiel läuft in Echtzeit.
 */

export type Saison = 'winter' | 'advent' | 'silvester';

export const SAISON_LABELS: Record<Saison, string> = {
  winter: 'Winter',
  advent: 'Advent & Weihnachten',
  silvester: 'Silvester',
};

/** Monat (1–12), Tag (1–31) und Stunde (0–23) in Deutschland – unabhängig von der Zeitzone des Geräts */
export function deutschesDatum(jetzt: number): { monat: number; tag: number; stunde: number } {
  const teile = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date(jetzt));
  const wert = (typ: string, standard: number) => Number(teile.find((t) => t.type === typ)?.value ?? standard);
  return { monat: wert('month', 1), tag: wert('day', 1), stunde: wert('hour', 12) % 24 };
}

/**
 * Ist gerade Saison?
 * - Winter: November bis März
 * - Advent: 1. Dezember bis 6. Januar
 * - Silvester: 31. Dezember ab 18 Uhr bis 1. Januar 6 Uhr
 */
export function istSaison(saison: Saison, jetzt: number): boolean {
  const { monat, tag, stunde } = deutschesDatum(jetzt);
  switch (saison) {
    case 'winter':
      return monat >= 11 || monat <= 3;
    case 'advent':
      return monat === 12 || (monat === 1 && tag <= 6);
    case 'silvester':
      return (monat === 12 && tag === 31 && stunde >= 18) || (monat === 1 && tag === 1 && stunde < 6);
  }
}

/** Alle Saisons, die gerade laufen (z. B. für Hinweise im Wetter-Fenster) */
export const aktuelleSaisons = (jetzt: number): Saison[] =>
  (Object.keys(SAISON_LABELS) as Saison[]).filter((saison) => istSaison(saison, jetzt));

/** Vorlagen ohne Saison gibt es immer, alle anderen nur in ihrer Saison */
export const istVorlageInSaison = (vorlage: { saison?: Saison }, jetzt: number) =>
  !vorlage.saison || istSaison(vorlage.saison, jetzt);

/**
 * Wie viel häufiger Saison-Einsätze in ihrer Saison kommen. Im Hochwinter (Dez–Feb) sind Wintereinsätze
 * besonders häufig, in den Übergangsmonaten (Nov, März) etwas seltener. Silvester ist die Nacht des Jahres.
 */
export function saisonGewicht(vorlage: { saison?: Saison }, monat: number | undefined): number {
  if (!vorlage.saison || monat === undefined) return 1;
  if (vorlage.saison === 'winter') return monat === 11 || monat === 3 ? 1 : 1.8;
  if (vorlage.saison === 'silvester') return 6;
  return 2;
}
