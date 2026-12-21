# Zips the extension into dist\CoM_MOTD_Crowdin_PL_Injector-<version>.zip, with manifest.json at the zip root.
# Built with .NET rather than Compress-Archive: Windows PowerShell 5.1's Compress-Archive writes "\" into entry
# names, which addons.mozilla.org (Firefox signing) rejects.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
$ext = Join-Path $root 'CoM_MOTD_Crowdin_PL_Injector'
$version = (Get-Content (Join-Path $ext 'manifest.json') -Raw | ConvertFrom-Json).version
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$zipPath = Join-Path $dist "CoM_MOTD_Crowdin_PL_Injector-$version.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath }

$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    Get-ChildItem $ext -Recurse -File | Sort-Object FullName | ForEach-Object {
        $entryName = $_.FullName.Substring($ext.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip, $_.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally {
    $zip.Dispose()
}
Write-Output $zipPath
