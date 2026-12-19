import { StrictMode, Suspense, lazy, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { Landing } from './pages/Landing';

const Host = lazy(() => import('./pages/Host'));
const Play = lazy(() => import('./pages/Play'));
const Credits = lazy(() => import('./pages/Credits'));

const path = window.location.pathname.replace(/\/$/, '');
const PAGES: Record<string, ComponentType> = { '/host': Host, '/play': Play, '/crediti': Credits };
const Page = PAGES[path] ?? Landing;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="screen" />}>
      <Page />
    </Suspense>
  </StrictMode>,
);
