<#
.SYNOPSIS
    Japanese input on CI's Windows runner, for ED-30's run with a real IME (ADR-0450): Japanese added to
    the user's languages, after the ones there, so that a window takes the Japanese keyboard only when
    os-keys.ps1's 'japanese' asks for it; and the IME's Predictive input turned off.

    The Microsoft IME, its dictionary and two Japanese fonts are on the runner as it comes. Only where the
    IME is not, the Japanese language's basic features are installed as a Windows capability, which brings
    it and takes ten minutes and more.

        powershell -NoProfile -ExecutionPolicy Bypass -File japanese-input.ps1

    Predictive input: with it on, the IME stands its list of suggestions under the composition, and a
    press there is the list's and never reaches the page (the sixteenth and seventeenth Windows runs'
    k8). ED-30's k8 is run with it off (decided with the user, 2026-10-16); here every case is, so that
    no press is the list's by where it happens to fall. Off is what the Settings app wrote on the desktop
    of those runs (verification/2026-10-25-windows-19/part-g/ed30/logs/): the input history and the
    system dictionary not used for suggestions. On the runner the Settings app has no IME pages to
    press, so the values are written before the IME first starts.

    Throws when anything is not as asked, so the run never goes on without the IME it reads.
#>
$ErrorActionPreference = 'Stop'

# The text service that a window's Japanese keyboard is, and the dictionary it converts by.
$ime = "$env:windir\System32\IME\IMEJP\IMJPTIP.DLL", "$env:windir\IME\IMEJP\DICTS\SDDS0411.DIC"
if ($ime | Where-Object { -not (Test-Path $_) }) {
    $started = Get-Date
    $capability = Get-WindowsCapability -Online -Name 'Language.Basic~~~ja-JP*'
    if (-not $capability.Name) { throw 'Windows has no Microsoft IME (Japanese), and offers no capability that brings it' }
    "Installing $($capability.Name)"
    Add-WindowsCapability -Online -Name $capability.Name | Out-Null
    "It took $([int]((Get-Date) - $started).TotalMinutes) minutes"
}
# MS Gothic and Yu Gothic, one of which a page falls back to: a composition drawn in boxes has other widths, and k8 and k16 press by them.
foreach ($file in $ime + "$env:windir\Fonts\msgothic.ttc" + "$env:windir\Fonts\YuGothR.ttc") {
    if (-not (Test-Path $file)) { throw "Windows has no $file" }
}

$languages = Get-WinUserLanguageList
if (-not ($languages | Where-Object { $_.LanguageTag -eq 'ja' -or $_.LanguageTag -eq 'ja-JP' })) {
    $languages.Add('ja-JP')
    Set-WinUserLanguageList $languages -Force
}
$japanese = Get-WinUserLanguageList | Where-Object { $_.LanguageTag -eq 'ja' -or $_.LanguageTag -eq 'ja-JP' }
if (-not $japanese) { throw 'Japanese is not among the user''s languages' }
"Japanese input methods: $($japanese.InputMethodTips -join ', ')"
if (-not ($japanese.InputMethodTips | Where-Object { $_ -like '0411:*' })) { throw 'Japanese has no input method' }

$msime = 'HKCU:\Software\Microsoft\IME\15.0\IMEJP\MSIME'
if (-not (Test-Path $msime)) { New-Item -Path $msime -Force | Out-Null }
Set-ItemProperty -Path $msime -Name PredictionUseInputHistory -Type DWord -Value 0
Set-ItemProperty -Path $msime -Name PredictionUseSystemDictionary -Type DWord -Value 0
Get-ItemProperty -Path $msime | Select-Object PredictionUseInputHistory, PredictionUseSystemDictionary | Format-List | Out-String
