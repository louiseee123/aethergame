/** Incremental ultimate damage, reconcilable on a watchdog/early finish without double damage. */
export function ultimateDamageSlice(total: number, applied: number, hp: number, lethal: boolean, index: number, count: number, sustained: boolean): number {
  let cumulative = sustained ? Math.round(total * (index + 1) / count) : (index === count - 1 ? total : 0);
  // Keep a lethal target in the beam until the cinematic's last contact.
  if (sustained && lethal && index < count - 1) cumulative = Math.min(cumulative, applied + Math.max(0, hp - 1));
  return Math.max(0, cumulative - applied);
}
