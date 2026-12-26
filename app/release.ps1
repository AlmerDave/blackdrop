# Makes a release: the installer and latest.json, the small file the installed copies look at. Nothing is uploaded.
# The installer always has the same name, so the download page can point to it for good.
# Raise the version in Cargo.toml first.
# Usage:  .\release.ps1 -Key C:\path\to\blackdrop.key     (it asks for the key's password)
param([Parameter(Mandatory)][string]$Key)
$env:RUSTUP_HOME = 'C:\Softwares\rust\rustup'
$env:CARGO_HOME = 'C:\Softwares\rust\cargo'
$env:PATH = "C:\Softwares\rust\cargo\bin;C:\Softwares\mingw64\bin;$env:PATH"

if (-not (Test-Path -LiteralPath $Key)) { throw "No key at $Key" }
$feed = (Get-Content -Raw "$PSScriptRoot\tauri.conf.json" | ConvertFrom-Json).plugins.updater.endpoints | Select-Object -First 1
if (-not $feed) { throw 'tauri.conf.json names no address for updates yet (plugins.updater.endpoints)' }
$version = (Select-String -Path "$PSScriptRoot\Cargo.toml" -Pattern '^version = "(.+)"').Matches[0].Groups[1].Value

Push-Location $PSScriptRoot
$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -Raw -LiteralPath $Key).Trim()
try {
    & 'C:\Softwares\tauri-cli\node_modules\.bin\tauri.cmd' build
    if ($LASTEXITCODE -ne 0) { throw 'tauri build failed' }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY
    Pop-Location
}

$out = "$PSScriptRoot\target\release\bundle\nsis"
$built = "Blackdrop_${version}_x64-setup.exe"
$name = 'Blackdrop-setup.exe'
Move-Item -LiteralPath "$out\$built" "$out\$name" -Force -ErrorAction Stop
$latest = [ordered]@{
    version = $version
    platforms = [ordered]@{
        'windows-x86_64' = [ordered]@{
            signature = (Get-Content -Raw "$out\$built.sig" -ErrorAction Stop).Trim()
            url = $feed -replace '/latest/download/[^/]+$', "/download/v$version/$name"
        }
    }
}
[IO.File]::WriteAllText("$out\latest.json", ($latest | ConvertTo-Json -Depth 4)) # without a BOM: the updater would not read it
Remove-Item -LiteralPath "$out\$built.sig" # it is in latest.json: only what has to be uploaded stays
Write-Host "Release $version is in ${out}: upload $name and latest.json as v$version"
