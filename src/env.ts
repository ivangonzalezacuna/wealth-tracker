const ENV_LABEL: string = import.meta.env.VITE_APP_ENV || 'PRODUCTION';

export function isDevelopment(): boolean {
  return ENV_LABEL === 'DEVELOPMENT';
}

export function logEnvironment(): void {
  console.info('[wealth-tracker] env=%s', ENV_LABEL);
}

export function markDevelopment(): void {
  if (!isDevelopment()) return;

  if (!document.title.startsWith('[DEV]')) {
    document.title = `[DEV] ${document.title}`;
  }

  // The stylesheet draws the line and the label from this.
  document.documentElement.dataset.env = 'development';
}
