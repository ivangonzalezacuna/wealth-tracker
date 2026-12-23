const DELAYS_MS = [5_000, 15_000, 45_000];

/** Retries after a lost connection, waiting longer each time until `stop()`. */
export function createNetworkRetry(run: () => void) {
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    /** One failure is reported several times, so a pending retry is left alone. */
    schedule(): void {
      if (timer !== undefined || attempts >= DELAYS_MS.length) return;
      timer = setTimeout(() => {
        timer = undefined;
        run();
      }, DELAYS_MS[attempts++]);
    },
    stop(): void {
      clearTimeout(timer);
      timer = undefined;
      attempts = 0;
    },
    active: (): boolean => attempts > 0,
    /** True once the last retry has run and failed. */
    exhausted: (): boolean => timer === undefined && attempts >= DELAYS_MS.length,
  };
}
