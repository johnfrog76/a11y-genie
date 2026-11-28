<#
  A11y Genie's hand-off to ToolKit.

  It probes, asking whether ToolKit's <prefix>NewPrompt resolves in this shell and, if it does, which prefix,
  Space and Spaces ToolKit is set to; and it files one card through that verb, with the title, type and
  description it is given and nothing else. It never reads ToolKit's files and never writes a card file itself:
  ToolKit does. Every value arrives as its own argument; no command is built from text.

  Windows PowerShell 5.1-clean: no ternary, no ?? or ?., no -AsHashtable, no && or || chains.

  -Probe    Resolve <prefix>NewPrompt (which loads ToolKit) and print one line:
            A11Y-GENIE-PROBE {"prefix":...,"space":...,"spaces":[...]}
  -Prefix   ToolKit's command prefix, letters and digits only. tk unless given.
  -TitleBase64, -Type, -DescriptionBase64
            Without -Probe: file one card through <prefix>NewPrompt. The title and the description arrive as
            "x" followed by the base64 of their UTF-8 bytes, so PowerShell's own parser never reads them: a value
            such as $true, -Probe or a quote reaches ToolKit as written, in pwsh 7 and in Windows PowerShell 5.1,
            whose command line is rebuilt with other quoting rules. The leading "x" keeps an empty value a token.
            -Type is Bug or Task.
  -ModuleRoot  Only for A11y Genie's own tests: the one folder ToolKit is loaded from, set inside this shell,
            since pwsh puts the user and system module paths back at startup.
  Exit codes  0 done; 2 ToolKit stated a refusal (it printed Error: and Hint:); 3 ToolKit is not here;
              anything else a failure.
#>
param(
    [switch]$Probe,
    [string]$Prefix = 'tk',
    [string]$TitleBase64,
    [string]$Type,
    [string]$DescriptionBase64,
    [string]$ModuleRoot
)

# This script's own errors decide nothing by preference; set here, so a shell default of Stop changes nothing.
$ErrorActionPreference = 'Continue'

# ToolKit's marker for a caller that is not a person at a terminal: it silences the first-run banner.
$env:TOOLKIT_QUIET_STARTUP = '1'

if ($ModuleRoot) {
    $env:PSModulePath = $ModuleRoot
}

if ($Prefix -notmatch '^[A-Za-z0-9]{1,16}$') {
    [Console]::Error.WriteLine('The prefix must be letters and digits only.')
    exit 4
}

$verb = $Prefix + 'NewPrompt'
$command = Get-Command $verb -ErrorAction SilentlyContinue
if ($null -eq $command) {
    [Console]::Error.WriteLine("ToolKit's $verb is not available in this shell.")
    exit 3
}

if ($Probe) {
    # ToolKit's resolved settings. $global:P20Config is what ToolKit's own code reads; it is not a promise to
    # callers, so its absence leaves the values null rather than failing.
    $config = $global:P20Config
    $resolvedPrefix = $null
    $space = $null
    $spaces = $null
    if ($null -ne $config) {
        $resolvedPrefix = $config.CommandPrefix
        $space = $config.ActiveSpace
        $spaces = @()
        foreach ($entry in @($config.Spaces)) {
            if ($null -ne $entry -and $null -ne $entry.slug) {
                $spaces += [string]$entry.slug
            }
        }
    }
    if ($null -eq $resolvedPrefix) {
        $resolvedPrefix = $Prefix
    }
    $answer = [ordered]@{
        prefix = [string]$resolvedPrefix
        space  = $space
        spaces = $spaces
    }
    # -Compress keeps it on one line; -Depth covers the list. ConvertTo-Json escapes every control character.
    $json = ConvertTo-Json -InputObject $answer -Compress -Depth 3
    [Console]::Out.WriteLine('A11Y-GENIE-PROBE ' + $json)
    exit 0
}

if (-not ($TitleBase64 -match '^x[A-Za-z0-9+/=]*$' -and $DescriptionBase64 -match '^x[A-Za-z0-9+/=]*$')) {
    [Console]::Error.WriteLine('Nothing to do: the hand-off takes -Probe, or -TitleBase64, -Type and -DescriptionBase64.')
    exit 4
}
$Title = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($TitleBase64.Substring(1)))
$Description = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($DescriptionBase64.Substring(1)))

# The verb's outcome, by ToolKit's refusal contract: $LASTEXITCODE 0 is success, 2 a stated refusal (it has
# printed Error: and Hint:), anything else a failure. With TOOLKIT_QUIET_STARTUP set, as above, ToolKit's guard
# also throws on a refusal or a failure, with $LASTEXITCODE set first. An error it writes and does not handle comes
# through the error stream and is a failure though nothing throws; a native program's stderr (git) comes through
# as a RemoteException record and is passed on as text.
$failures = 0
$global:LASTEXITCODE = 0
try {
    & $verb -Title $Title -Type $Type -Description $Description 2>&1 | ForEach-Object {
        if ($_ -is [System.Management.Automation.ErrorRecord]) {
            [Console]::Error.WriteLine($_.ToString())
            if (-not ($_.Exception -is [System.Management.Automation.RemoteException])) {
                $failures = $failures + 1
            }
        } else {
            $_
        }
    }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    if ($LASTEXITCODE -eq 2) { exit 2 }
    exit 1
}
if ($failures -gt 0) { exit 1 }
if ($LASTEXITCODE -eq 2) { exit 2 }
if ($LASTEXITCODE) { exit 1 }
exit 0
