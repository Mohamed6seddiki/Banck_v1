/**
 * Hospital web app entry (Phase 4 will build the full role-scoped,
 * multilingual UI). Phase 0 placeholder.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

function App() {
  return <div>Hospital Node — Phase 0 scaffold</div>;
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
