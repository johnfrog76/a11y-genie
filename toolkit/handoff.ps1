<#
  A11y Genie's hand-off to ToolKit.

  Today it only probes: it asks whether ToolKit's <prefix>NewPrompt resolves in this shell, and if it does,
  which prefix, Space and Spaces ToolKit is set to. It never reads ToolKit's files and never writes a card.

  Windows PowerShell 5.1-clean: no ternary, no ?? or ?., no -AsHashtable, no && or || chains.

  -Probe    Resolve <prefix>NewPrompt (which loads ToolKit) and print one line:
            A11Y-GENIE-PROBE {"prefix":...,"space":...,"spaces":[...]}
  -Prefix   ToolKit's command prefix, letters and digits only. tk unless given.
  Exit codes  0 done; 3 ToolKit is not here; anything else a failure.
#>
param(
    [switch]$Probe,
    [string]$Prefix = 'tk'
)

# This script's own errors decide nothing by preference; set here, so a shell default of Stop changes nothing.
$ErrorActionPreference = 'Continue'

# ToolKit's marker for a caller that is not a person at a terminal: it silences the first-run banner.
$env:TOOLKIT_QUIET_STARTUP = '1'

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

[Console]::Error.WriteLine('Nothing to do: the hand-off takes -Probe.')
exit 4
