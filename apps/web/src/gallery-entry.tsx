import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Gallery } from '../../../packages/ui/src/Gallery.js';

const root =
  document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
root.id = 'root';
createRoot(root).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
);
