import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkPluginExternalRateLimit,
  resetPluginExternalRateLimit,
  validatePluginExternalUrl,
} from '../electron/plugins/externalUrlGuard';

describe('validatePluginExternalUrl', () => {
  it('accepts http and https URLs as web targets', () => {
    const res1 = validatePluginExternalUrl('https://www.notion.so/my-page');
    expect(res1).toEqual({
      ok: true,
      kind: 'web',
      protocol: 'https',
      url: 'https://www.notion.so/my-page',
    });

    const res2 = validatePluginExternalUrl('http://localhost:3000/docs');
    expect(res2).toEqual({
      ok: true,
      kind: 'web',
      protocol: 'http',
      url: 'http://localhost:3000/docs',
    });
  });

  it('accepts custom desktop app protocols as app targets', () => {
    for (const url of [
      'notion://www.notion.so/workspace',
      'obsidian://open?vault=Study',
      'vscode://file/E:/code/app.ts',
      'feishu://open',
    ]) {
      const res = validatePluginExternalUrl(url);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.kind).toBe('app');
      }
    }
  });

  it('blocks dangerous protocols', () => {
    const blocked = [
      'file:///C:/Windows/System32/cmd.exe',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'cmd://calc',
      'powershell://whoami',
      'ms-msdt:/id',
      'search-ms:query=secret',
      'workbench-plugin://demo/index.html',
    ];
    for (const url of blocked) {
      const res = validatePluginExternalUrl(url);
      expect(res.ok).toBe(false);
    }
  });

  it('rejects malformed, control-char, or oversized URLs', () => {
    expect(validatePluginExternalUrl('')).toMatchObject({ ok: false });
    expect(validatePluginExternalUrl('not-a-url')).toMatchObject({ ok: false });
    expect(validatePluginExternalUrl('https://example.com/\nfoo')).toMatchObject({ ok: false });
    expect(validatePluginExternalUrl(`https://example.com/${'a'.repeat(2050)}`)).toMatchObject({
      ok: false,
    });
  });
});

describe('checkPluginExternalRateLimit', () => {
  beforeEach(() => {
    resetPluginExternalRateLimit();
  });

  it('allows 5 calls within 10s, blocks the 6th, and recovers after window expires', () => {
    const t0 = 100_000;
    for (let i = 0; i < 5; i++) {
      expect(checkPluginExternalRateLimit('my-plugin', t0 + i * 100).ok).toBe(true);
    }
    expect(checkPluginExternalRateLimit('my-plugin', t0 + 1000).ok).toBe(false);
    // Different plugin has independent quota
    expect(checkPluginExternalRateLimit('other-plugin', t0 + 1000).ok).toBe(true);
    // After 10s window expires, quota resets
    expect(checkPluginExternalRateLimit('my-plugin', t0 + 10_500).ok).toBe(true);
  });
});
