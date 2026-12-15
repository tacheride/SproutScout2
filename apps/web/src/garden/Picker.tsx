import { createPlantSearchIndex } from '../plantSearch.js';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Plus, Search, X } from 'lucide-react';
import { categoryLabel, missingPlacement, type CatalogPlant } from '../catalog-client.js';
import { iconFor } from './scene.js';
import './picker.css';

const pageSize = 48;
const numberFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

export function Picker({
  plants,
  metric,
  onChoose,
  onClose,
  inline = false,
}: {
  plants: CatalogPlant[];
  metric: boolean;
  onChoose: (plant: CatalogPlant) => void;
  onClose: () => void;
  inline?: boolean;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const search = useMemo(() => createPlantSearchIndex(plants), [plants]);
  const categories = useMemo(
    () => [...new Set(plants.map((plant) => plant.category))].sort(),
    [plants],
  );
  const matches = useMemo(() => {
    const results = search(debouncedQuery);
    return category ? results.filter((plant) => plant.category === category) : results;
  }, [category, debouncedQuery, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setLimit(pageSize);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, [inline]);

  const content = (
    <>
      <header className="picker-heading">
        <h2 id={titleId}>Choose a plant</h2>
        <button
          type="button"
          className="picker-close"
          aria-label="Close plant picker"
          onClick={onClose}
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>
      <div className="picker-search">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          aria-label="Find a plant"
          placeholder="Find a plant"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </div>
      <div className="picker-categories" role="group" aria-label="Plant category">
        {['', ...categories].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === category}
            onClick={() => {
              setCategory(value);
              setLimit(pageSize);
            }}
          >
            {value ? categoryLabel(value) : 'All'}
          </button>
        ))}
      </div>
      <div className="picker-results">
        {matches.length === 0 ? (
          <p role="status">
            {plants.length ? 'No plants match your search.' : 'No plants available.'}
          </p>
        ) : (
          <ul className="picker-grid">
            {matches.slice(0, limit).map((plant) => {
              const missing = missingPlacement(plant);
              const spacing = plant.spacingCm ?? 0;
              const size = missing.includes('spacingCm')
                ? 'Spacing missing'
                : `${numberFormat.format(metric ? spacing : spacing / 2.54)} ${metric ? 'cm' : 'in'}`;
              const maturity = missing.includes('daysToMaturity')
                ? 'Maturity missing'
                : `${plant.daysToMaturity} days`;
              return (
                <li className="picker-card" key={plant.slug}>
                  <span className="picker-plant-icon" aria-hidden="true">
                    {iconFor(plant)}
                  </span>
                  <div className="picker-card-body">
                    <div>
                      <strong>{plant.commonName}</strong>
                      <small>
                        {size} · {maturity}
                      </small>
                      {Array.isArray(plant.yours) && plant.yours.length > 0 && (
                        <span className="picker-yours">Yours</span>
                      )}
                    </div>
                    {!missing.includes('spacingCm') && (
                      <button
                        type="button"
                        className="picker-add"
                        aria-label={`Choose ${plant.commonName}`}
                        onClick={() => onChoose(plant)}
                      >
                        <span>
                          <Plus size={19} aria-hidden="true" />
                        </span>
                      </button>
                    )}
                  </div>
                  {missing.length > 0 && (
                    <Link to="/plants/$slug" params={{ slug: plant.slug }} className="picker-edit">
                      Edit{' '}
                      {missing.length === 2
                        ? 'spacing and maturity'
                        : missing[0] === 'spacingCm'
                          ? 'spacing'
                          : 'maturity'}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {matches.length > limit && (
          <button type="button" className="picker-more" onClick={() => setLimit(limit + pageSize)}>
            Show more plants
          </button>
        )}
      </div>
    </>
  );

  if (inline)
    return (
      <section className="garden-picker picker-inline" aria-labelledby={titleId}>
        {content}
      </section>
    );

  return (
    <dialog
      ref={dialog}
      className="garden-picker picker-sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {content}
    </dialog>
  );
}
