/**
 * Global simulation time scale: hit-stop (a few frozen frames on heavy impacts) and brief slow-motion for finishers.
 * The game loop multiplies its frame delta by `TimeScale.value`, so rig animation, VFX and the camera all freeze together
 * while real-time UI / timers keep running.
 */
export const TimeScale = {
  value: 1,
  /** simulated seconds advanced by the latest rendered frame (already scaled + clamped); set by the game loop */
  frameDt: 1 / 60,
  /** multiplier for real-time watchdogs of staged animations (dev harnesses that single-step the simulation raise it) */
  watchdog: 1,
  _timer: 0 as unknown as ReturnType<typeof setTimeout>,
  _until: 0,

  /** Freeze (almost) everything for `ms` milliseconds. Overlapping requests keep the longer one. */
  hitStop(ms: number, scale = 0.03): void {
    this.slowMo(scale, Math.min(180, ms));
  },

  slowMo(scale: number, ms: number): void {
    const until = performance.now() + ms;
    if (until < this._until && this.value <= scale) return;
    this._until = until;
    this.value = scale;
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this.value = 1;
      this._until = 0;
    }, ms);
  },

  reset(): void {
    clearTimeout(this._timer);
    this.value = 1;
    this._until = 0;
  },
};
