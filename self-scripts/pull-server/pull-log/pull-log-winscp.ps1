# Read-only WinSCP session for the application-log pull.
# One Open. Reconnect is off. Prompts are aborted.
# The only commands accepted after login are LIST, GET, and EXIT.
# GET never removes the remote file.

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

function Write-Line([string]$text) {
    [Console]::Out.WriteLine($text)
    [Console]::Out.Flush()
}

function Hide-Secret([string]$text) {
    $secret = [Environment]::GetEnvironmentVariable('WINSCP_PULL_PASSWORD')
    if ($secret) { return $text.Replace($secret, '***') }
    return $text
}

function Assert-Names($cmd, [string[]]$expected) {
    $names = @($cmd.PSObject.Properties.Name | Sort-Object)
    $want = @($expected | Sort-Object)
    if (($names -join ',') -ne ($want -join ',')) {
        throw 'refusing command'
    }
}

function Assert-Remote([string]$path) {
    if ($path -notmatch '^/[^:*?"<>|]+$' -or $path.Contains('..')) {
        throw 'refusing path'
    }
}

function Assert-Local([string]$path) {
    $root = [IO.Path]::GetFullPath($env:WINSCP_PULL_ROOT)
    if (-not $root.EndsWith('\')) { $root = $root + '\' }
    $full = [IO.Path]::GetFullPath($path)
    if (-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'refusing path'
    }
    if ($full.Contains('..')) { throw 'refusing path' }
}

$session = $null
try {
    Add-Type -Path 'C:\Program Files (x86)\WinSCP\WinSCPnet.dll'
    $session = New-Object WinSCP.Session
    $session.ExecutablePath = 'C:\Program Files (x86)\WinSCP\WinSCP.exe'
    $session.DefaultConfiguration = $false
    $session.DisableVersionCheck = $true
    $session.ReconnectTime = [TimeSpan]::Zero
    $session.Timeout = [TimeSpan]::FromSeconds(20)
    $session.add_QueryReceived({
        param($sender, $event)
        Write-Line ('QUERY_ABORT ' + (Hide-Secret ([string]$event.Message)))
        $event.Abort()
    })
    $script:expectSize = [int64]0
    $script:lastProg = [DateTime]::MinValue
    $script:lastBytes = [int64]0
    $session.add_FileTransferProgress({
        param($sender, $event)
        $done = [int64][math]::Floor($event.FileProgress * $script:expectSize)
        $now = [DateTime]::UtcNow
        $due = ($now - $script:lastProg).TotalSeconds -ge 2
        $step = ($done - $script:lastBytes) -ge 32MB
        if (-not $due -and -not $step -and $event.FileProgress -lt 1) { return }
        $script:lastProg = $now
        $script:lastBytes = $done
        Write-Line ("PROG {0} {1} {2}" -f $done, $script:expectSize, [int64]$event.CPS)
    })

    $options = New-Object WinSCP.SessionOptions
    $options.Protocol = [WinSCP.Protocol]::Sftp
    $options.HostName = $env:WINSCP_PULL_HOST
    $options.PortNumber = [int]$env:WINSCP_PULL_PORT
    $options.UserName = $env:WINSCP_PULL_USER
    $options.Password = [Environment]::GetEnvironmentVariable('WINSCP_PULL_PASSWORD')
    $options.Timeout = [TimeSpan]::FromSeconds(20)
    $options.GiveUpSecurityAndAcceptAnySshHostKey = $true
    $options.AddRawSettings('AuthKI', '0')
    $options.AddRawSettings('AuthGSSAPI', '0')
    $options.AddRawSettings('TryAgent', '0')
    $options.AddRawSettings('AgentFwd', '0')

    try {
        $session.Open($options)
    } catch {
        $msg = Hide-Secret $_.Exception.Message
        Remove-Item Env:WINSCP_PULL_PASSWORD -ErrorAction SilentlyContinue
        if ($msg -match 'Authenticat|Access denied|Permission denied') {
            Write-Line 'AUTH_FAIL'
            exit 2
        }
        Write-Line ('CONNECT_FAIL ' + ($msg -replace '\s+', ' '))
        exit 3
    }
    Remove-Item Env:WINSCP_PULL_PASSWORD -ErrorAction SilentlyContinue
    Write-Line 'READY'

    while ($true) {
        $line = [Console]::In.ReadLine()
        if ($null -eq $line) { break }
        $line = $line.Trim()
        if ($line -eq '') { continue }
        $cmd = $line | ConvertFrom-Json
        $op = [string]$cmd.op
        if ($op -eq 'EXIT') { break }
        if ($op -eq 'LIST') {
            Assert-Names $cmd @('op', 'path')
            Assert-Remote ([string]$cmd.path)
            try {
                $listing = $session.ListDirectory([string]$cmd.path)
            } catch {
                Write-Line ('LIST_FAIL ' + (Hide-Secret $_.Exception.Message))
                continue
            }
            Write-Line 'LIST_BEGIN'
            foreach ($file in $listing.Files) {
                if ($file.IsDirectory -or $file.IsThisDirectory -or $file.IsParentDirectory) { continue }
                if ($file.FileType -ne [char]'-') { continue }
                $epoch = [DateTimeOffset]::new($file.LastWriteTime.ToUniversalTime()).ToUnixTimeSeconds()
                $item = @{ name = [string]$file.Name; size = [int64]$file.Length; mtime = [int64]$epoch }
                Write-Line ('FILE ' + ($item | ConvertTo-Json -Compress))
            }
            Write-Line 'LIST_END'
            continue
        }
        if ($op -eq 'GET') {
            Assert-Names $cmd @('op', 'remote', 'local', 'size')
            Assert-Remote ([string]$cmd.remote)
            Assert-Local ([string]$cmd.local)
            $script:expectSize = [int64]$cmd.size
            $script:lastProg = [DateTime]::MinValue
            $script:lastBytes = [int64]0
            $transfer = New-Object WinSCP.TransferOptions
            $transfer.TransferMode = [WinSCP.TransferMode]::Binary
            $transfer.ResumeSupport.State = [WinSCP.TransferResumeSupportState]::Off
            $transfer.OverwriteMode = [WinSCP.OverwriteMode]::Overwrite
            try {
                $result = $session.GetFiles([string]$cmd.remote, [string]$cmd.local, $false, $transfer)
                $result.Check()
            } catch {
                Write-Line ('GET_FAIL ' + (Hide-Secret ($_.Exception.Message -replace '\s+', ' ')))
                continue
            }
            Write-Line 'GET_OK'
            continue
        }
        throw 'refusing command'
    }
    exit 0
} catch {
    Write-Line ('FAIL ' + (Hide-Secret ($_.Exception.Message -replace '\s+', ' ')))
    exit 1
} finally {
    Remove-Item Env:WINSCP_PULL_PASSWORD -ErrorAction SilentlyContinue
    if ($session) { $session.Dispose() }
}
