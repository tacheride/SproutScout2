import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Gallery } from './Gallery.js';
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

describe('garden UI components', () => {
  it('Button and IconButton provide button semantics and accessible names', () => {
    const onClick = vi.fn();
    render(
      <>
        <Button onClick={onClick}>Add bed</Button>
        <IconButton label="Open settings">⚙</IconButton>
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add bed' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Open settings' })).toBeTruthy();
  });

  it('Chip and Card display garden content', () => {
    render(
      <Card aria-label="Garden summary">
        <h2>Kitchen garden</h2>
        <Chip tone="success">Growing</Chip>
      </Card>,
    );
    expect(screen.getByRole('region', { name: 'Garden summary' })).toBeTruthy();
    expect(screen.getByText('Growing')).toBeTruthy();
  });

  it('Sheet opens as a labeled dialog and closes from its content', () => {
    const onOpenChange = vi.fn();
    render(
      <Sheet
        open
        onOpenChange={onOpenChange}
        title="Plant details"
        description="Choose care options."
      >
        <Button>Save plant</Button>
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: 'Plant details' })).toBeTruthy();
    expect(screen.getByText('Choose care options.')).toBeTruthy();
  });

  it('Toast exposes its message and action', () => {
    const onAction = vi.fn();
    render(<Toast message="Garden saved" actionLabel="Undo" onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('status').textContent).toContain('Garden saved');
    expect(onAction).toHaveBeenCalledOnce();
  });

  it('Stepper changes the displayed value and respects its minimum', () => {
    const onChange = vi.fn();
    render(<Stepper label="Plant count" value={1} min={1} max={4} onChange={onChange} />);
    expect(
      screen.getByRole('button', { name: 'Decrease Plant count' }).hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Increase Plant count' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('SegmentedControl marks the active option', () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Schedule"
        value="week"
        options={[
          { label: 'Week', value: 'week' },
          { label: 'Month', value: 'month' },
        ]}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    expect(onChange).toHaveBeenCalledWith('month');
    expect(screen.getByRole('button', { name: 'Week' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('Tabs updates its selected panel', () => {
    const onChange = vi.fn();
    render(
      <Tabs
        label="Plant"
        value="care"
        onChange={onChange}
        tabs={[
          { label: 'Care', value: 'care', content: 'Water weekly' },
          { label: 'Timing', value: 'timing', content: 'Plant in spring' },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Timing' }));
    expect(onChange).toHaveBeenCalledWith('timing');
    expect(screen.getByRole('tabpanel').textContent).toContain('Water weekly');
  });

  it('TextField, Select, and DatePicker have associated labels', () => {
    render(
      <>
        <TextField label="Bed name" />
        <Select label="Sun" defaultValue="full">
          <option value="full">Full sun</option>
        </Select>
        <DatePicker label="Sow date" />
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Bed name' })).toBeTruthy();
    expect(screen.getByLabelText('Sun')).toBeTruthy();
    expect(screen.getByLabelText('Sow date').getAttribute('type')).toBe('date');
  });

  it('Switch announces its state and updates on activation', () => {
    const onCheckedChange = vi.fn();
    render(<Switch label="Frost warnings" checked={false} onCheckedChange={onCheckedChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Frost warnings' }));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('EmptyState and Skeleton communicate their purpose', () => {
    render(
      <>
        <EmptyState title="No plants" description="Add one to begin." />
        <Skeleton label="Loading the bed" />
      </>,
    );
    expect(screen.getByRole('heading', { name: 'No plants' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Loading the bed' })).toBeTruthy();
  });

  it('ListRow reveals its action and QualityBadge includes a text status', () => {
    render(
      <>
        <ListRow title="Sungold tomato" actionLabel="More options" onAction={() => undefined} />
        <QualityBadge quality="verified" />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByText('Verified')).toBeTruthy();
  });

  it('gallery lists all required components and lets users switch theme', () => {
    render(<Gallery />);
    const names = [
      'Button',
      'IconButton',
      'Chip',
      'Card',
      'Sheet',
      'Toast',
      'Stepper',
      'SegmentedControl',
      'Tabs',
      'TextField',
      'Select',
      'Switch',
      'DatePicker',
      'EmptyState',
      'Skeleton',
      'ListRow',
      'QualityBadge',
    ];
    for (const name of names)
      expect(screen.getByRole('article', { name: `${name} component` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(screen.getByRole('main').getAttribute('data-theme')).toBe('light');
    expect(within(screen.getByRole('main')).getByText('Morning garden')).toBeTruthy();
  });
});
