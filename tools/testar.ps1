# Roda os testes JS e PHP. Requer node no PATH e PHP no PATH ou na variavel PHP_EXE.
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $PSScriptRoot)

$php = if ($env:PHP_EXE) { $env:PHP_EXE } else { 'php' }
$falhou = $false

if (Test-Path 'tests/js') {
    node --test tests/js/
    if ($LASTEXITCODE -ne 0) { $falhou = $true }
}

& $php tests/php/rodar.php
if ($LASTEXITCODE -ne 0) { $falhou = $true }

if ($falhou) { Write-Host 'FALHOU'; exit 1 }
Write-Host 'OK'
