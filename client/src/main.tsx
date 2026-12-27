import { StrictMode, Suspense, lazy, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { Landing } from './pages/Landing';

const Host = lazy(() => import('./pages/Host'));
const Play = lazy(() => import('./pages/Play'));
const Credits = lazy(() => import('./pages/Credits'));
// Null in the PC version, which carries none of the online code.
const Online = import.meta.env.MODE === 'relay' ? lazy(() => import('./relay/Online')) : null;

// A new version can take over while this page is still opening, and the scripts that it needs are gone. It opens again, once.
declare const __BUILD_ID__: string;
const REOPENED_KEY = 'telequiz:reopenedFor';
window.addEventListener('vite:preloadError', () => {
  if (sessionStorage.getItem(REOPENED_KEY) === __BUILD_ID__) return;
  sessionStorage.setItem(REOPENED_KEY, __BUILD_ID__);
  window.location.reload();
});

// The same for two fingers in Safari on an iPhone. On a Mac this event is the trackpad, which stays free.
if (matchMedia('(pointer: coarse)').matches) document.addEventListener('gesturestart', (event) => event.preventDefault(), { passive: false });

const path = window.location.pathname.replace(/\/$/, '');
const PAGES: Record<string, ComponentType> = { '/host': Host, '/play': Play, '/crediti': Credits };
const Page = PAGES[path] ?? Landing;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="screen" />}>
      <Page />
    </Suspense>
    {Online && (
      <Suspense fallback={null}>
        <Online />
      </Suspense>
    )}
  </StrictMode>,
);
