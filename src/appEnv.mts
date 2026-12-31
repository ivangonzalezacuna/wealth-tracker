export type AppEnv = 'DEVELOPMENT' | 'PRODUCTION';

export function resolveAppEnv(input: {
  explicit?: string;
  netlifyContext?: string;
  devServer: boolean;
}): AppEnv {
  if (input.explicit) return input.explicit === 'DEVELOPMENT' ? 'DEVELOPMENT' : 'PRODUCTION';
  // Netlify sets CONTEXT on its builds; anything but production is a test deploy.
  const context = input.netlifyContext;
  if (input.devServer || (context && context !== 'production')) return 'DEVELOPMENT';
  return 'PRODUCTION';
}
