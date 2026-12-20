const initial = {
  garden: 'My garden',
  date: '2026-06-14',
  plantings: [
    { name: 'Tomato', emoji: '🍅', bed: 'Tomato bed', date: '2026-05-20' },
    { name: 'Basil', emoji: '🌿', bed: 'Herb bed', date: '2026-05-28' },
    { name: 'Marigold', emoji: '🌼', bed: 'Flower bed', date: '2026-05-25' },
  ],
  tasks: [
    { title: 'Water the raised beds', detail: 'Today · 2 beds', done: false },
    { title: 'Check tomato supports', detail: 'Tomorrow · Tomato bed', done: false },
  ],
  areas: ['Tomato bed', 'Herb bed', 'Flower bed'],
};
let state;
try {
  state = { ...initial, ...JSON.parse(localStorage.getItem('sproutscout') || '{}') };
} catch {
  state = initial;
}
let page = 'garden';
const app = document.querySelector('#app'),
  sheet = document.querySelector('#sheet'),
  content = document.querySelector('#sheet-content');
const persist = () => localStorage.setItem('sproutscout', JSON.stringify(state));
const plantCatalog = [
  ['Tomato', '🍅', 'Warm season', '24–36 in spacing'],
  ['Basil', '🌿', 'Herb', 'Not listed · spacing'],
  ['Lettuce', '🥬', 'Cool season', 'Not listed · maturity'],
  ['Marigold', '🌼', 'Flower', 'Not listed · spacing'],
  ['Carrot', '🥕', 'Cool season', 'Not listed · spacing'],
  ['Peppers', '🌶️', 'Warm season', 'Not listed · maturity'],
];
function header(eyebrow, title, sub, action = '') {
  return `<div class="eyebrow">${eyebrow}</div><div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div>${action}</div>`;
}
function render() {
  document.querySelector('#garden-name').textContent = state.garden;
  document
    .querySelectorAll('.nav-item')
    .forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  app.innerHTML =
    page === 'garden' ? garden() : page === 'plants' ? plants() : page === 'plan' ? plan() : more();
}
function garden() {
  const emojis = state.plantings.slice(0, 8).map((p) => p.emoji);
  return `<div class="page">${header('SUNDAY, JUNE 14', 'Good morning 🌱', 'A little care goes a long way.', `<button class="primary" data-action="add">＋ Add</button>`)}<div class="garden-scene"><span class="sun-badge">☀ 6h sun</span><span class="tree">🌳</span><div class="path"></div><div class="bed bed-a"><span class="bed-name">Tomato bed · 4 × 8 ft</span><div class="soil"></div><div class="plant-grid">${(emojis.length ? emojis : ['🍅', '🍅', '🍅', '🍅', '🍅', '🍅', '🍅', '🍅']).map((x) => `<span>${x}</span>`).join('')}</div></div><div class="bed bed-b"><span class="bed-name">Herb bed · 3 × 5 ft</span><div class="soil"></div><div class="plant-grid">${['🌿', '🌱', '🌿', '🌱', '🌿', '🌱'].map((x) => `<span>${x}</span>`).join('')}</div></div></div><div class="scrubber"><span>May 1</span><input type="range" min="0" max="100" value="48" aria-label="Garden date"><strong>Today</strong></div><div class="section-title"><h2>At a glance</h2><button class="text-button" data-page="plan">View plan →</button></div><div class="quick-grid"><div class="quick-card"><span>🌿</span><b>${state.plantings.length} plantings</b><small>across ${state.areas.length} beds</small></div><div class="quick-card"><span>☀️</span><b>Sunny today</b><small>High of 78°F</small></div><div class="quick-card"><span>✓</span><b>${state.tasks.filter((t) => !t.done).length} tasks</b><small>one quick win today</small></div></div><div class="section-title"><h2>Up next</h2><button class="text-button" data-page="plan">See all</button></div>${state.tasks
    .slice(0, 2)
    .map(
      (t, i) =>
        `<div class="card task-card"><input class="task-check" type="checkbox" data-task="${i}" ${t.done ? 'checked' : ''}><div><b>${t.title}</b><small>${t.detail}</small></div></div>`,
    )
    .join('')}</div>`;
}
function plants() {
  return `<div class="page">${header('GROW SOMETHING GOOD', 'Plant library', 'A starting collection for your garden.', `<button class="icon-button" aria-label="Search">⌕</button>`)}<div class="filters"><button class="pill">All plants</button><button class="pill">☀ Sun</button><button class="pill">Season</button><button class="pill">Placeable now</button></div><div class="notice">Starter collection · Care details marked “Not listed” haven’t been verified yet.</div><div class="plant-list">${plantCatalog.map(([n, e, c, d]) => `<article class="card plant-row"><span class="plant-emoji">${e}</span><div class="plant-copy"><b>${n}</b><small>${c} · ${d}</small></div><span class="tag">Explore</span></article>`).join('')}</div></div>`;
}
function plan() {
  const open = state.tasks.filter((t) => !t.done).length;
  return `<div class="page">${header('YOUR GARDEN, IN RHYTHM', 'Plan & care', 'A calm view of what’s coming up.', `<button class="primary" data-action="task">＋ Task</button>`)}<div class="filters"><button class="pill">Tasks</button><button class="pill">Calendar</button><button class="pill">Timeline</button></div><div class="stats"><div class="card stat"><b>${open}</b><small>tasks to do</small></div><div class="card stat"><b>2</b><small>coming this week</small></div></div><div class="section-title"><h2>This week</h2><button class="text-button">June 2026⌄</button></div><div class="week-row">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => `<button class="day ${i === 6 ? 'selected' : ''} ${i === 1 || i === 4 ? 'has-event' : ''}">${d}<b>${8 + i}</b></button>`).join('')}</div><div class="section-title"><h2>Today · June 14</h2><span class="tag">${open} left</span></div>${state.tasks.map((t, i) => `<div class="card task-card" style="margin-bottom:9px"><input class="task-check" type="checkbox" data-task="${i}" ${t.done ? 'checked' : ''}><div><b>${t.title}</b><small>${t.detail}</small></div></div>`).join('')}<div class="section-title"><h2>Coming up</h2></div><div class="empty"><span>🌤️</span><b>Your week is taking shape</b>Planting dates and garden tasks will appear here as you plan.</div></div>`;
}
function more() {
  return `<div class="page">${header('YOUR SPACE', 'More', 'Settings for your little patch of green.')}<div class="more-list"><div class="more-item"><div><b>Garden profile</b><br><small>${state.garden} · Central time</small></div><span>›</span></div><div class="more-item"><div><b>Units</b><br><small>Imperial display</small></div><span>›</span></div><div class="more-item"><div><b>Appearance</b><br><small>Dark · easy on the eyes</small></div><span>›</span></div><div class="more-item"><div><b>Data & privacy</b><br><small>Saved on this device</small></div><span>›</span></div><div class="more-item"><div><b>About SproutScout</b><br><small>Garden planning, made gentle</small></div><span>›</span></div></div><div class="notice">This is an early garden workspace. Your edits stay in this browser on this device.</div></div>`;
}
function openSheet(kind) {
  if (kind === 'add') {
    content.innerHTML = `<h2>Add to your garden</h2><p style="color:var(--muted);font-size:13px">What would you like to grow?</p><div class="form-row"><label>Plant</label><select id="new-plant">${plantCatalog.map(([n]) => `<option>${n}</option>`).join('')}</select></div><div class="form-row"><label>Garden bed</label><select id="new-bed">${state.areas.map((a) => `<option>${a}</option>`).join('')}</select></div><div class="form-row"><label>Planting date</label><input id="new-date" type="date" value="${state.date}"></div><div class="form-actions"><button class="secondary" data-close>Cancel</button><button class="primary" id="save-plant">Add plant</button></div>`;
  } else {
    content.innerHTML = `<h2>Add a garden task</h2><div class="form-row"><label>What needs doing?</label><input id="task-title" placeholder="e.g. Feed the tomatoes"></div><div class="form-row"><label>When?</label><input id="task-date" type="date" value="${state.date}"></div><div class="form-actions"><button class="secondary" data-close>Cancel</button><button class="primary" id="save-task">Save task</button></div>`;
  }
  sheet.showModal();
}
document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-page]');
  if (nav) {
    page = nav.dataset.page;
    render();
    return;
  }
  if (e.target.closest('[data-action="add"]')) openSheet('add');
  if (e.target.closest('[data-action="task"]')) openSheet('task');
  if (e.target.closest('[data-close]')) sheet.close();
  if (e.target.id === 'save-plant') {
    const name = document.querySelector('#new-plant').value;
    state.plantings.push({
      name,
      emoji: plantCatalog.find((p) => p[0] === name)[1],
      bed: document.querySelector('#new-bed').value,
      date: document.querySelector('#new-date').value,
    });
    persist();
    sheet.close();
    render();
  }
  if (e.target.id === 'save-task') {
    const title = document.querySelector('#task-title').value.trim();
    if (title) {
      state.tasks.push({
        title,
        detail: `${document.querySelector('#task-date').value} · Garden`,
        done: false,
      });
      persist();
      sheet.close();
      render();
    }
  }
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-task]')) {
    state.tasks[+e.target.dataset.task].done = e.target.checked;
    persist();
    render();
  }
});
document.querySelector('#weather-button').addEventListener('click', () => {
  content.innerHTML =
    '<h2>Garden conditions</h2><p style="color:var(--muted)">Today looks sunny and mild. Weather alerts will be available when your garden location is set up.</p><div class="notice">☀ 78°F · Sunny · Forecast sample</div>';
  sheet.showModal();
});
render();
