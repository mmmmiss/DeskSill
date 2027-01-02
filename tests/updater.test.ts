import { describe, expect, it } from 'vitest';
import { sanitizeUpdateSettings } from '../electron/config';
import {
  buildCandidateDownloadUrls,
  compareVersions,
  detectInstallKind,
  isAllowedDownloadUrl,
  isAllowedReleaseAssetUrl,
  parseGithubReleasePayload,
  parseLatestJsonPayload,
  parseSha256Sums,
  resolvePortableTargetFilename,
  selectAssetForInstallKind,
  selectConsensusManifest,
  selectConsensusSha256,
  shouldRunAutoCheck,
} from '../electron/services/updaterUtils';

describe('updaterUtils', () => {
  it('compares semantic versions accurately including multi-digit and prereleases', () => {
    expect(compareVersions('1.3.0', '1.2.0')).toBe(1);
    expect(compareVersions('v1.10.0', '1.2.0')).toBe(1);
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0);
    expect(compareVersions('v1.2.0', '1.2.1')).toBe(-1);
    expect(compareVersions('1.3.0', '1.3.0-beta.1')).toBe(1);
    expect(compareVersions('1.3.0-beta.2', '1.3.0-beta.1')).toBe(1);
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1);
  });

  it('enforces auto-check cooldown accurately', () => {
    const now = Date.parse('2026-12-28T12:00:00.000Z');
    const sixHours = 6 * 60 * 60 * 1000;
    expect(shouldRunAutoCheck(null, now, sixHours)).toBe(true);
    expect(shouldRunAutoCheck('invalid-date', now, sixHours)).toBe(true);
    expect(shouldRunAutoCheck('2026-12-28T10:00:00.000Z', now, sixHours)).toBe(false);
    expect(shouldRunAutoCheck('2026-12-28T06:00:00.000Z', now, sixHours)).toBe(true);
    expect(shouldRunAutoCheck('2026-12-27T00:00:00.000Z', now, sixHours)).toBe(true);
  });

  it('detects install kind for all desktop platforms and packaging modes', () => {
    expect(
      detectInstallKind({
        platform: 'win32',
        arch: 'x64',
        portableExecutableFile: 'D:\\Tools\\DeskSill-1.3.0-portable.exe',
        execPath: 'C:\\Temp\\app\\DeskSill.exe',
        fileExists: () => false,
      })
    ).toBe('win-portable');

    expect(
      detectInstallKind({
        platform: 'win32',
        arch: 'x64',
        execPath: 'C:\\Users\\demo\\AppData\\Local\\Programs\\DeskSill\\DeskSill.exe',
        fileExists: (p) => p.endsWith('Uninstall DeskSill.exe'),
      })
    ).toBe('win-setup');

    expect(
      detectInstallKind({
        platform: 'win32',
        arch: 'x64',
        execPath: 'D:\\Apps\\DeskSill\\DeskSill.exe',
        fileExists: () => false,
      })
    ).toBe('win-zip');

    expect(
      detectInstallKind({
        platform: 'darwin',
        arch: 'arm64',
        execPath: '/Applications/DeskSill.app/Contents/MacOS/DeskSill',
        fileExists: () => false,
      })
    ).toBe('mac-arm64');

    expect(
      detectInstallKind({
        platform: 'darwin',
        arch: 'x64',
        execPath: '/Applications/DeskSill.app/Contents/MacOS/DeskSill',
        fileExists: () => false,
      })
    ).toBe('mac-x64');

    expect(
      detectInstallKind({
        platform: 'linux',
        arch: 'x64',
        execPath: '/usr/bin/desksill',
        fileExists: () => false,
      })
    ).toBe('unsupported');
  });

  it('parses SHA256SUMS.txt and selects assets properly', () => {
    const hashA = 'a'.repeat(64);
    const hashB = 'b'.repeat(64);
    const sums = parseSha256Sums(`${hashA}  DeskSill-1.3.0-portable.exe\n${hashB} *./DeskSill-1.3.0-mac-arm64.zip`);
    expect(sums.get('DeskSill-1.3.0-portable.exe')).toBe(hashA);
    expect(sums.get('DeskSill-1.3.0-mac-arm64.zip')).toBe(hashB);

    const assets = [
      { name: 'DeskSill-1.3.0-portable.exe', size: 100, downloadUrl: 'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-portable.exe' },
      { name: 'DeskSill-1.3.0-Setup.exe', size: 120, downloadUrl: 'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-Setup.exe' },
      { name: 'DeskSill-1.3.0-win-x64.zip', size: 110, downloadUrl: 'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-win-x64.zip' },
      { name: 'DeskSill-1.3.0-mac-arm64.dmg', size: 130, downloadUrl: 'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-mac-arm64.dmg' },
      { name: 'DeskSill-1.3.0-mac-arm64.zip', size: 125, downloadUrl: 'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-mac-arm64.zip' },
      { name: 'DeskSill-1.3.0-mac-x64.dmg', size: 135, downloadUrl: 'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-mac-x64.dmg' },
    ];

    expect(selectAssetForInstallKind(assets, 'win-portable')?.name).toBe('DeskSill-1.3.0-portable.exe');
    expect(selectAssetForInstallKind(assets, 'win-setup')?.name).toBe('DeskSill-1.3.0-Setup.exe');
    expect(selectAssetForInstallKind(assets, 'win-zip')?.name).toBe('DeskSill-1.3.0-win-x64.zip');
    expect(selectAssetForInstallKind(assets, 'mac-arm64')?.name).toBe('DeskSill-1.3.0-mac-arm64.zip');
    expect(selectAssetForInstallKind(assets, 'mac-x64')?.name).toBe('DeskSill-1.3.0-mac-x64.dmg');
    expect(selectAssetForInstallKind(assets, 'unsupported')).toBeNull();
  });

  it('parses GitHub release API and latest.json payloads safely', () => {
    const ghPayload = {
      tag_name: 'v1.3.0',
      html_url: 'https://github.com/mmmmiss/DeskSill/releases/tag/v1.3.0',
      published_at: '2026-12-28T08:00:00Z',
      body: '## Highlights\n- Auto updater',
      assets: [
        {
          name: 'DeskSill-1.3.0-portable.exe',
          size: 200_000_000,
          browser_download_url:
            'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-portable.exe',
        },
        {
          name: 'SHA256SUMS.txt',
          size: 512,
          browser_download_url:
            'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/SHA256SUMS.txt',
        },
      ],
    };
    const parsedGh = parseGithubReleasePayload(ghPayload, 'win-portable');
    expect(parsedGh?.release.version).toBe('1.3.0');
    expect(parsedGh?.release.asset.name).toBe('DeskSill-1.3.0-portable.exe');
    expect(parsedGh?.sha256AssetUrl).toContain('SHA256SUMS.txt');

    const sha = 'f'.repeat(64);
    const latestJson = {
      version: '1.4.0',
      tag: 'v1.4.0',
      publishedAt: '2027-01-05T08:00:00Z',
      releaseUrl: 'https://github.com/mmmmiss/DeskSill/releases/tag/v1.4.0',
      releaseNotes: '- Faster plugin loading',
      assets: [
        {
          name: 'DeskSill-1.4.0-portable.exe',
          size: 205_000_000,
          sha256: sha,
          downloadUrl:
            'https://github.com/mmmmiss/DeskSill/releases/download/v1.4.0/DeskSill-1.4.0-portable.exe',
        },
      ],
    };
    const parsedManifest = parseLatestJsonPayload(latestJson, 'win-portable');
    expect(parsedManifest?.version).toBe('1.4.0');
    expect(parsedManifest?.asset.sha256).toBe(sha);
  });

  it('builds candidate download URLs and rejects untrusted hosts', () => {
    const validUrl =
      'https://github.com/mmmmiss/DeskSill/releases/download/v1.3.0/DeskSill-1.3.0-portable.exe';
    const autoUrls = buildCandidateDownloadUrls(validUrl, 'auto');
    expect(autoUrls[0].label).toBe('GitHub 直连');
    expect(autoUrls.length).toBeGreaterThan(1);

    const directUrls = buildCandidateDownloadUrls(validUrl, 'direct');
    expect(directUrls).toEqual([{ url: validUrl, label: 'GitHub 直连' }]);

    const mirrorUrls = buildCandidateDownloadUrls(validUrl, 'mirror');
    expect(mirrorUrls[0].label).toContain('镜像');
    expect(mirrorUrls[mirrorUrls.length - 1].url).toBe(validUrl);

    expect(buildCandidateDownloadUrls('https://evil.example.com/a.exe', 'auto')).toEqual([]);
    expect(buildCandidateDownloadUrls('http://github.com/a.exe', 'auto')).toEqual([]);
    expect(
      isAllowedDownloadUrl('https://github.com/attacker/DeskSill/releases/download/v1.3.0/a.exe')
    ).toBe(false);
    expect(
      isAllowedDownloadUrl('https://github.com/mmmmiss/other/releases/download/v1.3.0/a.exe')
    ).toBe(false);
    expect(
      isAllowedDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/123')
    ).toBe(false);
    expect(
      isAllowedDownloadUrl(
        'https://github.com/mmmmiss/DeskSill/releases/download/v1.0.0/../../other/a.exe'
      )
    ).toBe(false);
    expect(
      isAllowedDownloadUrl(
        'https://github.com/mmmmiss/DeskSill/releases/download/v1.0.0/%2e%2e/%2e%2e/other/a.exe'
      )
    ).toBe(false);
    expect(
      isAllowedDownloadUrl(
        'https://user:pass@github.com/mmmmiss/DeskSill/releases/download/v1.3.0/a.exe'
      )
    ).toBe(false);
    expect(
      isAllowedDownloadUrl('https://github.com/mmmmiss/DeskSill/releases/latest/download/latest.json')
    ).toBe(true);
    expect(
      isAllowedReleaseAssetUrl('https://github.com/mmmmiss/DeskSill/releases/tag/v1.3.0')
    ).toBe(false);
    expect(isAllowedReleaseAssetUrl(validUrl)).toBe(true);

    const evilGh = {
      tag_name: 'v1.5.0',
      html_url: 'https://github.com/mmmmiss/DeskSill/releases/tag/v1.5.0',
      published_at: '2026-12-28T08:00:00Z',
      body: 'tampered',
      assets: [
        {
          name: 'DeskSill-1.5.0-portable.exe',
          size: 100,
          browser_download_url:
            'https://github.com/attacker/DeskSill/releases/download/v1.5.0/DeskSill-1.5.0-portable.exe',
        },
      ],
    };
    expect(parseGithubReleasePayload(evilGh, 'win-portable')).toBeNull();

    const evilManifest = {
      version: '1.5.0',
      tag: 'v1.5.0',
      assets: [
        {
          name: 'DeskSill-1.5.0-portable.exe',
          size: 100,
          sha256: 'a'.repeat(64),
          downloadUrl:
            'https://github.com/attacker/DeskSill/releases/download/v1.5.0/DeskSill-1.5.0-portable.exe',
        },
      ],
    };
    expect(parseLatestJsonPayload(evilManifest, 'win-portable')).toBeNull();
  });

  it('requires mirror quorum for SHA-256 and manifests', () => {
    const h1 = 'a'.repeat(64);
    const h2 = 'b'.repeat(64);
    const h3 = 'c'.repeat(64);
    expect(selectConsensusSha256([h1, h2, h1.toUpperCase()], 2)).toBe(h1);
    expect(selectConsensusSha256([h1, h2, h3], 2)).toBeNull();
    expect(selectConsensusSha256([h1, h2], 2)).toBeNull();
    expect(selectConsensusSha256([h1, 'not-a-hash', null], 2)).toBeNull();

    const makeManifest = (version: string, sha256: string | null) => ({
      version,
      tag: `v${version}`,
      publishedAt: '2026-12-28T08:00:00Z',
      releaseUrl: 'https://github.com/mmmmiss/DeskSill/releases/tag/v1.4.2',
      releaseNotes: '',
      installKind: 'win-portable' as const,
      asset: {
        name: 'DeskSill-1.4.2-portable.exe',
        size: 100,
        downloadUrl:
          'https://github.com/mmmmiss/DeskSill/releases/download/v1.4.2/DeskSill-1.4.2-portable.exe',
        sha256,
      },
    });

    expect(
      selectConsensusManifest(
        [makeManifest('1.4.2', h1), makeManifest('1.4.2', h2), makeManifest('1.4.2', h1)],
        2
      )?.asset.sha256
    ).toBe(h1);
    expect(
      selectConsensusManifest([makeManifest('1.4.2', h1), makeManifest('1.4.2', h2)], 2)
    ).toBeNull();
    expect(
      selectConsensusManifest([makeManifest('1.4.2', null), makeManifest('1.4.2', null)], 2)
    ).toBeNull();
  });

  it('resolves portable target filenames preserving custom names', () => {
    expect(
      resolvePortableTargetFilename('D:\\Apps\\DeskSill-1.2.0-portable.exe', '1.3.0')
    ).toBe('D:\\Apps\\DeskSill-1.3.0-portable.exe');
    expect(resolvePortableTargetFilename('D:\\Apps\\DeskSill.exe', '1.3.0')).toBe(
      'D:\\Apps\\DeskSill.exe'
    );
  });

  it('sanitizes update settings safely', () => {
    expect(sanitizeUpdateSettings(undefined)).toEqual({
      autoCheck: true,
      skippedVersion: null,
      lastCheckedAt: null,
      downloadSource: 'auto',
    });
    expect(
      sanitizeUpdateSettings({
        autoCheck: false,
        skippedVersion: ' 1.3.1 ',
        lastCheckedAt: 'not-a-date',
        downloadSource: 'invalid',
      })
    ).toEqual({
      autoCheck: false,
      skippedVersion: '1.3.1',
      lastCheckedAt: null,
      downloadSource: 'auto',
    });
  });
});
