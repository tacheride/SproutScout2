import { useState, type ReactNode } from 'react';
import {
  Button,
  Card,
  Chip,
  DatePicker,
  EmptyState,
  IconButton,
  ListRow,
  QualityBadge,
  Select,
  SegmentedControl,
  Sheet,
  Skeleton,
  Stepper,
  Switch,
  Tabs,
  TextField,
  Toast,
} from './index.js';

type Theme = 'dark' | 'light';

export function Gallery() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [count, setCount] = useState(4);
  const [view, setView] = useState('week');
  const [tab, setTab] = useState('care');
  const [notifications, setNotifications] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(true);

  return (
    <main className="gallery-page bg-garden-bg text-garden-text" data-theme={theme}>
      <header className="gallery-header">
        <a className="gallery-brand" href="/">
          <span className="gallery-mark" aria-hidden="true">
            ✳
          </span>
          <span>
            <strong>SproutScout</strong>
            <small>Design garden</small>
          </span>
        </a>
        <div className="gallery-header-actions">
          <span className="theme-label">
            {theme === 'dark' ? 'Night garden' : 'Morning garden'}
          </span>
          <IconButton
            label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? '☼' : '☾'}
          </IconButton>
        </div>
      </header>

      <section className="gallery-intro">
        <p className="gallery-eyebrow text-garden-accent">
          <span /> UI FIELD GUIDE · 01
        </p>
        <h1>
          Tools for a<br />
          <em>thoughtful</em> garden.
        </h1>
        <p className="gallery-lede">
          A small collection of clear, calm building blocks for planning a garden that grows with
          you.
        </p>
        <div className="gallery-meta">
          <span>17 components</span>
          <span className="meta-dot">·</span>
          <span>Designed for the field</span>
        </div>
      </section>

      <div className="gallery-content">
        <section className="gallery-section" aria-labelledby="actions-heading">
          <SectionHeading
            id="actions-heading"
            number="01"
            title="Actions & signals"
            note="Small, useful feedback at every step."
          />
          <Showcase title="Button">
            <div className="example-row">
              <Button>
                Add planting <span aria-hidden="true">＋</span>
              </Button>
              <Button variant="secondary">Save draft</Button>
              <Button variant="quiet">Cancel</Button>
            </div>
            <div className="example-row">
              <Button variant="danger">Remove plant</Button>
              <Button disabled>Unavailable</Button>
            </div>
          </Showcase>
          <Showcase title="IconButton">
            <div className="example-row">
              <IconButton label="Open garden settings">⚙</IconButton>
              <IconButton label="More garden actions">•••</IconButton>
            </div>
          </Showcase>
          <Showcase title="Chip">
            <div className="example-row">
              <Chip tone="success">Ready to plant</Chip>
              <Chip>Full sun</Chip>
              <Chip tone="warning">Check frost</Chip>
              <Chip tone="danger">Needs water</Chip>
            </div>
          </Showcase>
          <Showcase title="QualityBadge">
            <div className="example-row quality-row">
              <QualityBadge quality="verified" />
              <QualityBadge quality="source" />
              <QualityBadge quality="derived" />
              <QualityBadge quality="missing" />
            </div>
          </Showcase>
          <Showcase title="Toast">
            <div className="toast-demo">
              {toastVisible ? (
                <Toast
                  message="Changes saved to your garden."
                  actionLabel="Undo"
                  onAction={() => setToastVisible(false)}
                  onDismiss={() => setToastVisible(false)}
                />
              ) : (
                <Button variant="secondary" onClick={() => setToastVisible(true)}>
                  Show toast
                </Button>
              )}
            </div>
          </Showcase>
        </section>

        <section className="gallery-section" aria-labelledby="layout-heading">
          <SectionHeading
            id="layout-heading"
            number="02"
            title="Containers & movement"
            note="Keep important actions close at hand."
          />
          <Showcase title="Card">
            <Card className="garden-card">
              <div className="garden-card-icon" aria-hidden="true">
                🌿
              </div>
              <div>
                <div className="garden-card-top">
                  <strong>Kitchen garden</strong>
                  <Chip tone="success">Growing</Chip>
                </div>
                <p>
                  4 beds <span>·</span> Last tended today
                </p>
              </div>
              <IconButton label="Open kitchen garden">↗</IconButton>
            </Card>
          </Showcase>
          <Showcase title="Sheet">
            <div className="sheet-preview">
              <span>Peek from the bottom</span>
              <Button variant="secondary" onClick={() => setSheetOpen(true)}>
                Open planting details <span aria-hidden="true">↑</span>
              </Button>
            </div>
          </Showcase>
          <Showcase title="ListRow">
            <ListRow
              title="Tomato · Sungold"
              subtitle="Bed 2 · 6 plants"
              actionLabel="Show row actions"
              onAction={() => undefined}
            >
              <QualityBadge quality="verified" />
            </ListRow>
          </Showcase>
          <Showcase title="EmptyState">
            <EmptyState
              title="Nothing planted here yet"
              description="Add your first plant and start shaping this bed."
              action={<Button onClick={() => setSheetOpen(true)}>Choose a plant</Button>}
            />
          </Showcase>
          <Showcase title="Skeleton">
            <div className="skeleton-preview">
              <Skeleton className="skeleton-avatar" />
              <div>
                <Skeleton className="skeleton-line" />
                <Skeleton className="skeleton-line short" />
              </div>
            </div>
          </Showcase>
        </section>

        <section className="gallery-section" aria-labelledby="inputs-heading">
          <SectionHeading
            id="inputs-heading"
            number="03"
            title="Planning controls"
            note="Comfortable to use one-handed, outdoors."
          />
          <Showcase title="Stepper">
            <Stepper
              label="Plants in this row"
              value={count}
              min={1}
              max={12}
              onChange={setCount}
            />
          </Showcase>
          <Showcase title="SegmentedControl">
            <SegmentedControl
              label="Calendar view"
              value={view}
              onChange={setView}
              options={[
                { label: 'Week', value: 'week' },
                { label: 'Month', value: 'month' },
                { label: 'Season', value: 'season' },
              ]}
            />
          </Showcase>
          <Showcase title="Tabs">
            <Tabs
              label="Plant details"
              value={tab}
              onChange={setTab}
              tabs={[
                {
                  label: 'Care',
                  value: 'care',
                  content: (
                    <p className="tab-copy">
                      Keep the soil evenly moist. Feed every two weeks once flowers appear.
                    </p>
                  ),
                },
                {
                  label: 'Timing',
                  value: 'timing',
                  content: (
                    <p className="tab-copy">
                      Start indoors 6–8 weeks before your last spring frost.
                    </p>
                  ),
                },
                {
                  label: 'Notes',
                  value: 'notes',
                  content: (
                    <p className="tab-copy">Good neighbors: basil, marigold, and leafy greens.</p>
                  ),
                },
              ]}
            />
          </Showcase>
          <Showcase title="TextField">
            <TextField
              label="Bed name"
              placeholder="e.g. Sunny side"
              hint="A name you’ll recognize in your garden."
            />
          </Showcase>
          <Showcase title="Select">
            <Select label="Sun exposure" defaultValue="">
              <option value="" disabled>
                Choose an amount
              </option>
              <option>Full sun</option>
              <option>Partial shade</option>
              <option>Full shade</option>
            </Select>
          </Showcase>
          <Showcase title="Switch">
            <Switch
              label="Frost alerts"
              checked={notifications}
              onCheckedChange={setNotifications}
            />
          </Showcase>
          <Showcase title="DatePicker">
            <DatePicker label="Planting date" defaultValue="2026-04-18" />
          </Showcase>
        </section>
      </div>

      <footer className="gallery-footer">
        <span className="footer-sprout" aria-hidden="true">
          ✳
        </span>
        <span>Made to grow at your pace.</span>
        <a href="/">
          Back to your garden <span aria-hidden="true">↗</span>
        </a>
      </footer>

      <Sheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Add to your garden"
        description="A few details help us plan the right care."
        snapPoints={[0.48, 0.88]}
      >
        <TextField label="Plant name" defaultValue="Sungold tomato" />
        <Select label="Growing space" defaultValue="bed-2">
          <option value="bed-2">Raised bed 2</option>
          <option>Patio pots</option>
        </Select>
        <div className="sheet-actions">
          <Button onClick={() => setSheetOpen(false)}>Add plant</Button>
          <Button variant="secondary" onClick={() => setSheetOpen(false)}>
            Not now
          </Button>
        </div>
      </Sheet>
    </main>
  );
}

function SectionHeading({
  id,
  number,
  title,
  note,
}: {
  id: string;
  number: string;
  title: string;
  note: string;
}) {
  return (
    <div className="section-heading">
      <span className="section-number">{number}</span>
      <div>
        <h2 id={id}>{title}</h2>
        <p>{note}</p>
      </div>
    </div>
  );
}

function Showcase({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="showcase" aria-label={`${title} component`}>
      <h3>{title}</h3>
      <div className="showcase-surface">{children}</div>
    </article>
  );
}
