import { PlantSymbols } from '../PlantArt.js';

export function YardDefs() {
  return (
    <defs>
      <PlantSymbols id="yard-crop" />
      <pattern id="lawn" width="43" height="41" patternUnits="userSpaceOnUse">
        <path
          d="M4 9l-2-4m2 4 2-3m18 26-3-4m3 4 1-3M36 16l-1-3 2 2"
          stroke="#a3d788"
          opacity=".24"
          strokeWidth="1.25"
        />
      </pattern>
      <pattern id="earth" width="24" height="25" patternUnits="userSpaceOnUse">
        <rect width="24" height="25" fill="#603d2b" />
        <path
          d="M3 7l2 -1M14 18l2 1M19 4l1 1M5 21h1"
          stroke="#996746"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </pattern>
      <pattern id="pavers" width="38" height="38" patternUnits="userSpaceOnUse">
        <rect width="38" height="38" fill="#a18a60" />
        {[0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x={(i % 2) * 19 + 1}
            y={Math.floor(i / 2) * 19 + 1}
            width="17"
            height="17"
            rx="3"
            fill={i === 1 || i === 2 ? '#d1bc91' : '#cbb38b'}
          />
        ))}
      </pattern>
      <pattern id="shingles" width="24" height="16" patternUnits="userSpaceOnUse">
        <rect width="24" height="16" fill="#ad5941" />
        <path d="M0 0H24M0 8H24M12 0V8M0 8V16" stroke="#783f32" strokeWidth="1.5" />
        <path d="M0 2H24M0 10H24" stroke="#d88b63" />
      </pattern>
      <radialGradient id="canopy">
        <stop stopColor="#98bc4d" />
        <stop offset="1" stopColor="#255336" />
      </radialGradient>
      <symbol id="tree-crown" viewBox="-50 -50 100 100">
        {Array.from({ length: 11 }, (_, i) => (
          <g key={i} transform={'rotate(' + (i * 360) / 11 + ')'}>
            <ellipse cy="-27" rx="15" ry="20" fill={i % 2 ? '#39774a' : '#498949'} />
            <path d="M0 -12Q-19 -24 0 -41Q17 -27 0 -12" fill={i % 2 ? '#649e42' : '#80b447'} />
            <path d="M0 -13V-35" stroke="#b6ce76" strokeWidth="1.6" />
          </g>
        ))}
        <use href="#yard-crop-herb" x="-30" y="-30" width="60" height="60" />
      </symbol>
    </defs>
  );
}

// Decorative edge planting stays outside the yard's interactive coordinates.
export function GardenEdge({ bottom = false }: { bottom?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={'garden-edge' + (bottom ? ' bottom' : '')}
      viewBox="0 0 360 24"
      preserveAspectRatio="none"
    >
      {Array.from({ length: 16 }, (_, i) => {
        const size = 30 + (i % 4) * 3;
        return (
          <use
            key={i}
            href={
              '#yard-crop-' + (i % (bottom ? 5 : 4) === 0 ? 'flower' : i % 3 ? 'herb' : 'greens')
            }
            x={i * 25 - 25}
            y={-size / 2 + Math.sin(i) * 4}
            width={size}
            height={size}
            transform={'rotate(' + i * 29 + ' ' + (i * 25 - 25 + size / 2) + ' 0)'}
          />
        );
      })}
    </svg>
  );
}
