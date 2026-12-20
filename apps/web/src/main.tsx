import './garden/garden.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GardenApp } from './GardenApp.js';

const root =
  document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
root.id = 'root';
createRoot(root).render(
  <StrictMode>
    <GardenApp />
  </StrictMode>,
);
