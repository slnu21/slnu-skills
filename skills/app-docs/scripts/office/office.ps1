# app-docs office adapter (Windows, PowerShell 5.1+): finish DOCX / HWPX files with the installed Word or Hangul.
# ASCII-only on purpose (PS 5.1 reads BOM-less UTF-8 as ANSI). Paths come from -SpecFile (UTF-8 JSON).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File office.ps1 -SpecFile spec.json
#
# spec.json: { "action": "probe" | "word-finish" | "hwp-pages" | "hwp-save", "file": "...", "out": "...", "format": "HWP|PDF|HWPX",
#              "pdf": "optional PDF path (word-finish)", "result": "result.json" }
#   probe        -> { word: bool, hwp: bool, hwpInstalled: bool, hwpModule: "path"|null }
#                   hwp is true only when Hangul's file-access security module is registered
#                   (HKCU\Software\HNC\HwpAutomation\Modules); otherwise every Open shows a security prompt, so we skip Hangul.
#   word-finish  -> update every table of contents + fields, save in place (optionally export PDF) -> { pages }
#   hwp-pages    -> { pages, texts: [ page text, ... ] }       (body text of each page, for table-of-contents page numbers)
#   hwp-save     -> save as another format (HWP / PDF / HWPX) -> { ok, pages }
param([Parameter(Mandatory = $true)][string]$SpecFile)
$ErrorActionPreference = 'Stop'
$spec = Get-Content -Raw -Encoding UTF8 $SpecFile | ConvertFrom-Json
$res = @{ ok = $false }

function Write-Result($obj) {
  $json = $obj | ConvertTo-Json -Depth 6
  [IO.File]::WriteAllText($spec.result, $json, (New-Object Text.UTF8Encoding $false))
}

# Remember the process this script started (Word / Hangul), so the caller can end it if we hang or time out.
function Save-NewPid($name, $before) {
  try {
    $new = Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | Select-Object -First 1
    if ($new) { [IO.File]::WriteAllText($spec.result + ".pid", [string]$new.Id) }
  } catch {}
}

function Test-ProgId($id) {
  try { return $null -ne [type]::GetTypeFromProgID($id) } catch { return $false }
}

function Get-HwpModule {
  try {
    $k = Get-ItemProperty -Path 'HKCU:\SOFTWARE\HNC\HwpAutomation\Modules' -ErrorAction Stop
    foreach ($p in $k.PSObject.Properties) {
      if ($p.Name -like 'PS*') { continue }
      if ($p.Value -and (Test-Path -LiteralPath ([string]$p.Value))) { return @{ name = $p.Name; path = [string]$p.Value } }
    }
  } catch {}
  return $null
}

function Open-Hwp {
  $m = Get-HwpModule
  if (-not $m) { throw "Hangul security module not registered (HKCU\SOFTWARE\HNC\HwpAutomation\Modules) - skipped to avoid security prompts" }
  $before = @(Get-Process -Name Hwp -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $h = New-Object -ComObject HWPFrame.HwpObject
  Save-NewPid 'Hwp' $before
  $reg = $false
  try { $reg = [bool]$h.RegisterModule("FilePathCheckDLL", $m.name) } catch {}
  if (-not $reg) { try { $h.Quit() } catch {}; throw "Hangul refused the security module ($($m.name)) - skipped to avoid security prompts" }
  try { $h.XHwpWindows.Item(0).Visible = $false } catch {}
  $fmt = if ($spec.file -match '\.hwp$') { "HWP" } else { "HWPX" }
  if (-not $h.Open($spec.file, $fmt, "forceopen:true")) { $h.Quit(); throw "Hangul could not open the file" }
  return $h
}

try {
  switch ($spec.action) {
    'probe' {
      $hi = Test-ProgId 'HWPFrame.HwpObject'
      $m = Get-HwpModule
      $res = @{ ok = $true; word = (Test-ProgId 'Word.Application'); hwpInstalled = $hi; hwpModule = $(if ($m) { $m.path } else { $null }); hwp = ($hi -and $null -ne $m) }
    }
    'word-finish' {
      $before = @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
      $w = New-Object -ComObject Word.Application
      Save-NewPid 'WINWORD' $before
      $w.Visible = $false
      $w.DisplayAlerts = 0
      try {
        $d = $w.Documents.Open($spec.file, $false, $false, $false)
        $d.Repaginate()
        foreach ($t in $d.TablesOfContents) { $null = $t.Update() }
        foreach ($s in $d.Sections) {
          foreach ($hf in @($s.Headers.Item(1), $s.Footers.Item(1))) { if ($hf.Exists) { $null = $hf.Range.Fields.Update() } }
        }
        $pages = $d.ComputeStatistics(2)
        $d.Save()
        if ($spec.pdf) { $d.ExportAsFixedFormat($spec.pdf, 17) }
        $d.Close($false)
        $res = @{ ok = $true; pages = $pages }
      } finally { $w.Quit() }
    }
    'hwp-pages' {
      $h = Open-Hwp
      try {
        $n = $h.PageCount
        $texts = @()
        for ($i = 0; $i -lt $n; $i++) { $texts += [string]$h.GetPageText($i, 0) }
        $res = @{ ok = $true; pages = $n; texts = $texts }
      } finally { $null = $h.Clear(1); $h.Quit() }
    }
    'hwp-save' {
      $h = Open-Hwp
      try {
        $ok = $h.SaveAs($spec.out, $spec.format, "")
        $res = @{ ok = [bool]$ok; pages = $h.PageCount }
      } finally { $null = $h.Clear(1); $h.Quit() }
    }
    default { throw "unknown action: $($spec.action)" }
  }
} catch {
  $res = @{ ok = $false; error = $_.Exception.Message }
}
Write-Result $res
