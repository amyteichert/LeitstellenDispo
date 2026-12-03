import { describe, expect, it } from 'vitest';
import { aktuelleSaisons, deutschesDatum, istSaison, istVorlageInSaison, saisonGewicht } from './saison.js';
import { vorlagenGewicht, waehleGewichtet, type AufkommenKontext } from './aufkommen.js';
import { ALLE_EINSATZ_VORLAGEN, findeEinsatzVorlage } from './einsatzVorlagen.js';
import { getAvailableIncidentTemplates } from './einsatzErzeugung.js';
import { fahrzeug } from './testHilfen.js';

// 12:00 Uhr deutscher Zeit (Winterzeit = UTC+1, Sommerzeit = UTC+2)
const WINTER = Date.UTC(2026, 0, 15, 11);
const SOMMER = Date.UTC(2026, 6, 15, 10);
const ADVENT = Date.UTC(2026, 11, 10, 11);
const SILVESTER_NACHT = Date.UTC(2026, 11, 31, 22, 30); // 23:30 Uhr
const SILVESTER_MITTAG = Date.UTC(2026, 11, 31, 11);

const kontext = (teil: Partial<AufkommenKontext> = {}): AufkommenKontext => ({ stunde: 12, wochentag: 3, wachen: 1, wetter: 'klar', ...teil });

describe('Jahreszeiten', () => {
  it('nutzt das deutsche Datum – auch kurz nach Mitternacht an Neujahr', () => {
    // 31.12. 23:30 UTC = 1.1. 00:30 deutscher Zeit
    expect(deutschesDatum(Date.UTC(2026, 11, 31, 23, 30))).toEqual({ monat: 1, tag: 1, stunde: 0 });
  });

  it('Winter von November bis März, Advent bis Heilige Drei Könige, Silvester nur in der Nacht', () => {
    expect(istSaison('winter', WINTER)).toBe(true);
    expect(istSaison('winter', Date.UTC(2026, 10, 2, 11))).toBe(true);
    expect(istSaison('winter', Date.UTC(2026, 3, 2, 10))).toBe(false);
    expect(istSaison('winter', SOMMER)).toBe(false);
    expect(istSaison('advent', ADVENT)).toBe(true);
    expect(istSaison('advent', Date.UTC(2027, 0, 6, 11))).toBe(true);
    expect(istSaison('advent', Date.UTC(2027, 0, 7, 11))).toBe(false);
    expect(istSaison('silvester', SILVESTER_NACHT)).toBe(true);
    expect(istSaison('silvester', SILVESTER_MITTAG)).toBe(false);
    expect(istSaison('silvester', Date.UTC(2027, 0, 1, 3))).toBe(true); // 4 Uhr an Neujahr
    expect(aktuelleSaisons(SILVESTER_NACHT)).toEqual(['winter', 'advent', 'silvester']);
    expect(aktuelleSaisons(SOMMER)).toEqual([]);
  });

  it('Vorlagen ohne Saison gibt es immer', () => {
    expect(istVorlageInSaison({}, SOMMER)).toBe(true);
    expect(istVorlageInSaison({ saison: 'winter' }, SOMMER)).toBe(false);
    expect(istVorlageInSaison({ saison: 'winter' }, WINTER)).toBe(true);
  });

  it('im Hochwinter sind Wintereinsätze häufiger als im November', () => {
    expect(saisonGewicht({}, 1)).toBe(1);
    expect(saisonGewicht({ saison: 'winter' }, 1)).toBeGreaterThan(saisonGewicht({ saison: 'winter' }, 11));
    expect(saisonGewicht({ saison: 'winter' }, undefined)).toBe(1);
  });
});

describe('Wintereinsätze', () => {
  const rtwUndLf = [fahrzeug('rtw', 'RTW'), fahrzeug('nef', 'NEF')];

  it('es gibt deutlich mehr Einsatzarten und viele davon für den Winter', () => {
    expect(ALLE_EINSATZ_VORLAGEN.length).toBeGreaterThanOrEqual(90);
    expect(ALLE_EINSATZ_VORLAGEN.filter((v) => v.saison).length).toBeGreaterThanOrEqual(15);
  });

  it('Glätte- und Silvestereinsätze entstehen nur in ihrer Saison', () => {
    const ids = (jetzt: number) => getAvailableIncidentTemplates('Rettungswache', rtwUndLf, [], jetzt).map((v) => v.id);
    expect(ids(WINTER)).toContain('glaette-sturz');
    expect(ids(WINTER)).toContain('rodelunfall');
    expect(ids(SOMMER)).not.toContain('glaette-sturz');
    expect(ids(SOMMER)).not.toContain('rodelunfall');
    expect(ids(SOMMER)).toContain('kreislaufprobleme');
    expect(ids(SILVESTER_NACHT)).toContain('feuerwerk-verletzung');
    expect(ids(SILVESTER_MITTAG)).not.toContain('feuerwerk-verletzung');
  });

  it('Eiseinbruch gibt es im Sommer nicht mehr', () => {
    expect(findeEinsatzVorlage('eiseinbruch')!.saison).toBe('winter');
  });

  it('bei Glätte kommen Glätteunfälle viel öfter, Kaminbrände im Winter öfter als im Sommer', () => {
    expect(vorlagenGewicht('pkw-im-graben', kontext({ wetter: 'glaette' }))).toBeGreaterThan(vorlagenGewicht('pkw-im-graben', kontext()) * 2);
    expect(vorlagenGewicht('kaminbrand', kontext({ monat: 1 }))).toBeGreaterThan(vorlagenGewicht('kaminbrand', kontext({ monat: 7 })) * 3);
    expect(vorlagenGewicht('heckenbrand', kontext({ monat: 1 }))).toBeLessThan(1);
  });

  it('in der Silvesternacht brennen viel mehr Mülltonnen', () => {
    const nacht = kontext({ monat: 12, tag: 31, stunde: 23 });
    expect(vorlagenGewicht('brennende-muelltonne', nacht)).toBeGreaterThan(vorlagenGewicht('brennende-muelltonne', kontext({ monat: 12, tag: 30, stunde: 23 })) * 3);
  });

  it('Saison-Einsätze werden in der Auswahl bevorzugt', () => {
    const vorlagen = [{ id: 'a' }, { id: 'b', saison: 'winter' as const }];
    let winter = 0;
    for (let i = 0; i < 1000; i++) if (waehleGewichtet(vorlagen, kontext({ monat: 1 }), (i + 0.5) / 1000).id === 'b') winter++;
    expect(winter).toBeGreaterThan(600);
  });
});
