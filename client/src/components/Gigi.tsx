import type { QuizState } from '@telequiz/shared';
import { usePresenter } from '../speech';

type Mood = 'neutral' | 'happy' | 'surprised' | 'party';

function moodFor(quiz: QuizState): Mood {
  if (quiz.step === 'finished') return 'party';
  if (quiz.step === 'leaderboard') return 'happy';
  if (quiz.step === 'reveal') return quiz.picks[quiz.correctIndex] * 2 >= quiz.results.length ? 'happy' : 'surprised';
  return 'neutral';
}

const BROWS: Record<Mood, string> = {
  neutral: 'M64 68q12-8 24-2M112 66q12-6 24 2',
  happy: 'M62 64q13-12 26-2M112 62q13-10 26 2',
  surprised: 'M62 58q13-12 26-4M112 54q13-8 26 4',
  party: 'M62 60q13-14 26-2M112 58q13-12 26 2',
};

const OPEN_SMILE = 'M74 114q26 9 52 0q-3 28-26 28t-26-28z';

export function Gigi({ quiz, className = '' }: { quiz: QuizState; className?: string }) {
  const speaking = usePresenter((s) => s.speaking);
  const mood = moodFor(quiz);

  return (
    <svg
      role="img"
      aria-label="Gigi, il presentatore"
      viewBox="0 0 200 220"
      stroke="#1b0f3b"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${mood === 'party' ? 'animate-bob' : ''} ${className}`}
    >
      <path d="M18 217c0-44 34-64 82-64s82 20 82 64z" fill="#ff4f9a" />
      <path d="m76 155 24 52 24-52z" fill="#fff6e0" />
      <path d="m76 155-16 22 40 38M124 155l16 22-40 38" fill="none" />
      <path d="M86 130h28v24q-14 12-28 0z" fill="#f5b27d" />
      <path d="m100 166-27-14v28zM100 166l27-14v28z" fill="#ffcf24" />
      <circle cx="100" cy="166" r="7" fill="#e0243c" />

      <circle cx="46" cy="96" r="12" fill="#ffcb9a" />
      <circle cx="154" cy="96" r="12" fill="#ffcb9a" />
      <rect x="48" y="36" width="104" height="112" rx="48" fill="#ffcb9a" />
      <path
        d="M46 78C32 40 58 22 82 28 88 2 142-2 162 22c12 16 4 38-8 56-4-16-14-24-32-22-26 4-48-4-62 4-8 4-10 12-14 18z"
        fill="#ff7a1a"
      />
      <path d="M84 30q20-14 46-8" fill="none" strokeWidth="4" />

      <g className="animate-wink" style={{ transformOrigin: '100px 90px' }}>
        <ellipse cx="77" cy="90" rx="13" ry={mood === 'surprised' ? 17 : 14} fill="#fff" strokeWidth="5" />
        <ellipse cx="123" cy="90" rx="13" ry={mood === 'surprised' ? 17 : 14} fill="#fff" strokeWidth="5" />
        <circle cx="79" cy="91" r="5" fill="#1b0f3b" stroke="none" />
        <circle cx="121" cy="91" r="5" fill="#1b0f3b" stroke="none" />
      </g>
      <path d={BROWS[mood]} fill="none" />
      <path d="M96 102q4 6 8 0" fill="none" strokeWidth="5" />
      <g fill="#ff8f7a" stroke="none">
        <circle cx="63" cy="113" r="7" />
        <circle cx="137" cy="113" r="7" />
      </g>

      <g className={speaking ? 'animate-talk' : ''} style={{ transformOrigin: '100px 118px' }}>
        {mood === 'surprised' && !speaking ? (
          <ellipse cx="100" cy="126" rx="9" ry="11" fill="#7a1030" strokeWidth="5" />
        ) : mood === 'neutral' && !speaking ? (
          <path d="M80 119q20 16 40 0" fill="none" />
        ) : (
          <>
            <path d={OPEN_SMILE} fill="#7a1030" strokeWidth="5" />
            <path d="M88 136q12-9 24 0-12 8-24 0z" fill="#ff6b81" stroke="none" />
          </>
        )}
      </g>

      {mood === 'party' ? (
        <>
          <path d="M26 190 16 136M174 190l10-54" strokeWidth="26" />
          <path d="M26 190 16 136M174 190l10-54" stroke="#ff4f9a" strokeWidth="15" />
          <circle cx="15" cy="122" r="12" fill="#ffcb9a" />
          <circle cx="185" cy="122" r="12" fill="#ffcb9a" />
          <g strokeWidth="3">
            <rect x="12" y="30" width="12" height="12" fill="#ffcf24" transform="rotate(20 18 36)" />
            <rect x="176" y="50" width="12" height="12" fill="#2fd67b" transform="rotate(-25 182 56)" />
            <circle cx="30" cy="76" r="6" fill="#1f5be3" />
            <circle cx="184" cy="18" r="6" fill="#e0243c" />
          </g>
        </>
      ) : (
        <>
          <path d="m158 178 8 34" strokeWidth="14" />
          <circle cx="155" cy="162" r="15" fill="#c9c9dd" />
          <path d="M143 158h24M146 168h20" strokeWidth="3" />
          <circle cx="163" cy="200" r="13" fill="#ffcb9a" />
        </>
      )}
    </svg>
  );
}
