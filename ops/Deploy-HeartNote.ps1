[CmdletBinding()]
param(
    [string]$Server = '60.205.208.74',
    [string]$OperationsDirectory = (Join-Path $PSScriptRoot '../../_ops')
)

$ErrorActionPreference = 'Stop'
. (Join-Path $OperationsDirectory 'Sync.Common.ps1')

$ssh = (Get-Command ssh.exe -ErrorAction Stop).Source
$scp = (Get-Command scp.exe -ErrorAction Stop).Source
$tar = (Get-Command tar.exe -ErrorAction Stop).Source
$connectionArguments = @(
    '-o', 'BatchMode=yes',
    '-o', 'IdentitiesOnly=yes',
    '-o', 'StrictHostKeyChecking=yes',
    '-o', "UserKnownHostsFile=$script:RoyalGcSshKnownHostsPath",
    '-o', 'ConnectTimeout=10',
    '-i', $script:RoyalGcSshPrivateKeyPath
)

$releaseId = [DateTime]::UtcNow.ToString("yyyyMMdd'T'HHmmss'Z'") + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$localBundle = Join-Path ([IO.Path]::GetTempPath()) "heart-note-$releaseId.tar.gz"
$remoteBundle = "/tmp/heart-note-$releaseId.tar.gz"
$packageRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$files = @(
    'server/app.py',
    'server/heart_push.py',
    'server/heart_home.py',
    'server/heart_vault.py',
    'server/heart_apns.py',
    'server/web/index.html',
    'server/web/app.js',
    'server/web/style.css',
    'server/web/push.js',
    'server/web/push.css',
    'server/web/sw.js',
    'server/web/notifications.html',
    'server/web/notifications.webmanifest',
    'server/web/heart-note.webmanifest',
    'server/web/push-icon.png',
    'server/web/push-icon-large.png',
    'server/web/home.css',
    'server/web/home.js',
    'server/web/home.html',
    'server/web/home-furniture.webp',
    'server/web/home-people.webp',
    'server/web/home-path.js',
    'server/web/home-garden.webp',
    'server/web/home-cook.webp',
    'server/web/home-room-living.webp',
    'server/web/home-room-kitchen.webp',
    'server/web/home-room-bedroom.webp',
    'server/web/home-room-balcony.webp',
    'server/web/home-wide-overview.webp',
    'server/web/home-wide-living.webp',
    'server/web/home-wide-kitchen.webp',
    'server/web/home-wide-bedroom.webp',
    'server/web/home-wide-balcony.webp',
    'server/web/home-chain-overview.webp',
    'server/web/home-chain-living.webp',
    'server/web/home-chain-bedroom.webp',
    'server/web/home-chain-balcony.webp',
    'server/web/home-chain-terrace.webp',
    'server/web/home-dressing-room.webp',
    'server/web/home-wearables.webp',
    'server/web/home-seated.webp',
    'server/web/home-cottage.webp',
    'server/web/home-rooms.webp',
    'server/web/home-shell.webp',
    'server/web/home-props.webp',
    'ops/deploy-remote.sh',
    'ops/heart-note.service',
    'ops/nginx-heart-note.conf',
    'ops/nginx-heart-note-zones.conf'
)

try {
    & $tar -czf $localBundle -C $packageRoot @files
    if ($LASTEXITCODE -ne 0) { throw 'Heart Note package could not be created.' }
    & $scp @connectionArguments $localBundle "root@${Server}:$remoteBundle"
    if ($LASTEXITCODE -ne 0) { throw 'Heart Note package could not be uploaded.' }

    $command = @'
set -eu
bundle=__BUNDLE__
stage=$(mktemp -d /tmp/heart-note-stage.XXXXXXXX)
trap 'rm -f -- "$bundle"; rm -rf -- "$stage"' EXIT
tar -xzf "$bundle" --no-same-owner --no-same-permissions -C "$stage"
bash "$stage/ops/deploy-remote.sh" "$stage" __RELEASE__
'@
    $command = $command.Replace("`r", "").Replace('__BUNDLE__', (ConvertTo-BashLiteral $remoteBundle)).Replace('__RELEASE__', (ConvertTo-BashLiteral $releaseId))
    Invoke-SshCommand -Ssh $ssh -ConnectionArguments $connectionArguments -Server $Server -User 'root' -RemoteCommand $command
}
finally {
    if (Test-Path -LiteralPath $localBundle) { Remove-Item -LiteralPath $localBundle }
}
