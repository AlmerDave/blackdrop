# Builds Blackdrop with the portable toolchain in C:\Softwares and copies the app to C:\Softwares\Blackdrop.
# Usage:  .\build.ps1          (release build + copy)
#         .\build.ps1 -Dev     (debug build, run it with a console for logs)
param([switch]$Dev)
# No 'Stop' preference: cargo prints warnings on stderr, which Windows PowerShell would treat as fatal.
$env:RUSTUP_HOME = 'C:\Softwares\rust\rustup'
$env:CARGO_HOME = 'C:\Softwares\rust\cargo'
$env:PATH = "C:\Softwares\rust\cargo\bin;C:\Softwares\mingw64\bin;$env:PATH"

Push-Location $PSScriptRoot
try {
    if ($Dev) { cargo run; return }
    cargo build --release
    if ($LASTEXITCODE -ne 0) { throw "cargo build failed" }
    # The debug cache from -Dev runs is gigabytes and rarely needed: drop it so target\ stops growing (-Dev rebuilds it).
    if (Test-Path target\debug) { Remove-Item target\debug -Recurse -Force }
} finally { Pop-Location }

$ErrorActionPreference = 'Stop' # cargo is done: from here a failed copy must not end in "Built"
$dest = 'C:\Softwares\Blackdrop'
New-Item -ItemType Directory -Force $dest | Out-Null
$running = Get-Process Blackdrop -ErrorAction SilentlyContinue
if ($running) { $running | Stop-Process; $running | Wait-Process -Timeout 10 }
foreach ($try in 1..20) { # Windows can hold the file for a moment after the app is gone
    try { Copy-Item "$PSScriptRoot\target\release\blackdrop.exe" "$dest\Blackdrop.exe" -Force; break }
    catch { if ($try -eq 20) { throw }; Start-Sleep -Milliseconds 250 }
}
# The GNU toolchain links WebView2 through this loader DLL when it produces one.
$loader = "$PSScriptRoot\target\release\WebView2Loader.dll"
if (Test-Path $loader) { Copy-Item $loader $dest -Force }
Write-Host "Built: $dest\Blackdrop.exe"
