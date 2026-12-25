import { t } from './i18n';

const ENV_LABEL: string = import.meta.env.VITE_APP_ENV || 'PRODUCTION';

export function isDevelopment(): boolean {
  return ENV_LABEL === 'DEVELOPMENT';
}

export function logEnvironment(): void {
  console.info('[wealth-tracker] env=%s', ENV_LABEL);
}

export function injectEnvBanner(): void {
  if (!isDevelopment()) return;

  if (!document.title.startsWith('[DEV]')) {
    document.title = `[DEV] ${document.title}`;
  }

  if (document.getElementById('env-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'env-banner';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-label', t.misc.devBannerLabel);
  banner.textContent = t.misc.devBanner;
  document.body.prepend(banner);
}
