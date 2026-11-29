// Body measurements are stored metric (kg, cm) and converted for display.

export type UnitSystem = 'imperial' | 'metric';

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
export const G_PER_OZ = 28.349523125;

export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;

export function weightUnit(u: UnitSystem): string {
  return u === 'imperial' ? 'lb' : 'kg';
}

/** kg → number in the user's unit */
export function toDisplayWeight(kg: number, u: UnitSystem): number {
  return u === 'imperial' ? kgToLb(kg) : kg;
}

/** number in the user's unit → kg */
export function fromDisplayWeight(v: number, u: UnitSystem): number {
  return u === 'imperial' ? lbToKg(v) : v;
}

export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const totalIn = cm / CM_PER_IN;
  let ft = Math.floor(totalIn / 12);
  let inch = Math.round(totalIn - ft * 12);
  if (inch === 12) {
    ft += 1;
    inch = 0;
  }
  return { ft, inch };
}

export function ftInToCm(ft: number, inch: number): number {
  return (ft * 12 + inch) * CM_PER_IN;
}
