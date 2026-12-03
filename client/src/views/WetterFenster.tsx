import { useEffect } from 'react';
import { aktuelleSaisons, getUnwetterLagen, WETTER_INFO, WETTER_LABELS, WETTER_MENGE, type Saison, type Wetter } from '@leitstellendispo/shared';
import Fenster from '../Fenster';

/** Was die laufende Jahreszeit im Spiel bringt */
const SAISON_HINWEIS: Record<Saison, string> = {
  winter: '❄️ Winterzeit: Glätteunfälle, Schneebruch, Dachlawinen, Unterkühlungen und Personen im Eis – dazu mehr Kaminbrände und CO-Einsätze.',
  advent: '🎄 Adventszeit: Achtung bei Adventskränzen und Weihnachtsbäumen.',
  silvester: '🎆 Silvesternacht: Feuerwerksverletzungen, Balkonbrände durch Raketen und brennende Mülltonnen ohne Ende.',
};

/** Kurzinfo zum aktuellen Wetter: Was bedeutet es für das Einsatzaufkommen? */
export default function WetterFenster({ wetter, onClose }: { wetter: Wetter; onClose: () => void }) {
  useEffect(() => {
    const beiEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', beiEscape);
    return () => window.removeEventListener('keydown', beiEscape);
  }, [onClose]);

  const mehr = Math.round((WETTER_MENGE[wetter] - 1) * 100);
  const unwetterLagen = getUnwetterLagen(wetter);
  const saisons = aktuelleSaisons(Date.now());

  return (
    <Fenster titel={WETTER_LABELS[wetter]} label="Wetter" onClose={onClose} modal>
      <p className="ruf-fenster__info">
        {WETTER_INFO[wetter]}
        {mehr > 0 && <> Insgesamt kommen etwa <strong>{mehr} % mehr Einsätze</strong> rein.</>}
      </p>
      {unwetterLagen.length > 0 && (
        <p className="ruf-fenster__info">
          ⚠ Großschadenslagen drohen: <strong>{unwetterLagen.map((lage) => lage.name).join(', ')}</strong>. Solange das
          Wetter anhält, kommen Großschadenslagen deutlich häufiger (wenn deine Fahrzeuge dafür reichen).
        </p>
      )}
      {saisons.map((saison) => (
        <p key={saison} className="ruf-fenster__info">{SAISON_HINWEIS[saison]}</p>
      ))}
      <p className="ruf-fenster__info">
        Das ist das echte Wetter an deiner ersten Wache – es wird alle 30 Minuten aktualisiert.
      </p>
    </Fenster>
  );
}
