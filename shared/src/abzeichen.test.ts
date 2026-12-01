import { describe, expect, it } from 'vitest';
import { getErreichteAbzeichen, getOffeneAbzeichen, getSichtbareAbzeichen } from './abzeichen.js';

const ids = (liste: Array<{ id: string }>) => liste.map((abzeichen) => abzeichen.id);
const alpha = { erstellt: '2026-10-01T12:00:00Z' };
const beta = { erstellt: '2026-11-25T12:00:00Z' };

describe('Abzeichen', () => {
  it('Alpha-Konten sind Gründer, keine Beta-Spieler', () => {
    expect(ids(getErreichteAbzeichen(alpha))).toEqual(['gruender']);
  });

  it('Konten aus der Beta bekommen das Beta-Abzeichen', () => {
    expect(ids(getErreichteAbzeichen(beta))).toEqual(['beta']);
  });

  it('Einsatz- und Präzisions-Abzeichen hängen an den Werten, ohne Werte gibt es sie nicht', () => {
    expect(ids(getErreichteAbzeichen(beta, { einsaetze: 249, perfekt: 99 }))).toEqual(['beta']);
    expect(ids(getErreichteAbzeichen(beta, { einsaetze: 1000, perfekt: 100 })))
      .toEqual(['beta', 'einsatz-bronze', 'einsatz-silber', 'praezision']);
  });

  it('neben dem Namen steht je Gruppe nur das höchste', () => {
    expect(ids(getSichtbareAbzeichen(alpha, { einsaetze: 5000, perfekt: 1000 })))
      .toEqual(['gruender', 'einsatz-gold', 'praezision-meister']);
  });

  it('noch zu holen: nur erreichbare, keine zeitlichen', () => {
    expect(ids(getOffeneAbzeichen(alpha, { einsaetze: 300, perfekt: 0 })))
      .toEqual(['einsatz-silber', 'einsatz-gold', 'praezision', 'praezision-meister']);
  });
});
