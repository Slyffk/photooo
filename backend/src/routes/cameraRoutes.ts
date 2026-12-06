import { Router } from 'express';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { cameraManager } from '../services/cameraService.js';
import { hotfolderService } from '../services/hotfolderService.js';
import { broadcastEvent } from '../services/websocketService.js';

export const cameraRouter = Router();

// GET /api/camera/hotfolder - Check Canon EOS tethering hotfolder status
cameraRouter.get('/hotfolder', (req, res) => {
  res.json({
    success: true,
    data: hotfolderService.getStatus()
  });
});

// GET /api/camera/status - Check camera service health and capabilities
cameraRouter.get('/status', async (req, res, next) => {
  try {
    const status = await cameraManager.getStatus();
    res.json({ success: true, data: status });
  } catch (err) {
    next(err);
  }
});

// GET /api/camera/list - List all detected cameras (WebRTC & tethered)
cameraRouter.get('/list', async (req, res, next) => {
  try {
    const cameras = await cameraManager.getAvailableCameras();
    res.json({ success: true, data: cameras });
  } catch (err) {
    next(err);
  }
});

// POST /api/camera/select - Select active camera
cameraRouter.post('/select', async (req, res, next) => {
  try {
    const { deviceId } = req.body;
    if (!deviceId) {
      res.status(400).json({ success: false, message: 'deviceId is required' });
      return;
    }

    const success = await cameraManager.selectCamera(deviceId);
    broadcastEvent('camera_ready', { deviceId });

    res.json({ success, message: `Active camera set to ${deviceId}` });
  } catch (err) {
    next(err);
  }
});

const EOS_ENUM_TYPE = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public class EosWinHelper {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  public class WinCandidate {
    public IntPtr Hwnd;
    public string ProcessName;
    public string Title;
    public int Score;
  }

  public static List<WinCandidate> FindEosWindows() {
    var list = new List<WinCandidate>();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      int len = GetWindowTextLength(hWnd);
      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      string procName = "";
      try { procName = Process.GetProcessById((int)pid).ProcessName; } catch {}

      bool matchProc = procName.IndexOf("EOS", StringComparison.OrdinalIgnoreCase) >= 0;
      bool matchTitle = title.IndexOf("EOS", StringComparison.OrdinalIgnoreCase) >= 0
        || title.IndexOf("Remote Shooting", StringComparison.OrdinalIgnoreCase) >= 0
        || title.IndexOf("Remote Live View", StringComparison.OrdinalIgnoreCase) >= 0;
      if (!matchProc && !matchTitle) return true;
      if (title.IndexOf("Quick Preview", StringComparison.OrdinalIgnoreCase) >= 0) return true;
      if (title.IndexOf("Preferences", StringComparison.OrdinalIgnoreCase) >= 0) return true;

      int score = 0;
      if (title.IndexOf("Remote Live View", StringComparison.OrdinalIgnoreCase) >= 0
        || title.IndexOf("Remote Shooting", StringComparison.OrdinalIgnoreCase) >= 0) score += 100;
      if (title.IndexOf("EOS R", StringComparison.OrdinalIgnoreCase) >= 0
        || title.IndexOf("EOS M", StringComparison.OrdinalIgnoreCase) >= 0
        || title.IndexOf("EOS ", StringComparison.OrdinalIgnoreCase) >= 0) score += 80;
      if (matchProc) score += 20;
      if (title.Length > 0) score += 10;

      list.Add(new WinCandidate { Hwnd = hWnd, ProcessName = procName, Title = title, Score = score });
      return true;
    }, IntPtr.Zero);
    list.Sort((a, b) => b.Score.CompareTo(a.Score));
    return list;
  }

  public static bool ForceForeground(IntPtr targetHwnd) {
    if (targetHwnd == IntPtr.Zero) return false;
    if (IsIconic(targetHwnd)) ShowWindowAsync(targetHwnd, 9);
    IntPtr curFg = GetForegroundWindow();
    if (curFg == targetHwnd) return true;

    uint dummy = 0;
    uint curThread = GetCurrentThreadId();
    uint fgThread = curFg != IntPtr.Zero ? GetWindowThreadProcessId(curFg, out dummy) : 0;
    uint targetThread = GetWindowThreadProcessId(targetHwnd, out dummy);

    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, true);
    if (targetThread != 0 && targetThread != curThread) AttachThreadInput(curThread, targetThread, true);

    // Briefly tap Alt (VK_MENU=0x12) so Windows releases foreground lock cleanly
    keybd_event(0x12, 0, 0, UIntPtr.Zero);
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    SwitchToThisWindow(targetHwnd, true);
    BringWindowToTop(targetHwnd);
    bool ok = SetForegroundWindow(targetHwnd);

    if (targetThread != 0 && targetThread != curThread) AttachThreadInput(curThread, targetThread, false);
    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, false);
    return ok || GetForegroundWindow() == targetHwnd;
  }

  public static void SendSpaceKey() {
    // VK_SPACE = 0x20, scan code = 0x39, KEYEVENTF_KEYUP = 0x0002
    keybd_event(0x20, 0x39, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(45);
    keybd_event(0x20, 0x39, 0x0002, UIntPtr.Zero);
  }

  public static void PostSpaceKey(IntPtr targetHwnd) {
    // WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, VK_SPACE = 0x20
    PostMessage(targetHwnd, 0x0100, new IntPtr(0x20), new IntPtr(0x00390001));
    System.Threading.Thread.Sleep(45);
    PostMessage(targetHwnd, 0x0101, new IntPtr(0x20), new IntPtr(unchecked((int)0xC0390001)));
  }
}
"@
`;

const EOS_LIST_BODY = `
$wins = [EosWinHelper]::FindEosWindows() | ForEach-Object { [PSCustomObject]@{ hwnd = $_.Hwnd.ToInt64(); processName = $_.ProcessName; title = $_.Title; score = $_.Score } }
if (-not $wins) { '[]' } else { $wins | ConvertTo-Json -Compress }
`;

const EOS_TRIGGER_BODY = `
$wins = [EosWinHelper]::FindEosWindows()
if (-not $wins -or $wins.Count -eq 0) {
  'NOT_FOUND'
} else {
  $target = $wins[0]
  $hwnd = $target.Hwnd
  $prev = [EosWinHelper]::GetForegroundWindow()
  $focused = [EosWinHelper]::ForceForeground($hwnd)
  if (-not $focused) {
    Start-Sleep -Milliseconds 60
    $focused = [EosWinHelper]::ForceForeground($hwnd)
  }
  if ($focused) {
    Start-Sleep -Milliseconds 60
    [EosWinHelper]::SendSpaceKey()
    Start-Sleep -Milliseconds 60
    if ($prev -ne [IntPtr]::Zero -and $prev -ne $hwnd) {
      [void][EosWinHelper]::ForceForeground($prev)
    }
    'OK:' + $target.Title
  } else {
    [EosWinHelper]::PostSpaceKey($hwnd)
    Start-Sleep -Milliseconds 40
    'OK_POSTMSG:' + $target.Title
  }
}
`;

const EOS_WORKER_SCRIPT = EOS_ENUM_TYPE + `
while ($null -ne ($cmd = [Console]::In.ReadLine())) {
  $cmd = $cmd.Trim()
  if (-not $cmd) { continue }
  try {
    if ($cmd -eq 'LIST') {
      $res = & { ${EOS_LIST_BODY} }
      [Console]::Out.WriteLine('EOS_RES:' + $res)
    } elseif ($cmd -eq 'TRIGGER') {
      $res = & { ${EOS_TRIGGER_BODY} }
      [Console]::Out.WriteLine('EOS_RES:' + $res)
    } else {
      [Console]::Out.WriteLine('EOS_RES:UNKNOWN_CMD')
    }
  } catch {
    [Console]::Out.WriteLine('EOS_RES:ERR:' + $_.Exception.Message)
  }
}
`;

let eosWorker: ChildProcessWithoutNullStreams | null = null;
let eosStdoutBuffer = '';
let eosPendingResolve: ((line: string) => void) | null = null;
let shutterQueue: Promise<void> = Promise.resolve();

function ensureEosWorker(): ChildProcessWithoutNullStreams {
  if (eosWorker && !eosWorker.killed && eosWorker.exitCode === null) {
    return eosWorker;
  }

  eosStdoutBuffer = '';
  const encoded = Buffer.from(EOS_WORKER_SCRIPT, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
  );

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    eosStdoutBuffer += chunk;
    let nlIdx = eosStdoutBuffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = eosStdoutBuffer.slice(0, nlIdx).trim();
      eosStdoutBuffer = eosStdoutBuffer.slice(nlIdx + 1);
      if (line.startsWith('EOS_RES:') && eosPendingResolve) {
        const cb = eosPendingResolve;
        eosPendingResolve = null;
        cb(line.slice('EOS_RES:'.length));
      }
      nlIdx = eosStdoutBuffer.indexOf('\n');
    }
  });

  const resetWorker = () => {
    if (eosWorker === child) eosWorker = null;
    if (eosPendingResolve) {
      const cb = eosPendingResolve;
      eosPendingResolve = null;
      cb('ERR:Worker exited');
    }
  };
  child.on('exit', resetWorker);
  child.on('error', resetWorker);

  eosWorker = child;
  return child;
}

function runEosWorkerCommand(cmd: 'LIST' | 'TRIGGER'): Promise<string> {
  return new Promise((resolve) => {
    shutterQueue = shutterQueue.then(
      () =>
        new Promise<void>((done) => {
          const worker = ensureEosWorker();
          let settled = false;
          const finish = (result: string) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (eosPendingResolve === finish) eosPendingResolve = null;
            resolve(result);
            done();
          };
          const timer = setTimeout(() => {
            try {
              worker.kill();
            } catch {}
            finish('ERR:Worker timeout');
          }, 5000);

          eosPendingResolve = finish;
          worker.stdin.write(`${cmd}\n`);
        })
    );
  });
}

// Warm persistent C# Win32 worker once on server startup so Shot #1 has zero compile delay
if (process.platform === 'win32') {
  runEosWorkerCommand('LIST').catch(() => {});
}

// GET /api/camera/eos-windows - Diagnostic endpoint listing detected Canon/EOS windows
cameraRouter.get('/eos-windows', async (_req, res) => {
  if (process.platform !== 'win32') {
    res.json({ success: true, data: [] });
    return;
  }
  const out = await runEosWorkerCommand('LIST');
  try {
    const parsed = JSON.parse(out || '[]');
    res.json({ success: true, data: Array.isArray(parsed) ? parsed : [parsed] });
  } catch {
    res.json({ success: false, message: out, data: [] });
  }
});

// POST /api/camera/trigger-shutter - Trigger shutter in open Canon EOS Utility Remote Shooting window
cameraRouter.post('/trigger-shutter', async (_req, res) => {
  if (process.platform !== 'win32') {
    res.json({ success: true, data: { triggered: false, reason: 'Windows only' } });
    return;
  }

  const startedAt = Date.now();
  const out = (await runEosWorkerCommand('TRIGGER')).trim();
  const durationMs = Date.now() - startedAt;
  const isOk = out.startsWith('OK:') || out.startsWith('OK_POSTMSG:');

  if (!isOk) {
    const reason = out || 'EOS Utility window not found';
    console.warn(`[EOS Trigger] Failed (${durationMs}ms): ${reason}`);
    res.json({
      success: true,
      data: { triggered: false, reason, durationMs }
    });
    return;
  }

  const windowTitle = out.slice(out.indexOf(':') + 1);
  console.log(`[EOS Trigger] Sent shutter Spacebar (${durationMs}ms) -> "${out}"`);
  res.json({
    success: true,
    data: { triggered: true, windowTitle, mode: out.split(':')[0], durationMs }
  });
});
