import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { seedExamplePluginsIfNeeded } from '../electron/plugins/builtinExamples';
import {
  buildPluginThemeInitMarkup,
  injectPluginHtmlHead,
  isPluginAccentPreset,
} from '../electron/plugins/sdkRuntime';

describe('plugin theme init injection', () => {
  it('validates only the 3 retained accent presets safely', () => {
    expect(isPluginAccentPreset('sky')).toBe(true);
    expect(isPluginAccentPreset('indigo')).toBe(true);
    expect(isPluginAccentPreset('emerald')).toBe(true);
    expect(isPluginAccentPreset('amber')).toBe(false);
    expect(isPluginAccentPreset('rose')).toBe(false);
    expect(isPluginAccentPreset('violet')).toBe(false);
    expect(isPluginAccentPreset('invalid')).toBe(false);
    expect(isPluginAccentPreset(null)).toBe(false);
  });

  it('injects dark mode sky-accent theme markup and SDK script into <head>', () => {
    const markup = buildPluginThemeInitMarkup(true, 'sky');
    expect(markup).toContain('id="__desksill-init-theme"');
    expect(markup).toContain('#0f1117');
    expect(markup).toContain('#0ea5e9');
    expect(markup).toContain('color-scheme:dark');
    expect(markup).toContain("document.documentElement.classList.add('dark')");

    const html = '<!doctype html><html><head><title>Test</title></head><body>Hi</body></html>';
    const out = injectPluginHtmlHead(html, true, 'sky');
    expect(out.indexOf('__desksill-init-theme')).toBeGreaterThan(out.indexOf('<head>'));
    expect(out.indexOf('__desksill-init-theme')).toBeLessThan(out.indexOf('<title>'));
    expect(out).toContain('workbench-plugin://desksill-sdk/sdk.js');
  });

  it('injects light mode theme markup without dark class', () => {
    const markup = buildPluginThemeInitMarkup(false, 'sky');
    expect(markup).toContain('#f7f8fa');
    expect(markup).toContain('#0284c7');
    expect(markup).toContain('color-scheme:light');
    expect(markup).not.toContain("classList.add('dark')");
  });

  it('handles uppercase <HEAD>, missing <head>, and deduplicates existing sdk.js tag', () => {
    const upper = '<html><HEAD><meta charset="utf-8"></HEAD><body></body></html>';
    const upperOut = injectPluginHtmlHead(upper, true, 'sky');
    expect(upperOut).toContain('id="__desksill-init-theme"');
    expect(upperOut).toContain('workbench-plugin://desksill-sdk/sdk.js');

    const bare = '<div>Minimal plugin</div>';
    const bareOut = injectPluginHtmlHead(bare, true, 'emerald');
    expect(bareOut.startsWith('<style id="__desksill-init-theme">')).toBe(true);
    expect(bareOut).toContain('workbench-plugin://desksill-sdk/sdk.js');
    expect(bareOut).toContain('<div>Minimal plugin</div>');

    const withSdk =
      '<html><head><script src="workbench-plugin://__sdk/sdk.js"></script></head><body></body></html>';
    const dedupOut = injectPluginHtmlHead(withSdk, true, 'sky');
    expect(dedupOut).toContain('id="__desksill-init-theme"');
    expect(dedupOut).not.toContain('workbench-plugin://__sdk/sdk.js');
    expect(dedupOut.match(/workbench-plugin:\/\/desksill-sdk\/sdk\.js/g)).toHaveLength(1);
  });

  it('blends background seamlessly and marks widget mode when isWidget=true', () => {
    const darkHtml = '<!doctype html><html><head><title>Widget</title></head><body>OK</body></html>';
    const darkWidget = injectPluginHtmlHead(darkHtml, true, 'sky', true);
    expect(darkWidget).toContain("--bg-app:#181b25;");
    expect(darkWidget).toContain("dataset.desksillMode='widget'");
    expect(darkWidget).toContain('overflow-x:hidden');
    expect(darkWidget).toContain('workbench-plugin://desksill-sdk/sdk.js');

    const lightWidget = injectPluginHtmlHead(darkHtml, false, 'emerald', true);
    expect(lightWidget).toContain("--bg-app:#ffffff;");
    expect(lightWidget).toContain("dataset.desksillMode='widget'");
    expect(lightWidget).not.toContain("classList.add('dark')");
  });

  it('uses CSS variables and min-height:100% so dynamic theme toggles update the full canvas', () => {
    const fullMarkup = buildPluginThemeInitMarkup(false, 'sky', false);
    expect(fullMarkup).toContain('min-height:100%');
    expect(fullMarkup).toContain('background-color:var(--bg-app,#f7f8fa)');
    expect(fullMarkup).toContain('color:var(--text-primary,#171a23)');

    const widgetMarkup = buildPluginThemeInitMarkup(false, 'sky', true);
    expect(widgetMarkup).toContain('background-color:var(--bg-card,#ffffff)!important');
    expect(widgetMarkup).toContain('background:var(--border-strong,#d0d5dd)');
  });
});

describe('seedExamplePluginsIfNeeded upgrades', () => {
  it('upgrades legacy StudyDesk 1.0.0 and DeskSill 1.1.0/1.1.1/2.0.0 official examples to 2.1.0', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-seed-'));
    try {
      const pluginsRoot = path.join(tmpDir, 'plugins');
      const flashcardsDir = path.join(pluginsRoot, 'ebbinghaus-flashcards');
      const habitsDir = path.join(pluginsRoot, 'daily-micro-habits');
      fs.mkdirSync(flashcardsDir, { recursive: true });
      fs.mkdirSync(habitsDir, { recursive: true });
      fs.writeFileSync(path.join(pluginsRoot, '.examples-seeded'), 'seeded', 'utf-8');

      fs.writeFileSync(
        path.join(flashcardsDir, 'manifest.json'),
        JSON.stringify({
          id: 'ebbinghaus-flashcards',
          name: '艾宾浩斯闪卡',
          version: '1.0.0',
          author: 'StudyDesk Official',
          entry: 'index.html',
          permissions: ['storage', 'toast', 'theme', 'navigate'],
        }),
        'utf-8'
      );
      fs.writeFileSync(path.join(flashcardsDir, 'index.html'), '<html>old</html>', 'utf-8');

      fs.writeFileSync(
        path.join(habitsDir, 'manifest.json'),
        JSON.stringify({
          id: 'daily-micro-habits',
          name: '微习惯与喝水',
          version: '1.1.1',
          author: 'DeskSill Official',
          entry: 'index.html',
          widget: { defaultSpan: 6, defaultRows: 1 },
          permissions: ['storage', 'toast', 'theme', 'todos:write'],
        }),
        'utf-8'
      );
      fs.writeFileSync(path.join(habitsDir, 'index.html'), '<html>old</html>', 'utf-8');

      seedExamplePluginsIfNeeded(tmpDir);

      for (const id of ['ebbinghaus-flashcards', 'daily-micro-habits']) {
        const manifest = JSON.parse(
          fs.readFileSync(path.join(pluginsRoot, id, 'manifest.json'), 'utf-8')
        );
        const html = fs.readFileSync(path.join(pluginsRoot, id, 'index.html'), 'utf-8');
        expect(manifest.version).toBe('2.1.0');
        expect(manifest.author).toBe('DeskSill Official');
        expect(manifest.widget).toEqual({ defaultSpan: 6, defaultRows: 1 });
        expect(html).not.toMatch(/<select\b|<datalist\b|type=["']date["']/i);
        expect(html).toContain('html[data-desksill-mode="widget"]');
        expect(html).toContain('background: var(--bg-card, #ffffff) !important');
        expect(html).not.toContain('transition: all');
        expect(html).not.toContain('StudyDesk SDK');
        expect(html).not.toMatch(/https?:\/\//i);
        expect(html).not.toMatch(/\b(localStorage|sessionStorage)\b/);
        // Verify embedded inline script syntax parses cleanly
        const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
        expect(scriptMatch).not.toBeNull();
        expect(() => new Function(scriptMatch![1])).not.toThrow();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('leaves user-authored plugins untouched', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desksill-seed-'));
    try {
      const pluginsRoot = path.join(tmpDir, 'plugins');
      const flashcardsDir = path.join(pluginsRoot, 'ebbinghaus-flashcards');
      fs.mkdirSync(flashcardsDir, { recursive: true });
      fs.writeFileSync(path.join(pluginsRoot, '.examples-seeded'), 'seeded', 'utf-8');

      const customManifest = {
        id: 'ebbinghaus-flashcards',
        name: '我的魔改闪卡',
        version: '1.0.0',
        author: 'Custom User',
        entry: 'index.html',
        permissions: ['storage'],
      };
      fs.writeFileSync(
        path.join(flashcardsDir, 'manifest.json'),
        JSON.stringify(customManifest),
        'utf-8'
      );
      fs.writeFileSync(path.join(flashcardsDir, 'index.html'), '<html>custom</html>', 'utf-8');

      seedExamplePluginsIfNeeded(tmpDir);

      const afterManifest = JSON.parse(
        fs.readFileSync(path.join(flashcardsDir, 'manifest.json'), 'utf-8')
      );
      const afterHtml = fs.readFileSync(path.join(flashcardsDir, 'index.html'), 'utf-8');
      expect(afterManifest).toEqual(customManifest);
      expect(afterHtml).toBe('<html>custom</html>');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
