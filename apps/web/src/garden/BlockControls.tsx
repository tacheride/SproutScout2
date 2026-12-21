import { type ButtonHTMLAttributes } from 'react';
import { Plus } from 'lucide-react';
import { PlantArt } from '../PlantArt.js';

const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
export function dimensions(width: number, depth: number, metric: boolean) {
  const unit = metric ? 1 : 30.48;
  return (
    decimal.format(width / unit) + ' × ' + decimal.format(depth / unit) + (metric ? ' cm' : ' ft')
  );
}

export function span(width: number, metric: boolean) {
  return decimal.format(width / (metric ? 1 : 30.48)) + (metric ? ' cm' : ' ft');
}

export function label(index: number) {
  return 'Block ' + String.fromCharCode(65 + index);
}

export function Button({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={'block-button ' + (className ?? '')} {...props} />;
}

export function Plot({
  name,
  count,
  editing,
  width,
  ...props
}: {
  name: string | undefined;
  count: number;
  editing: boolean;
  width: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  if (!name) {
    return (
      <Button className="block-plot block-plot-empty" {...props}>
        <span className="block-add-icon">
          <Plus aria-hidden="true" />
        </span>
        {editing ? width : 'Add plan'}
      </Button>
    );
  }
  const cols = Math.ceil(Math.sqrt(count));
  return (
    <Button
      className="block-plot"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${Math.ceil(count / cols)}, minmax(0, 1fr))`,
      }}
      {...props}
    >
      {Array.from({ length: count }, (_, index) => (
        <PlantArt key={index} plant={name} />
      ))}
    </Button>
  );
}
