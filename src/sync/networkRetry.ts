const DELAYS_MS = [5_000, 15_000, 45_000];

export function createNetworkRetry(run: () => void) {
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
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
    exhausted: (): boolean => timer === undefined && attempts >= DELAYS_MS.length,
  };
}
