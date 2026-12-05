/** Occasional barks measured in actual walking time, rather than time spent in menus or standing still. */
export class BoxerWalkingChatter {
  private remaining: number;

  constructor(private readonly random: () => number = Math.random) {
    this.remaining = this.interval(10, 18);
  }

  private interval(min: number, max: number): number {
    return min + (max - min) * this.random();
  }

  public update(dt: number, walking: boolean, speak: () => number): void {
    if (!walking || dt <= 0) return;
    this.remaining -= dt;
    if (this.remaining > 0) return;
    // If a higher-priority line is already playing, try again after a short beat.
    this.remaining = speak() > 0 ? this.interval(24, 40) : 2;
  }
}
