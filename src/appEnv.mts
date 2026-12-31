export type AppEnv = 'DEVELOPMENT' | 'PRODUCTION';

export function resolveAppEnv(input: {
  explicit?: string;
  netlifyContext?: string;
  devServer: boolean;
}): AppEnv {
  if (input.explicit) return input.explicit === 'DEVELOPMENT' ? 'DEVELOPMENT' : 'PRODUCTION';
  const context = input.netlifyContext;
  if (input.devServer || (context && context !== 'production')) return 'DEVELOPMENT';
  return 'PRODUCTION';
}
