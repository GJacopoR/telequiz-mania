import { Button } from '../components/Button';
import { useStore } from '../store';
import { useRelay, type Notice } from './notice';
import { resetTime } from './reset';

const isHost = location.pathname.startsWith('/host');

// Not after a reload: the match is not here any more.
const keepOpen = () => (isHost && useStore.getState().room ? ' Se c’è una partita in corso, lascia aperta questa pagina: i punti restano qui.' : '');

const TEXTS: Record<Notice, () => { title: string; text: string; action: string }> = {
  limit: () => ({
    title: 'Per oggi il gioco online si ferma qui',
    text: `Il servizio gratuito ha raggiunto il limite di oggi. Si riparte alle ${resetTime()}.${keepOpen()}`,
    action: 'Riprova',
  }),
  down: () => ({
    title: 'Il collegamento non funziona',
    text: `Il servizio online non risponde. Riprovo da solo. Se continua, forse è finito il limite gratuito di oggi: si azzera alle ${resetTime()}.${keepOpen()}`,
    action: 'Riprova ora',
  }),
  idle: () => ({ title: 'Siamo in pausa', text: 'Nessuno gioca da un po’, quindi la stanza si è scollegata.', action: 'Riprendi' }),
  gone: () => ({ title: 'Stanza non trovata', text: 'Inquadra di nuovo il QR che vedi sulla TV.', action: 'Riprova' }),
  full: () => ({ title: 'La stanza è piena', text: 'Appena si libera un posto entri da solo.', action: 'Riprova' }),
  rooms: () => ({ title: 'Troppe stanze per oggi', text: 'Da questa rete sono già state aperte molte stanze. Riprova domani.', action: 'Riprova' }),
  replaced: () => ({ title: 'Il gioco è aperto altrove', text: 'La partita continua in un’altra finestra di questo browser.', action: 'Continua qui' }),
  elsewhere: () => ({
    title: 'Il gioco è aperto in un’altra scheda',
    text: 'Torna a quella scheda: il gioco è lì, anche se ora è senza rete. Per giocare da qui devi chiuderla: una partita in corso si perde.',
    action: 'L’ho chiusa',
  }),
  tooOld: () => ({ title: 'Questo browser non può ospitare', text: 'Aggiornalo, oppure apri questa pagina con un altro browser.', action: 'Riprova' }),
  tooFast: () => ({ title: 'Un attimo', text: 'Questo dispositivo ha inviato troppi messaggi. Tra poco si ricollega da solo.', action: 'Riprova' }),
};

export function NoticeScreen() {
  const { notice, retry } = useRelay();
  if (!notice) return null;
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
