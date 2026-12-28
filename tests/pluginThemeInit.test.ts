import { describe, expect, it } from 'vitest';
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
    expect(out).toContain('workbench-plugin://__sdk/sdk.js');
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
    expect(upperOut).toContain('workbench-plugin://__sdk/sdk.js');

    const bare = '<div>Minimal plugin</div>';
    const bareOut = injectPluginHtmlHead(bare, true, 'emerald');
    expect(bareOut.startsWith('<style id="__desksill-init-theme">')).toBe(true);
    expect(bareOut).toContain('workbench-plugin://__sdk/sdk.js');
    expect(bareOut).toContain('<div>Minimal plugin</div>');

    const withSdk =
      '<html><head><script src="workbench-plugin://__sdk/sdk.js"></script></head><body></body></html>';
    const dedupOut = injectPluginHtmlHead(withSdk, true, 'sky');
    expect(dedupOut).toContain('id="__desksill-init-theme"');
    expect(dedupOut.match(/workbench-plugin:\/\/__sdk\/sdk\.js/g)).toHaveLength(1);
  });

  it('blends background seamlessly and marks widget mode when isWidget=true', () => {
    const darkHtml = '<!doctype html><html><head><title>Widget</title></head><body>OK</body></html>';
    const darkWidget = injectPluginHtmlHead(darkHtml, true, 'sky', true);
    expect(darkWidget).toContain("--bg-app:#181b25;");
    expect(darkWidget).toContain("dataset.desksillMode='widget'");
    expect(darkWidget).toContain('overflow-x:hidden');
    expect(darkWidget).toContain('workbench-plugin://__sdk/sdk.js');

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
