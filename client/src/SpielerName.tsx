import { getSichtbareAbzeichen, type AbzeichenWerte, type Konto } from '@leitstellendispo/shared';

/**
 * Name eines Spielers mit seinen Abzeichen. Überall verwenden, wo andere Spieler einen Namen sehen
 * (Team, Bestenliste, später Gruppen) – so erscheinen Abzeichen einheitlich.
 * Ohne `werte` erscheinen nur Abzeichen, die nicht an Spielwerten hängen (z. B. Gründungs-Spieler).
 */
export default function SpielerName({ konto, werte = null }: { konto: Pick<Konto, 'name' | 'erstellt'>; werte?: AbzeichenWerte | null }) {
  return (
    <span className="spieler-name">
      <strong>{konto.name}</strong>
      {getSichtbareAbzeichen(konto, werte).map((abzeichen) => (
        <span key={abzeichen.id} className="abzeichen" title={`${abzeichen.titel} – ${abzeichen.text}`} aria-label={abzeichen.titel}>
          {abzeichen.symbol}
        </span>
      ))}
    </span>
  );
}
