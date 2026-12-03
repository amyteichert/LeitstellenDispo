/**
 * Spielstand: Aufbau, Startzustand und Migration älterer Versionen.
 * Reine Funktionen – der Client speichert im Browser, ein Server könnte dasselbe Format nutzen.
 */
import { erzeugeAdresse, ermittleOrtFuerWache, formatAdresse } from './adressen.js';
import { START_GUTHABEN, type AbgeschlossenerSpielEinsatz, type SpielEinsatz } from './daten.js';
import { findeEinsatzVorlage } from './einsatzVorlagen.js';
import { getAktiveZuteilungen } from './einsatzVerlauf.js';
import type { Krankenhaus } from './krankenhaeuser.js';
import { erzeugePatienten } from './patienten.js';
import { RUF_CONFIG } from './bewertung.js';
import { erzeugeBesatzungFuer, kannUmbesetzen, synchronisiereBesatzung, type Mitarbeiter } from './personal.js';
import type { FunkSpruch } from './funk.js';
import type { AaoEintrag } from './aao.js';
import type { GrafikAuswahl } from './fahrzeuggrafiken.js';
import { getFahrzeugTyp, getFehlendeQualifikationen, type Qualifikation } from './fahrzeuge.js';
import { LAUFBAHN_START, erstelleLaufbahnFuerBestand, istGueltigeLaufbahn, type Laufbahn } from './laufbahn.js';
import type { FinanceTransaction, MapLocation, Vehicle } from './typen.js';
import { istGueltigerKredit, type Kredit } from './kredite.js';
import { istGueltigerTagesaufgabenStand, type TagesaufgabenStand } from './tagesaufgaben.js';

/** Wird erhöht, wenn sich der Aufbau des Spielstands ändert (ältere Versionen werden migriert). */
export const SPIELSTAND_VERSION = 5;

/** Alles, was zum Fortsetzen eines Spiels gespeichert werden muss. */
export interface Spielstand {
  version: number;
  gespeichertAm: string;
  balance: number;
  transactions: FinanceTransaction[];
  locations: MapLocation[];
  vehicles: Vehicle[];
  incidents: SpielEinsatz[];
  completedIncidentHistory: AbgeschlossenerSpielEinsatz[];
  krankenhaeuser: Krankenhaus[];
  /** Ruf der Leitstelle (0–100) – fehlt bei älteren Spielständen */
  ruf?: number;
  /** Erfahrungspunkte, Rang und Erfolge – fehlt bei älteren Spielständen (wird beim Laden ergänzt) */
  laufbahn?: Laufbahn;
  /** Personal aller Wachen – fehlt bei älteren Spielständen (wird dann für alle Fahrzeuge erzeugt) */
  personal?: Mitarbeiter[];
  /** Funkverkehr (neueste zuerst) – fehlt bei älteren Spielständen */
  funk?: FunkSpruch[];
  /** Bis hierhin sind die laufenden Kosten abgerechnet – fehlt = Abrechnung beginnt beim nächsten Start */
  kostenAbgerechnetBis?: number;
  /** Eigene Alarm-Knöpfe (AAO) – fehlt bei älteren Spielständen (dann die Standard-Knöpfe) */
  aao?: AaoEintrag[];
  /** Gewählte Fahrzeuggrafiken je Fahrzeugtyp – fehlt = überall die Standardgrafik */
  grafiken?: GrafikAuswahl;
  /** Laufender Kredit – fehlt/`null` = keiner */
  kredit?: Kredit | null;
  /** Tagesaufgaben des aktuellen (oder letzten gespielten) Tages – fehlt = werden beim Start erstellt */
  tagesaufgaben?: TagesaufgabenStand;
  /**
   * Werte für die Bestenliste, die der Server beim Speichern selbst setzt (geprüfter Fuhrpark/Wachenbestand).
   * Wird nie vom Spiel gesetzt – ein manipulierter Wert wird beim nächsten Speichern überschrieben.
   */
  bestenlisteWerte?: { wachen: number; fahrzeuge: number };
}

export const START_WACHEN: MapLocation[] = [
  {
    id: 'rettungswache-zentrum',
    name: 'Rettungswache Zentrum',
    type: 'station',
    stationKind: 'Rettungswache',
    coords: [48.775, 9.1771],
    description: 'Rettungsdienst',
    details: 'Frei platzierbarer Standort',
    price: 0,
    adresse: { strasse: 'Rotebühlplatz', plz: '70173', ort: 'Stuttgart' },
  },
  {
    id: 'rettungswache-sued',
    name: 'Rettungswache Süd',
    type: 'station',
    stationKind: 'Rettungswache',
    coords: [48.7692, 9.1931],
    description: 'Rettungsdienst',
    details: 'Frei platzierbarer Standort',
    price: 0,
    adresse: { strasse: 'Hohenheimer Straße', plz: '70184', ort: 'Stuttgart' },
  },
];

/** Startzustand für ein neues Spiel: zwei Rettungswachen mit einem RTW, Krankenhäuser und Startguthaben. */
export const createNeuesSpiel = (jetzt: Date = new Date()): Spielstand => ergaenzePersonal({
  version: SPIELSTAND_VERSION,
  gespeichertAm: jetzt.toISOString(),
  balance: START_GUTHABEN,
  transactions: [
    { id: 'initial-balance', kind: 'Einnahme', label: 'Startguthaben', amount: START_GUTHABEN, createdAt: jetzt.toISOString() },
  ],
  // Man startet ohne Wache: Die erste Wache (mit Startfahrzeug und Besatzung) baut man selbst
  locations: [],
  vehicles: [],
  incidents: [],
  completedIncidentHistory: [],
  // Krankenhäuser gibt es nur, wenn der Spieler eigene baut
  krankenhaeuser: [],
  ruf: RUF_CONFIG.start,
  laufbahn: LAUFBAHN_START,
});

/** Spielstände ohne Personal: Jedes Fahrzeug bekommt eine volle Besatzung (inkl. Pflicht-Qualifikation). */
function ergaenzePersonal(spielstand: Spielstand): Spielstand {
  const personal = Array.isArray(spielstand.personal)
    ? spielstand.personal
    : spielstand.vehicles.flatMap((vehicle) => erzeugeBesatzungFuer(vehicle));
  return { ...spielstand, personal, vehicles: synchronisiereBesatzung(spielstand.vehicles, personal) };
}


/** Seit Version 5 neu verlangte Qualifikationen (HLF/RW: Technische Hilfe, KTW: Rettungssanitäter) */
const NEUE_PFLICHT_QUALIFIKATIONEN: Qualifikation[] = ['technische_hilfe', 'rettungssanitaeter'];

/**
 * Version 4 → 5 (Bestandsschutz): Vorhandene Fahrzeuge sollen nach dem Update einsatzbereit bleiben.
 * Fehlt der Besatzung eine der neu verlangten Qualifikationen, bekommt sie eine Person geschenkt.
 */
export function gibNeuePflichtQualifikationen(spielstand: Spielstand): Spielstand {
  let personal = spielstand.personal ?? [];
  for (const vehicle of spielstand.vehicles) {
    const besatzung = personal.filter((person) => person.fahrzeugId === vehicle.id);
    const fehlend = getFehlendeQualifikationen(vehicle.type, besatzung).filter((q) => NEUE_PFLICHT_QUALIFIKATIONEN.includes(q));
    fehlend.forEach((qualifikation, index) => {
      const person = besatzung[index % Math.max(1, besatzung.length)];
      if (!person) return;
      personal = personal.map((p) => (p.id === person.id ? { ...p, qualifikationen: [...p.qualifikationen, qualifikation] } : p));
    });
  }
  return { ...spielstand, personal, vehicles: synchronisiereBesatzung(spielstand.vehicles, personal) };
}

/** Version 2 → 3: Adressen, Patienten und Krankenhäuser nachrüsten. */
const migriereV2 = (alt: Omit<Spielstand, 'krankenhaeuser'>): Spielstand => {
  const locations = alt.locations.map((location) => {
    const start = START_WACHEN.find((wache) => wache.id === location.id);
    return start && !location.adresse ? { ...location, adresse: start.adresse } : location;
  });
  const incidents = alt.incidents.map((incident): SpielEinsatz => {
    let ergebnis = incident;
    if (!ergebnis.adresse) {
      const wache = locations.find((location) => location.id === incident.generatedByStationId);
      // Wache gelöscht? Dann den Ort über die Einsatzkoordinaten bestimmen
      const adresse = erzeugeAdresse(ermittleOrtFuerWache(wache ?? { name: incident.generatedByStationName, coords: incident.coords, details: '' }));
      ergebnis = { ...ergebnis, adresse, address: formatAdresse(adresse) };
    }
    if (!ergebnis.patienten) {
      const patienten = erzeugePatienten(findeEinsatzVorlage(incident.vorlageId)?.patienten, incident.id);
      ergebnis = {
        ...ergebnis,
        patienten: patienten.map((patient) => (incident.status === 'in_bearbeitung' ? { ...patient, status: 'in_behandlung' } : patient)),
      };
    }
    // Laufende Einsätze sollen beim ersten Tick keine verspätete „Erstmeldung“ bekommen
    if (ergebnis.erstesEintreffenAt === undefined && incident.status === 'in_bearbeitung') {
      ergebnis = { ...ergebnis, erstesEintreffenAt: incident.processingStartedAt };
    }
    return ergebnis;
  });
  return {
    ...alt,
    version: SPIELSTAND_VERSION,
    locations,
    incidents,
    krankenhaeuser: [],
  };
};

/**
 * Nur eigene Krankenhäuser bleiben: Früher gab es vorgegebene Stuttgarter Häuser und automatisch
 * angelegte „Klinikum <Ort>“ – beides fällt beim Laden weg.
 */
const nurEigene = (krankenhaeuser: unknown): Krankenhaus[] =>
  (Array.isArray(krankenhaeuser) ? (krankenhaeuser as Krankenhaus[]) : []).filter((krankenhaus) => krankenhaus.eigen);

const istKoordinaten = (wert: unknown): wert is [number, number] =>
  Array.isArray(wert) && wert.length === 2 && Number.isFinite(wert[0]) && Number.isFinite(wert[1]);

/** Hat ein Fahrzeug die Mindeststruktur, damit die Spiellogik damit rechnen kann? */
const istGueltigesFahrzeug = (wert: unknown): boolean => {
  if (!wert || typeof wert !== 'object') return false;
  const v = wert as Record<string, unknown>;
  return typeof v.id === 'string' && Number.isFinite(v.price);
};

/** Hat ein Einsatz die Mindeststruktur, damit Tick und Alarmierung nicht abstürzen? */
const istGueltigerEinsatz = (wert: unknown): boolean => {
  if (!wert || typeof wert !== 'object') return false;
  const e = wert as Record<string, unknown>;
  return typeof e.id === 'string'
    && typeof e.status === 'string'
    && istKoordinaten(e.coords)
    && Array.isArray(e.alarmedVehicles)
    && Array.isArray(e.requiredVehicles)
    && Array.isArray(e.meldungen)
    && Number.isFinite(e.createdAt);
};

/**
 * Letzte Sicherheitsprüfung an der Lade-/Speichergrenze: Ein strukturell beschädigter oder
 * manipulierter Spielstand (der sonst später den Spiel-Tick zum Absturz brächte) wird verworfen.
 * Wichtig, weil der Server hochgeladene Spielstände über genau diese Funktion annimmt.
 */
function pruefeStruktur(spielstand: Spielstand | null): Spielstand | null {
  if (!spielstand) return null;
  if (!Number.isFinite(spielstand.balance)) return null;
  if (!spielstand.vehicles.every(istGueltigesFahrzeug)) return null;
  if (!spielstand.incidents.every(istGueltigerEinsatz)) return null;
  // Ein kaputter Kredit darf weder das Spiel abstürzen lassen noch Geld erzeugen – er wird verworfen
  if (spielstand.kredit !== undefined && spielstand.kredit !== null && !istGueltigerKredit(spielstand.kredit)) {
    spielstand = { ...spielstand, kredit: null };
  }
  // Kaputte Tagesaufgaben werden verworfen (das Spiel erstellt dann neue für heute)
  if (spielstand.tagesaufgaben !== undefined && !istGueltigerTagesaufgabenStand(spielstand.tagesaufgaben)) {
    spielstand = { ...spielstand, tagesaufgaben: undefined };
  }
  return ergaenzeLaufbahn(entferneVerwaisteFahrzeuge(spielstand));
}

/** Ältere oder beschädigte Spielstände: Laufbahn so ergänzen, dass alle vorhandenen Fahrzeugtypen freigeschaltet sind */
function ergaenzeLaufbahn(spielstand: Spielstand): Spielstand {
  if (istGueltigeLaufbahn(spielstand.laufbahn)) return spielstand;
  const laufbahn = erstelleLaufbahnFuerBestand(
    spielstand.vehicles.map((vehicle) => vehicle.type ?? ''),
    spielstand.completedIncidentHistory?.length ?? 0,
  );
  return { ...spielstand, laufbahn };
}

type WachenZustand = Pick<Spielstand, 'locations' | 'vehicles' | 'incidents'> & { personal?: Mitarbeiter[] };

/** Nimmt Fahrzeuge aus dem Spiel und trägt sie aus laufenden Einsätzen aus (ohne Fahrzeug fällt der Einsatz auf „offen“ zurück). */
function ohneFahrzeuge<T extends WachenZustand>(zustand: T, fahrzeugIds: Set<string>): T {
  if (fahrzeugIds.size === 0) return zustand;
  return {
    ...zustand,
    vehicles: zustand.vehicles.filter((v) => !fahrzeugIds.has(v.id)),
    incidents: zustand.incidents.map((einsatz) => {
      if (!einsatz.alarmedVehicles.some((a) => fahrzeugIds.has(a.vehicleId))) return einsatz;
      const alarmedVehicles = einsatz.alarmedVehicles.filter((a) => !fahrzeugIds.has(a.vehicleId));
      const nochZugeteilt = alarmedVehicles.some((a) => a.freigegebenAt === undefined);
      return { ...einsatz, alarmedVehicles, status: nochZugeteilt ? einsatz.status : 'offen' };
    }),
  };
}

/** Beim Verkauf gibt es diesen Anteil des Kaufpreises zurück */
export const FAHRZEUG_VERKAUF_ANTEIL = 0.5;

/** Erlös beim Verkauf eines Fahrzeugs (Anteil des bezahlten Preises, ersatzweise des Listenpreises) */
export const getVerkaufserloes = (vehicle: Pick<Vehicle, 'price' | 'type'>): number => {
  const preis = Number.isFinite(vehicle.price) && vehicle.price > 0 ? vehicle.price : getFahrzeugTyp(vehicle.type)?.preis ?? 0;
  return Math.round(preis * FAHRZEUG_VERKAUF_ANTEIL);
};

/** Warum ein Fahrzeug gerade nicht verkauft werden kann – oder null, wenn es geht. */
export function getVerkaufsSperre(vehicle: Vehicle, incidents: SpielEinsatz[]): string | null {
  const imEinsatz = incidents.some((einsatz) => einsatz.status !== 'abgeschlossen'
    && getAktiveZuteilungen(einsatz).some((assignment) => assignment.vehicleId === vehicle.id));
  if (imEinsatz || !kannUmbesetzen(vehicle)) return 'Verkaufen geht nur, wenn das Fahrzeug einsatzbereit an der Wache steht.';
  return null;
}

/**
 * Verkauft ein Fahrzeug: Es verschwindet aus dem Spiel, die Besatzung bleibt als Personal ohne Fahrzeug an der Wache
 * (kann dann z. B. ein neues Fahrzeug besetzen). Den Erlös bucht der Aufrufer.
 */
export function verkaufeFahrzeug<T extends WachenZustand>(zustand: T, fahrzeugId: string): T {
  const vehicle = zustand.vehicles.find((v) => v.id === fahrzeugId);
  if (!vehicle || getVerkaufsSperre(vehicle, zustand.incidents)) return zustand;
  return ohneFahrzeuge({
    ...zustand,
    personal: zustand.personal?.map((p) => (p.fahrzeugId === fahrzeugId ? { ...p, fahrzeugId: undefined } : p)),
  }, new Set([fahrzeugId]));
}

/** Löscht eine Wache samt ihren Fahrzeugen und ihrem Personal. */
export function entferneWache<T extends WachenZustand>(zustand: T, wacheId: string): T {
  const fahrzeugIds = new Set(zustand.vehicles.filter((v) => v.stationId === wacheId).map((v) => v.id));
  return ohneFahrzeuge({
    ...zustand,
    locations: zustand.locations.filter((location) => location.id !== wacheId),
    personal: zustand.personal?.filter((p) => p.wacheId !== wacheId),
  }, fahrzeugIds);
}

/** Alte Spielstände: Fahrzeuge, deren Wache früher gelöscht wurde, aufräumen. */
export function entferneVerwaisteFahrzeuge<T extends WachenZustand>(zustand: T): T {
  const wachenIds = new Set(zustand.locations.map((location) => location.id));
  return ohneFahrzeuge(zustand, new Set(zustand.vehicles.filter((v) => v.stationId && !wachenIds.has(v.stationId)).map((v) => v.id)));
}

/**
 * Prüft und migriert einen geladenen Spielstand.
 * Liefert null, wenn er unbrauchbar, strukturell beschädigt oder von einer unbekannten Version ist.
 */
export function migriereSpielstand(roh: unknown): Spielstand | null {
  if (!roh || typeof roh !== 'object') return null;
  const spielstand = roh as Spielstand;
  if (!Array.isArray(spielstand.locations) || !Array.isArray(spielstand.vehicles) || !Array.isArray(spielstand.incidents)) return null;

  const ruf = typeof spielstand.ruf === 'number' ? spielstand.ruf : RUF_CONFIG.start;
  if (spielstand.version === 2) return pruefeStruktur(gibNeuePflichtQualifikationen(ergaenzePersonal(entferneStartwachen({ ...migriereV2(spielstand), ruf }))));
  if (spielstand.version === 3) return pruefeStruktur(gibNeuePflichtQualifikationen(ergaenzePersonal(entferneStartwachen({ ...spielstand, version: SPIELSTAND_VERSION, ruf, krankenhaeuser: nurEigene(spielstand.krankenhaeuser) }))));
  if (spielstand.version === 4) {
    return pruefeStruktur(gibNeuePflichtQualifikationen(ergaenzePersonal({
      ...spielstand,
      version: SPIELSTAND_VERSION,
      krankenhaeuser: nurEigene(spielstand.krankenhaeuser),
      ruf,
    })));
  }
  if (spielstand.version !== SPIELSTAND_VERSION) return null;
  return pruefeStruktur(ergaenzePersonal({
    ...spielstand,
    krankenhaeuser: nurEigene(spielstand.krankenhaeuser),
    ruf,
  }));
}

/**
 * Version 3 → 4: Die früher geschenkten Start-Wachen (Stuttgart) samt Fahrzeugen, Personal und ihren Einsätzen entfernen.
 * Seit Version 4 baut jeder seine erste Wache selbst.
 */
export function entferneStartwachen(spielstand: Spielstand): Spielstand {
  const ids = new Set(START_WACHEN.map((wache) => wache.id));
  if (!spielstand.locations.some((location) => ids.has(location.id))) return spielstand;
  const fahrzeugIds = new Set(spielstand.vehicles.filter((v) => v.stationId && ids.has(v.stationId)).map((v) => v.id));
  return {
    ...spielstand,
    locations: spielstand.locations.filter((location) => !ids.has(location.id)),
    vehicles: spielstand.vehicles.filter((v) => !fahrzeugIds.has(v.id)),
    personal: spielstand.personal?.filter((p) => !ids.has(p.wacheId)),
    incidents: spielstand.incidents
      .filter((e) => !ids.has(e.generatedByStationId) && !e.alarmedVehicles.some((a) => fahrzeugIds.has(a.vehicleId))),
  };
}

/**
 * Vom Team ausgelöstes Aufräumen (EINSAETZE_AUFRAEUMEN_BIS auf dem Server): Einsätze, die vor `bis` entstanden sind,
 * fallen weg, ihre Fahrzeuge stehen wieder einsatzbereit an der Wache. Wachen, Personal, Geld und Statistik bleiben.
 * Liefert null, wenn es nichts aufzuräumen gibt.
 */
export function entferneAlteEinsaetze(spielstand: Spielstand, bis: number): Spielstand | null {
  const weg = new Set(spielstand.incidents.filter((einsatz) => einsatz.createdAt < bis).map((einsatz) => einsatz.id));
  if (weg.size === 0) return null;
  const incidents = spielstand.incidents.filter((einsatz) => !weg.has(einsatz.id));
  const nochImEinsatz = new Set(incidents.flatMap((einsatz) =>
    einsatz.alarmedVehicles.filter((a) => a.freigegebenAt === undefined).map((a) => a.vehicleId)));
  return {
    ...spielstand,
    incidents,
    vehicles: spielstand.vehicles.map((vehicle) => (
      nochImEinsatz.has(vehicle.id) ? vehicle : { ...vehicle, status: 'Einsatzbereit', rueckfahrt: undefined }
    )),
    funk: spielstand.funk?.filter((spruch) => !spruch.einsatzId || !weg.has(spruch.einsatzId)),
  };
}
