import { Router } from 'express';
import { execFile } from 'node:child_process';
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

const EOS_TRIGGER_SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
}
"@
Add-Type -AssemblyName System.Windows.Forms
$procs = Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and ($_.ProcessName -match 'EOS' -or $_.MainWindowTitle -match 'EOS|Remote Live View|Remote Shooting') }
$target = $procs | Where-Object { $_.MainWindowTitle -match 'Remote|EOS R|EOS \\d' } | Select-Object -First 1
if (-not $target) { $target = $procs | Select-Object -First 1 }
if (-not $target) { Write-Output 'NOT_FOUND'; exit 0 }
$prev = [WinFocus]::GetForegroundWindow()
$hwnd = $target.MainWindowHandle
if ([WinFocus]::IsIconic($hwnd)) { [void][WinFocus]::ShowWindowAsync($hwnd, 9) }
[void][WinFocus]::SetForegroundWindow($hwnd)
Start-Sleep -Milliseconds 70
[System.Windows.Forms.SendKeys]::SendWait(' ')
Start-Sleep -Milliseconds 60
if ($prev -ne [IntPtr]::Zero -and $prev -ne $hwnd) { [void][WinFocus]::SetForegroundWindow($prev) }
Write-Output ("OK:" + $target.MainWindowTitle)
`;

let shutterQueue: Promise<void> = Promise.resolve();

// POST /api/camera/trigger-shutter - Trigger shutter in open Canon EOS Utility Remote Shooting window
cameraRouter.post('/trigger-shutter', (_req, res) => {
  if (process.platform !== 'win32') {
    res.json({ success: true, data: { triggered: false, reason: 'Windows only' } });
    return;
  }

  const encoded = Buffer.from(EOS_TRIGGER_SCRIPT, 'utf16le').toString('base64');
  // Serialize focus/hotkey dispatch so rapid shots never fight over foreground focus
  shutterQueue = shutterQueue.then(
    () =>
      new Promise<void>((resolve) => {
        execFile(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
          { timeout: 4000 },
          (err, stdout) => {
            const out = (stdout || '').trim();
            if (err || !out.startsWith('OK:')) {
              res.json({
                success: true,
                data: { triggered: false, reason: out || err?.message || 'EOS Utility window not found' }
              });
            } else {
              res.json({
                success: true,
                data: { triggered: true, windowTitle: out.slice(3) }
              });
            }
            resolve();
          }
        );
      })
  );
});
