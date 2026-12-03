import { describe, expect, it } from 'vitest';
import { EINSATZ_VORLAGEN, findeEinsatzVorlage } from './einsatzVorlagen.js';
import { erzeugeZufallsEinsatz, istVorlageKaufbar } from './einsatzErzeugung.js';
import {
  fahrzeugErfuelltBedarf, getFahrzeugTypenFuerWache, getKaufSperre, getStartfahrzeugTypen, getFahrzeugTyp,
} from './fahrzeuge.js';
import { getLehrgaengeFuerWache } from './ausbildung.js';
import { erzeugeBewerber, getPersonalLimit } from './personal.js';
import { getStellplaetze, getSonderErweiterungenFuerWache } from './wachen.js';
import { getEinsatzSymbol } from './symbole.js';
import { findeNeueErfolge, istFahrzeugFreigeschaltet, RAENGE } from './laufbahn.js';
import { getWachenPreis } from './daten.js';
import { fahrzeug, wache } from './testHilfen.js';

const polizeiwache = () => wache('pw-1', 'Polizeiwache');

describe('Polizei – Wache und Fahrzeuge', () => {
  it('Polizeiwache bietet nur Polizeifahrzeuge, Startfahrzeug ist der Funkstreifenwagen', () => {
    const typen = getFahrzeugTypenFuerWache('Polizeiwache').map((t) => t.typ);
    expect(typen).toEqual(['FuStW', 'DHuFüKw', 'GruKw', 'leBefKw']);
    expect(getFahrzeugTypenFuerWache('Polizeiwache').every((t) => t.organisation === 'Polizei')).toBe(true);
    expect(getStartfahrzeugTypen('Polizeiwache', 0).map((t) => t.typ)).toEqual(['FuStW']);
  });

  it('Diensthund und Bereitschaftspolizei brauchen Rang und Erweiterung', () => {
    const w = polizeiwache();
    expect(getKaufSperre(getFahrzeugTyp('FuStW')!, w, false, 0)).toBeNull();
    expect(getKaufSperre(getFahrzeugTyp('DHuFüKw')!, w, false, 0)).toMatch(/Rang/);
    expect(getKaufSperre(getFahrzeugTyp('DHuFüKw')!, w, false, RAENGE[1].abXp)).toBe('Erweiterung nötig');
    expect(getKaufSperre(getFahrzeugTyp('DHuFüKw')!, { ...w, ausbau: { diensthundestaffel: 1 } }, false, RAENGE[1].abXp)).toBeNull();
    expect(getKaufSperre(getFahrzeugTyp('GruKw')!, { ...w, ausbau: { bereitschaftspolizei: 1 } }, false, RAENGE[2].abXp)).toBeNull();
    expect(istFahrzeugFreigeschaltet('leBefKw', RAENGE[2].abXp)).toBe(false);
    expect(istFahrzeugFreigeschaltet('leBefKw', RAENGE[3].abXp)).toBe(true);
    // Polizeifahrzeuge passen nicht an andere Wachen
    expect(getKaufSperre(getFahrzeugTyp('FuStW')!, wache('fw', 'Feuerwache'), false, 0)).toMatch(/passt nicht/);
  });

  it('Wache: Preis, Stellplätze, Personal, Lehrgänge und Erweiterungen', () => {
    expect(getWachenPreis('Polizeiwache', 0)).toBe(10000);
    expect(getStellplaetze(polizeiwache())).toBe(3);
    expect(getPersonalLimit(polizeiwache())).toBe(8);
    expect(getLehrgaengeFuerWache(polizeiwache()).map((l) => l.qualifikation)).toEqual(['diensthundefuehrer', 'polizei_fuehrung']);
    expect(getSonderErweiterungenFuerWache(polizeiwache()).map((e) => e.id)).toEqual(['diensthundestaffel', 'bereitschaftspolizei']);
    // Bewerber bringen nur Polizei-Qualifikationen mit
    const bewerber = erzeugeBewerber(polizeiwache(), 50, () => 0.01);
    expect(bewerber.every((b) => b.qualifikationen.every((q) => q === 'diensthundefuehrer' || q === 'polizei_fuehrung'))).toBe(true);
  });

  it('Streife erfüllt „FuStW“, ein Diensthundeführer kann notfalls auch Streife fahren', () => {
    expect(fahrzeugErfuelltBedarf('FuStW', 'FuStW')).toBe(true);
    expect(fahrzeugErfuelltBedarf('DHuFüKw', 'FuStW')).toBe(true);
    expect(fahrzeugErfuelltBedarf('FuStW', 'Diensthund')).toBe(false);
    expect(fahrzeugErfuelltBedarf('RTW', 'FuStW')).toBe(false);
  });

  it('Erfolg für die erste Polizeiwache', () => {
    const stand = { einsaetze: 0, perfekt: 0, wachen: 1, feuerwachen: 0, polizeiwachen: 1, fahrzeuge: 1, fahrzeugTypen: ['FuStW'], ruf: 50, eigenesKrankenhaus: false, guthaben: 0 };
    expect(findeNeueErfolge(stand, []).map((e) => e.id)).toContain('polizeiwache');
  });
});

describe('Polizei – Einsätze', () => {
  it('mindestens 25 Polizeieinsätze, alle mit Stichwort POL und Polizeistern', () => {
    expect(EINSATZ_VORLAGEN.Polizeiwache.length).toBeGreaterThanOrEqual(25);
    for (const vorlage of EINSATZ_VORLAGEN.Polizeiwache) {
      expect(vorlage.organization).toBe('Polizei');
      expect(vorlage.stichwort).toMatch(/^POL [123]$/);
      expect(findeEinsatzVorlage(vorlage.id)).toBe(vorlage);
    }
    expect(getEinsatzSymbol(findeEinsatzVorlage('ladendiebstahl')!)).toBe('polizei');
  });

  it('jeder Polizeieinsatz ist mit kaufbaren Fahrzeugen machbar (Polizei- und Rettungswache)', () => {
    for (const vorlage of EINSATZ_VORLAGEN.Polizeiwache) {
      expect(istVorlageKaufbar(vorlage, ['Polizeiwache', 'Rettungswache']), vorlage.id).toBe(true);
    }
  });

  it('mit einer Streife entstehen nur POL-1-Einsätze an der Polizeiwache', () => {
    for (let i = 0; i < 200; i++) {
      const ergebnis = erzeugeZufallsEinsatz([polizeiwache()], [fahrzeug('fustw', 'FuStW', 'pw-1')]);
      if (!('einsatz' in ergebnis)) throw new Error('Einsatz erwartet');
      expect(ergebnis.einsatz.stichwort).toBe('POL 1');
      expect(ergebnis.einsatz.organization).toBe('Polizei');
    }
  });

  it('Verletzte bei Polizeieinsätzen nur, wenn auch ein RTW da ist', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const ergebnis = erzeugeZufallsEinsatz(
        [polizeiwache()],
        [fahrzeug('f1', 'FuStW', 'pw-1'), fahrzeug('f2', 'FuStW', 'pw-1'), fahrzeug('f3', 'FuStW', 'pw-1')],
      );
      if ('einsatz' in ergebnis) ids.add(ergebnis.einsatz.vorlageId!);
    }
    expect(ids.has('koerperverletzung')).toBe(false);
    expect(ids.has('schlaegerei')).toBe(true);
  });
});
