const WALL_WIDTH = 13;
const COUNTER_WIDTH = 6;
const HLC_PATTERN = /^(\d{13}):(\d{6}):(.+)$/;

export interface HybridClockValue {
  wallMs: number;
  counter: number;
  deviceId: string;
}

export function formatHlc(value: HybridClockValue): string {
  return `${String(value.wallMs).padStart(WALL_WIDTH, '0')}:${String(value.counter).padStart(COUNTER_WIDTH, '0')}:${value.deviceId}`;
}

export function parseHlc(value: string): HybridClockValue {
  const match = HLC_PATTERN.exec(value);
  if (!match) throw new Error(`Invalid hybrid logical clock: ${value}`);
  return { wallMs: Number(match[1]), counter: Number(match[2]), deviceId: match[3] ?? '' };
}

export function tickHlc(previous: string | null, nowMs: number, deviceId: string): string {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0)
    throw new Error('Clock time must be a non-negative integer.');
  if (deviceId.length === 0) throw new Error('Device ID cannot be empty.');
  const last = previous === null ? null : parseHlc(previous);
  const wallMs = Math.max(nowMs, last?.wallMs ?? 0);
  const counter = last !== null && wallMs === last.wallMs ? last.counter + 1 : 0;
  if (counter >= 10 ** COUNTER_WIDTH) throw new Error('Hybrid logical clock counter overflow.');
  return formatHlc({ wallMs, counter, deviceId });
}

export function advanceHlc(
  local: string | null,
  observed: string,
  nowMs: number,
  deviceId: string,
): string {
  const remote = parseHlc(observed);
  const current = local === null ? null : parseHlc(local);
  const wallMs = Math.max(nowMs, current?.wallMs ?? 0, remote.wallMs);
  let counter = 0;
  if (current?.wallMs === wallMs && remote.wallMs === wallMs)
    counter = Math.max(current.counter, remote.counter) + 1;
  else if (current?.wallMs === wallMs) counter = current.counter + 1;
  else if (remote.wallMs === wallMs) counter = remote.counter + 1;
  if (counter >= 10 ** COUNTER_WIDTH) throw new Error('Hybrid logical clock counter overflow.');
  return formatHlc({ wallMs, counter, deviceId });
}
