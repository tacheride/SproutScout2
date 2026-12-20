import {
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  useState,
} from 'react';
import { Drawer } from 'vaul';

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  return <button className={`ss-button ss-button--${variant} ${className}`} {...props} />;
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
}

export function IconButton({ label, className = '', ...props }: IconButtonProps) {
  return <button aria-label={label} className={`ss-icon-button ${className}`} {...props} />;
}

export function Chip({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  return <span className={`ss-chip ss-chip--${tone}`}>{children}</span>;
}

export function Card({ className = '', ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={`ss-card ${className}`} {...props} />;
}

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  snapPoints?: (number | string)[];
  children: ReactNode;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  snapPoints = [0.5, 0.9],
  children,
}: SheetProps) {
  const [activeSnapPoint, setActiveSnapPoint] = useState<number | string | null>(
    snapPoints[0] ?? null,
  );
  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      snapPoints={snapPoints}
      activeSnapPoint={activeSnapPoint}
      setActiveSnapPoint={setActiveSnapPoint}
      modal
    >
      <Drawer.Portal>
        <Drawer.Overlay className="ss-sheet-overlay" />
        <Drawer.Content className="ss-sheet">
          <Drawer.Handle className="ss-sheet-handle" />
          <Drawer.Title className="ss-sheet-title">{title}</Drawer.Title>
          {description && (
            <Drawer.Description className="ss-muted">{description}</Drawer.Description>
          )}
          <div className="ss-sheet-body">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export function Toast({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <div className="ss-toast" role="status" aria-live="polite">
      <span>{message}</span>
      {actionLabel && onAction && (
        <Button variant="quiet" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
      {onDismiss && (
        <IconButton label="Dismiss notification" onClick={onDismiss}>
          ×
        </IconButton>
      )}
    </div>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <div className="ss-stepper">
      <span>{label}</span>
      <div className="ss-stepper-controls">
        <IconButton
          label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          −
        </IconButton>
        <output aria-live="polite" aria-label={`${label} value`}>
          {value}
        </output>
        <IconButton
          label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          +
        </IconButton>
      </div>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { label: string; value: T }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="ss-segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          variant={option.value === value ? 'secondary' : 'quiet'}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({
  label,
  value,
  tabs,
  onChange,
}: {
  label: string;
  value: T;
  tabs: readonly { label: string; value: T; content: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const selected = tabs.find((tab) => tab.value === value) ?? tabs[0];
  const tabSetId = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return (
    <div className="ss-tabs">
      <div className="ss-tab-list" role="tablist" aria-label={label}>
        {tabs.map((tab, index) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            id={`${tabSetId}-${tab.value}-tab`}
            aria-controls={`${tabSetId}-${tab.value}-panel`}
            aria-selected={value === tab.value}
            tabIndex={value === tab.value ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              const direction = event.key === 'ArrowRight' ? 1 : -1;
              const nextIndex = (index + direction + tabs.length) % tabs.length;
              const nextTab = tabs[nextIndex];
              if (nextTab) {
                event.currentTarget.parentElement
                  ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                  [nextIndex]?.focus();
                onChange(nextTab.value);
              }
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {selected && (
        <div
          role="tabpanel"
          id={`${tabSetId}-${selected.value}-panel`}
          aria-labelledby={`${tabSetId}-${selected.value}-tab`}
          tabIndex={0}
        >
          {selected.content}
        </div>
      )}
    </div>
  );
}

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function TextField({ label, hint, error, id, className = '', ...props }: TextFieldProps) {
  const inputId = id ?? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const helpId = `${inputId}-help`;
  return (
    <div className="ss-field">
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        className={`ss-input ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? helpId : undefined}
        {...props}
      />
      {(hint || error) && (
        <span id={helpId} className={error ? 'ss-error' : 'ss-muted'}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}

export function Select({
  label,
  id,
  children,
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const selectId = id ?? `select-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className="ss-field">
      <label htmlFor={selectId}>{label}</label>
      <select id={selectId} className={`ss-input ${className}`} {...props}>
        {children}
      </select>
    </div>
  );
}

export function Switch({
  label,
  checked,
  onCheckedChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="ss-switch-row"
      onClick={() => onCheckedChange(!checked)}
    >
      <span>{label}</span>
      <span className="ss-switch" aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

export function DatePicker({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = props.id ?? `date-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className="ss-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="date" className="ss-input" {...props} />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="ss-empty">
      <span aria-hidden="true">🌱</span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Skeleton({
  label = 'Loading content',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={`ss-skeleton ${className}`} role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ListRow({
  title,
  subtitle,
  actionLabel = 'More actions',
  children,
  onAction,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  children?: ReactNode;
  onAction?: () => void;
}) {
  const [actionsOpen, setActionsOpen] = useState(false);
  return (
    <div
      className={`ss-list-row ${actionsOpen ? 'is-open' : ''}`}
      onTouchStart={(event) => {
        event.currentTarget.dataset.touchX = String(event.touches[0]?.clientX ?? 0);
      }}
      onTouchEnd={(event) => {
        const start = Number(event.currentTarget.dataset.touchX ?? 0);
        if (start - (event.changedTouches[0]?.clientX ?? start) > 36) setActionsOpen(true);
      }}
    >
      <div className="ss-list-copy">
        <strong>{title}</strong>
        {subtitle && <span>{subtitle}</span>}
      </div>
      {children}
      <Button
        variant="quiet"
        aria-expanded={actionsOpen}
        onClick={() => setActionsOpen(!actionsOpen)}
      >
        {actionLabel}
      </Button>
      {actionsOpen && onAction && (
        <Button variant="secondary" onClick={onAction}>
          Edit
        </Button>
      )}
    </div>
  );
}

export function QualityBadge({
  quality,
}: {
  quality: 'verified' | 'source' | 'derived' | 'missing';
}) {
  const labels = {
    verified: 'Verified',
    source: 'From source',
    derived: 'Estimated',
    missing: 'Not available',
  };
  return (
    <span className={`ss-quality ss-quality--${quality}`}>
      <span aria-hidden="true">
        {quality === 'verified'
          ? '✓'
          : quality === 'source'
            ? '↗'
            : quality === 'derived'
              ? '~'
              : '?'}
      </span>
      {labels[quality]}
    </span>
  );
}

export type { ReactNode };
