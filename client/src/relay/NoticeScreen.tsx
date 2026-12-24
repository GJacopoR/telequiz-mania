import { Button } from '../components/Button';
import { useRelay, type Notice } from './notice';
import { resetTime } from './reset';

const isHost = location.pathname.startsWith('/host');

const KEEP_OPEN = ' Se c’è una partita in corso, lascia aperta questa pagina: i punti restano qui.';

const TEXTS: Record<Notice, () => { title: string; text: string; action: string }> = {
  limit: () => ({
    title: 'Per oggi il gioco online si ferma qui',
    text: `Il servizio gratuito ha raggiunto il limite di oggi. Si riparte alle ${resetTime()}.${isHost ? KEEP_OPEN : ''}`,
    action: 'Riprova',
  }),
  down: () => ({
    title: 'Il collegamento non funziona',
    text: `Il servizio online non risponde. Riprovo da solo. Se continua, forse è finito il limite gratuito di oggi: si azzera alle ${resetTime()}.${isHost ? KEEP_OPEN : ''}`,
    action: 'Riprova ora',
  }),
  idle: () => ({ title: 'Siamo in pausa', text: 'Nessuno gioca da un po’, quindi la stanza si è scollegata.', action: 'Riprendi' }),
  gone: () => ({ title: 'Stanza non trovata', text: 'Inquadra di nuovo il QR che vedi sulla TV.', action: 'Riprova' }),
  full: () => ({ title: 'La stanza è piena', text: 'Appena si libera un posto entri da solo.', action: 'Riprova' }),
  rooms: () => ({ title: 'Troppe stanze per oggi', text: 'Da questa rete sono già state aperte molte stanze. Riprova domani.', action: 'Riprova' }),
  replaced: () => ({ title: 'Il gioco è aperto altrove', text: 'La partita continua in un’altra finestra di questo browser.', action: 'Continua qui' }),
  tooFast: () => ({ title: 'Un attimo', text: 'Questo dispositivo ha inviato troppi messaggi. Tra poco si ricollega da solo.', action: 'Riprova' }),
};

export function NoticeScreen() {
  const { notice, isSaving, retry } = useRelay();
  if (!notice) {
    if (isSaving || !isHost) return null;
    return (
      // Between the buttons of the host, and never in the way of a tap.
      <p role="status" className="pointer-events-none fixed bottom-3 left-1/2 z-40 w-max max-w-[44vw] -translate-x-1/2 rounded-2xl bg-ink px-4 py-2 text-center text-base font-bold leading-snug text-white">
        La partita continua, ma non ricaricare questa pagina fino alle {resetTime()}: i salvataggi di oggi sono finiti.
      </p>
    );
  }
  const { title, text, action } = TEXTS[notice]();
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/80 p-5">
      <div role="alert" data-notice={notice} className="pop flex max-w-xl flex-col items-center gap-5 rounded-3xl bg-cream p-6 text-center text-ink">
        <h2 className="font-display text-4xl leading-tight">{title}</h2>
        <p className="text-xl font-bold text-plum">{text}</p>
        <Button onClick={retry}>{action}</Button>
      </div>
    </div>
  );
}
