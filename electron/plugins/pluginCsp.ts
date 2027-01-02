export const SENSITIVE_READ_PERMISSIONS = new Set([
  'notes:read',
  'todos:read',
  'pomodoro:read',
  'checkin:read',
]);

export function hasSensitiveReadPermission(permissions: unknown): boolean {
  if (!Array.isArray(permissions)) return true;
  return permissions.some(
    (p) => typeof p === 'string' && SENSITIVE_READ_PERMISSIONS.has(p)
  );
}

export function buildPluginCsp(pluginId: string, hasSensitiveRead: boolean): string {
  // Underscores are invalid in CSP host-source syntax; 'self' already covers the plugin's own origin.
  const selfSources = pluginId.includes('_') ? "'self'" : `'self' workbench-plugin://${pluginId}`;
  const sdkOrigin = 'workbench-plugin://desksill-sdk';
  if (hasSensitiveRead) {
    return `default-src ${selfSources} ${sdkOrigin} data: blob: 'unsafe-inline'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self';`;
  }
  return `default-src ${selfSources} ${sdkOrigin} data: blob: 'unsafe-inline'; connect-src https:; media-src ${selfSources} data: blob: https:; img-src ${selfSources} data: blob: https:; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self';`;
}

export function isPluginHtmlEntryPath(filePath: string): boolean {
  return /\.html?$/i.test(filePath);
}

export function isPluginActiveDocPath(filePath: string): boolean {
  return /\.(?:html?|xhtml|svg|xml)$/i.test(filePath);
}
