import { memo } from 'react';

export function plantKind(plant: string) {
  const name = plant.toLowerCase();
  if (/tomato|lycopersicum|cherokee purple|cherokee-purple|🍅/.test(name)) return 'tomato';
  if (/radish|beet|berry|strawberr|🍓/.test(name)) return 'berry';
  if (/pepper|capsicum|🌶/.test(name)) return 'pepper';
  if (/carrot|🥕/.test(name)) return 'carrot';
  if (/lettuce|spinach|kale|cabbage|brassica|🥬/.test(name)) return 'greens';
  if (/squash|pumpkin|🎃/.test(name)) return 'squash';
  if (/flower|marigold|daisy|🌼/.test(name)) return 'flower';
  return 'herb';
}
type Kind = ReturnType<typeof plantKind>;
const colors: Record<Kind, string> = {
  tomato: '#fc714e',
  pepper: '#ff583a',
  carrot: '#ffa344',
  berry: '#e55276',
  greens: '#cbe778',
  squash: '#fbaa4c',
  flower: '#ffd763',
  herb: '#8cca61',
};
function Rosette({ kind }: { kind: Kind }) {
  const leaf = kind === 'greens' || kind === 'herb',
    flower = kind === 'flower';
  return (
    <g stroke="none" pointerEvents="none">
      <ellipse cy="2" rx="17" ry="17" fill="#102718" opacity=".35" />
      {Array.from({ length: 9 }, (_, i) => (
        <g key={i} transform={'rotate(' + i * 40 + ')'}>
          <path
            d="M0 2Q-13 -7 -3 -18Q0 -22 4 -17Q12 -6 0 2"
            fill={
              flower
                ? i % 2
                  ? '#e59c2c'
                  : '#ffd362'
                : kind === 'greens'
                  ? i % 2
                    ? '#608f36'
                    : '#a5c955'
                  : i % 2
                    ? '#38864d'
                    : '#62aa49'
            }
            stroke="#264526"
            strokeOpacity=".38"
            strokeWidth=".7"
          />
          <path d="M0 0L0 -15" stroke="#e6fab9" opacity=".52" strokeWidth=".8" />
        </g>
      ))}
      {leaf ? (
        Array.from({ length: 5 }, (_, i) => (
          <path
            key={i}
            transform={'rotate(' + (i * 72 + 22) + ')'}
            d="M0 3Q-10 -6 0 -12Q11 -6 0 3"
            fill={i % 2 ? colors[kind] : '#a4d970'}
            stroke="#537839"
            strokeWidth=".7"
          />
        ))
      ) : flower ? (
        <circle r="8" fill="#664425" />
      ) : (
        [
          [5, -7],
          [-6, 3],
          [7, 7],
        ].map(([x, y], i) => (
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            <circle cy="1" r="6.8" fill="#421d1d" opacity=".56" />
            <circle r="6.2" fill={colors[kind]} />
            <ellipse cx="-2.3" cy="-2" rx="1.7" ry="1.2" fill="#fff1ba" opacity=".8" />
            <path d="M-3 0L0 -1 2 -4 2 -1 5 1 1 1 0 3Z" fill="#497336" />
          </g>
        ))
      )}
    </g>
  );
}
export const PlantSymbols = memo(function PlantSymbols({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  return (
    <>
      {(Object.keys(colors) as Kind[]).map((kind) => (
        <symbol key={kind} id={id + '-' + kind} viewBox="-21 -21 42 42">
          {compact ? (
            <g stroke="none">
              <path fill="#76aa54" d="M0 1Q-19 4-17-12Q-3-15 0 1Q3-15 17-12Q19 4 0 1" />
              <path fill={colors[kind]} d="M0-4C-16-13-20 13 0 16C20 13 16-13 0-4" />
              <path fill="#fff8c5" d="M-10 5Q-10-2-4-1L-7 5Z" />
            </g>
          ) : (
            <Rosette kind={kind} />
          )}
        </symbol>
      ))}
    </>
  );
});
export const PlantArt = memo(function PlantArt({
  plant,
  size = 40,
}: {
  plant: string;
  size?: number;
}) {
  return (
    <svg
      className="plant-art"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="-21 -21 42 42"
    >
      <Rosette kind={plantKind(plant)} />
    </svg>
  );
});
