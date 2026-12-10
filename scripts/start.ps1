$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCommand) { $nodeExecutable = $nodeCommand.Source }
else {
  $runtimePackage = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1
  if ($runtimePackage) { $nodeExecutable = Join-Path $runtimePackage.InstallLocation 'dependencies\node\bin\node.exe' }
}
if (-not $nodeExecutable -or -not (Test-Path -LiteralPath $nodeExecutable)) { throw '请先安装 Node.js 22 或更新版本。' }
Set-Location -LiteralPath $projectRoot
Write-Host 'HydroLab: http://127.0.0.1:5173'
& $nodeExecutable 'server/local.mjs' '--production'
