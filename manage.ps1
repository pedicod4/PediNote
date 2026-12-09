$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try { $Host.UI.RawUI.WindowTitle = 'PediNote Manager' } catch {}

$script:Root = $PSScriptRoot
$script:DataDir = Join-Path $script:Root 'data'
$script:ConfigFile = Join-Path $script:Root 'manage.config.json'
$script:UserDir = Join-Path $env:LOCALAPPDATA 'PediNote'
$script:LogDir = Join-Path $script:UserDir 'logs'
$script:PidFile = Join-Path $script:UserDir 'server.pid'
$script:ServerOut = Join-Path $script:LogDir 'server.out.log'
$script:ServerErr = Join-Path $script:LogDir 'server.err.log'
$script:CommandCwd = $script:Root
$script:Cfg = [ordered]@{
    Port = 8730; OpenBrowser = $true; Theme = 'Ocean'; Layout = 'Auto'; BoxStyle = 'Theme'
    Profile = 'Local'; DevPorts = @(8730); HackMsgs = 'Auto'; NetworkPath = ''; AutoDeploy = $false
    Splash = $true; Sounds = $false; Notify = $true; NotifyMinSecs = 10
}
$script:Python = $null
$script:PythonArgs = @()
$script:ServerInfoCache = $null
$script:ServerInfoCacheAt = [datetime]::MinValue
$script:ServerInfoCachePort = 0
$script:MenuPos = @{}
$script:CommandHistory = @()
$script:ExitRequested = $false
$script:ActiveActionWatch = $null
$script:ConsoleWidth = 66
$script:Th = $null
$script:Bx = $null
$script:EnglishKeyboardHkl = [IntPtr]::Zero
$script:EnglishKeyboardLanguage = 0x0409
$script:LastKeyboardRequest = [datetime]::MinValue
$script:EnglishKeyboardWarningShown = $false

if (-not ('PediNoteKeyboardApi' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class PediNoteKeyboardApi
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr LoadKeyboardLayout(string id, uint flags);

    [DllImport("user32.dll")]
    public static extern IntPtr ActivateKeyboardLayout(IntPtr layout, uint flags);

    [DllImport("user32.dll")]
    public static extern IntPtr GetKeyboardLayout(uint threadId);

    [DllImport("kernel32.dll")]
    public static extern IntPtr GetConsoleWindow();

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@
}

$script:Themes = [ordered]@{
    'Ocean' = @{ Border = 'DarkCyan'; Title = 'Cyan'; Accent = 'Yellow'; Text = 'Gray'; Dim = 'DarkGray'; SelFg = 'Black'; SelBg = 'Cyan'; Desc = 'DarkYellow' }
    'DOS Blue' = @{ Bg = 'DarkBlue'; Border = 'Cyan'; Title = 'Yellow'; Accent = 'White'; Text = 'White'; Dim = 'Gray'; SelFg = 'Black'; SelBg = 'Cyan'; Desc = 'Yellow'; Shadow = 'Black' }
    'Amber CRT' = @{ Bg = 'Black'; Border = 'DarkYellow'; Title = 'Yellow'; Accent = 'Yellow'; Text = 'DarkYellow'; Dim = 'DarkGray'; SelFg = 'Black'; SelBg = 'DarkYellow'; Desc = 'Yellow'; Shadow = 'DarkGray' }
    'Green CRT' = @{ Bg = 'Black'; Border = 'DarkGreen'; Title = 'Green'; Accent = 'Green'; Text = 'Green'; Dim = 'DarkGreen'; SelFg = 'Black'; SelBg = 'Green'; Desc = 'DarkGreen'; Shadow = 'DarkGray' }
    'Amber Glass' = @{ Border = 'DarkYellow'; Title = 'Yellow'; Accent = 'White'; Text = 'Gray'; Dim = 'DarkGray'; SelFg = 'Black'; SelBg = 'DarkYellow'; Desc = 'Yellow' }
    'Rose' = @{ Border = 'DarkMagenta'; Title = 'Magenta'; Accent = 'Yellow'; Text = 'Gray'; Dim = 'DarkGray'; SelFg = 'Black'; SelBg = 'Magenta'; Desc = 'Magenta' }
    'Mono' = @{ Border = 'Gray'; Title = 'White'; Accent = 'White'; Text = 'Gray'; Dim = 'DarkGray'; SelFg = 'Black'; SelBg = 'White'; Desc = 'Gray' }
    'Commodore 64' = @{ Bg = 'DarkBlue'; Border = 'Cyan'; Title = 'White'; Accent = 'Yellow'; Text = 'Cyan'; Dim = 'DarkCyan'; SelFg = 'DarkBlue'; SelBg = 'Cyan'; Desc = 'Cyan'; Shadow = 'Black'; Box = 'Single' }
    'Norton' = @{ Bg = 'DarkBlue'; Border = 'White'; Title = 'Yellow'; Accent = 'White'; Text = 'Cyan'; Dim = 'Gray'; SelFg = 'Black'; SelBg = 'DarkCyan'; Desc = 'Gray'; Shadow = 'Black'; Box = 'Double' }
    'ZX Spectrum' = @{ Bg = 'Black'; Border = 'White'; Title = 'Yellow'; Accent = 'Cyan'; Text = 'White'; Dim = 'DarkGray'; SelFg = 'Black'; SelBg = 'Yellow'; Desc = 'Cyan'; Shadow = 'DarkMagenta'; Box = 'Single' }
    'Game Boy' = @{ Bg = 'DarkGreen'; Border = 'Green'; Title = 'Green'; Accent = 'Green'; Text = 'Green'; Dim = 'Black'; SelFg = 'DarkGreen'; SelBg = 'Green'; Desc = 'Green'; Shadow = 'Black'; Box = 'Block' }
    'Matrix' = @{ Bg = 'Black'; Border = 'DarkGreen'; Title = 'Green'; Accent = 'White'; Text = 'Green'; Dim = 'DarkGreen'; SelFg = 'Black'; SelBg = 'Green'; Desc = 'DarkGreen'; Shadow = 'DarkGreen'; Box = 'ASCII'; Hack = $true }
    'Red Alert' = @{ Bg = 'Black'; Border = 'DarkRed'; Title = 'Red'; Accent = 'Red'; Text = 'Gray'; Dim = 'DarkRed'; SelFg = 'Black'; SelBg = 'Red'; Desc = 'Red'; Shadow = 'DarkRed'; Box = 'Block'; Hack = $true }
}
$script:Boxes = [ordered]@{
    'Double' = @{ TL = '╔'; TR = '╗'; BL = '╚'; BR = '╝'; H = '═'; V = '║'; SepL = '╟'; SepR = '╢' }
    'Single' = @{ TL = '┌'; TR = '┐'; BL = '└'; BR = '┘'; H = '─'; V = '│'; SepL = '├'; SepR = '┤' }
    'ASCII' = @{ TL = '+'; TR = '+'; BL = '+'; BR = '+'; H = '-'; V = '|'; SepL = '+'; SepR = '+' }
    'Block' = @{ TL = '█'; TR = '█'; BL = '█'; BR = '█'; H = '▀'; V = '█'; SepL = '█'; SepR = '█' }
}

function Set-Box {
    $name = [string]$script:Cfg.BoxStyle
    if (-not $script:Boxes.Contains($name)) {
        $name = if ($script:Th.Box -and $script:Boxes.Contains([string]$script:Th.Box)) { [string]$script:Th.Box } else { 'Double' }
    }
    $script:Bx = $script:Boxes[$name]
}

function Set-Theme([string]$Name) {
    if (-not $script:Themes.Contains($Name)) { $Name = 'Ocean' }
    $script:Th = $script:Themes[$Name].Clone()
    if (-not $script:Th.ContainsKey('Bg')) { $script:Th.Bg = $null }
    if (-not $script:Th.ContainsKey('Shadow')) { $script:Th.Shadow = 'DarkGray' }
    try {
        if ($script:Th.Bg) { [Console]::BackgroundColor = $script:Th.Bg; [Console]::ForegroundColor = 'Gray' }
        else { [Console]::ResetColor() }
    } catch {}
    Set-Box
}

function Short([string]$Text, [int]$Length) {
    if (-not $Text) { return '' }
    if ($Text.Length -le $Length) { return $Text }
    return $Text.Substring(0, [Math]::Max(0, $Length - 1)) + '…'
}

function New-Item2($Key, $Label, $Desc, $Action = $null, $Color = $null, $Data = $null) {
    [pscustomobject]@{ Key = [string]$Key; Label = [string]$Label; Desc = [string]$Desc; Action = $Action; Color = $Color; Data = $Data; Checked = $false }
}

function Load-Config {
    if (Test-Path $script:ConfigFile) {
        try {
            $saved = Get-Content $script:ConfigFile -Raw | ConvertFrom-Json
            if ([int]$saved.Port -ge 1024 -and [int]$saved.Port -le 65535) { $script:Cfg.Port = [int]$saved.Port }
            if ($null -ne $saved.OpenBrowser) { $script:Cfg.OpenBrowser = [bool]$saved.OpenBrowser }
            foreach ($name in @('Theme', 'Layout', 'BoxStyle', 'Profile', 'DevPorts', 'HackMsgs', 'Splash', 'Sounds', 'Notify', 'NotifyMinSecs', 'NetworkPath', 'AutoDeploy')) {
                if ($null -ne $saved.$name) { $script:Cfg[$name] = $saved.$name }
            }
        } catch { Write-Host 'Could not read manage.config.json; using defaults.' -ForegroundColor Yellow }
    }
}

function Save-Config {
    try { $script:Cfg | ConvertTo-Json | Set-Content -Path $script:ConfigFile -Encoding UTF8 }
    catch { Write-Host "Could not save settings: $($_.Exception.Message)" -ForegroundColor Red }
}

function Find-Python {
    $venvPython = Join-Path $script:Root '.venv\Scripts\python.exe'
    if (Test-Path $venvPython) {
        $script:Python = $venvPython
        $script:PythonArgs = @()
        return
    }
    $python = Get-Command python -ErrorAction SilentlyContinue
    if ($python) {
        $script:Python = $python.Source
        $script:PythonArgs = @()
        return
    }
    $launcher = Get-Command py -ErrorAction SilentlyContinue
    if ($launcher) {
        $script:Python = $launcher.Source
        $script:PythonArgs = @('-3')
        return
    }
    $script:Python = $null
    $script:PythonArgs = @()
}

function Refresh-Path {
    $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = ($machinePath + ';' + $userPath).Trim(';')
}

function Invoke-Python([string[]]$Arguments) {
    if (-not $script:Python) { return 9009 }
    $allArgs = @($script:PythonArgs) + @($Arguments)
    Push-Location $script:Root
    try {
        & $script:Python @allArgs
        return $LASTEXITCODE
    } finally { Pop-Location }
}

function Test-Dependencies {
    if (-not $script:Python) { return $false }
    $allArgs = @($script:PythonArgs) + @('-c', 'import fastapi, uvicorn, multipart, PIL, pywebpush, cryptography')
    Push-Location $script:Root
    try {
        & $script:Python @allArgs 2>$null | Out-Null
        return ($LASTEXITCODE -eq 0)
    } catch { return $false }
    finally { Pop-Location }
}

function Get-ServerInfo([switch]$Refresh) {
    $port = [int]$script:Cfg.Port
    if (-not $Refresh -and $script:ServerInfoCache -and $script:ServerInfoCachePort -eq $port -and
        ([datetime]::Now - $script:ServerInfoCacheAt).TotalSeconds -lt 30) {
        return $script:ServerInfoCache
    }
    $url = "http://127.0.0.1:$($script:Cfg.Port)/"
    $connections = @()
    try { $connections = @(Get-NetTCPConnection -LocalPort $script:Cfg.Port -State Listen -ErrorAction Stop) } catch {}
    $conn = $connections | Select-Object -First 1
    $pidValue = if ($conn) { [int]$conn.OwningProcess } else { 0 }
    $processName = ''
    if ($pidValue) { $p = Get-Process -Id $pidValue -ErrorAction SilentlyContinue; if ($p) { $processName = $p.ProcessName } }
    $healthy = $false
    if ($conn) {
        try {
            $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
            $healthy = ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500)
        } catch {
            if ($_.Exception.Response) {
                $statusCode = [int]$_.Exception.Response.StatusCode
                $healthy = ($statusCode -ge 200 -and $statusCode -lt 500)
            }
        }
    }
    $script:ServerInfoCache = [pscustomobject]@{ Url = $url; Listening = [bool]$conn; Pid = $pidValue; ProcessName = $processName; Healthy = $healthy }
    $script:ServerInfoCacheAt = [datetime]::Now
    $script:ServerInfoCachePort = $port
    return $script:ServerInfoCache
}

function Get-ManagedProcess {
    if (-not (Test-Path $script:PidFile)) { return $null }
    $recordedPort = [int]$script:Cfg.Port
    try {
        $rawPid = Get-Content $script:PidFile -Raw
        try { $record = $rawPid | ConvertFrom-Json } catch { $record = $null }
        if ($record -and $record.ProcessId) { $serverPid = [int]$record.ProcessId; if ($record.Port) { $recordedPort = [int]$record.Port } }
        else { $serverPid = [int]$rawPid }
    } catch { return $null }
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$serverPid" -ErrorAction SilentlyContinue
    if (-not $proc -or $proc.CommandLine -notmatch 'uvicorn\s+app\.main:app') { return $null }
    if ($proc.CommandLine -notmatch "--port\s+$recordedPort(\s|$)") { return $null }
    return $proc
}

function Say([string]$Text, [string]$Color = 'Gray') { Write-Host "  $Text" -ForegroundColor $Color }

function Ensure-EnglishKeyboard {
    try {
        if ($script:EnglishKeyboardHkl -eq [IntPtr]::Zero) {
            $script:EnglishKeyboardHkl = [PediNoteKeyboardApi]::LoadKeyboardLayout('00000409', 1)
            $script:EnglishKeyboardLanguage = 0x0409
            if ($script:EnglishKeyboardHkl -eq [IntPtr]::Zero) {
                $script:EnglishKeyboardHkl = [PediNoteKeyboardApi]::LoadKeyboardLayout('00000809', 1)
                $script:EnglishKeyboardLanguage = 0x0809
            }
            if ($script:EnglishKeyboardHkl -eq [IntPtr]::Zero) {
                if (-not $script:EnglishKeyboardWarningShown) {
                    Write-Warning 'No English keyboard layout is installed. Add English (United States or United Kingdom) in Windows language settings.'
                    $script:EnglishKeyboardWarningShown = $true
                }
                return $false
            }
        }

        $threadLayout = [PediNoteKeyboardApi]::GetKeyboardLayout(0)
        if (($threadLayout.ToInt64() -band 0xFFFF) -ne $script:EnglishKeyboardLanguage) {
            [void][PediNoteKeyboardApi]::ActivateKeyboardLayout($script:EnglishKeyboardHkl, 0)
        }

        $consoleWindow = [PediNoteKeyboardApi]::GetConsoleWindow()
        if ($consoleWindow -ne [IntPtr]::Zero) {
            $ownerPid = [uint32]0
            $windowThread = [PediNoteKeyboardApi]::GetWindowThreadProcessId($consoleWindow, [ref]$ownerPid)
            $windowLayout = [PediNoteKeyboardApi]::GetKeyboardLayout($windowThread)
            if (($windowLayout.ToInt64() -band 0xFFFF) -ne $script:EnglishKeyboardLanguage -and
                ([datetime]::Now - $script:LastKeyboardRequest).TotalMilliseconds -ge 500) {
                [void][PediNoteKeyboardApi]::PostMessage($consoleWindow, 0x0050, [IntPtr]::Zero, $script:EnglishKeyboardHkl)
                $script:LastKeyboardRequest = [datetime]::Now
            }
        }
        return $true
    } catch { return $false }
}

function Read-ManagerKey {
    while (-not [Console]::KeyAvailable) {
        [void](Ensure-EnglishKeyboard)
        Start-Sleep -Milliseconds 40
    }
    [void](Ensure-EnglishKeyboard)
    return [Console]::ReadKey($true)
}

function Read-ManagerLine([string]$Prompt) {
    [Console]::Write($Prompt)
    $buffer = ''
    while ($true) {
        if (-not [Console]::KeyAvailable) {
            [void](Ensure-EnglishKeyboard)
            Start-Sleep -Milliseconds 40
            continue
        }
        [void](Ensure-EnglishKeyboard)
        $key = [Console]::ReadKey($true)
        switch ($key.Key) {
            'Enter' { [Console]::WriteLine(); return $buffer }
            'Escape' { [Console]::WriteLine(); return '' }
            'Backspace' {
                if ($buffer.Length -gt 0) {
                    $buffer = $buffer.Substring(0, $buffer.Length - 1)
                    [Console]::Write("`b `b")
                }
            }
            default {
                if ($key.KeyChar -ne [char]0 -and -not [char]::IsControl($key.KeyChar)) {
                    $buffer += $key.KeyChar
                    [Console]::Write($key.KeyChar)
                }
            }
        }
    }
}

function Pause-Menu {
    Write-Host ''
    Write-Host '  Press any key to return...' -ForegroundColor DarkGray
    $watch = $script:ActiveActionWatch
    if ($watch -and $watch.IsRunning) { $watch.Stop() }
    try { [void](Read-ManagerKey) }
    finally { if ($watch) { $watch.Start() } }
}

function Confirm-Yes([string]$Message, [bool]$Default = $false) {
    $hint = if ($Default) { '(Y/n)' } else { '(y/N)' }
    Write-Host "  $Message $hint " -NoNewline -ForegroundColor Yellow
    $key = Read-ManagerKey
    Write-Host $key.KeyChar
    if ($key.Key -eq 'Enter') { return $Default }
    return ($key.KeyChar -ieq 'y')
}

function Draw-Header([string]$Title) {
    Clear-Host
    $b = $script:Bx
    $left = '  ◆ PediNote · Manager'
    $right = " $Title "
    $pad = ' ' * [Math]::Max(1, $script:ConsoleWidth - $left.Length - $right.Length)
    Write-Host ($b.TL + ($b.H * $script:ConsoleWidth) + $b.TR) -ForegroundColor $script:Th.Border
    Write-Host $b.V -NoNewline -ForegroundColor $script:Th.Border
    Write-Host $left -NoNewline -ForegroundColor $script:Th.Title
    Write-Host $pad -NoNewline
    Write-Host $right -NoNewline -ForegroundColor $script:Th.Accent
    Write-Host $b.V -ForegroundColor $script:Th.Border
    Write-Host ($b.BL + ($b.H * $script:ConsoleWidth) + $b.BR) -ForegroundColor $script:Th.Border
}

function Draw-WindowTop([int]$Offset, [int]$Width, [string]$Title) {
    $b = $script:Bx
    $label = " PediNote · $Title "
    $label = Short $label ($Width - 5)
    Write-Host (' ' * $Offset) -NoNewline
    Write-Host ($b.TL + ($b.H * 2)) -NoNewline -ForegroundColor $script:Th.Border
    Write-Host $label -NoNewline -ForegroundColor $script:Th.Title
    Write-Host (($b.H * [Math]::Max(1, $Width - 2 - $label.Length)) + $b.TR) -ForegroundColor $script:Th.Border
}

function Draw-WindowRow([int]$Offset, [int]$Width, [string]$Text, [string]$Fg, [string]$Bg = $null,
                        [string]$Extra = '', [string]$ExtraFg = $null, [int]$Column = 0) {
    $b = $script:Bx
    Write-Host (' ' * $Offset) -NoNewline
    Write-Host $b.V -NoNewline -ForegroundColor $script:Th.Border
    if ($Extra -and $Column -gt 0 -and $Column -lt $Width - 4) {
        $main = Short $Text $Column
        $main = $main.PadRight($Column)
        $room = $Width - $Column
        $extraText = Short $Extra ($room - 1)
        $extraText = $extraText.PadRight($room)
        if ($Bg) {
            Write-Host $main -NoNewline -ForegroundColor $Fg -BackgroundColor $Bg
            Write-Host $extraText -NoNewline -ForegroundColor $ExtraFg -BackgroundColor $Bg
        } else {
            Write-Host $main -NoNewline -ForegroundColor $Fg
            Write-Host $extraText -NoNewline -ForegroundColor $ExtraFg
        }
    } else {
        if ($Text.Length -gt $Width) { $Text = Short $Text $Width }
        if ($Bg) { Write-Host $Text.PadRight($Width) -NoNewline -ForegroundColor $Fg -BackgroundColor $Bg }
        else { Write-Host $Text.PadRight($Width) -NoNewline -ForegroundColor $Fg }
    }
    Write-Host $b.V -ForegroundColor $script:Th.Border
}

function Draw-WindowSep([int]$Offset, [int]$Width) {
    $b = $script:Bx
    Write-Host (' ' * $Offset) -NoNewline
    Write-Host ($b.SepL + ($b.H * $Width) + $b.SepR) -ForegroundColor $script:Th.Border
}

function Get-MenuLayout([int]$ItemCount, [bool]$HasStatus) {
    $cw = [Console]::WindowWidth
    $ch = [Console]::WindowHeight
    $mode = [string]$script:Cfg.Layout
    $fit = ($mode -eq 'Fit' -or ($mode -eq 'Auto' -and ($cw -ge 118 -or $ch -ge 36)))
    $width = if ($fit) { [Math]::Min(150, [Math]::Max(68, $cw - 8)) } else { 68 }
    $width = [Math]::Min($width, [Math]::Max(40, $cw - 2))
    $height = $ItemCount + 7 + $(if ($HasStatus) { 2 } else { 0 })
    return [pscustomobject]@{
        Width = $width
        Offset = [Math]::Max(0, [int][Math]::Floor(($cw - $width - 2) / 2))
        Top = [Math]::Max(0, [int][Math]::Floor(($ch - $height - 2) / 2))
    }
}

function Draw-StatusBadges([int]$Offset, [int]$Width) {
    $server = Get-ServerInfo
    $pythonState = if ($script:Python) { 'Python' } else { 'Python missing' }
    $repo = Test-Path (Join-Path $script:Root '.git')
    $badges = @(
        [pscustomobject]@{ Name = $pythonState; Ok = [bool]$script:Python }
        [pscustomobject]@{ Name = 'Git'; Ok = (Test-Path (Join-Path $script:Root '.git')) }
        [pscustomobject]@{ Name = 'Server'; Ok = ($server.Listening -and $server.Healthy) }
        [pscustomobject]@{ Name = 'Data'; Ok = (Test-Path $script:DataDir) }
    )
    Write-Host (' ' * $Offset) -NoNewline
    Write-Host $script:Bx.V -NoNewline -ForegroundColor $script:Th.Border
    $used = 1
    foreach ($badge in $badges) {
        Write-Host '● ' -NoNewline -ForegroundColor $(if ($badge.Ok) { 'Green' } else { 'Red' })
        Write-Host "$($badge.Name)  " -NoNewline -ForegroundColor $script:Th.Dim
        $used += 4 + $badge.Name.Length
    }
    Write-Host (' ' * [Math]::Max(0, $Width - $used)) -NoNewline
    Write-Host $script:Bx.V -ForegroundColor $script:Th.Border
}

function Read-CommandLine {
    [Console]::CursorVisible = $true
    $prompt = "PS $script:CommandCwd> "
    $buffer = ''
    $position = 0
    $historyIndex = -1
    $history = @($script:CommandHistory)
    $row = [Console]::CursorTop
    while ($true) {
        [Console]::SetCursorPosition(0, $row)
        $visible = Short ($prompt + $buffer) ([Math]::Max(1, [Console]::WindowWidth - 1))
        [Console]::Write($visible.PadRight([Math]::Max(1, [Console]::WindowWidth - 1)))
        [Console]::SetCursorPosition([Math]::Min([Console]::WindowWidth - 1, $prompt.Length + $position), $row)
        $key = Read-ManagerKey
        switch ($key.Key) {
            'Enter' { [Console]::SetCursorPosition(0, $row + 1); return $buffer }
            'Escape' { [Console]::SetCursorPosition(0, $row + 1); return '' }
            'LeftArrow' { if ($position -gt 0) { $position-- } }
            'RightArrow' { if ($position -lt $buffer.Length) { $position++ } }
            'Home' { $position = 0 }
            'End' { $position = $buffer.Length }
            'Backspace' { if ($position -gt 0) { $buffer = $buffer.Remove($position - 1, 1); $position-- } }
            'Delete' { if ($position -lt $buffer.Length) { $buffer = $buffer.Remove($position, 1) } }
            { $_ -in 'UpArrow', 'PageUp' } {
                if ($history.Count) { if ($historyIndex -lt 0) { $historyIndex = $history.Count }; $historyIndex = [Math]::Max(0, $historyIndex - 1); $buffer = [string]$history[$historyIndex]; $position = $buffer.Length }
            }
            { $_ -in 'DownArrow', 'PageDown' } {
                if ($historyIndex -ge 0) { $historyIndex++; if ($historyIndex -ge $history.Count) { $historyIndex = -1; $buffer = '' } else { $buffer = [string]$history[$historyIndex] }; $position = $buffer.Length }
            }
            default { if ($key.KeyChar -ne [char]0 -and -not [char]::IsControl($key.KeyChar)) { $buffer = $buffer.Insert($position, [string]$key.KeyChar); $position++ } }
        }
    }
}

function Invoke-UserCommand {
    [Console]::CursorVisible = $true
    Write-Host ''
    $line = Read-CommandLine
    if (-not $line.Trim()) { [Console]::CursorVisible = $false; return }
    $script:CommandHistory = @(@($script:CommandHistory | Where-Object { $_ -ne $line }) + $line | Select-Object -Last 50)
    $parts = $line.Trim() -split '\s+', 2
    $cmd = $parts[0].ToLowerInvariant()
    $arg = if ($parts.Count -gt 1) { $parts[1].Trim().Trim('"') } else { '' }
    switch ($cmd) {
        'theme' {
            $hit = @($script:Themes.Keys | Where-Object { $_ -ieq $arg } | Select-Object -First 1)
            if ($hit.Count) { $script:Cfg.Theme = $hit[0]; Set-Theme $hit[0]; Save-Config }
            else { Say ('Themes: ' + ($script:Themes.Keys -join ', ')) 'Yellow' }
        }
        'layout' {
            $hit = @(@('Auto', 'Fixed', 'Fit') | Where-Object { $_ -ieq $arg })
            if ($hit.Count) { $script:Cfg.Layout = $hit[0]; Save-Config } else { Say 'Layouts: Auto, Fixed, Fit' 'Yellow' }
        }
        'box' {
            $hit = @(@('Theme', 'Double', 'Single', 'ASCII', 'Block') | Where-Object { $_ -ieq $arg })
            if ($hit.Count) { $script:Cfg.BoxStyle = $hit[0]; Set-Box; Save-Config } else { Say 'Boxes: Theme, Double, Single, ASCII, Block' 'Yellow' }
        }
        'cd' {
            if (-not $arg) { Say "folder: $script:CommandCwd" $script:Th.Text }
            else {
                $target = if ([IO.Path]::IsPathRooted($arg)) { $arg } else { Join-Path $script:CommandCwd $arg }
                if (Test-Path -LiteralPath $target -PathType Container) { $script:CommandCwd = (Resolve-Path -LiteralPath $target).ProviderPath; Say "folder: $script:CommandCwd" 'Green' }
                else { Say "folder not found: $target" 'Red' }
            }
        }
        'help' { Say 'Built-ins: help, cls, exit, cd <folder>, theme <name>, layout <mode>, box <style>' $script:Th.Text }
        { $_ -in 'exit', 'quit' } { $script:ExitRequested = $true }
        { $_ -in 'cls', 'clear' } {}
        default {
            try {
                Push-Location -LiteralPath $script:CommandCwd
                Invoke-Expression $line | Out-Host
                if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { Say "Exit code: $LASTEXITCODE" 'Yellow' }
            } catch { Say $_.Exception.Message 'Red' }
            finally { Pop-Location }
        }
    }
    Pause-Menu
    [Console]::CursorVisible = $false
}

function Select-Menu {
    param([string]$Title, [object[]]$Items, [switch]$Status, [switch]$Multi, [int]$Start = -1,
          [switch]$Preview, [scriptblock]$OnMove)
    if (-not $Items -or $Items.Count -eq 0) { return $null }
    $n = $Items.Count
    $selected = if ($Start -ge 0) { [Math]::Min($Start, $n - 1) } elseif ($script:MenuPos.ContainsKey($Title)) { [Math]::Min([int]$script:MenuPos[$Title], $n - 1) } else { 0 }
    $oldCursor = [Console]::CursorVisible
    [Console]::CursorVisible = $false
    $layout = $null
    $column = 0
    $itemStart = 0
    $windowWidth = 0
    $windowHeight = 0
    $lastClock = ''
    $full = $true

    $drawItem = {
        param([int]$Index)
        $item = $Items[$Index]
        $isSelected = ($Index -eq $selected)
        $arrow = if ($isSelected) { '►' } else { ' ' }
        $keyLabel = if ($Multi) { if ($item.Checked) { '[x]' } else { '[ ]' } } elseif ($item.Key) { "[$($item.Key)]" } else { '   ' }
        $row = " $arrow $keyLabel  $($item.Label)"
        $description = if ($column -gt 0 -and $row.Length -le $column - 2) { [string]$item.Desc } else { '' }
        [Console]::SetCursorPosition(0, $itemStart + $Index)
        if ($isSelected) { Draw-WindowRow $layout.Offset $layout.Width $row $script:Th.SelFg $script:Th.SelBg $description $script:Th.SelFg $column }
        else { Draw-WindowRow $layout.Offset $layout.Width $row $(if ($item.Color) { $item.Color } else { $script:Th.Text }) $null $description $script:Th.Dim $column }
    }
    $drawDescription = {
        [Console]::SetCursorPosition(0, $layout.Top + $n + 4 + $(if ($Status) { 2 } else { 0 }))
        Draw-WindowRow $layout.Offset $layout.Width (' ' + (Short $Items[$selected].Desc ($layout.Width - 2))) $script:Th.Desc
    }
    $drawFooter = {
        $hint = if ($Multi) { '↑↓ Move   Space Mark   A All   Enter Confirm   Esc Back' }
                elseif ($Preview) { '↑↓ / ←→ Preview   Enter Keep   Esc Cancel' }
                elseif ($Status) { '↑↓ Move   Enter Open   Tab Command   Esc Exit' }
                else { '↑↓ Move   Enter Open   Esc Back   Tab Command' }
        $clock = (Get-Date).ToString('HH:mm')
        $footerWidth = [Math]::Max(20, [Console]::WindowWidth - $layout.Offset - 2)
        $barText = Short $hint ([Math]::Max(1, $footerWidth - $clock.Length - 2))
        $barGap = [Math]::Max(1, $footerWidth - $barText.Length - $clock.Length)
        [Console]::SetCursorPosition(0, $layout.Top + $n + 6 + $(if ($Status) { 2 } else { 0 }))
        Write-Host (' ' * $layout.Offset) -NoNewline
        Write-Host ($barText + (' ' * $barGap) + $clock) -ForegroundColor $script:Th.Dim
        $script:LastMenuClock = (Get-Date).ToString('HH:mm')
    }

    try {
        while ($true) {
            [void](Ensure-EnglishKeyboard)
            $currentWidth = [Console]::WindowWidth
            $currentHeight = [Console]::WindowHeight
            if ($currentWidth -ne $windowWidth -or $currentHeight -ne $windowHeight) {
                $windowWidth = $currentWidth
                $windowHeight = $currentHeight
                $layout = Get-MenuLayout $n ([bool]$Status)
                $column = if ($layout.Width -ge 96) { 50 } else { 0 }
                $itemStart = $layout.Top + 2 + $(if ($Status) { 2 } else { 0 })
                $full = $true
            }
            if ($full) {
                Clear-Host
                [Console]::SetCursorPosition(0, $layout.Top)
                Draw-WindowTop $layout.Offset $layout.Width $Title
                if ($Status) { Draw-StatusBadges $layout.Offset $layout.Width; Draw-WindowSep $layout.Offset $layout.Width }
                Draw-WindowRow $layout.Offset $layout.Width '' $script:Th.Text
                for ($i = 0; $i -lt $n; $i++) { & $drawItem $i }
                [Console]::SetCursorPosition(0, $itemStart + $n)
                Draw-WindowRow $layout.Offset $layout.Width '' $script:Th.Text
                Draw-WindowSep $layout.Offset $layout.Width
                & $drawDescription
                $b = $script:Bx
                Write-Host (' ' * $layout.Offset) -NoNewline
                Write-Host ($b.BL + ($b.H * $layout.Width) + $b.BR) -ForegroundColor $script:Th.Border
                & $drawFooter
                $full = $false
            }
            if (-not [Console]::KeyAvailable) {
                $clock = (Get-Date).ToString('HH:mm')
                if ($clock -ne $script:LastMenuClock) { & $drawFooter }
                Start-Sleep -Milliseconds 40
                continue
            }
            $key = [Console]::ReadKey($true)
            $old = $selected
            $itemChanged = $false
            $redrawAll = $false
            switch ($key.Key) {
                'UpArrow' { $selected = ($selected - 1 + $n) % $n }
                'DownArrow' { $selected = ($selected + 1) % $n }
                'LeftArrow' { if ($Preview) { $selected = ($selected - 1 + $n) % $n } else { return $null } }
                'RightArrow' { if ($Preview) { $selected = ($selected + 1) % $n } else { $script:MenuPos[$Title] = $selected; return $Items[$selected] } }
                'Home' { $selected = 0 }
                'End' { $selected = $n - 1 }
                'Tab' { Invoke-UserCommand; if ($script:ExitRequested) { return $null }; $full = $true }
                'Spacebar' { if ($Multi) { $Items[$selected].Checked = -not $Items[$selected].Checked; $itemChanged = $true } }
                'Enter' {
                    if ($Preview) { if ($OnMove) { & $OnMove $Items[$selected] }; $script:MenuPos[$Title] = $selected; return $Items[$selected] }
                    $script:MenuPos[$Title] = $selected
                    return $Items[$selected]
                }
                'Escape' { return $null }
                'Backspace' { return $null }
                default {
                    if ($Multi -and $key.KeyChar -match '^[Aa]$') {
                        $allChecked = (@($Items | Where-Object { -not $_.Checked }).Count -eq 0)
                        foreach ($item in $Items) { $item.Checked = -not $allChecked }
                        $redrawAll = $true
                    } elseif (-not $Multi -and $key.KeyChar -ne [char]0) {
                        $shortcut = $Items | Where-Object { $_.Key -and $_.Key -ieq [string]$key.KeyChar } | Select-Object -First 1
                        if ($shortcut) { $script:MenuPos[$Title] = [Array]::IndexOf($Items, $shortcut); return $shortcut }
                    }
                }
            }
            if ($selected -ne $old) {
                $script:MenuPos[$Title] = $selected
                if ($OnMove) { & $OnMove $Items[$selected]; $full = $true }
                if ($script:Cfg.Sounds) { try { [Console]::Beep(1400, 6) } catch {} }
            }
            if (-not $full) {
                if ($redrawAll) { for ($i = 0; $i -lt $n; $i++) { & $drawItem $i } }
                elseif ($itemChanged) { & $drawItem $selected }
                if ($selected -ne $old) { & $drawItem $old; & $drawItem $selected; & $drawDescription }
                & $drawFooter
            }
        }
    } finally { [Console]::CursorVisible = $oldCursor }
}

function Show-Status {
    Draw-Header 'System status'
    Find-Python
    if ($script:Python) {
        $versionArgs = @($script:PythonArgs) + @('--version')
        $version = & $script:Python @versionArgs 2>&1
        Say "Python     : $version" 'Green'
        $dependenciesOk = Test-Dependencies
        Say ("Dependencies: {0}" -f $(if ($dependenciesOk) { 'installed' } else { 'missing - choose Install / update dependencies' })) $(if ($dependenciesOk) { 'Green' } else { 'Yellow' })
    } else { Say 'Python     : not found (install Python 3.10+ and add it to PATH)' 'Red' }
    Say ("App files  : {0}" -f $(if (Test-Path (Join-Path $script:Root 'app\main.py')) { 'present' } else { 'missing' })) 'Gray'
    Say ("Web files  : {0}" -f $(if (Test-Path (Join-Path $script:Root 'web\index.html')) { 'present' } else { 'missing' })) 'Gray'
    Say ("Data folder: {0}" -f $(if (Test-Path $script:DataDir) { $script:DataDir } else { 'will be created on first run' })) 'Gray'
    $dbPath = Join-Path $script:DataDir 'notes.db'
    if (Test-Path $dbPath) { Say ("Database   : {0:N1} MB" -f ((Get-Item $dbPath).Length / 1MB)) $script:Th.Text } else { Say 'Database   : not initialized yet' $script:Th.Dim }
    $uploadCount = @(Get-ChildItem (Join-Path $script:DataDir 'uploads') -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notlike '*.thumb' }).Count
    Say "Attachments: $uploadCount file(s)" $script:Th.Text
    $server = Get-ServerInfo -Refresh
    if ($server.Listening -and $server.Healthy) { Say "Server     : responding at $($server.Url) ($($server.ProcessName), PID $($server.Pid))" 'Green' }
    elseif ($server.Listening) { Say "Server     : port in use by $($server.ProcessName), PID $($server.Pid); app did not respond" 'Yellow' }
    else { Say "Server     : stopped (port $($script:Cfg.Port) is free)" 'DarkGray' }
    Say "Local URL  : $($server.Url)" 'Cyan'
    Write-Host ''
    Pause-Menu
}

function Start-Server {
    Draw-Header 'Start server'
    if (-not $script:Python) { Find-Python }
    if (-not $script:Python) { Say 'Python 3.10 or newer was not found.' 'Red'; Pause-Menu; return }
    if (-not (Test-Dependencies)) { Say 'Dependencies are missing. Run Install / update dependencies first.' 'Yellow'; Pause-Menu; return }
    $server = Get-ServerInfo -Refresh
    if ($server.Listening) {
        if ($server.Healthy) { Say "Already running at $($server.Url)" 'Green' }
        else { Say "Port $($script:Cfg.Port) is already occupied by $($server.ProcessName) (PID $($server.Pid))." 'Red' }
        if ($server.Healthy -and $script:Cfg.OpenBrowser) { Start-Process $server.Url }
        Pause-Menu
        return
    }
    if (-not (Test-Path $script:LogDir)) { New-Item -ItemType Directory -Path $script:LogDir -Force | Out-Null }
    Remove-Item $script:ServerOut, $script:ServerErr -Force -ErrorAction SilentlyContinue
    $env:NOTES_DATA = $script:DataDir
    if ($script:Cfg.Profile -eq 'Local') { $env:NOTES_INSECURE_COOKIE = '1' }
    else { Remove-Item Env:\NOTES_INSECURE_COOKIE -ErrorAction SilentlyContinue }
    $env:PYTHONUNBUFFERED = '1'
    $pythonArgs = @($script:PythonArgs) + @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', [string]$script:Cfg.Port)
    if ($script:Cfg.Profile -eq 'Proxy') { $pythonArgs += @('--proxy-headers', '--forwarded-allow-ips=127.0.0.1') }
    $argumentLine = ($pythonArgs | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
    try {
        $proc = Start-Process -FilePath $script:Python -ArgumentList $argumentLine -WorkingDirectory $script:Root `
            -RedirectStandardOutput $script:ServerOut -RedirectStandardError $script:ServerErr -WindowStyle Hidden -PassThru
        [pscustomobject]@{ ProcessId = $proc.Id; Port = [int]$script:Cfg.Port } | ConvertTo-Json -Compress | Set-Content -Path $script:PidFile -Encoding ASCII
    } catch { Say "Could not start server: $($_.Exception.Message)" 'Red'; Pause-Menu; return }

    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 300
        $server = Get-ServerInfo -Refresh
        if ($server.Healthy) { $ready = $true; break }
        if ($proc.HasExited) { break }
    }
    if ($ready) {
        Say "Server is ready: $($server.Url)" 'Green'
        if ($script:Cfg.OpenBrowser) { Start-Process $server.Url }
    } else {
        Say 'Server did not become ready. Check Logs for the startup error.' 'Red'
        if ($proc.HasExited) { Remove-Item $script:PidFile -Force -ErrorAction SilentlyContinue }
    }
    Pause-Menu
}

function Stop-Server {
    Draw-Header 'Stop server'
    $managed = Get-ManagedProcess
    if (-not $managed) {
        Remove-Item $script:PidFile -Force -ErrorAction SilentlyContinue
        Say 'No manager-owned server process was found. Other processes will not be stopped.' 'Yellow'
        Pause-Menu
        return
    }
    if (Confirm-Yes "Stop PediNote server (PID $($managed.ProcessId))?") {
        try {
            Stop-Process -Id ([int]$managed.ProcessId) -ErrorAction Stop
            Remove-Item $script:PidFile -Force -ErrorAction SilentlyContinue
            $null = Get-ServerInfo -Refresh
            Say 'Server stopped.' 'Green'
        } catch { Say "Could not stop server: $($_.Exception.Message)" 'Red' }
    }
    Pause-Menu
}

function Install-Dependencies {
    Draw-Header 'Install dependencies'
    Find-Python
    if (-not $script:Python) { Say 'Install Python 3.10+ first, then run this manager again.' 'Red'; Pause-Menu; return }
    $venvPython = Join-Path $script:Root '.venv\Scripts\python.exe'
    if (-not (Test-Path $venvPython)) {
        Say 'Creating project virtual environment...' 'Cyan'
        $code = Invoke-Python @('-m', 'venv', '.venv')
        if ($code -ne 0) { Say 'Could not create .venv.' 'Red'; Pause-Menu; return }
        Find-Python
    }
    Say 'Installing requirements.txt into .venv...' 'Cyan'
    $code = Invoke-Python @('-m', 'pip', 'install', '-r', 'requirements.txt')
    if ($code -eq 0) { Say 'Dependencies installed.' 'Green' } else { Say "pip exited with code $code." 'Red' }
    Pause-Menu
}

function Install-Prerequisites {
    Draw-Header 'Install prerequisites'
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Say 'winget was not found. Install Python 3.10+ and Git manually.' 'Yellow'
        Say 'Python: https://www.python.org/downloads/windows/' $script:Th.Dim
        Say 'Git: https://git-scm.com/download/win' $script:Th.Dim
        Pause-Menu
        return
    }
    foreach ($package in @(@('python', 'Python.Python.3.12', 'Python 3.12'), @('git', 'Git.Git', 'Git'))) {
        if (Get-Command $package[0] -ErrorAction SilentlyContinue) { Say "$($package[2]) already installed." 'Green'; continue }
        if (Confirm-Yes "Install $($package[2]) with winget?" $false) {
            & winget install --id $package[1] -e --accept-source-agreements --accept-package-agreements | Out-Host
            Refresh-Path
            if ($LASTEXITCODE -ne 0) { Say "Installation failed: $($package[2])" 'Red' }
        }
    }
    Find-Python
    if ($script:Python -and (Confirm-Yes 'Create/update the project virtual environment now?' $true)) { Install-Dependencies }
    Pause-Menu
}

function Act-LiveLogs {
    $items = @(
        (New-Item2 '1' 'Start server + watch live log' 'Start the local server and follow stdout/stderr' $null)
        (New-Item2 '2' 'Re-attach to server logs' 'Watch output from the manager-owned server' $null)
        (New-Item2 '3' 'Tail latest PediNote app log' 'Newest log under the data folder, if present' $null)
        (New-Item2 '4' 'Tail manager log' 'Manager operations and timestamps' $null)
        (New-Item2 '5' 'Stop manager-owned server' 'Stop only the process started by this manager' $null 'Yellow')
    )
    while ($true) {
        $choice = Select-Menu 'Live logs' $items
        if (-not $choice) { return }
        switch ($choice.Key) {
            '1' { Start-Server; if ((Get-ServerInfo).Listening) { Watch-Logs } }
            '2' { Watch-Logs }
            '3' {
                $file = Get-ChildItem (Join-Path $script:DataDir 'logs') -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
                if ($file) { Watch-File $file.FullName } else { Draw-Header 'Live logs'; Say 'No application log file found under data\logs.' 'Yellow'; Pause-Menu }
            }
            '4' {
                $file = Join-Path $script:UserDir 'manage.log'
                if (Test-Path $file) { Watch-File $file } else { Draw-Header 'Live logs'; Say 'No manager log yet.' 'Yellow'; Pause-Menu }
            }
            '5' { Stop-Server }
        }
    }
}

function Get-OnlineTarget {
    $deployScript = Join-Path $script:Root 'deploy.ps1'
    if (-not (Test-Path $deployScript -PathType Leaf)) { throw 'deploy.ps1 was not found; cannot determine the online server.' }
    $source = Get-Content $deployScript -Raw -Encoding UTF8
    $match = [regex]::Match($source, '(?m)^\s*\$Server\s*=\s*''([^'']+)''')
    if (-not $match.Success -or $match.Groups[1].Value -notmatch '^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$') {
        throw 'Could not read a valid SSH target from deploy.ps1.'
    }
    return $match.Groups[1].Value
}

function Invoke-OnlineSsh([string]$RemoteCommand = '') {
    $ssh = Get-Command ssh.exe -ErrorAction SilentlyContinue
    if (-not $ssh) { Say 'OpenSSH client (ssh.exe) was not found.' 'Red'; return 9009 }
    try { $target = Get-OnlineTarget } catch { Say $_.Exception.Message 'Red'; return 1 }
    Say "Connecting to $target ..." $script:Th.Dim
    if ($RemoteCommand) { & $ssh.Source -o 'ConnectTimeout=10' $target $RemoteCommand }
    else { & $ssh.Source -o 'ConnectTimeout=10' $target }
    return $LASTEXITCODE
}

function Invoke-OnlineStatus {
    Draw-Header 'Online server status'
    $healthCheck = '(curl -fsS -o /dev/null --max-time 3 http://127.0.0.1:8730/ || wget -q -O /dev/null --timeout=3 http://127.0.0.1:8730/)'
    $command = 'systemctl status notes --no-pager -l; if systemctl is-active --quiet notes; then ' + $healthCheck + ' && echo "HTTP health: OK" || echo "HTTP health: FAILED"; else echo "HTTP health: service is not active"; fi'
    $code = Invoke-OnlineSsh $command
    if ($code -ne 0) { Say "SSH/status command exited with code $code." 'Yellow' }
    Pause-Menu
}

function Invoke-OnlineServiceAction([ValidateSet('start', 'stop', 'restart')][string]$Action) {
    if ($Action -in 'stop', 'restart') {
        if (-not (Confirm-Yes "Run systemctl $Action notes on the online server?" $false)) { return }
    }
    Draw-Header ("Online service: $Action")
    if ($Action -eq 'stop') {
        $command = 'systemctl stop notes && if systemctl is-active --quiet notes; then echo "notes.service is still active"; exit 1; else echo "notes.service stopped"; fi'
    } else {
        $healthCheck = '(curl -fsS -o /dev/null --max-time 3 http://127.0.0.1:8730/ || wget -q -O /dev/null --timeout=3 http://127.0.0.1:8730/)'
        $command = 'systemctl ' + $Action + ' notes || { echo "systemctl ' + $Action + ' failed"; exit 1; }; attempt=0; while [ "$attempt" -lt 15 ]; do if systemctl is-active --quiet notes && ' + $healthCheck + '; then echo "notes.service is active and HTTP is healthy"; exit 0; fi; attempt=$((attempt + 1)); sleep 1; done; echo "Service did not become healthy"; systemctl status notes --no-pager -l; journalctl -u notes -n 40 --no-pager; exit 1'
    }
    $code = Invoke-OnlineSsh $command
    if ($code -eq 0) { Say "Online service $Action completed." 'Green' }
    else { Say "Online service $Action failed (exit code $code)." 'Red' }
    Pause-Menu
}

function Invoke-OnlineLogs([switch]$Follow) {
    Draw-Header $(if ($Follow) { 'Online live journal' } else { 'Online service logs' })
    if ($Follow) { Say 'Press Ctrl+C to stop following the remote journal.' $script:Th.Dim; $command = 'journalctl -u notes -f' }
    else { $command = 'journalctl -u notes -n 100 --no-pager' }
    $code = Invoke-OnlineSsh $command
    if ($code -ne 0) { Say "Remote journal command exited with code $code." 'Yellow' }
    if (-not $Follow) { Pause-Menu }
}

function Invoke-OnlineDeploy {
    $deployScript = Join-Path $script:Root 'deploy.ps1'
    if (-not (Test-Path $deployScript -PathType Leaf)) { Say 'deploy.ps1 was not found.' 'Red'; Pause-Menu; return }
    try { $target = Get-OnlineTarget } catch { Say $_.Exception.Message 'Red'; Pause-Menu; return }
    Say "Target: $target  ·  service: notes.service  ·  port: 8730" $script:Th.Text
    if (-not (Confirm-Yes 'Upload this workspace and restart the online service?' $false)) { return }
    Draw-Header 'Deploy PediNote online'
    $engine = Get-Command powershell.exe -ErrorAction SilentlyContinue
    if (-not $engine) { $engine = Get-Command pwsh.exe -ErrorAction SilentlyContinue }
    if (-not $engine) { Say 'PowerShell executable was not found.' 'Red'; Pause-Menu; return }
    & $engine.Source -NoLogo -NoProfile -ExecutionPolicy Bypass -File $deployScript
    $code = $LASTEXITCODE
    if ($code -eq 0) { Say 'Deployment succeeded.' 'Green' }
    else { Say "Deployment failed with exit code $code." 'Red' }
    Pause-Menu
}

function Act-OnlineDeploy {
    $items = @(
        (New-Item2 '1' 'Deploy current workspace' 'Run deploy.ps1: upload app/web/requirements/service, install and restart' $null 'Cyan')
        (New-Item2 '2' 'Open deploy.ps1' 'Review the release and remote installation script' $null)
        (New-Item2 '3' 'Open notes.service' 'Review the systemd unit installed by deployment' $null)
    )
    while ($true) {
        $choice = Select-Menu 'Online deployment' $items
        if (-not $choice) { return }
        switch ($choice.Key) {
            '1' { Invoke-OnlineDeploy }
            '2' { Start-Process (Join-Path $script:Root 'deploy.ps1') }
            '3' { Start-Process (Join-Path $script:Root 'notes.service') }
        }
    }
}

function Act-GetOnline {
    $target = try { Get-OnlineTarget } catch { 'target unavailable' }
    $items = @(
        (New-Item2 '1' 'Online status + HTTP health' "SSH $target; systemctl status and localhost:8730 check" $null)
        (New-Item2 '2' 'Start notes.service' 'systemctl start, then wait for the local HTTP health check' $null 'Green')
        (New-Item2 '3' 'Stop notes.service' 'Stop the remote systemd service (confirmation required)' $null 'Yellow')
        (New-Item2 '4' 'Restart notes.service' 'Restart, then wait for HTTP health (confirmation required)' $null 'Cyan')
        (New-Item2 '5' 'Recent service logs' 'journalctl -u notes -n 100' $null)
        (New-Item2 '6' 'Follow live service logs' 'Stream journalctl; Ctrl+C returns to this manager' $null)
        (New-Item2 '7' 'Open SSH shell' 'Interactive root@server session; type exit to return' $null)
        (New-Item2 '8' 'Open PediNote website' 'Open https://padidehai.ir in the default browser' $null)
        (New-Item2 'D' 'Deployment ▸' 'Deploy this workspace or inspect deploy.ps1 / notes.service' $null 'Yellow')
    )
    while ($true) {
        $choice = Select-Menu "GET Online  ·  $target" $items
        if (-not $choice) { return }
        switch ($choice.Key) {
            '1' { Invoke-OnlineStatus }
            '2' { Invoke-OnlineServiceAction 'start' }
            '3' { Invoke-OnlineServiceAction 'stop' }
            '4' { Invoke-OnlineServiceAction 'restart' }
            '5' { Invoke-OnlineLogs }
            '6' { Invoke-OnlineLogs -Follow }
            '7' { Draw-Header 'Online SSH shell'; $code = Invoke-OnlineSsh; if ($code -ne 0) { Say "SSH exited with code $code." 'Yellow'; Pause-Menu } }
            '8' { Start-Process 'https://padidehai.ir' }
            'D' { Act-OnlineDeploy }
        }
    }
}

function Act-Deploy {
    $items = @(
        (New-Item2 '1' 'Open deployment guide' 'Instructions for Linux systemd and HTTPS reverse proxy' $null)
        (New-Item2 '2' 'Copy latest data backup to network share' 'Create a full data archive then verify its SHA-256 after copy' $null)
        (New-Item2 '3' 'Set network backup path' 'Configure the destination for manual/automatic backup copies' $null)
        (New-Item2 '4' 'Deploy current workspace online' 'Run deploy.ps1 to install this release and restart notes.service' $null 'Cyan')
    )
    while ($true) {
        $choice = Select-Menu 'Deployment & Backup' $items
        if (-not $choice) { return }
        switch ($choice.Key) {
            '1' { Start-Process (Join-Path $script:Root 'DEPLOY.md') }
            '2' { Backup-Data }
            '3' { $path = Read-ManagerLine '  Folder or UNC path: '; $script:Cfg.NetworkPath = $path.Trim().Trim('"'); Save-Config; Pause-Menu }
            '4' { Invoke-OnlineDeploy }
        }
    }
}

function Set-Password {
    Draw-Header 'Set password'
    Find-Python
    if (-not $script:Python) { Say 'Python was not found.' 'Red'; Pause-Menu; return }
    if (-not (Test-Dependencies)) { Say 'Install dependencies first.' 'Yellow'; Pause-Menu; return }
    Say 'The password is entered invisibly. Existing sessions will be logged out.' 'Yellow'
    $code = Invoke-Python @('-m', 'app.cli', 'set-password')
    if ($code -eq 0) { Say 'Password updated.' 'Green' } else { Say "Password command exited with code $code." 'Red' }
    Pause-Menu
}

function Backup-Data {
    Draw-Header 'Backup data'
    $server = Get-ServerInfo -Refresh
    if ($server.Listening) {
        $managed = Get-ManagedProcess
        if ($managed) {
            Say 'A live SQLite database should not be copied directly.' 'Yellow'
            if (-not (Confirm-Yes 'Stop the manager-owned server and continue with the backup?')) { return }
            Stop-Process -Id ([int]$managed.ProcessId) -ErrorAction SilentlyContinue
            Remove-Item $script:PidFile -Force -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 500
            $server = Get-ServerInfo -Refresh
        } else {
            Say "Port $($script:Cfg.Port) is in use by another process. Stop the server before backing up data." 'Red'
            Pause-Menu
            return
        }
    }
    $server = Get-ServerInfo -Refresh
    if ($server.Listening) { Say 'The port is still active; backup cancelled to avoid a partial database copy.' 'Red'; Pause-Menu; return }
    if (-not (Test-Path $script:DataDir)) { Say 'No data folder exists yet.' 'Yellow'; Pause-Menu; return }
    $backupDir = Join-Path $script:Root 'backups'
    if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir -Force | Out-Null }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $archive = Join-Path $backupDir "PediNote-data-$stamp.zip"
    try {
        Compress-Archive -Path $script:DataDir -DestinationPath $archive -CompressionLevel Optimal
        Say "Full data backup created: $archive" 'Green'
        if ($script:Cfg.AutoDeploy -and $script:Cfg.NetworkPath) {
            if (-not (Test-Path $script:Cfg.NetworkPath)) { New-Item -ItemType Directory -Path $script:Cfg.NetworkPath -Force | Out-Null }
            $destination = Join-Path $script:Cfg.NetworkPath (Split-Path $archive -Leaf)
            Copy-Item $archive $destination -Force
            $sourceHash = (Get-FileHash $archive -Algorithm SHA256).Hash
            $destinationHash = (Get-FileHash $destination -Algorithm SHA256).Hash
            if ($sourceHash -ne $destinationHash) { throw 'Checksum mismatch after copying the backup.' }
            $metadata = [ordered]@{ archive = (Split-Path $destination -Leaf); sha256 = $sourceHash; size = (Get-Item $destination).Length; date = (Get-Date).ToString('s') }
            $metadata | ConvertTo-Json | Set-Content -Path (Join-Path $script:Cfg.NetworkPath 'latest.json') -Encoding UTF8
            Say "Backup copied and verified: $destination" 'Green'
        }
    } catch { Say "Backup failed: $($_.Exception.Message)" 'Red' }
    Pause-Menu
}

function Show-Logs {
    Draw-Header 'Server logs'
    foreach ($entry in @(@($script:ServerOut, 'Standard output'), @($script:ServerErr, 'Errors'))) {
        Write-Host "  --- $($entry[1]) ---" -ForegroundColor Cyan
        if (Test-Path $entry[0]) { Get-Content $entry[0] -Tail 35 | ForEach-Object { Write-Host "  $_" } }
        else { Say '(no log yet)' 'DarkGray' }
        Write-Host ''
    }
    Pause-Menu
}

function Write-Log([string]$Message) {
    try {
        if (-not (Test-Path $script:UserDir)) { New-Item -ItemType Directory -Path $script:UserDir -Force | Out-Null }
        Add-Content -Path (Join-Path $script:UserDir 'manage.log') -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $Message)
    } catch {}
}

function Record-History([string]$Name, [bool]$Ok, [double]$Seconds) {
    $path = Join-Path $script:UserDir 'manage.history.json'
    try {
        $history = @()
        if (Test-Path $path) { $history = @(Get-Content $path -Raw | ConvertFrom-Json) }
        $history += [pscustomobject]@{ Step = $Name; Ok = $Ok; Secs = [Math]::Round($Seconds, 1); At = (Get-Date).ToString('s') }
        $history = @($history | Select-Object -Last 300)
        ConvertTo-Json -InputObject $history | Set-Content -Path $path -Encoding UTF8
    } catch {}
    Write-Log ("{0}: {1} ({2:mm\:ss})" -f $Name, $(if ($Ok) { 'OK' } else { 'FAIL' }), [TimeSpan]::FromSeconds($Seconds))
}

function Invoke-MenuAction([string]$Name, [scriptblock]$Action) {
    $watch = [Diagnostics.Stopwatch]::StartNew()
    $ok = $true
    $script:ActiveActionWatch = $watch
    try { & $Action } catch { $ok = $false; Say $_.Exception.Message 'Red'; Pause-Menu }
    finally { if ($watch.IsRunning) { $watch.Stop() }; $script:ActiveActionWatch = $null }
    Record-History $Name $ok $watch.Elapsed.TotalSeconds
    $hack = ($script:Cfg.HackMsgs -eq 'On' -or ($script:Cfg.HackMsgs -eq 'Auto' -and $script:Th.Hack))
    if ($hack) { Say ("ACCESS {0} :: {1}" -f $(if ($ok) { 'GRANTED' } else { 'DENIED' }), $Name) $(if ($ok) { 'Green' } else { 'Red' }) }
    if ($watch.Elapsed.TotalSeconds -ge [double]$script:Cfg.NotifyMinSecs) { Send-Toast "PediNote: $Name" $(if ($ok) { 'Operation completed.' } else { 'Operation failed.' }) }
}

function Send-Toast([string]$Title, [string]$Message) {
    if (-not $script:Cfg.Notify) { return }
    try {
        if (Get-Module -ListAvailable -Name BurntToast) {
            Import-Module BurntToast -ErrorAction Stop
            New-BurntToastNotification -Text $Title, $Message | Out-Null
        } else {
            Add-Type -AssemblyName System.Windows.Forms, System.Drawing
            $tray = New-Object System.Windows.Forms.NotifyIcon
            $tray.Icon = [System.Drawing.SystemIcons]::Information
            $tray.Visible = $true
            $tray.BalloonTipTitle = $Title
            $tray.BalloonTipText = $Message
            $tray.ShowBalloonTip(4000)
            Start-Sleep -Milliseconds 4500
            $tray.Visible = $false
            $tray.Dispose()
        }
    } catch {}
}

function Show-Stats {
    Draw-Header 'Activity stats'
    $path = Join-Path $script:UserDir 'manage.history.json'
    $history = @()
    if (Test-Path $path) { try { $history = @(Get-Content $path -Raw | ConvertFrom-Json) } catch {} }
    if ($history.Count -eq 0) { Say 'No activity recorded yet.' $script:Th.Dim }
    foreach ($name in @($history | ForEach-Object { $_.Step } | Select-Object -Unique)) {
        $runs = @($history | Where-Object { $_.Step -eq $name })
        $success = @($runs | Where-Object { $_.Ok })
        $times = @($success | ForEach-Object { [double]$_.Secs })
        $avg = if ($times.Count) { ($times | Measure-Object -Average).Average } else { 0 }
        $last = if ($times.Count) { $times[-1] } else { 0 }
        Say $name $script:Th.Title
        Say ("runs {0}   success {1}%   avg {2:mm\:ss}   last {3:mm\:ss}" -f $runs.Count, [int](100 * $success.Count / $runs.Count), [TimeSpan]::FromSeconds($avg), [TimeSpan]::FromSeconds($last)) $script:Th.Text
        $bars = '▁▂▃▄▅▆▇█'
        $spark = ''
        foreach ($t in @($times | Select-Object -Last 16)) {
            $index = if ($times.Count -le 1 -or $avg -le 0) { 3 } else { [Math]::Max(0, [Math]::Min(7, [int](($t / (($times | Measure-Object -Maximum).Maximum)) * 7))) }
            $spark += $bars[$index]
        }
        if ($spark) { Say $spark $script:Th.Accent }
        Write-Host ''
    }
    Pause-Menu
}

function Watch-Logs {
    Draw-Header 'Live logs'
    Say 'Q/Esc: back   X: stop server   C: clear   P: pause' $script:Th.Dim
    $paused = $false
    $positions = @{}
    foreach ($file in @($script:ServerOut, $script:ServerErr)) {
        if (Test-Path $file) { $positions[$file] = (Get-Item $file).Length } else { $positions[$file] = 0L }
    }
    while ($true) {
        [void](Ensure-EnglishKeyboard)
        if (-not $paused) {
            foreach ($file in @($script:ServerOut, $script:ServerErr)) {
                if (-not (Test-Path $file)) { continue }
                $stream = $null; $reader = $null
                try {
                    $stream = [IO.File]::Open($file, 'Open', 'Read', 'ReadWrite')
                    if ($stream.Length -lt $positions[$file]) { $positions[$file] = 0 }
                    [void]$stream.Seek($positions[$file], 'Begin')
                    $reader = New-Object IO.StreamReader($stream)
                    while ($null -ne ($line = $reader.ReadLine())) {
                        $color = $script:Th.Text
                        if ($line -match 'ERROR|FATAL|Exception|Traceback') { $color = 'Red' } elseif ($line -match 'WARNING|WARN') { $color = 'Yellow' }
                        Write-Host "  $line" -ForegroundColor $color
                    }
                    $positions[$file] = $stream.Position
                } catch {} finally { if ($reader) { $reader.Dispose() } elseif ($stream) { $stream.Dispose() } }
            }
        }
        if ([Console]::KeyAvailable) {
            $key = [Console]::ReadKey($true).Key
            switch ($key) {
                'Q' { return }
                'Escape' { return }
                'C' { Clear-Host; Draw-Header 'Live logs' }
                'P' { $paused = -not $paused; Say $(if ($paused) { '-- paused --' } else { '-- resumed --' }) $script:Th.Dim }
                'X' { $proc = Get-ManagedProcess; if ($proc) { Stop-Process -Id ([int]$proc.ProcessId) -ErrorAction SilentlyContinue; Remove-Item $script:PidFile -Force -ErrorAction SilentlyContinue; $null = Get-ServerInfo -Refresh; Say 'Server stopped.' 'Yellow' } }
            }
        }
        Start-Sleep -Milliseconds 150
    }
}

function Watch-File([string]$Path) {
    if (-not (Test-Path $Path)) { Draw-Header 'Live log'; Say "Log not found: $Path" 'Yellow'; Pause-Menu; return }
    Draw-Header 'Live log'
    Say 'Q/Esc: back   C: clear   P: pause' $script:Th.Dim
    $stream = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
    $reader = $null
    try {
        if ($stream.Length -gt 8192) { [void]$stream.Seek($stream.Length - 8192, 'Begin') }
        $reader = New-Object IO.StreamReader($stream)
        if ($stream.Position -gt 0) { [void]$reader.ReadLine() }
        $position = $stream.Position
        $paused = $false
        while ($true) {
            [void](Ensure-EnglishKeyboard)
            if (-not $paused) {
                $reader.Dispose()
                $stream.Dispose()
                $stream = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
                if ($stream.Length -lt $position) { $position = 0 }
                [void]$stream.Seek($position, 'Begin')
                $reader = New-Object IO.StreamReader($stream)
                while ($null -ne ($line = $reader.ReadLine())) {
                    $color = $script:Th.Text
                    if ($line -match 'ERROR|FATAL|Exception|Traceback') { $color = 'Red' } elseif ($line -match 'WARNING|WARN') { $color = 'Yellow' }
                    Write-Host "  $line" -ForegroundColor $color
                }
                $position = $stream.Position
            }
            if ([Console]::KeyAvailable) {
                $key = [Console]::ReadKey($true).Key
                if ($key -in 'Q', 'Escape') { return }
                if ($key -eq 'P') { $paused = -not $paused; Say $(if ($paused) { '-- paused --' } else { '-- resumed --' }) $script:Th.Dim }
                if ($key -eq 'C') { Clear-Host; Draw-Header 'Live log'; Say 'Q/Esc: back   C: clear   P: pause' $script:Th.Dim }
            }
            Start-Sleep -Milliseconds 150
        }
    } finally { if ($reader) { $reader.Dispose() } elseif ($stream) { $stream.Dispose() } }
}

function Show-Splash {
    Clear-Host
    [Console]::CursorVisible = $false
    try {
        Write-Host 'PEDINOTE BIOS v1.0  -  LOCAL SERVER MANAGER' -ForegroundColor $script:Th.Title
        Write-Host 'Memory test .................... OK' -ForegroundColor $script:Th.Text
        Write-Host ''
        Find-Python
        $checks = @(
            [pscustomobject]@{ Name = 'PowerShell'; Ok = $true; Info = $PSVersionTable.PSVersion.ToString() }
            [pscustomobject]@{ Name = 'Python'; Ok = [bool]$script:Python; Info = $(if ($script:Python) { $script:Python } else { 'not found in PATH' }) }
            [pscustomobject]@{ Name = 'Python packages'; Ok = (Test-Dependencies); Info = $(if (Test-Dependencies) { 'requirements installed' } else { 'run Install dependencies' }) }
            [pscustomobject]@{ Name = 'Git'; Ok = [bool](Get-Command git -ErrorAction SilentlyContinue); Info = $(if (Get-Command git -ErrorAction SilentlyContinue) { 'available' } else { 'optional, not installed' }) }
            [pscustomobject]@{ Name = 'Project files'; Ok = (Test-Path (Join-Path $script:Root 'app\main.py')); Info = $script:Root }
            [pscustomobject]@{ Name = 'Data folder'; Ok = (Test-Path $script:DataDir); Info = $script:DataDir }
            [pscustomobject]@{ Name = 'Local port'; Ok = (-not (Get-ServerInfo).Listening -or (Get-ServerInfo).Healthy); Info = "127.0.0.1:$($script:Cfg.Port)" }
        )
        $okCount = 0; $warnCount = 0
        foreach ($check in $checks) {
            $tag = if ($check.Ok) { 'OK' } else { 'WARN' }
            $color = if ($check.Ok) { 'Green' } else { 'Yellow' }
            if ($check.Ok) { $okCount++ } else { $warnCount++ }
            Write-Host ("  {0,-22} [{1,-4}] {2}" -f $check.Name, $tag, (Short $check.Info 75)) -ForegroundColor $color
        }
        Write-Host ''
        Write-Host ("  {0} checks  ·  {1} OK  ·  {2} warnings" -f $checks.Count, $okCount, $warnCount) -ForegroundColor $script:Th.Accent
        Write-Host ''
        for ($i = 1; $i -le 24; $i++) {
            [void](Ensure-EnglishKeyboard)
            Write-Host ("`r  Loading PEDINOTE  [" + ('█' * $i) + ('░' * (24 - $i)) + ']') -NoNewline -ForegroundColor $script:Th.Accent
            if ([Console]::KeyAvailable) { [void][Console]::ReadKey($true); break }
            Start-Sleep -Milliseconds 18
        }
        Write-Host "`n`n  Press any key to continue..." -ForegroundColor $script:Th.Accent
        [void](Read-ManagerKey)
    } finally { [Console]::CursorVisible = $true }
}

function Invoke-SmokeTest {
    Draw-Header 'Smoke test'
    Find-Python
    if (-not (Test-Dependencies)) { Say 'Python dependencies are missing.' 'Red'; Pause-Menu; return }
    $server = Get-ServerInfo
    if (-not $server.Listening) { Say 'Server is not running. Start it first.' 'Yellow'; Pause-Menu; return }
    if ($server.Healthy) { Say "HTTP GET /  -> responding at $($server.Url)" 'Green' } else { Say 'HTTP request failed.' 'Red' }
    try {
        $resp = Invoke-WebRequest -Uri ($server.Url + 'manifest.json') -UseBasicParsing -TimeoutSec 3
        Say ("PWA manifest -> HTTP {0}" -f $resp.StatusCode) 'Green'
    } catch { Say ("PWA manifest check failed: {0}" -f $_.Exception.Message) 'Yellow' }
    Pause-Menu
}

function Get-SizeText([string[]]$Paths) {
    $bytes = 0L
    foreach ($path in $Paths) {
        if (Test-Path $path -PathType Leaf) { $bytes += (Get-Item $path).Length }
        elseif (Test-Path $path -PathType Container) {
            $bytes += [long](@(Get-ChildItem $path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum)
        }
    }
    return ('{0:N1} MB' -f ($bytes / 1MB))
}

function Act-Clean {
    $cacheDirs = @(Get-ChildItem $script:Root -Directory -Filter '__pycache__' -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    $pycFiles = @(Get-ChildItem $script:Root -File -Filter '*.pyc' -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    $managerFiles = @((Join-Path $script:UserDir 'manage.log'), (Join-Path $script:UserDir 'manage.history.json')) | Where-Object { Test-Path $_ }
    $backupFiles = @(Get-ChildItem (Join-Path $script:Root 'backups') -File -Filter '*.zip' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    $items = @(
        (New-Item2 '' ("Python caches  -  {0}" -f (Get-SizeText (@($cacheDirs) + @($pycFiles)))) 'Only __pycache__ directories and .pyc files; excludes source and data' $null $null ([pscustomobject]@{ Paths = (@($cacheDirs) + @($pycFiles)); Label = 'Python caches' }))
        (New-Item2 '' ("Manager logs/history  -  {0}" -f (Get-SizeText $managerFiles)) 'Local manager log and action history in LocalAppData' $null $null ([pscustomobject]@{ Paths = $managerFiles; Label = 'Manager logs/history' }))
        (New-Item2 '' ("Backup archives  -  {0}" -f (Get-SizeText $backupFiles)) 'PediNote data backup ZIPs; verify your network copy before removal' $null 'Yellow' ([pscustomobject]@{ Paths = $backupFiles; Label = 'Backup archives' }))
    )
    $result = Select-Menu 'Clean (Space = mark)' $items -Multi
    if (-not $result) { return }
    $selected = @($items | Where-Object { $_.Checked })
    if (-not $selected.Count) { $selected = @($result) }
    foreach ($item in $selected) {
        if (-not $item.Data.Paths.Count) { Say "Nothing to remove: $($item.Data.Label)" $script:Th.Dim; continue }
        if (-not (Confirm-Yes ("Remove {0}?" -f $item.Data.Label))) { continue }
        foreach ($path in $item.Data.Paths) {
            if (Test-Path $path -PathType Container) { Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction SilentlyContinue }
            elseif (Test-Path $path) { Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue }
        }
        Say "Removed $($item.Data.Label)." 'Green'
    }
    Pause-Menu
}

function Act-Utilities {
    $items = @(
        (New-Item2 '1' 'Open project and data folders' 'Explorer windows for the source and user data' $null)
        (New-Item2 '2' 'Clean generated / manager files' 'Pick Python caches, manager logs/history or backup ZIPs; sizes shown' $null)
        (New-Item2 '3' 'Check prerequisites' 'Python version, requirements, project files and server' $null)
        (New-Item2 '4' 'Install / update dependencies' 'Create .venv when missing and install requirements.txt' $null)
        (New-Item2 '5' 'Install prerequisites' 'Guided winget install for Python and Git' $null)
        (New-Item2 '6' 'Set or change password' 'Run the existing app.cli password flow' $null)
        (New-Item2 '7' 'Smoke test' 'Check the running server and PWA manifest' $null)
        (New-Item2 '8' 'System check / boot splash' 'Run the full startup checks' $null)
    )
    while ($true) {
        $r = Select-Menu 'Utilities' $items
        if (-not $r) { return }
        switch ($r.Key) {
            '1' { Start-Process explorer.exe $script:Root; if (Test-Path $script:DataDir) { Start-Process explorer.exe $script:DataDir } }
            '2' { Act-Clean }
            '3' { Show-Status }
            '4' { Install-Dependencies }
            '5' { Install-Prerequisites }
            '6' { Set-Password }
            '7' { Invoke-SmokeTest }
            '8' { Show-Splash }
        }
    }
}

function Pick-Preview([string]$Title, [string[]]$Options, [string]$Current, [scriptblock]$Apply) {
    $items = @($Options | ForEach-Object { New-Item2 '' $_ 'Preview is live  ·  Enter = keep  ·  Esc = cancel' $null $null $_ })
    $start = [Math]::Max(0, [Array]::IndexOf($Options, $Current))
    $result = Select-Menu -Title $Title -Items $items -Start $start -Preview -OnMove { param($item) & $Apply $item.Data }
    if ($result) { & $Apply $result.Data; return $result.Data }
    & $Apply $Current
    return $null
}

function Git-Out([string[]]$Arguments) { return @(& git -C $script:Root @Arguments 2>$null) }

function Git-Run([string[]]$Arguments) {
    Say ('> git ' + ($Arguments -join ' ')) $script:Th.Dim
    & git -C $script:Root @Arguments | Out-Host
    return ($LASTEXITCODE -eq 0)
}

function Need-Git {
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Say 'Git is not installed.' 'Red'; return $false }
    return $true
}

function Need-Repo {
    if (-not (Need-Git)) { return $false }
    if (-not (Test-Path (Join-Path $script:Root '.git'))) { Say 'Not a repository yet. Choose Init repository first.' 'Yellow'; return $false }
    return $true
}

function Ensure-Gitignore {
    $path = Join-Path $script:Root '.gitignore'
    $required = @'
.venv/
__pycache__/
*.py[cod]
*.log
*.sqlite3
*.db-wal
*.db-shm
data/
backups/
manage.config.json
.env
.idea/
.vscode/
'@
    $existing = if (Test-Path $path) { [IO.File]::ReadAllText($path) } else { '' }
    $missing = @($required -split "`r?`n" | Where-Object { $_ -and ($existing -split "`r?`n") -notcontains $_ })
    if ($missing.Count) {
        $addition = ($missing -join "`n") + "`n"
        [IO.File]::AppendAllText($path, $(if ($existing -and -not $existing.EndsWith("`n")) { "`n" } else { '' }) + $addition, (New-Object Text.UTF8Encoding($false)))
    }
}

function Do-GitIdentity {
    $name = [string](Git-Out @('config', 'user.name') | Select-Object -First 1)
    $email = [string](Git-Out @('config', 'user.email') | Select-Object -First 1)
    Say "Current identity: '$name' <$email>" 'Cyan'
    if ($name -and $email -and -not (Confirm-Yes 'Change global identity?')) { return $true }
    $newName = Read-ManagerLine '  user.name (blank = keep): '
    $newEmail = Read-ManagerLine '  user.email (blank = keep): '
    if ($newName) { & git config --global user.name $newName }
    if ($newEmail) { & git config --global user.email $newEmail }
    return ($LASTEXITCODE -eq 0)
}

function Do-GitInit {
    if (-not (Need-Git)) { return $false }
    if (Test-Path (Join-Path $script:Root '.git')) { Say 'Already a Git repository.' 'Green'; return $true }
    Ensure-Gitignore
    if (-not (Git-Run @('init', '-b', 'main'))) { [void](Git-Run @('init')) }
    $name = [string](Git-Out @('config', 'user.name') | Select-Object -First 1)
    $email = [string](Git-Out @('config', 'user.email') | Select-Object -First 1)
    if (-not $name -or -not $email) { [void](Do-GitIdentity) }
    Say 'Repository initialized. Review .gitignore before the first commit.' 'Green'
    if (Confirm-Yes 'Create the first commit now?' $false) { [void](Do-GitCommit) }
    return $true
}

function Do-GitRemote {
    if (-not (Need-Repo)) { return $false }
    $remotes = Git-Out @('remote', '-v')
    if ($remotes.Count) { $remotes | ForEach-Object { Say $_ $script:Th.Text } } else { Say 'No remotes configured.' $script:Th.Dim }
    $url = Read-ManagerLine '  New origin URL (blank = keep): '
    if ($url) {
        $exists = (Git-Out @('remote')) -contains 'origin'
        if ($exists) { if (-not (Git-Run @('remote', 'set-url', 'origin', $url))) { return $false } }
        elseif (-not (Git-Run @('remote', 'add', 'origin', $url))) { return $false }
    }
    if ((Git-Out @('remote')) -contains 'origin' -and (Confirm-Yes 'Test origin connection?')) { return (Git-Run @('ls-remote', '--heads', 'origin')) }
    return $true
}

function Do-GitCommit {
    if (-not (Need-Repo)) { return $false }
    Ensure-Gitignore
    $privateTracked = Git-Out @('ls-files', '--', 'data', '.venv', 'backups')
    if ($privateTracked.Count) { Say 'Commit cancelled: private data, virtualenv or backups are already tracked. Untrack them first.' 'Red'; return $false }
    $changes = Git-Out @('status', '--short')
    if (-not $changes.Count) { Say 'Working tree clean.' 'Green'; return $true }
    $changes | Select-Object -First 18 | ForEach-Object { Say $_ $script:Th.Text }
    if ($changes.Count -gt 18) { Say ("... and {0} more" -f ($changes.Count - 18)) $script:Th.Dim }
    $message = Read-ManagerLine '  Commit message: '
    if (-not $message) { $message = 'chore: update ' + (Get-Date -Format 'yyyy-MM-dd HH:mm') }
    if (-not (Git-Run @('add', '-A'))) { return $false }
    return (Git-Run @('commit', '-m', $message))
}

function Do-GitPull {
    if (-not (Need-Repo)) { return $false }
    if ((Git-Out @('remote')) -notcontains 'origin') { Say 'No origin remote configured.' 'Yellow'; return $false }
    return (Git-Run @('pull', '--ff-only'))
}

function Do-GitPush {
    if (-not (Need-Repo)) { return $false }
    if ((Git-Out @('remote')) -notcontains 'origin') { Say 'No origin remote configured.' 'Yellow'; return $false }
    $branch = [string](Git-Out @('symbolic-ref', '--short', 'HEAD') | Select-Object -First 1)
    if (@(Git-Out @('rev-parse', '--abbrev-ref', '@{u}')).Count -eq 0) { return (Git-Run @('push', '-u', 'origin', $branch)) }
    return (Git-Run @('push'))
}

function Do-GitTag {
    if (-not (Need-Repo)) { return $false }
    $tag = Read-ManagerLine '  Tag name (for example v1.0.0): '
    if (-not $tag) { return $false }
    if ((Git-Out @('tag', '-l', $tag)).Count) { Say "Tag $tag already exists." 'Yellow'; return $false }
    if (-not (Git-Run @('tag', '-a', $tag, '-m', "Release $tag"))) { return $false }
    if ((Git-Out @('remote')) -contains 'origin' -and (Confirm-Yes "Push tag $tag to origin?" $true)) { return (Git-Run @('push', 'origin', $tag)) }
    return $true
}

function Act-GitBranches {
    if (-not (Need-Repo)) { Pause-Menu; return }
    $current = [string](Git-Out @('symbolic-ref', '--short', 'HEAD') | Select-Object -First 1)
    $items = @(Git-Out @('branch', '--format=%(refname:short)') | ForEach-Object {
        New-Item2 '' ("{0}{1}" -f $(if ($_ -eq $current) { '● ' } else { '  ' }), $_) 'Switch to this local branch' $null $null $_
    })
    $items += New-Item2 '+' 'New branch...' 'Create and switch to a branch' $null 'Cyan' '__new__'
    $choice = Select-Menu 'Branches' $items
    if (-not $choice) { return }
    if ($choice.Data -eq '__new__') { $branch = Read-ManagerLine '  New branch name: '; if ($branch) { [void](Git-Run @('checkout', '-b', $branch)) } }
    else { [void](Git-Run @('checkout', [string]$choice.Data)) }
    Pause-Menu
}

function Do-GhInstall {
    if (Get-Command gh -ErrorAction SilentlyContinue) { Say 'GitHub CLI already installed.' 'Green'; return $true }
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Say 'Install GitHub CLI from https://cli.github.com' 'Yellow'; return $false }
    & winget install --id GitHub.cli -e --accept-source-agreements --accept-package-agreements | Out-Host
    Refresh-Path
    return ($LASTEXITCODE -eq 0)
}

function Do-GhSshKey {
    $directory = Join-Path $env:USERPROFILE '.ssh'
    $key = Join-Path $directory 'id_ed25519'
    if (-not (Test-Path $directory)) { New-Item -ItemType Directory -Path $directory -Force | Out-Null }
    if (-not (Test-Path $key)) {
        if (-not (Get-Command ssh-keygen -ErrorAction SilentlyContinue)) { Say 'ssh-keygen not found; enable the Windows OpenSSH Client feature.' 'Red'; return $false }
        $email = [string](Git-Out @('config', 'user.email') | Select-Object -First 1)
        if (-not $email) { $email = Read-ManagerLine '  Email for the key comment: ' }
        & ssh-keygen -t ed25519 -C $email -f $key
        if ($LASTEXITCODE -ne 0) { return $false }
    } else { Say 'SSH key already exists; it will not be overwritten.' 'Green' }
    $publicKey = Get-Content ($key + '.pub') -Raw
    try { Set-Clipboard -Value $publicKey; Say 'Public key copied to clipboard.' 'Green' } catch { Say $publicKey.Trim() $script:Th.Dim }
    if (Confirm-Yes 'Open GitHub SSH key settings?' $true) { Start-Process 'https://github.com/settings/ssh/new' }
    return $true
}

function Act-GitHub {
    $items = @(
        (New-Item2 '1' 'Install GitHub CLI' 'Install gh with winget' $null)
        (New-Item2 '2' 'Login to GitHub' 'gh auth login; opens browser/device flow' $null)
        (New-Item2 '3' 'Create GitHub repository + push' 'Create a repo from this project using gh' $null)
        (New-Item2 '4' 'Create GitHub release' 'Choose a tag and publish generated release notes' $null)
        (New-Item2 '5' 'Open repository in browser' 'gh repo view --web' $null)
        (New-Item2 '6' 'SSH key: generate and copy' 'Create ed25519 key if missing, copy public key, open GitHub settings' $null)
    )
    while ($true) {
        $choice = Select-Menu 'GitHub' $items
        if (-not $choice) { return }
        if ($choice.Key -eq '1') { [void](Do-GhInstall) }
        elseif ($choice.Key -eq '6') { [void](Do-GhSshKey); Pause-Menu }
        elseif (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Say 'Install GitHub CLI first.' 'Yellow'; Pause-Menu }
        elseif ($choice.Key -eq '2') { Push-Location $script:Root; try { & gh auth login --web --git-protocol https } finally { Pop-Location } }
        elseif ($choice.Key -eq '3') {
            if (-not (Need-Repo)) { Pause-Menu; continue }
            $name = Read-ManagerLine ('  Repository name (blank = ' + (Split-Path $script:Root -Leaf) + '): ')
            if (-not $name) { $name = Split-Path $script:Root -Leaf }
            $visibility = if (Confirm-Yes 'Make this repository private?' $true) { '--private' } else { '--public' }
            Push-Location $script:Root
            try { & gh repo create $name $visibility --source . --remote origin --push } finally { Pop-Location }
        }
        elseif ($choice.Key -eq '4') {
            $tag = Read-ManagerLine '  Release tag (for example v1.0.0): '
            if ($tag) { Push-Location $script:Root; try { & gh release create $tag --title $tag --generate-notes } finally { Pop-Location } }
        }
        elseif ($choice.Key -eq '5') { Push-Location $script:Root; try { & gh repo view --web } finally { Pop-Location } }
        if ($choice.Key -in '1', '2', '3', '4', '5') { Pause-Menu }
    }
}

function Act-Git {
    $items = @(
        (New-Item2 '1' 'Overview' 'Branch, remote, identity, changes and recent commits' $null)
        (New-Item2 '2' 'Init repository' 'git init + PediNote-safe .gitignore + identity' $null)
        (New-Item2 '3' 'Remote (origin)' 'Show, add, change or test origin URL' $null)
        (New-Item2 '4' 'Commit all changes' 'Review status, stage and commit' $null)
        (New-Item2 '5' 'Pull' 'git pull --ff-only' $null)
        (New-Item2 '6' 'Push' 'Push and set upstream on first push' $null)
        (New-Item2 '7' 'Branches' 'List, switch or create local branches' $null)
        (New-Item2 '8' 'Git identity' 'Check or set global user.name and user.email' $null)
        (New-Item2 '9' 'Tag current release' 'Create an annotated tag and optionally push it to origin' $null)
        (New-Item2 'G' 'GitHub' 'gh install, login, repository and releases' $null 'Cyan')
    )
    while ($true) {
        $choice = Select-Menu 'Git & GitHub' $items
        if (-not $choice) { return }
        switch ($choice.Key) {
            '1' {
                Draw-Header 'Git overview'
                if (Need-Repo) {
                    Say ("Branch: " + (Git-Out @('symbolic-ref', '--short', 'HEAD') | Select-Object -First 1)) $script:Th.Title
                    $upstream = [string](Git-Out @('rev-parse', '--abbrev-ref', '@{u}') | Select-Object -First 1)
                    Say ("Upstream: " + $(if ($upstream) { $upstream } else { 'none' })) $script:Th.Text
                    $remotes = Git-Out @('remote', '-v') | Select-Object -First 2
                    if ($remotes.Count) { $remotes | ForEach-Object { Say "Remote: $_" $script:Th.Text } } else { Say 'Remote: none' 'Yellow' }
                    $name = [string](Git-Out @('config', 'user.name') | Select-Object -First 1); $email = [string](Git-Out @('config', 'user.email') | Select-Object -First 1)
                    Say "Identity: $name <$email>" $script:Th.Text
                    $changes = Git-Out @('status', '--short')
                    if ($changes.Count) { Say ("Changed files: {0}" -f $changes.Count) 'Yellow'; $changes | Select-Object -First 12 | ForEach-Object { Say $_ $script:Th.Text } } else { Say 'Working tree clean' 'Green' }
                    Write-Host ''; Say 'Recent commits:' $script:Th.Title; Git-Out @('log', '-8', '--oneline', '--decorate') | ForEach-Object { Say $_ $script:Th.Text }
                }
                Pause-Menu
            }
            '2' { [void](Do-GitInit); Pause-Menu }
            '3' { [void](Do-GitRemote); Pause-Menu }
            '4' { [void](Do-GitCommit); Pause-Menu }
            '5' { [void](Do-GitPull); Pause-Menu }
            '6' { [void](Do-GitPush); Pause-Menu }
            '7' { Act-GitBranches }
            '8' { [void](Do-GitIdentity); Pause-Menu }
            '9' { [void](Do-GitTag); Pause-Menu }
            'G' { Act-GitHub }
        }
    }
}

$script:ProtectedProcesses = @('System', 'Idle', 'Registry', 'smss', 'csrss', 'wininit', 'services', 'lsass', 'winlogon', 'svchost', 'dwm', 'explorer', 'fontdrvhost', 'MsMpEng')

function Get-PortMap {
    $map = @{}
    try { Get-NetTCPConnection -State Listen -ErrorAction Stop | ForEach-Object { $id = [int]$_.OwningProcess; if (-not $map.ContainsKey($id)) { $map[$id] = @() }; $map[$id] += [int]$_.LocalPort } } catch {}
    return $map
}

function Stop-Tree([int]$ProcessId, [string]$Name) {
    $plainName = $Name -replace '\.exe$', ''
    if ($script:ProtectedProcesses -contains $plainName -or $ProcessId -le 4) { Say "Protected process, skipped: $Name ($ProcessId)" 'Yellow'; return $false }
    & taskkill.exe /PID $ProcessId /T /F 2>&1 | Out-Null
    return ($LASTEXITCODE -eq 0)
}

function Build-ProcessItems([switch]$AllListeners) {
    $ports = Get-PortMap
    $processes = @{}
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | ForEach-Object { $processes[[int]$_.ProcessId] = $_ }
    $candidates = @()
    if ($AllListeners) { $ids = @($ports.Keys) }
    else {
        $ids = @($processes.Values | Where-Object {
            $_.ProcessId -ne $PID -and $_.Name -notmatch '^(powershell|pwsh|conhost|WindowsTerminal|OpenConsole)(\.exe)?$' -and
            $_.CommandLine -and ($_.CommandLine.IndexOf($script:Root, [StringComparison]::OrdinalIgnoreCase) -ge 0) -and
            $_.CommandLine -match 'uvicorn|app\.main' -and $_.CommandLine -notmatch 'manage\.ps1'
        } | ForEach-Object { [int]$_.ProcessId })
        $managed = Get-ManagedProcess
        if ($managed) { $ids += [int]$managed.ProcessId }
    }
    foreach ($id in $ids | Select-Object -Unique) {
        $proc = $processes[[int]$id]
        if (-not $proc) { continue }
        $name = [string]$proc.Name
        $portText = if ($ports.ContainsKey([int]$id)) { ':' + (($ports[[int]$id] | Select-Object -Unique) -join ',:') } else { '' }
        $label = ('{0,6}  {1,-18} {2}' -f $id, (Short ($name -replace '\.exe$', '') 18), $portText)
        $item = New-Item2 '' $label (Short ([string]$proc.CommandLine) 100) $null $(if ($script:ProtectedProcesses -contains ($name -replace '\.exe$', '') -or $id -le 4) { 'DarkGray' } else { $null }) ([pscustomobject]@{ ProcId = [int]$id; Name = $name })
        $candidates += $item
    }
    return $candidates
}

function Act-Processes {
    $items = @(
        (New-Item2 '1' 'PediNote / project processes' 'Processes launched from this project directory' $null)
        (New-Item2 '2' 'All listening TCP ports' 'Pick one or more listeners and terminate their process tree' $null)
        (New-Item2 '3' 'Search a port' 'Show the process and command line using a port' $null)
        (New-Item2 '4' 'Dev ports status' 'Show free / in-use state for configured ports' $null)
        (New-Item2 'K' 'Terminate ALL PediNote processes' 'Kills matching project server process trees after confirmation' $null 'Yellow')
    )
    while ($true) {
        $choice = Select-Menu 'Processes & Ports' $items
        if (-not $choice) { return }
        if ($choice.Key -eq '4') {
            Draw-Header 'Dev ports'
            foreach ($port in @($script:Cfg.DevPorts)) {
                $connections = @(Get-NetTCPConnection -LocalPort ([int]$port) -State Listen -ErrorAction SilentlyContinue)
                if (-not $connections.Count) { Say (":{0}  free" -f $port) 'Green' }
                else { $owner = [int]$connections[0].OwningProcess; $name = (Get-Process -Id $owner -ErrorAction SilentlyContinue).ProcessName; Say (":{0}  IN USE by {1} (PID {2})" -f $port, $name, $owner) 'Red' }
            }
            Pause-Menu
            continue
        }
        if ($choice.Key -eq 'K') {
            $all = @(Build-ProcessItems)
            if (-not $all.Count) { Draw-Header 'Terminate all'; Say 'No PediNote processes found.' 'Green'; Pause-Menu; continue }
            $all | ForEach-Object { Say $_.Label $script:Th.Text }
            if (Confirm-Yes "Terminate all $($all.Count) project process tree(s)?") {
                foreach ($item in $all) { if (Stop-Tree $item.Data.ProcId $item.Data.Name) { Say "Terminated $($item.Data.Name) ($($item.Data.ProcId))" 'Green' } else { Say "Could not terminate $($item.Data.Name) ($($item.Data.ProcId))" 'Red' } }
            }
            Pause-Menu
            continue
        }
        if ($choice.Key -eq '3') {
            $port = Read-ManagerLine '  Port number: '
            if ($port -notmatch '^\d{1,5}$' -or [int]$port -gt 65535) { Say 'Invalid port.' 'Red'; Pause-Menu; continue }
            $connections = @(Get-NetTCPConnection -LocalPort ([int]$port) -ErrorAction SilentlyContinue)
            if (-not $connections.Count) { Say "Port $port is free." 'Green'; Pause-Menu; continue }
            foreach ($conn in $connections | Select-Object -Unique OwningProcess) {
                $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
                if ($proc) {
                    Say "$($proc.Name) (PID $($proc.ProcessId))" $script:Th.Title
                    Say (Short ([string]$proc.CommandLine) 110) $script:Th.Text
                    if (Confirm-Yes "Terminate $($proc.Name) and its child processes?" $false) {
                        if (Stop-Tree ([int]$proc.ProcessId) $proc.Name) { Say 'Process terminated.' 'Green' } else { Say 'Process was not terminated.' 'Red' }
                    }
                }
            }
            Pause-Menu
            continue
        }
        $selected = @(Build-ProcessItems -AllListeners:($choice.Key -eq '2'))
        if (-not $selected.Count) { Draw-Header 'Processes'; Say 'No matching processes found.' 'Green'; Pause-Menu; continue }
        $r = Select-Menu 'Terminate (Space = mark)' $selected -Multi
        if (-not $r) { continue }
        $marked = @($selected | Where-Object { $_.Checked }); if (-not $marked.Count) { $marked = @($r) }
        if (-not (Confirm-Yes "Terminate these $($marked.Count) process tree(s)?")) { continue }
        foreach ($item in $marked) { if (Stop-Tree $item.Data.ProcId $item.Data.Name) { Say "Terminated $($item.Data.Name) ($($item.Data.ProcId))" 'Green' } else { Say "Could not terminate $($item.Data.Name) ($($item.Data.ProcId))" 'Red' } }
        Pause-Menu
    }
}

function Open-Settings {
    while ($true) {
        $items = @(
            (New-Item2 '1' "Theme: $($script:Cfg.Theme)" 'Enter to choose with live preview' $null)
            (New-Item2 '2' "Layout: $($script:Cfg.Layout)" 'Auto fits large windows; Fixed or Fit can be chosen manually' $null)
            (New-Item2 '3' "Box style: $($script:Cfg.BoxStyle)" 'Theme default, Double, Single, ASCII or Block' $null)
            (New-Item2 '4' "Profile: $($script:Cfg.Profile)" 'Local permits HTTP cookies; Proxy enables trusted localhost forwarded headers' $null)
            (New-Item2 '5' "Local port: $($script:Cfg.Port)" 'Server always binds to 127.0.0.1' $null)
            (New-Item2 '6' ("Open browser: " + $(if ($script:Cfg.OpenBrowser) { 'ON' } else { 'off' })) 'Open the local app after the server starts' $null)
            (New-Item2 '7' ("Notifications: " + $(if ($script:Cfg.Notify) { 'ON' } else { 'off' })) 'Windows toast after long operations' $null)
            (New-Item2 '8' "Notify after: $($script:Cfg.NotifyMinSecs)s" 'Threshold: 0, 10, 30 or 60 seconds' $null)
            (New-Item2 '9' 'Install BurntToast' 'Optional PowerShell module for richer Windows toasts' $null)
            (New-Item2 'V' ("Dev ports: " + (@($script:Cfg.DevPorts) -join ', ')) 'Ports checked in Processes & Ports' $null)
            (New-Item2 'S' ("Boot splash: " + $(if ($script:Cfg.Splash) { 'ON' } else { 'off' })) 'DOS-style startup system check' $null)
            (New-Item2 'B' ("Retro key beeps: " + $(if ($script:Cfg.Sounds) { 'ON' } else { 'off' })) 'Short beep when moving in menus' $null)
            (New-Item2 'H' "Hacker messages: $($script:Cfg.HackMsgs)" 'ACCESS GRANTED / DENIED after actions; Auto follows hacker themes' $null)
            (New-Item2 'N' ("Network backup path: " + $(if ($script:Cfg.NetworkPath) { $script:Cfg.NetworkPath } else { '(not set)' })) 'UNC or local share for backup copies' $null)
            (New-Item2 'A' ("Auto-deploy backup: " + $(if ($script:Cfg.AutoDeploy) { 'ON' } else { 'off' })) 'Copy each new backup to the configured share' $null)
            (New-Item2 'T' 'Send test notification' 'Check Windows toast delivery' $null)
        )
        $choice = Select-Menu 'Settings' $items
        if (-not $choice) { return }
        switch ($choice.Key) {
            '1' { [void](Pick-Preview 'Theme' @($script:Themes.Keys) ([string]$script:Cfg.Theme) { param($value) $script:Cfg.Theme = $value; Set-Theme $value }) }
            '2' { [void](Pick-Preview 'Layout' @('Auto', 'Fixed', 'Fit') ([string]$script:Cfg.Layout) { param($value) $script:Cfg.Layout = $value }) }
            '3' { [void](Pick-Preview 'Box style' @('Theme', 'Double', 'Single', 'ASCII', 'Block') ([string]$script:Cfg.BoxStyle) { param($value) $script:Cfg.BoxStyle = $value; Set-Box }) }
            '4' {
                $profileItems = @(
                    (New-Item2 '' 'Local' 'HTTP testing on loopback; enables NOTES_INSECURE_COOKIE=1' $null $null 'Local')
                    (New-Item2 '' 'Proxy' 'Reverse proxy mode; secure cookies and trusted localhost forwarding headers' $null $null 'Proxy')
                )
                $profileChoice = Select-Menu 'Run profile' $profileItems -Start ([Math]::Max(0, [Array]::IndexOf(@('Local', 'Proxy'), [string]$script:Cfg.Profile)))
                if ($profileChoice) { $script:Cfg.Profile = $profileChoice.Data }
            }
            '5' {
                $portText = Read-ManagerLine '  New local port, 1024-65535 (blank = keep): '
                if ($portText) {
                    $port = 0
                    if ([int]::TryParse($portText, [ref]$port) -and $port -ge 1024 -and $port -le 65535) {
                        $oldPort = [int]$script:Cfg.Port
                        $script:Cfg.Port = $port
                        $otherPorts = @($script:Cfg.DevPorts | Where-Object { [int]$_ -ne $oldPort })
                        $script:Cfg.DevPorts = @($port) + $otherPorts
                    } else { Say 'Invalid port.' 'Red'; Pause-Menu }
                }
            }
            '6' { $script:Cfg.OpenBrowser = -not [bool]$script:Cfg.OpenBrowser }
            '7' { $script:Cfg.Notify = -not [bool]$script:Cfg.Notify }
            '8' { $script:Cfg.NotifyMinSecs = Step-Opt @(0, 10, 30, 60) ([int]$script:Cfg.NotifyMinSecs) 1 }
            '9' {
                if (-not (Get-Module -ListAvailable -Name BurntToast)) {
                    if (Confirm-Yes 'Install BurntToast for the current user?' $false) { try { Install-Module BurntToast -Scope CurrentUser -Force -AllowClobber -ErrorAction Stop; Say 'BurntToast installed.' 'Green' } catch { Say $_.Exception.Message 'Red' }; Pause-Menu }
                } else { Say 'BurntToast is already installed.' 'Green'; Pause-Menu }
            }
            'V' {
                $value = Read-ManagerLine '  Comma-separated ports (e.g. 8730,9000): '
                $ports = @($value -split '[,\s]+' | Where-Object { $_ -match '^\d{1,5}$' -and [int]$_ -ge 1 -and [int]$_ -le 65535 } | ForEach-Object { [int]$_ } | Select-Object -Unique)
                if ($ports.Count) { $script:Cfg.DevPorts = $ports } else { Say 'Enter at least one valid port.' 'Yellow'; Pause-Menu }
            }
            'S' { $script:Cfg.Splash = -not [bool]$script:Cfg.Splash }
            'B' { $script:Cfg.Sounds = -not [bool]$script:Cfg.Sounds }
            'H' { $script:Cfg.HackMsgs = Step-Opt @('Auto', 'On', 'Off') ([string]$script:Cfg.HackMsgs) 1 }
            'N' { $path = Read-ManagerLine '  Network path (blank = clear): '; $script:Cfg.NetworkPath = $path.Trim().Trim('"') }
            'A' { $script:Cfg.AutoDeploy = -not [bool]$script:Cfg.AutoDeploy }
            'T' { Send-Toast 'PediNote Manager' 'Test notification - it works!' }
        }
        Save-Config
    }
}

function Step-Opt($List, $Current, [int]$Direction) {
    $values = @($List); $index = [Array]::IndexOf($values, $Current)
    if ($index -lt 0) { $index = 0 }
    return $values[($index + $Direction + $values.Count) % $values.Count]
}

function Show-Menu {
    while ($true) {
        $server = Get-ServerInfo
        $state = if ($server.Listening -and $server.Healthy) { "online · $($server.Url)" } elseif ($server.Listening) { "port $($script:Cfg.Port) occupied" } else { 'server stopped' }
        $items = @(
            (New-Item2 '1' 'Run Dev  (FastAPI + browser)' 'Start the local server on 127.0.0.1 and open PediNote' $null 'Cyan')
            (New-Item2 '2' 'Stop managed server' 'Stop only the PediNote process launched by this manager' $null)
            (New-Item2 '3' 'Open PediNote in browser' 'Open the configured local URL' $null)
            (New-Item2 '4' 'Set / change password' 'Secure prompt; changing it invalidates existing sessions' $null)
            (New-Item2 '5' 'Install / update dependencies' 'Create .venv and install requirements.txt' $null)
            (New-Item2 '6' 'Backup data  → network folder' 'Full data directory, optional checksum-verified deploy' $null)
            (New-Item2 '7' 'Live Logs ▸' 'Follow server output, inspect app log, stop from log viewer' $null)
            (New-Item2 '8' 'Git & GitHub ▸' 'Repository, identity, remotes, commits, branches, gh CLI' $null)
            (New-Item2 '9' 'Processes & Ports ▸' 'Project processes, TCP listeners, port search and termination' $null)
            (New-Item2 'G' 'GET Online ▸' 'Remote notes.service controls, SSH, logs and deployment' $null 'Cyan')
            (New-Item2 'S' 'System status' 'Python, dependencies, app files, data and server health' $null)
            (New-Item2 'T' 'Build Stats' 'Action duration, success rate and recent trend' $null)
            (New-Item2 'U' 'Utilities ▸' 'Folders, clean caches, prerequisites, smoke test, system check' $null)
            (New-Item2 'O' 'Settings ▸' 'Theme, layout, box, port, notifications, splash and backup path' $null)
            (New-Item2 'D' 'Deployment & Backup ▸' 'Linux deployment guide and network backup options' $null)
            (New-Item2 'Q' 'Exit' 'Close PediNote Manager' $null 'DarkGray')
        )
        $choice = Select-Menu -Title "Main Menu  ·  $state" -Items $items -Status
        if ($script:ExitRequested -or -not $choice -or $choice.Key -eq 'Q') { return }
        switch ($choice.Key) {
            '1' { Invoke-MenuAction 'Run Dev' { Start-Server } }
            '2' { Invoke-MenuAction 'Stop server' { Stop-Server } }
            '3' { Start-Process "http://127.0.0.1:$($script:Cfg.Port)/" }
            '4' { Invoke-MenuAction 'Set password' { Set-Password } }
            '5' { Invoke-MenuAction 'Install dependencies' { Install-Dependencies } }
            '6' { Invoke-MenuAction 'Backup data' { Backup-Data } }
            '7' { Act-LiveLogs }
            '8' { Act-Git }
            '9' { Act-Processes }
            'G' { Act-GetOnline }
            'S' { Show-Status }
            'T' { Show-Stats }
            'U' { Act-Utilities }
            'O' { Open-Settings }
            'D' { Act-Deploy }
        }
    }
}

Load-Config
Find-Python
$env:NOTES_DATA = $script:DataDir
Set-Theme ([string]$script:Cfg.Theme)
[void](Ensure-EnglishKeyboard)
try {
    if ($script:Cfg.Splash) { Show-Splash }
    Show-Menu
}
finally { try { [Console]::ResetColor() } catch {}; Clear-Host }