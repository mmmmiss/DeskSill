import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DndStatus } from '../../src/types/workbench';
import { writeFileAtomicSync } from '../utils/atomicWrite';

const FRIENDLY_PROCESS_NAMES: Record<string, string> = {
  wechat: '微信',
  wechatappex: '微信',
  weixin: '微信',
  qq: 'QQ',
  tim: 'TIM',
  feishu: '飞书',
  lark: '飞书',
  dingtalk: '钉钉',
  wemeetapp: '腾讯会议',
  telegram: 'Telegram',
  discord: 'Discord',
  slack: 'Slack',
  msedge: 'Edge',
  chrome: 'Chrome',
  firefox: 'Firefox',
  brave: 'Brave',
  opera: 'Opera',
  cloudmusic: '网易云音乐',
  qqmusic: 'QQ音乐',
  kugou: '酷狗音乐',
  potplayer: 'PotPlayer',
  potplayermini64: 'PotPlayer',
  vlc: 'VLC',
  spotify: 'Spotify',
  system: '系统提示音',
  systemsounds: '系统提示音',
  idle: '系统提示音',
};

export function mapProcessToFriendlyName(rawName: string, isSystemSounds = false): string {
  if (isSystemSounds) return '系统提示音';
  const cleaned = rawName.trim().replace(/\.exe$/i, '');
  if (!cleaned) return '系统提示音';
  const lower = cleaned.toLowerCase();
  if (FRIENDLY_PROCESS_NAMES[lower]) {
    return FRIENDLY_PROCESS_NAMES[lower];
  }
  return cleaned;
}

export function normalizeExcludePids(pids: number[]): number[] {
  const unique = new Set<number>();
  for (const pid of pids) {
    if (Number.isInteger(pid) && pid > 0) {
      unique.add(pid);
    }
  }
  return Array.from(unique);
}

export function parseRecoveryFile(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as { sessionIds?: unknown };
    if (!parsed || !Array.isArray(parsed.sessionIds)) return [];
    return parsed.sessionIds.filter((s): s is string => typeof s === 'string' && s.length > 0);
  } catch {
    return [];
  }
}

export function writeRecoveryFile(filePath: string, sessionIds: string[]): void {
  if (sessionIds.length === 0) {
    removeRecoveryFile(filePath);
    return;
  }
  const payload = JSON.stringify({ sessionIds, updatedAt: new Date().toISOString() }, null, 2);
  try {
    writeFileAtomicSync(filePath, payload);
  } catch {
    // ignore recovery file write errors
  }
}

export function readRecoveryFile(filePath: string): string[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    return parseRecoveryFile(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return [];
  }
}

export function removeRecoveryFile(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore
  }
}

/**
 * Windows PowerShell 5.1 inline C# (C# 5 compatible) Core Audio / WASAPI worker.
 * Communicates over stdin/stdout JSON Lines to avoid spawning powershell.exe repeatedly.
 */
export const WINDOWS_DND_WORKER_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$source = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace DeskSillDnd
{
    [ComImport]
    [Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorComObject
    {
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection devices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
        int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice device);
        int RegisterEndpointNotificationCallback(IntPtr client);
        int UnregisterEndpointNotificationCallback(IntPtr client);
    }

    [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceCollection
    {
        int GetCount(out int numDevices);
        int Item(int deviceNumber, out IMMDevice device);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
    }

    [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionManager2
    {
        // IAudioSessionManager base vtable slots (MUST stay first!)
        int GetAudioSessionControl(ref Guid audioSessionGuid, uint streamFlags, IntPtr sessionControl);
        int GetSimpleAudioVolume(ref Guid audioSessionGuid, uint streamFlags, IntPtr audioVolume);
        // IAudioSessionManager2
        int GetSessionEnumerator(out IAudioSessionEnumerator sessionEnum);
    }

    [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionEnumerator
    {
        int GetCount(out int sessionCount);
        int GetSession(int sessionIndex, [MarshalAs(UnmanagedType.IUnknown)] out object session);
    }

    [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionControl2
    {
        // IAudioSessionControl base vtable slots (9 methods, MUST stay in order!)
        int GetState(out int state);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string retVal);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string value, ref Guid eventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string retVal);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string value, ref Guid eventContext);
        int GetGroupingParam(out Guid retVal);
        int SetGroupingParam(ref Guid grouping, ref Guid eventContext);
        int RegisterAudioSessionNotification(IntPtr client);
        int UnregisterAudioSessionNotification(IntPtr client);
        // IAudioSessionControl2
        int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string retVal);
        int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string retVal);
        int GetProcessId(out uint retVal);
        [PreserveSig]
        int IsSystemSoundsSession();
        int SetDuckingPreference([MarshalAs(UnmanagedType.Bool)] bool optOut);
    }

    [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ISimpleAudioVolume
    {
        int SetMasterVolume(float level, ref Guid eventContext);
        int GetMasterVolume(out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool isMuted, ref Guid eventContext);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool isMuted);
    }

    public class SweepResult
    {
        public string[] MutedSessionIds;
        public string[] MutedProcessNames;
        public int ScannedCount;
    }

    public static class WasapiDnd
    {
        private static readonly Guid IID_IAudioSessionManager2 = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
        private static readonly int CLSCTX_ALL = 23;
        private static readonly int E_RENDER = 0;
        private static readonly int DEVICE_STATE_ACTIVE = 1;

        private static string SafeProcessName(uint pid, bool isSystemSounds)
        {
            if (isSystemSounds || pid == 0)
            {
                return "__SYSTEM_SOUNDS__";
            }
            try
            {
                using (Process p = Process.GetProcessById((int)pid))
                {
                    return p.ProcessName;
                }
            }
            catch
            {
                return "App-" + pid.ToString();
            }
        }

        private static List<IMMDevice> GetActiveRenderDevices()
        {
            List<IMMDevice> list = new List<IMMDevice>();
            IMMDeviceEnumerator enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            try
            {
                IMMDeviceCollection collection;
                int hr = enumerator.EnumAudioEndpoints(E_RENDER, DEVICE_STATE_ACTIVE, out collection);
                if (hr == 0 && collection != null)
                {
                    try
                    {
                        int count;
                        collection.GetCount(out count);
                        for (int i = 0; i < count; i++)
                        {
                            IMMDevice dev;
                            if (collection.Item(i, out dev) == 0 && dev != null)
                            {
                                list.Add(dev);
                            }
                        }
                    }
                    finally
                    {
                        Marshal.ReleaseComObject(collection);
                    }
                }
            }
            finally
            {
                Marshal.ReleaseComObject(enumerator);
            }
            return list;
        }

        public static SweepResult MuteExternal(int[] excludePids, string[] alreadyMutedIds, bool dryRun)
        {
            HashSet<uint> excluded = new HashSet<uint>();
            if (excludePids != null)
            {
                for (int i = 0; i < excludePids.Length; i++)
                {
                    if (excludePids[i] > 0) excluded.Add((uint)excludePids[i]);
                }
            }

            HashSet<string> tracked = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (alreadyMutedIds != null)
            {
                for (int i = 0; i < alreadyMutedIds.Length; i++)
                {
                    if (!string.IsNullOrEmpty(alreadyMutedIds[i])) tracked.Add(alreadyMutedIds[i]);
                }
            }

            HashSet<string> mutedNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            int scanned = 0;
            Guid emptyCtx = Guid.Empty;
            List<IMMDevice> devices = GetActiveRenderDevices();

            foreach (IMMDevice device in devices)
            {
                object mgrObj = null;
                IAudioSessionEnumerator sessionEnum = null;
                try
                {
                    Guid iid = IID_IAudioSessionManager2;
                    if (device.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out mgrObj) != 0 || mgrObj == null)
                    {
                        continue;
                    }
                    IAudioSessionManager2 mgr = (IAudioSessionManager2)mgrObj;
                    if (mgr.GetSessionEnumerator(out sessionEnum) != 0 || sessionEnum == null)
                    {
                        continue;
                    }

                    int sessionCount;
                    sessionEnum.GetCount(out sessionCount);
                    for (int i = 0; i < sessionCount; i++)
                    {
                        object sessObj = null;
                        try
                        {
                            if (sessionEnum.GetSession(i, out sessObj) != 0 || sessObj == null)
                            {
                                continue;
                            }
                            IAudioSessionControl2 ctrl = sessObj as IAudioSessionControl2;
                            ISimpleAudioVolume vol = sessObj as ISimpleAudioVolume;
                            if (ctrl == null || vol == null)
                            {
                                continue;
                            }

                            scanned++;
                            uint pid = 0;
                            try { ctrl.GetProcessId(out pid); } catch { continue; }
                            bool isSys = false;
                            try { isSys = (ctrl.IsSystemSoundsSession() == 0); } catch { isSys = (pid == 0); }

                            if (!isSys && excluded.Contains(pid))
                            {
                                continue;
                            }

                            string instId = null;
                            try { ctrl.GetSessionInstanceIdentifier(out instId); } catch { instId = null; }
                            if (string.IsNullOrEmpty(instId))
                            {
                                continue;
                            }

                            bool isMuted = false;
                            try { vol.GetMute(out isMuted); } catch { continue; }

                            if (tracked.Contains(instId))
                            {
                                if (!isMuted && !dryRun)
                                {
                                    try { vol.SetMute(true, ref emptyCtx); } catch { }
                                }
                                mutedNames.Add(SafeProcessName(pid, isSys));
                                continue;
                            }

                            if (!isMuted)
                            {
                                if (!dryRun)
                                {
                                    try
                                    {
                                        vol.SetMute(true, ref emptyCtx);
                                        tracked.Add(instId);
                                        mutedNames.Add(SafeProcessName(pid, isSys));
                                    }
                                    catch
                                    {
                                    }
                                }
                                else
                                {
                                    mutedNames.Add(SafeProcessName(pid, isSys));
                                }
                            }
                        }
                        finally
                        {
                            if (sessObj != null) Marshal.ReleaseComObject(sessObj);
                        }
                    }
                }
                catch
                {
                }
                finally
                {
                    if (sessionEnum != null) Marshal.ReleaseComObject(sessionEnum);
                    if (mgrObj != null) Marshal.ReleaseComObject(mgrObj);
                    Marshal.ReleaseComObject(device);
                }
            }

            string[] idsOut = new string[tracked.Count];
            tracked.CopyTo(idsOut);
            string[] namesOut = new string[mutedNames.Count];
            mutedNames.CopyTo(namesOut);

            SweepResult result = new SweepResult();
            result.MutedSessionIds = idsOut;
            result.MutedProcessNames = namesOut;
            result.ScannedCount = scanned;
            return result;
        }

        public static int RestoreSessions(string[] sessionIds)
        {
            if (sessionIds == null || sessionIds.Length == 0)
            {
                return 0;
            }
            HashSet<string> targets = new HashSet<string>(sessionIds, StringComparer.OrdinalIgnoreCase);
            int restored = 0;
            Guid emptyCtx = Guid.Empty;
            List<IMMDevice> devices = GetActiveRenderDevices();

            foreach (IMMDevice device in devices)
            {
                object mgrObj = null;
                IAudioSessionEnumerator sessionEnum = null;
                try
                {
                    Guid iid = IID_IAudioSessionManager2;
                    if (device.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out mgrObj) != 0 || mgrObj == null)
                    {
                        continue;
                    }
                    IAudioSessionManager2 mgr = (IAudioSessionManager2)mgrObj;
                    if (mgr.GetSessionEnumerator(out sessionEnum) != 0 || sessionEnum == null)
                    {
                        continue;
                    }

                    int sessionCount;
                    sessionEnum.GetCount(out sessionCount);
                    for (int i = 0; i < sessionCount; i++)
                    {
                        object sessObj = null;
                        try
                        {
                            if (sessionEnum.GetSession(i, out sessObj) != 0 || sessObj == null)
                            {
                                continue;
                            }
                            IAudioSessionControl2 ctrl = sessObj as IAudioSessionControl2;
                            ISimpleAudioVolume vol = sessObj as ISimpleAudioVolume;
                            if (ctrl == null || vol == null)
                            {
                                continue;
                            }
                            string instId = null;
                            try { ctrl.GetSessionInstanceIdentifier(out instId); } catch { instId = null; }
                            if (string.IsNullOrEmpty(instId) || !targets.Contains(instId))
                            {
                                continue;
                            }
                            try
                            {
                                vol.SetMute(false, ref emptyCtx);
                                restored++;
                            }
                            catch
                            {
                            }
                        }
                        finally
                        {
                            if (sessObj != null) Marshal.ReleaseComObject(sessObj);
                        }
                    }
                }
                catch
                {
                }
                finally
                {
                    if (sessionEnum != null) Marshal.ReleaseComObject(sessionEnum);
                    if (mgrObj != null) Marshal.ReleaseComObject(mgrObj);
                    Marshal.ReleaseComObject(device);
                }
            }
            return restored;
        }
    }
}
'@

Add-Type -TypeDefinition $source -Language CSharp

function Write-Reply($obj) {
    $json = $obj | ConvertTo-Json -Compress -Depth 4
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
}

Write-Reply @{ ok = $true; ready = $true }

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if ($line.Length -eq 0) { continue }
    try {
        $req = $line | ConvertFrom-Json
        $cmd = [string]$req.cmd
        $id = $req.id
        if ($cmd -eq 'quit') {
            if ($req.sessionIds -and @($req.sessionIds).Count -gt 0) {
                [DeskSillDnd.WasapiDnd]::RestoreSessions([string[]]@($req.sessionIds)) | Out-Null
            }
            Write-Reply @{ id = $id; ok = $true }
            break
        } elseif ($cmd -eq 'mute' -or $cmd -eq 'sweep' -or $cmd -eq 'probe') {
            $excl = [int[]]@()
            if ($req.excludePids) { $excl = [int[]]@($req.excludePids) }
            $tracked = [string[]]@()
            if ($req.trackedIds) { $tracked = [string[]]@($req.trackedIds) }
            $dryRun = ($cmd -eq 'probe')
            $res = [DeskSillDnd.WasapiDnd]::MuteExternal($excl, $tracked, $dryRun)
            Write-Reply @{
                id = $id
                ok = $true
                sessionIds = @($res.MutedSessionIds)
                processNames = @($res.MutedProcessNames)
                scanned = [int]$res.ScannedCount
            }
        } elseif ($cmd -eq 'restore') {
            $ids = [string[]]@()
            if ($req.sessionIds) { $ids = [string[]]@($req.sessionIds) }
            $restored = [DeskSillDnd.WasapiDnd]::RestoreSessions($ids)
            Write-Reply @{ id = $id; ok = $true; restored = [int]$restored }
        } else {
            Write-Reply @{ id = $id; ok = $false; error = "Unknown cmd: $cmd" }
        }
    } catch {
        Write-Reply @{ id = $req.id; ok = $false; error = [string]$_.Exception.Message }
    }
}
`;

interface WorkerReply {
  id?: number;
  ok: boolean;
  ready?: boolean;
  sessionIds?: string[];
  processNames?: string[];
  restored?: number;
  scanned?: number;
  error?: string;
}

export interface DndManagerOptions {
  recoveryFilePath: string;
  getExcludePids: () => number[];
  onStatusChanged?: (status: DndStatus) => void;
  platform?: NodeJS.Platform;
  sweepIntervalMs?: number;
}

export class DndManager {
  private readonly recoveryFilePath: string;
  private readonly getExcludePids: () => number[];
  private readonly onStatusChanged?: (status: DndStatus) => void;
  private readonly platform: NodeJS.Platform;
  private readonly sweepIntervalMs: number;

  private worker: ChildProcessWithoutNullStreams | null = null;
  private workerReady: Promise<void> | null = null;
  private workerScriptPath: string | null = null;
  private stdoutBuf = '';
  private nextReqId = 1;
  private pending = new Map<
    number,
    { resolve: (r: WorkerReply) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();

  private enabled = false;
  private disposed = false;
  private trackedSessionIds: string[] = [];
  private mutedApps: string[] = [];
  private lastError: string | null = null;
  private sweepTimer: NodeJS.Timeout | null = null;
  private opQueue: Promise<unknown> = Promise.resolve();

  constructor(options: DndManagerOptions) {
    this.recoveryFilePath = options.recoveryFilePath;
    this.getExcludePids = options.getExcludePids;
    this.onStatusChanged = options.onStatusChanged;
    this.platform = options.platform ?? process.platform;
    this.sweepIntervalMs = options.sweepIntervalMs ?? 2000;
  }

  public isSupported(): boolean {
    return this.platform === 'win32';
  }

  public isActive(): boolean {
    return this.enabled || this.trackedSessionIds.length > 0;
  }

  public hasActiveWorker(): boolean {
    return Boolean(this.worker && !this.worker.killed);
  }

  public getStatus(): DndStatus {
    if (!this.isSupported()) {
      return {
        enabled: false,
        supported: false,
        platform: this.platform,
        mutedApps: [],
        error: '当前仅 Windows 支持按进程自动静音，macOS 请配合系统「专注模式」使用',
      };
    }
    return {
      enabled: this.enabled,
      supported: true,
      platform: this.platform,
      mutedApps: [...this.mutedApps],
      error: this.lastError,
    };
  }

  private emitStatus(): void {
    this.onStatusChanged?.(this.getStatus());
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.opQueue.then(fn, fn);
    this.opQueue = run.catch(() => {});
    return run;
  }

  private ensureWorker(): Promise<void> {
    if (this.worker && !this.worker.killed && this.workerReady) {
      return this.workerReady;
    }

    const scriptDir = path.dirname(this.recoveryFilePath) || os.tmpdir();
    fs.mkdirSync(scriptDir, { recursive: true });
    const scriptPath = path.join(scriptDir, 'desksill-dnd-worker.ps1');
    fs.writeFileSync(scriptPath, WINDOWS_DND_WORKER_SCRIPT, 'utf-8');
    this.workerScriptPath = scriptPath;

    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    this.worker = child;
    this.stdoutBuf = '';

    let resolveReady!: () => void;
    let rejectReady!: (err: Error) => void;
    let readySettled = false;

    const readyPromise = new Promise<void>((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });
    this.workerReady = readyPromise;

    const readyTimer = setTimeout(() => {
      if (!readySettled) {
        readySettled = true;
        rejectReady(new Error('勿扰音频服务启动超时'));
        this.killWorker();
      }
    }, 10000);

    child.stdout.setEncoding('utf-8');
    child.stdout.on('data', (chunk: string) => {
      this.stdoutBuf += chunk;
      let idx: number;
      while ((idx = this.stdoutBuf.indexOf('\n')) >= 0) {
        const line = this.stdoutBuf.slice(0, idx).trim();
        this.stdoutBuf = this.stdoutBuf.slice(idx + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line) as WorkerReply;
          if (msg.ready && !readySettled) {
            readySettled = true;
            clearTimeout(readyTimer);
            resolveReady();
            continue;
          }
          if (typeof msg.id === 'number') {
            const waiter = this.pending.get(msg.id);
            if (waiter) {
              clearTimeout(waiter.timer);
              this.pending.delete(msg.id);
              waiter.resolve(msg);
            }
          }
        } catch {
          // ignore non-JSON diagnostic lines
        }
      }
    });

    let stderrText = '';
    child.stderr.setEncoding('utf-8');
    child.stderr.on('data', (chunk: string) => {
      stderrText += chunk;
      if (stderrText.length > 2000) stderrText = stderrText.slice(-2000);
    });

    const onExit = () => {
      clearTimeout(readyTimer);
      if (!readySettled) {
        readySettled = true;
        rejectReady(new Error(stderrText.trim() || '勿扰音频服务意外退出'));
      }
      for (const [, waiter] of this.pending) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error('勿扰音频服务已退出'));
      }
      this.pending.clear();
      if (this.worker === child) {
        this.worker = null;
        this.workerReady = null;
      }
    };

    child.once('error', (err) => {
      if (!readySettled) {
        readySettled = true;
        clearTimeout(readyTimer);
        rejectReady(err);
      }
    });
    child.once('exit', onExit);

    return readyPromise;
  }

  private async sendCommand(payload: Record<string, unknown>, timeoutMs = 4000): Promise<WorkerReply> {
    await this.ensureWorker();
    const child = this.worker;
    if (!child || !child.stdin.writable) {
      throw new Error('勿扰音频服务不可用');
    }
    const id = this.nextReqId++;
    return new Promise<WorkerReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('勿扰音频操作超时'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        child.stdin.write(`${JSON.stringify({ ...payload, id })}\n`, 'utf-8');
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private stopSweep(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  private startSweep(): void {
    this.stopSweep();
    if (this.disposed) return;
    this.sweepTimer = setInterval(() => {
      if (!this.enabled || this.disposed) {
        this.stopSweep();
        return;
      }
      this.enqueue(async () => {
        if (!this.enabled || this.disposed) return;
        await this.applyMuteSweep();
      }).catch(() => {});
    }, this.sweepIntervalMs);
  }

  private applyNamesFromReply(processNames?: string[]): boolean {
    const mapped = new Set<string>();
    for (const raw of processNames || []) {
      if (raw === '__SYSTEM_SOUNDS__') {
        mapped.add('系统提示音');
      } else {
        mapped.add(mapProcessToFriendlyName(raw, false));
      }
    }
    const next = Array.from(mapped).sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const changed =
      next.length !== this.mutedApps.length || next.some((v, idx) => v !== this.mutedApps[idx]);
    this.mutedApps = next;
    return changed;
  }

  private async applyMuteSweep(): Promise<void> {
    const excludePids = normalizeExcludePids(this.getExcludePids());
    const reply = await this.sendCommand({
      cmd: this.enabled ? 'sweep' : 'mute',
      excludePids,
      trackedIds: this.trackedSessionIds,
    });
    if (!reply.ok) {
      throw new Error(reply.error || '静音其他应用失败');
    }
    if (Array.isArray(reply.sessionIds)) {
      this.trackedSessionIds = reply.sessionIds;
      writeRecoveryFile(this.recoveryFilePath, this.trackedSessionIds);
    }
    const namesChanged = this.applyNamesFromReply(reply.processNames);
    if (namesChanged) {
      this.emitStatus();
    }
  }

  public async setEnabled(enable: boolean): Promise<DndStatus> {
    if (!this.isSupported()) {
      return this.getStatus();
    }
    return this.enqueue(async () => {
      if (enable) {
        if (this.disposed) return this.getStatus();
        try {
          this.lastError = null;
          this.enabled = true;
          await this.applyMuteSweep();
          if (!this.disposed) {
            this.startSweep();
          }
          this.emitStatus();
        } catch (err) {
          this.stopSweep();
          this.lastError = err instanceof Error ? err.message : String(err);
          // Attempt rollback of anything we already muted
          if (this.trackedSessionIds.length > 0) {
            try {
              await this.sendCommand({ cmd: 'restore', sessionIds: this.trackedSessionIds }, 2000);
              this.trackedSessionIds = [];
              removeRecoveryFile(this.recoveryFilePath);
            } catch {
              // keep recovery file for next launch
            }
          }
          this.enabled = false;
          this.mutedApps = [];
          this.emitStatus();
        }
        return this.getStatus();
      }

      // Disable DND and restore every session DeskSill muted
      this.stopSweep();
      this.enabled = false;
      this.lastError = null;
      const toRestore = [...this.trackedSessionIds];
      this.trackedSessionIds = [];
      this.mutedApps = [];
      try {
        if (toRestore.length > 0) {
          await this.sendCommand({ cmd: 'restore', sessionIds: toRestore }, 3000);
        }
        removeRecoveryFile(this.recoveryFilePath);
      } catch (err) {
        this.trackedSessionIds = toRestore;
        this.lastError = err instanceof Error ? err.message : String(err);
      }
      this.emitStatus();
      return this.getStatus();
    });
  }

  public async recoverStaleSessions(): Promise<void> {
    if (!this.isSupported()) return;
    const staleIds = readRecoveryFile(this.recoveryFilePath);
    if (staleIds.length === 0) return;
    await this.enqueue(async () => {
      try {
        await this.sendCommand({ cmd: 'restore', sessionIds: staleIds }, 4000);
        removeRecoveryFile(this.recoveryFilePath);
      } catch {
        // leave file untouched so next startup can retry
      }
    });
  }

  public async dispose(): Promise<void> {
    this.disposed = true;
    this.stopSweep();
    if (!this.isSupported()) {
      this.killWorker();
      return;
    }
    try {
      // Wait briefly for any in-flight opQueue work (e.g., applyMuteSweep) to register muted sessions
      await Promise.race([
        this.opQueue.catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 800)),
      ]);

      const toRestore = [...this.trackedSessionIds];
      this.enabled = false;
      this.trackedSessionIds = [];
      this.mutedApps = [];

      if (toRestore.length > 0) {
        try {
          await this.sendCommand({ cmd: 'quit', sessionIds: toRestore }, 1500);
          removeRecoveryFile(this.recoveryFilePath);
        } catch {
          // fallback: leave recovery file for next launch
        }
      } else if (this.worker && !this.worker.killed) {
        try {
          await this.sendCommand({ cmd: 'quit', sessionIds: [] }, 800);
        } catch {
          // ignore
        }
      }
    } finally {
      this.killWorker();
    }
  }

  private killWorker(): void {
    const child = this.worker;
    this.worker = null;
    this.workerReady = null;
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        // ignore
      }
    }
    if (this.workerScriptPath) {
      try {
        if (fs.existsSync(this.workerScriptPath)) {
          fs.unlinkSync(this.workerScriptPath);
        }
      } catch {
        // ignore
      }
      this.workerScriptPath = null;
    }
  }
}
