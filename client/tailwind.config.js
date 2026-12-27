/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      screens: {
        wide: { raw: '(orientation: landscape) and (min-width: 560px)' },
        short: { raw: '(orientation: landscape) and (min-width: 560px) and (max-height: 480px)' },
        // Landscape too narrow for the team names, or the label of the count, next to the timer.
        slim: { raw: '(orientation: landscape) and (max-width: 639px)' },
        tight: { raw: '(orientation: portrait) and (max-height: 560px)' },
      },
      colors: {
        ink: '#1b0f3b',
        grape: '#6a2ce8',
        lilac: '#d3c4f5',
        cream: '#fff6e0',
        plum: '#57457f',
        gold: '#ffcf24',
        red: '#e0243c',
        blue: '#1f5be3',
        amber: '#ffb01f',
        emerald: '#0a8048',
        rust: '#a63f00',
        fucsia: '#c9178f',
        turchese: '#2ad0d0',
      },
      fontFamily: {
        display: ['"Lilita One"', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        pop: {
          from: { opacity: '0', transform: 'scale(0.8)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        flip: {
          from: { opacity: '0', transform: 'perspective(30rem) rotateX(-90deg)' },
          to: { opacity: '1', transform: 'perspective(30rem) rotateX(0)' },
        },
        rise: {
          from: { opacity: '0', transform: 'translateY(1.5rem)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        slide: {
          from: { opacity: '0', transform: 'translateX(-3rem)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        drawer: {
          from: { transform: 'translateX(100%)' },
          to: { transform: 'translateX(0)' },
        },
        podium: {
          from: { transform: 'translateY(100%)' },
          to: { transform: 'translateY(0)' },
        },
        drain: {
          from: { transform: 'scaleX(1)' },
          to: { transform: 'scaleX(0)' },
        },
        talk: {
          from: { transform: 'scaleY(0.25)' },
          to: { transform: 'scaleY(1)' },
        },
        wink: {
          '0%, 94%, 100%': { transform: 'scaleY(1)' },
          '97%': { transform: 'scaleY(0.1)' },
        },
        bob: {
          from: { transform: 'translateY(0)' },
          to: { transform: 'translateY(-4%)' },
        },
        blink: {
          '0%, 45%': { opacity: '1' },
          '55%, 100%': { opacity: '0.2' },
        },
      },
      animation: {
        pop: 'pop 260ms cubic-bezier(0.2, 1.4, 0.4, 1) both',
        flip: 'flip 420ms cubic-bezier(0.2, 0.9, 0.3, 1) both',
        rise: 'rise 380ms ease-out both',
        slide: 'slide 380ms ease-out both',
        drawer: 'drawer 220ms ease-out both',
        podium: 'podium 700ms cubic-bezier(0.2, 1.1, 0.4, 1) both',
        drain: 'drain linear both',
        talk: 'talk 140ms ease-in-out infinite alternate',
        wink: 'wink 4s linear infinite',
        bob: 'bob 420ms ease-in-out infinite alternate',
        blink: 'blink 1.6s linear infinite',
      },
    },
  },
};
