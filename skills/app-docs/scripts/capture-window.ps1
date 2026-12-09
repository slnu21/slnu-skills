# app-docs desktop capture adapter (Windows, PowerShell 5.1+).
# Captures one top-level window and resolves control rectangles via UI Automation.
# ASCII-only on purpose (PS 5.1 reads BOM-less UTF-8 as ANSI). Non-ASCII input comes from -SpecFile (UTF-8 JSON).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File capture-window.ps1 -SpecFile spec.json
#
# spec.json:
#   { "process": "OrbitDock", "title": "optional substring", "launch": "optional exe path", "launchArgs": "",
#     "waitSec": 5, "out": "C:/.../main.png", "result": "C:/.../main.capture.json",
#     "regions": [ { "n": 1, "automationId": "SearchBox" }, { "n": 2, "name": "Add" },
#                  { "n": 3, "className": "ListBox" }, { "n": 4, "controlType": "Button", "name": "OK" } ],
#     "pad": 4 }
# result json: { "image": "...", "size": [w, h], "regions": [ { "n": 1, "rect": [x, y, w, h] } ], "missing": [ ... ] }

param([Parameter(Mandatory = $true)][string]$SpecFile)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class AdWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
}
"@
[void][AdWin]::SetProcessDPIAware()

$spec = Get-Content -LiteralPath $SpecFile -Raw -Encoding UTF8 | ConvertFrom-Json

function Find-Window($spec) {
  $procs = @()
  if ($spec.process) { $procs = @(Get-Process -Name $spec.process -ErrorAction SilentlyContinue) }
  else { $procs = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 }) }
  foreach ($p in $procs) {
    if ($p.MainWindowHandle -eq 0) { continue }
    if ($spec.title -and ($p.MainWindowTitle -notlike ('*' + $spec.title + '*'))) { continue }
    return $p
  }
  return $null
}

$proc = Find-Window $spec
if (-not $proc -and $spec.launch) {
  if ($spec.launchArgs) { Start-Process -FilePath $spec.launch -ArgumentList $spec.launchArgs | Out-Null }
  else { Start-Process -FilePath $spec.launch | Out-Null }
  $wait = 8; if ($spec.waitSec) { $wait = [int]$spec.waitSec }
  for ($i = 0; $i -lt ($wait * 4) -and -not $proc; $i++) { Start-Sleep -Milliseconds 250; $proc = Find-Window $spec }
}
if (-not $proc) { throw ('window not found (process=' + $spec.process + ', title=' + $spec.title + ')') }
$h = $proc.MainWindowHandle

if ([AdWin]::IsIconic($h)) { [void][AdWin]::ShowWindow($h, 9) }
[void][AdWin]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 400

# Window bounds without the drop shadow (DWMWA_EXTENDED_FRAME_BOUNDS = 9)
$r = New-Object AdWin+RECT
if ([AdWin]::DwmGetWindowAttribute($h, 9, [ref]$r, 16) -ne 0) { [void][AdWin]::GetWindowRect($h, [ref]$r) }
$w = $r.Right - $r.Left; $hgt = $r.Bottom - $r.Top
if ($w -le 0 -or $hgt -le 0) { throw 'window has no size (minimized or hidden?)' }

# Screen copy of the window area (window is in front). PrintWindow is a fallback for occluded windows.
$bmp = New-Object System.Drawing.Bitmap($w, $hgt)
$g = [System.Drawing.Graphics]::FromImage($bmp)
try { $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $hgt))) }
catch {
  $hdc = $g.GetHdc(); [void][AdWin]::PrintWindow($h, $hdc, 2); $g.ReleaseHdc($hdc)
}
$g.Dispose()
$outDir = Split-Path -Parent $spec.out
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Force $outDir | Out-Null }
$bmp.Save($spec.out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

# Control rectangles via UI Automation (screen coords -> window-relative pixels)
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$AE = [System.Windows.Automation.AutomationElement]
$pad = 4; if ($null -ne $spec.pad) { $pad = [int]$spec.pad }
$regions = @(); $missing = @()
foreach ($rg in @($spec.regions)) {
  if ($null -eq $rg) { continue }
  $conds = @()
  if ($rg.automationId) { $conds += New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, [string]$rg.automationId) }
  if ($rg.name) { $conds += New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, [string]$rg.name) }
  if ($rg.className) { $conds += New-Object System.Windows.Automation.PropertyCondition($AE::ClassNameProperty, [string]$rg.className) }
  if ($rg.controlType) {
    $ct = [System.Windows.Automation.ControlType]::($rg.controlType)
    if ($ct) { $conds += New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $ct) }
  }
  if ($conds.Count -eq 0) { $missing += $rg.n; continue }
  $cond = $conds[0]
  if ($conds.Count -gt 1) { $cond = New-Object System.Windows.Automation.AndCondition(@(,[System.Windows.Automation.Condition[]]$conds)) }
  $el = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
  if (-not $el) { $missing += $rg.n; continue }
  $b = $el.Current.BoundingRectangle
  if ($b.IsEmpty -or $b.Width -le 0) { $missing += $rg.n; continue }
  $x = [math]::Round($b.X - $r.Left - $pad); $y = [math]::Round($b.Y - $r.Top - $pad)
  $regions += [ordered]@{ n = [int]$rg.n; rect = @($x, $y, [math]::Round($b.Width + 2 * $pad), [math]::Round($b.Height + 2 * $pad)) }
}

# Optional: list controls (to pick automationId / name for regions)
$elements = @()
if ($spec.list) {
  $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $max = 400; if ($spec.listMax) { $max = [int]$spec.listMax }
  foreach ($el in $all) {
    if ($elements.Count -ge $max) { break }
    $c = $el.Current; $b = $c.BoundingRectangle
    if ($b.IsEmpty -or $b.Width -lt 4 -or $b.Height -lt 4) { continue }
    if (-not $c.AutomationId -and -not $c.Name) { continue }
    $elements += [ordered]@{ automationId = $c.AutomationId; name = $c.Name; controlType = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''; className = $c.ClassName; rect = @([math]::Round($b.X - $r.Left), [math]::Round($b.Y - $r.Top), [math]::Round($b.Width), [math]::Round($b.Height)) }
  }
}

$scale = 1.0
try { $dpi = [AdWin]::GetDpiForWindow($h); if ($dpi -gt 0) { $scale = [math]::Round($dpi / 96.0, 2) } } catch { }

$result = [ordered]@{ image = (Split-Path -Leaf $spec.out); size = @($w, $hgt); scale = $scale; regions = $regions; missing = $missing; window = $proc.MainWindowTitle; elements = $elements }
$json = $result | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($spec.result, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Output ('ok ' + $w + 'x' + $hgt + ' regions=' + $regions.Count + ' missing=' + $missing.Count)
