import { describe, expect, it } from 'vitest';
import {
  aktuelleTagesaufgaben,
  erstelleTagesaufgaben,
  getTagesbonus,
  istGueltigerTagesaufgabenStand,
  TAGESAUFGABEN,
  zaehleTagesaufgaben,
  type AufgabenEinsatz,
  type TagesaufgabenStand,
} from './tagesaufgaben.js';
import { migriereSpielstand, createNeuesSpiel } from './spielstand.js';

const TAG = Date.UTC(2026, 11, 3, 11); // 3.12.2026, 12 Uhr deutscher Zeit
const SOMMER = Date.UTC(2026, 6, 3, 10);
const nurRd = { rangStufe: 1, wachenArten: ['Rettungswache' as const] };
const beide = { rangStufe: 4, wachenArten: ['Rettungswache' as const, 'Feuerwache' as const] };

const rdEinsatz = (teil: Partial<AufgabenEinsatz> = {}): AufgabenEinsatz => ({
  organization: 'Rettungsdienst', stichwort: 'RD 1', reward: 300, requiredVehicles: [{ category: 'RTW' }],
  bewertung: { punkte: 100, bonus: 50 }, ...teil,
});
const brand: AufgabenEinsatz = { organization: 'Feuerwehr', stichwort: 'B 1', reward: 400, requiredVehicles: [{ category: 'Löschfahrzeug' }] };

describe('Tagesaufgaben – Auswahl', () => {
  it('drei verschiedene Aufgaben, die erste ist immer einfach', () => {
    for (let tag = 0; tag < 60; tag++) {
      const stand = erstelleTagesaufgaben(TAG + tag * 86_400_000, beide);
      expect(stand.aufgaben).toHaveLength(TAGESAUFGABEN.anzahl);
      expect(new Set(stand.aufgaben.map((a) => a.art)).size).toBe(3);
      expect(['einsaetze', 'verdienen']).toContain(stand.aufgaben[0].art);
      expect(stand.aufgaben.every((a) => a.fortschritt === 0 && !a.erledigt && a.ziel > 0 && a.belohnung > 0)).toBe(true);
    }
  });

  it('gleicher Tag und Rang = gleiche Aufgaben, an einem anderen Tag meistens andere', () => {
    expect(erstelleTagesaufgaben(TAG, beide)).toEqual(erstelleTagesaufgaben(TAG + 3_600_000, beide));
    const verschieden = Array.from({ length: 10 }, (_, i) => erstelleTagesaufgaben(TAG + (i + 1) * 86_400_000, beide))
      .filter((stand) => JSON.stringify(stand.aufgaben) !== JSON.stringify(erstelleTagesaufgaben(TAG, beide).aufgaben));
    expect(verschieden.length).toBeGreaterThan(5);
  });

  it('nur Aufgaben, die zu den eigenen Wachen passen (keine Brände ohne Feuerwache, kein NEF auf Rang 1)', () => {
    for (let tag = 0; tag < 60; tag++) {
      const arten = erstelleTagesaufgaben(TAG + tag * 86_400_000, nurRd).aufgaben.map((a) => a.art);
      expect(arten).not.toContain('brand');
      expect(arten).not.toContain('feuerwehr');
      expect(arten).not.toContain('technische-hilfe');
      expect(arten).not.toContain('notarzt');
    }
  });

  it('Wintereinsätze als Aufgabe nur im Winter', () => {
    const arten = (start: number) => Array.from({ length: 60 }, (_, i) => erstelleTagesaufgaben(start + i * 86_400_000, beide))
      .flatMap((stand) => stand.aufgaben.map((a) => a.art));
    expect(arten(SOMMER)).not.toContain('winter');
    expect(arten(Date.UTC(2027, 0, 1, 11))).toContain('winter');
  });

  it('höherer Rang: größere Ziele und mehr Belohnung', () => {
    const klein = erstelleTagesaufgaben(TAG, { ...beide, rangStufe: 1 }).aufgaben[0];
    const gross = erstelleTagesaufgaben(TAG, { ...beide, rangStufe: 7 }).aufgaben[0];
    if (klein.art === gross.art) expect(gross.ziel).toBeGreaterThan(klein.ziel);
    expect(getTagesbonus(7).belohnung).toBeGreaterThan(getTagesbonus(1).belohnung);
  });

  it('neue Aufgaben erst am nächsten Tag (Mitternacht deutscher Zeit)', () => {
    const heute = erstelleTagesaufgaben(TAG, beide);
    expect(aktuelleTagesaufgaben(heute, TAG + 3_600_000, beide)).toBe(heute);
    // 3.12. 23:30 UTC = 4.12. 00:30 deutscher Zeit
    expect(aktuelleTagesaufgaben(heute, Date.UTC(2026, 11, 3, 23, 30), beide).tag).toBe('2026-12-04');
    expect(aktuelleTagesaufgaben(undefined, TAG, beide).tag).toBe('2026-12-03');
  });
});

describe('Tagesaufgaben – Fortschritt', () => {
  const stand: TagesaufgabenStand = {
    tag: '2026-12-03',
    bonusErhalten: false,
    aufgaben: [
      { art: 'einsaetze', titel: 'Schließe 3 Einsätze ab', ziel: 3, fortschritt: 0, belohnung: 1500, xp: 30, erledigt: false },
      { art: 'brand', titel: 'Lösche 1 Brand', ziel: 1, fortschritt: 0, belohnung: 1800, xp: 36, erledigt: false },
      { art: 'verdienen', titel: 'Verdiene 1.000 €', ziel: 1000, fortschritt: 0, belohnung: 1500, xp: 30, erledigt: false },
    ],
  };

  it('zählt passende Einsätze und meldet erledigte Aufgaben genau einmal', () => {
    const eins = zaehleTagesaufgaben(stand, [rdEinsatz(), brand], 1);
    expect(eins.stand.aufgaben.map((a) => a.fortschritt)).toEqual([2, 1, 750]);
    expect(eins.neuErledigt.map((a) => a.art)).toEqual(['brand']);
    expect(eins.bonus).toBeNull();

    const zwei = zaehleTagesaufgaben(eins.stand, [rdEinsatz(), brand], 1);
    // Fortschritt bleibt beim Ziel stehen, Brand zählt nicht noch einmal
    expect(zwei.stand.aufgaben.map((a) => a.fortschritt)).toEqual([3, 1, 1000]);
    expect(zwei.neuErledigt.map((a) => a.art)).toEqual(['einsaetze', 'verdienen']);
    expect(zwei.bonus).toEqual(getTagesbonus(1));
    expect(zwei.stand.bonusErhalten).toBe(true);

    // Danach passiert nichts mehr – auch kein zweiter Bonus
    const drei = zaehleTagesaufgaben(zwei.stand, [rdEinsatz()], 1);
    expect(drei.stand).toBe(zwei.stand);
    expect(drei.bonus).toBeNull();
  });

  it('ohne passende Einsätze bleibt der Stand unverändert', () => {
    const nurBrandUndPerfekt: TagesaufgabenStand = { ...stand, aufgaben: [stand.aufgaben[1]] };
    expect(zaehleTagesaufgaben(nurBrandUndPerfekt, [rdEinsatz()], 1).stand).toBe(nurBrandUndPerfekt);
    expect(zaehleTagesaufgaben(stand, [], 1).stand).toBe(stand);
  });
});

describe('Tagesaufgaben – Spielstand', () => {
  it('gültige Aufgaben bleiben erhalten, kaputte oder überhöhte werden verworfen', () => {
    const gueltig = erstelleTagesaufgaben(TAG, beide);
    expect(istGueltigerTagesaufgabenStand(gueltig)).toBe(true);
    expect(istGueltigerTagesaufgabenStand({ ...gueltig, tag: 'gestern' })).toBe(false);
    expect(istGueltigerTagesaufgabenStand({ ...gueltig, aufgaben: [{ ...gueltig.aufgaben[0], belohnung: 10_000_000 }] })).toBe(false);
    expect(istGueltigerTagesaufgabenStand({ ...gueltig, aufgaben: [{ ...gueltig.aufgaben[0], art: 'geld-drucken' }] })).toBe(false);

    const spiel = createNeuesSpiel();
    expect(migriereSpielstand({ ...spiel, tagesaufgaben: gueltig })?.tagesaufgaben).toEqual(gueltig);
    expect(migriereSpielstand({ ...spiel, tagesaufgaben: { kaputt: true } })?.tagesaufgaben).toBeUndefined();
  });
});
