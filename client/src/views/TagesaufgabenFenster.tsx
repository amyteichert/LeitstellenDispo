import { useEffect, useState } from 'react';
import { getTagesbonus, type TagesaufgabenStand } from '@leitstellendispo/shared';
import Fenster from '../Fenster';

const zahl = (wert: number) => wert.toLocaleString('de-DE');

/** Zeit bis Mitternacht (deutsche Zeit), z. B. „5 Std. 12 Min.“ */
function bisMitternacht(jetzt: number): string {
  const teile = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date(jetzt));
  const stunde = Number(teile.find((t) => t.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(teile.find((t) => t.type === 'minute')?.value ?? 0);
  const rest = 24 * 60 - (stunde * 60 + minute);
  const std = Math.floor(rest / 60);
  return std > 0 ? `${std} Std. ${rest % 60} Min.` : `${rest} Min.`;
}

/** Die drei Tagesaufgaben mit Fortschritt und Belohnung, dazu der Tagesbonus */
export default function TagesaufgabenFenster({ stand, rangStufe, onClose }: {
  stand: TagesaufgabenStand | undefined;
  rangStufe: number;
  onClose: () => void;
}) {
  useEffect(() => {
    const beiEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', beiEscape);
    return () => window.removeEventListener('keydown', beiEscape);
  }, [onClose]);
  // Restzeit jede Minute neu
  const [jetzt, setJetzt] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setJetzt(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const erledigt = stand?.aufgaben.filter((aufgabe) => aufgabe.erledigt).length ?? 0;
  const bonus = getTagesbonus(rangStufe);

  return (
    <Fenster titel="Tagesaufgaben" label="Tagesaufgaben" onClose={onClose} className="tagesaufgaben-fenster" modal>
      {!stand ? (
        <p className="ruf-fenster__info">Bau deine erste Wache – dann bekommst du jeden Tag neue Aufgaben mit Belohnung.</p>
      ) : (
        <>
          <p className="ruf-fenster__info">
            <strong>{erledigt} von {stand.aufgaben.length} erledigt</strong> · neue Aufgaben in {bisMitternacht(jetzt)}
            <br />Belohnung und EP gibt es sofort, wenn eine Aufgabe geschafft ist.
          </p>
          <ul className="tagesaufgaben">
            {stand.aufgaben.map((aufgabe) => (
              <li key={aufgabe.art} className={aufgabe.erledigt ? 'tagesaufgaben__erledigt' : undefined}>
                <span className="tagesaufgaben__kopf">
                  <strong>{aufgabe.erledigt ? '✓ ' : ''}{aufgabe.titel}</strong>
                  <small>+{zahl(aufgabe.belohnung)} € · +{aufgabe.xp} EP</small>
                </span>
                <span className="ruf-fenster__balken" aria-hidden>
                  <span style={{ width: `${Math.min(1, aufgabe.fortschritt / aufgabe.ziel) * 100}%` }} />
                </span>
                <small>{zahl(aufgabe.fortschritt)} / {zahl(aufgabe.ziel)}</small>
              </li>
            ))}
          </ul>
          <p className={`tagesaufgaben__bonus${stand.bonusErhalten ? ' tagesaufgaben__bonus--erhalten' : ''}`}>
            {stand.bonusErhalten
              ? <>🎉 Tagesbonus erhalten: +{zahl(bonus.belohnung)} € · +{bonus.xp} EP. Bis morgen!</>
              : <>🎁 Alle drei geschafft? Dann gibt es den <strong>Tagesbonus: +{zahl(bonus.belohnung)} € · +{bonus.xp} EP</strong>.</>}
          </p>
        </>
      )}
    </Fenster>
  );
}
