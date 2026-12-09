$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$Server = 'root@103.75.196.179'
$DeploymentId = [guid]::NewGuid().ToString('N')
$RemoteRelease = "/tmp/pedinote-release-$DeploymentId"
$RemoteArchive = "$RemoteRelease.tar.gz"
$Ssh = (Get-Command ssh.exe -ErrorAction Stop).Source
$Scp = (Get-Command scp.exe -ErrorAction Stop).Source
$Tar = (Get-Command tar.exe -ErrorAction Stop).Source
$Stage = Join-Path $env:TEMP "pedinote-deploy-$DeploymentId"
$Archive = Join-Path $env:TEMP "pedinote-release-$DeploymentId.tar.gz"
$ExitCode = 0

$RemoteScript = @'
#!/usr/bin/env bash
set -Eeuo pipefail

APP=/opt/notes
RELEASE=__REMOTE_RELEASE__
ARCHIVE=__REMOTE_ARCHIVE__
trap 'rm -rf "$RELEASE"; rm -f "$ARCHIVE"' EXIT

if [[ "$EUID" -ne 0 ]]; then
    echo 'Deployment must run as root.' >&2
    exit 1
fi
for command in python3 systemctl tar runuser; do
    if ! command -v "$command" >/dev/null 2>&1; then
        echo "Required command not found: $command" >&2
        exit 1
    fi
done

if ! getent group notes >/dev/null; then
    groupadd --system notes
fi
if ! id notes >/dev/null 2>&1; then
    useradd --system --gid notes --home-dir "$APP" --no-create-home --shell /usr/sbin/nologin notes
fi

install -d -o notes -g notes "$APP" "$APP/data"
if [[ ! -x "$APP/.venv/bin/python" ]]; then
    if ! python3 -m venv "$APP/.venv"; then
        echo 'Could not create the virtual environment. Install python3-venv on the server and retry.' >&2
        exit 1
    fi
fi
chown -R notes:notes "$APP/.venv"

cp -a "$RELEASE/app" "$APP/"
cp -a "$RELEASE/web" "$APP/"
install -o notes -g notes -m 0644 "$RELEASE/requirements.txt" "$APP/requirements.txt"
install -o root -g root -m 0644 "$RELEASE/notes.service" /etc/systemd/system/notes.service
chown -R notes:notes "$APP/app" "$APP/web"

runuser -u notes -- "$APP/.venv/bin/python" -m pip install --disable-pip-version-check -r "$APP/requirements.txt"

systemctl daemon-reload
systemctl enable notes
systemctl restart notes

for ((attempt = 1; attempt <= 10; attempt++)); do
    if systemctl is-active --quiet notes && (curl -fsS -o /dev/null --max-time 3 http://127.0.0.1:8730/ || wget -q -O /dev/null --timeout=3 http://127.0.0.1:8730/) >/dev/null 2>&1; then
        echo 'Deployment completed and PediNote responded on port 8730.'
        exit 0
    fi
    sleep 1
done

echo 'PediNote did not become healthy after restart.' >&2
systemctl status notes --no-pager >&2 || true
journalctl -u notes -n 40 --no-pager >&2 || true
exit 1
'@

try {
    foreach ($RequiredPath in @(
        'app\main.py',
        'app\cli.py',
        'web\index.html',
        'requirements.txt',
        'notes.service'
    )) {
        if (-not (Test-Path (Join-Path $ProjectRoot $RequiredPath) -PathType Leaf)) {
            throw "Required project file not found: $RequiredPath"
        }
    }

    New-Item -ItemType Directory -Path (Join-Path $Stage 'app') -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $Stage 'web') -Force | Out-Null
    Copy-Item (Join-Path $ProjectRoot 'app\*.py') (Join-Path $Stage 'app') -Force
    Copy-Item (Join-Path $ProjectRoot 'web\*') (Join-Path $Stage 'web') -Recurse -Force
    Copy-Item (Join-Path $ProjectRoot 'requirements.txt') $Stage -Force
    Copy-Item (Join-Path $ProjectRoot 'notes.service') $Stage -Force

    $RemoteScript = $RemoteScript.Replace('__REMOTE_RELEASE__', $RemoteRelease)
    $RemoteScript = $RemoteScript.Replace('__REMOTE_ARCHIVE__', $RemoteArchive)
    $RemoteScript = $RemoteScript.Replace("`r`n", "`n")
    [System.IO.File]::WriteAllText(
        (Join-Path $Stage 'deploy.sh'),
        $RemoteScript,
        [System.Text.Encoding]::ASCII
    )

    & $Tar -czf $Archive -C $Stage .
    if ($LASTEXITCODE -ne 0) {
        throw "Creating the release archive failed with exit code $LASTEXITCODE."
    }

    Write-Host "Uploading PediNote release to $Server..."
    & $Scp $Archive "${Server}:$RemoteArchive"
    if ($LASTEXITCODE -ne 0) {
        throw "scp failed with exit code $LASTEXITCODE."
    }

    $RemoteCommand = "bash -lc 'mkdir -p $RemoteRelease && tar -xzf $RemoteArchive -C $RemoteRelease && bash $RemoteRelease/deploy.sh'"
    Write-Host 'Installing dependencies and restarting notes.service...'
    & $Ssh $Server $RemoteCommand
    if ($LASTEXITCODE -ne 0) {
        throw "Remote deployment failed with exit code $LASTEXITCODE."
    }

    Write-Host 'Deployment succeeded.' -ForegroundColor Green
}
catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    $ExitCode = 1
}
finally {
    if (Test-Path $Stage) {
        Remove-Item $Stage -Recurse -Force
    }
    if (Test-Path $Archive) {
        Remove-Item $Archive -Force
    }
}

exit $ExitCode
