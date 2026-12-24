import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * electron-builder afterPack hook:
 * On macOS unsigned open-source builds (no paid Apple Developer certificate),
 * applies Apple's native ad-hoc signature (`codesign --force --deep --sign -`)
 * BEFORE creating DMG/ZIP so Apple Silicon (M1/M2/M3/M4) Macs never crash with
 * `Code Signature Invalid` once Gatekeeper quarantine is cleared.
 */
export default async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin' || process.platform !== 'darwin') {
    return;
  }
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  console.log(`[afterPack] Ad-hoc signing macOS bundle: ${appPath}`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {
    stdio: 'inherit',
  });
}
