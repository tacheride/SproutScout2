import { memo } from 'react';

export function plantKind(plant: string) {
  const name = plant.toLowerCase();
  if (/tomato|lycopersicum|cherokee purple|cherokee-purple|🍅/.test(name)) return 'tomato';
  if (/radish|raphanus|beet|beta vulgaris|berry|strawberr|fragaria|🍓/.test(name)) return 'berry';
  if (/onion|garlic|leek|allium|shallot/.test(name)) return 'onion';
  if (/cucum|cucumis|zucchini|courgette|bean|peas?\b/.test(name)) return 'pod';
  if (/eggplant|aubergine|melongena/.test(name)) return 'aubergine';
  if (/pepper|capsicum|🌶/.test(name)) return 'pepper';
  if (/carrot|daucus|🥕/.test(name)) return 'carrot';
  if (/lettuce|lactuca|spinach|kale|cabbage|brassica|🥬/.test(name)) return 'greens';
  if (/squash|pumpkin|🎃/.test(name)) return 'squash';
  if (/flower|marigold|daisy|zinnia|cosmos|echinacea|celosia|helianthus|tagetes|🌼/.test(name))
    return 'flower';
  return 'herb';
}
type Kind = ReturnType<typeof plantKind>;
const colors: Record<Kind, string> = {
  onion: '#fff0c4',
  pod: '#acd954',
  aubergine: '#b78cea',
  tomato: '#fc714e',
  pepper: '#ff583a',
  carrot: '#ffa344',
  berry: '#e55276',
  greens: '#cbe778',
  squash: '#fbaa4c',
  flower: '#ffd763',
  herb: '#92d567',
};
function Rosette({ kind }: { kind: Kind }) {
  const flower = kind === 'flower';
  const shades = flower
    ? ['#bb5e19', '#eda22c', '#ffda63']
    : kind === 'greens'
      ? ['#5a823a', '#a3ce58', '#d4e680']
      : kind === 'herb'
        ? ['#20704d', '#46a35a', '#92d567']
        : ['#266348', '#46974b', '#87bd4f'];
  function leaves(n: number, length: number, layer: number) {
    return Array.from({ length: n }, (_, i) => {
      const l = length - (layer ? 0 : i % 3);
      return (
        <g key={i} transform={'rotate(' + ((i * 360) / n + layer * 24) + ')'}>
          <path
            d={`M0 1Q${-l * 0.72} -4 -2 ${2 - l}Q0 ${-l - 2} 3 ${2 - l}Q${l * 0.72} -4 0 1`}
            fill={shades[Math.min(2, layer + (i % 2))]}
            stroke="#23432b"
            strokeOpacity=".36"
            strokeWidth=".6"
          />
          <path d={'M0 0V' + (3 - l)} stroke="#fafbc3" opacity=".47" strokeWidth=".85" />
        </g>
      );
    });
  }
  return (
    <g stroke="none" pointerEvents="none">
      <ellipse cx="1" cy="3" rx="18" ry="17" fill="#102718" opacity=".34" />
      {leaves(flower ? 13 : 9, 20, 0)}
      {leaves(6, 13, 1)}
      {flower ? (
        <>
          <circle r="8" fill="#76431e" />
          <circle r="5" fill="#492a19" />
        </>
      ) : kind === 'herb' || kind === 'greens' ? (
        leaves(4, 8, 2)
      ) : kind === 'tomato' || kind === 'berry' ? (
        (kind === 'tomato'
          ? [
              [-6, 4, '#f36140'],
              [6, -5, '#ff7546'],
              [6, 7, '#d84330'],
            ]
          : [
              [-4, 4, '#e34e79'],
              [6, -3, '#ff6d89'],
            ]
        ).map(([x, y, c], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle cy="1" r="6.3" fill="#4f251f" opacity=".6" />
            <circle r="6" fill={String(c)} />
            <ellipse cx="-2.3" cy="-2" rx="1.8" ry="1.2" fill="#ffd0a2" opacity=".85" />
            <path d="M-3 0L0 -1 2 -4 2 -1 5 1 1 1 0 3Z" fill="#497336" />
          </g>
        ))
      ) : (
        <g transform="rotate(32)" fill={colors[kind]} stroke="#44341f" strokeWidth="1">
          {kind === 'squash' ? (
            <>
              <ellipse rx="13" ry="10" />
              <ellipse rx="6" ry="10" />
            </>
          ) : kind === 'onion' ? (
            <path d="M0-13C-2-5-11-5-10 4A10 9 0 0 0 10 4C11-5 2-5 0-13" />
          ) : kind === 'carrot' ? (
            <path d="M-8-6Q0-15 8-6L0 16Z" />
          ) : kind === 'pod' ? (
            <path d="M-6-13Q-16 12 4 13Q15 12 6 4L2-10Q1-16-6-13" />
          ) : kind === 'pepper' ? (
            <path d="M-9-6Q-3-15 7-9Q16-2-6 14Q-2 5-9-6" />
          ) : (
            <path d="M-6-6Q0-16 7-7Q6-2 10 3C16 18-13 18-9 4Z" />
          )}
          <path d="M-4-6L-3 1" stroke="#fff6bc" strokeWidth="2.5" strokeLinecap="round" />
        </g>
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
