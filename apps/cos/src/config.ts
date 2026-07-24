export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required environment variable: ${name}`);
    console.error('See apps/cos/.env.example for the full list.');
    process.exit(1);
  }
  return value;
}

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

/** Console trace URL for a session. Workspace defaults to `default`. */
export function consoleUrl(sessionId: string): string {
  const workspace = optionalEnv('ANTHROPIC_WORKSPACE') ?? 'default';
  return `https://platform.claude.com/workspaces/${workspace}/sessions/${sessionId}`;
}
