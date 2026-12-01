# Fotografa a página de teste com um Chrome headless isolado (perfil próprio, não toca no navegador do usuário).
param(
  [Parameter(Mandatory)] [string] $Url,
  [Parameter(Mandatory)] [string] $Out,
  [int] $Width = 1536,
  [int] $Height = 711,
  [double] $Scale = 1
)
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
$prof = Join-Path $env:TEMP "ms-teste-shot" # perfil temporário fora do OneDrive
$chromeArgs = @(
  "--headless=new", "--user-data-dir=$prof", "--no-first-run", "--no-default-browser-check",
  "--disable-extensions", "--hide-scrollbars", "--force-device-scale-factor=$Scale",
  "--window-size=$Width,$Height", "--virtual-time-budget=4000", "--screenshot=$Out", $Url
)
$p = Start-Process -FilePath $chrome -ArgumentList $chromeArgs -Wait -PassThru -WindowStyle Hidden
if (Test-Path $Out) { "ok $Out ($((Get-Item $Out).Length) bytes)" } else { "falhou (exit $($p.ExitCode))" }
