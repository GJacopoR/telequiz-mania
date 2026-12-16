import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { Landing } from './pages/Landing';

const Host = lazy(() => import('./pages/Host'));
const Play = lazy(() => import('./pages/Play'));

const path = window.location.pathname.replace(/\/$/, '');
const Page = path === '/host' ? Host : path === '/play' ? Play : Landing;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="screen" />}>
      <Page />
    </Suspense>
  </StrictMode>,
);
