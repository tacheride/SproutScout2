export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const CM_PER_INCH = 2.54;
const GRAMS_PER_OUNCE = 28.349523125;
const OUNCES_PER_POUND = 16;

export function cmToInches(cm: number): number {
  return cm / CM_PER_INCH;
}

export function inchesToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

export function formatLength(cm: number): string {
  const totalTenths = Math.round(cmToInches(cm) * 10);
  const totalInches = Math.max(0, totalTenths) / 10;
  const feet = Math.floor(totalInches / 12);
  const inches = Number((totalInches - feet * 12).toFixed(1));
  const inchText = Number.isInteger(inches) ? String(inches) : inches.toFixed(1);
  return `${feet} ft ${inchText} in`;
}

export function parseLength(input: string): Result<number> {
  const value = input.trim().toLowerCase();
  const feetAndInches = /^(\d+(?:\.\d+)?)\s*(?:'|ft)\s*(\d+(?:\.\d+)?)?\s*(?:"|in)?$/.exec(value);
  if (feetAndInches) {
    const feet = Number(feetAndInches[1]);
    const inches = Number(feetAndInches[2] ?? 0);
    if (inches >= 12)
      return { ok: false, error: 'Inches must be less than 12 when feet are provided.' };
    return { ok: true, value: inchesToCm(feet * 12 + inches) };
  }
  const inchesOnly = /^(\d+(?:\.\d+)?)\s*(?:"|in)$/.exec(value);
  if (inchesOnly) return { ok: true, value: inchesToCm(Number(inchesOnly[1])) };
  const feetOnly = /^(\d+(?:\.\d+)?)\s*ft$/.exec(value);
  if (feetOnly) return { ok: true, value: inchesToCm(Number(feetOnly[1]) * 12) };
  return { ok: false, error: "Enter a measurement such as 4'2, 50 in, or 4.5 ft." };
}

export function cToF(celsius: number): number {
  return (celsius * 9) / 5 + 32;
}

export function fToC(fahrenheit: number): number {
  return ((fahrenheit - 32) * 5) / 9;
}

export function gToLbOz(grams: number): { pounds: number; ounces: number } {
  const totalOunces = Math.max(0, Math.round((grams / GRAMS_PER_OUNCE) * 10) / 10);
  const pounds = Math.floor(totalOunces / OUNCES_PER_POUND);
  return { pounds, ounces: Number((totalOunces - pounds * OUNCES_PER_POUND).toFixed(1)) };
}

export function formatWeight(grams: number): string {
  const { pounds, ounces } = gToLbOz(grams);
  const ounceText = Number.isInteger(ounces) ? String(ounces) : ounces.toFixed(1);
  return `${pounds} lb ${ounceText} oz`;
}
