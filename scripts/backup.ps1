# Weekly backup of the live database and covers (see backup.mjs).
#   First time:  powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -Setup
# -Setup asks for the secret key, makes the first copy and, if it worked, adds a weekly
# task to Windows. The key is encrypted by Windows for this user on this computer.
param([switch]$Setup)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$dest = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'game-ratings-backups'
$keyFile = Join-Path $dest 'key.dpapi'
$logFile = Join-Path $dest 'backup.log'
$taskName = 'game-ratings backup'

function Invoke-Copy([securestring]$secure) {
  $env:SUPABASE_URL = 'https://ngpgkfdcrgeujpbxydfg.supabase.co'
  $env:SUPABASE_SECRET_KEY = (New-Object Net.NetworkCredential('', $secure)).Password
  try {
    # Windows PowerShell turns stderr of a program into errors: cmd joins the streams instead.
    $out = & cmd /d /c "node `"$PSScriptRoot\backup.mjs`" `"$dest`" 2>&1"
    $code = $LASTEXITCODE
  } finally {
    Remove-Item Env:SUPABASE_SECRET_KEY
  }
  $text = $out -join "`r`n"
  Add-Content -LiteralPath $logFile -Encoding UTF8 -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm')  код $code`r`n$text"
  Write-Host $text
  return $code
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null

if ($Setup) {
  $secure = Read-Host 'Вставьте секретный ключ Supabase (на экране его не видно) и нажмите Enter' -AsSecureString
  if ($secure.Length -eq 0) { Write-Host 'Ключ пустой, ничего не настроено.'; exit 1 }
  if ((Invoke-Copy $secure) -ne 0) { Write-Host 'Копия не получилась, ничего не настроено.'; exit 1 }
  ConvertFrom-SecureString $secure | Set-Content -LiteralPath $keyFile -Encoding ASCII

  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '12:10'
  # Missed because the computer was off: runs as soon as it is on again.
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Write-Host "Готово. Копии: $dest. Дальше каждое воскресенье в 12:10."
  exit 0
}

$problem = $null
try {
  $secure = Get-Content -LiteralPath $keyFile | ConvertTo-SecureString
  if ((Invoke-Copy $secure) -ne 0) { $problem = "Подробности: $logFile" }
} catch {
  $problem = $_.Exception.Message
}
if ($problem) {
  # Nobody reads logs: a backup that has stopped working must be noticed.
  (New-Object -ComObject WScript.Shell).Popup("Резервная копия «Наши игры» не сделана.`n$problem", 0, 'game-ratings', 48) | Out-Null
  exit 1
}
