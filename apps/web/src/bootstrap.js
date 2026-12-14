if (window.location.pathname === '/gallery') {
  document.body.replaceChildren();
  await import('./gallery.css');
  await import('./gallery-entry.tsx');
} else {
  await import('./shell.css');
  await import('./main.tsx');
}
