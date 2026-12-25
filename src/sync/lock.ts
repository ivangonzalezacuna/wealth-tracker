/** Shared so background sync never races a save. */
let _busy = false;
let _onBusyChange: (() => void) | null = null;

export function onBusyChange(listener: () => void): void {
  _onBusyChange = listener;
}

export function isBusy(): boolean {
  return _busy;
}

export function setBusy(v: boolean): void {
  _busy = v;
  _onBusyChange?.();
}
