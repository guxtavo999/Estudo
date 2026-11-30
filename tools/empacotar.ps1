# Gera dist/public.zip e dist/app.zip para subir pelo Gerenciador de Arquivos da Hostinger.
# Alternativa ao Git do hPanel. Equivalente a tools/empacotar.mjs (use o que estiver disponível).
# Nunca entram: app/config.php, app/dados/, *.sqlite e public/api/caminho.php.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$raiz = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $raiz 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null

function Empacotar($origem, $destino, $excluir) {
    if (Test-Path $destino) { Remove-Item $destino }
    $zip = [System.IO.Compression.ZipFile]::Open($destino, 'Create')
    $n = 0
    try {
        Get-ChildItem -Path $origem -Recurse -File | ForEach-Object {
            $rel = $_.FullName.Substring($origem.Length).TrimStart('\', '/') -replace '\\', '/'
            if (& $excluir $rel) { return }
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal') | Out-Null
            $n++
        }
    } finally {
        $zip.Dispose()
    }
    return $n
}

$excluirApp = {
    param($rel)
    return ($rel -eq 'config.php') -or ($rel -like 'dados/*') -or ($rel -like '*.sqlite')
}
$excluirPublic = { param($rel) return ($rel -eq 'api/caminho.php') }

$nPublic = Empacotar (Join-Path $raiz 'public') (Join-Path $dist 'public.zip') $excluirPublic
$nApp = Empacotar (Join-Path $raiz 'app') (Join-Path $dist 'app.zip') $excluirApp
Write-Host "dist/public.zip: $nPublic arquivos"
Write-Host "dist/app.zip: $nApp arquivos (sem config.php e sem dados/)"
