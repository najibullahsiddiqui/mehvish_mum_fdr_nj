param(
  [ValidateSet("list", "speak")]
  [string]$Action = "list",
  [string]$TextPath = "",
  [string]$OutputPath = "",
  [string]$Voice = "",
  [int]$Rate = 0
)

$ErrorActionPreference = "Stop"

function Get-WinRtVoices {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null
  $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
  return [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
}

function Await-WinRt($WinRtTask, [Type]$ResultType) {
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
    Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1" } |
    Select-Object -First 1
  $netTask = $asTask.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

if ($Action -eq "list") {
  $voices = @()
  try {
    $voices = @(Get-WinRtVoices | ForEach-Object {
      [pscustomobject]@{
        id = $_.Id
        name = $_.DisplayName
        language = $_.Language
        gender = $_.Gender.ToString()
        engine = "windows-speech"
      }
    })
  } catch {
    Add-Type -AssemblyName System.Speech
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $voices = @($synth.GetInstalledVoices() | ForEach-Object {
      $info = $_.VoiceInfo
      [pscustomobject]@{
        id = $info.Name
        name = $info.Name
        language = $info.Culture.Name
        gender = $info.Gender.ToString()
        engine = "windows-sapi"
      }
    })
    $synth.Dispose()
  }
  $voices | ConvertTo-Json -Compress
  exit 0
}

if (-not $TextPath -or -not (Test-Path $TextPath)) { throw "TextPath is required." }
if (-not $OutputPath) { throw "OutputPath is required." }
$text = Get-Content -Raw -Path $TextPath
if (-not $text.Trim()) { throw "Speech text is empty." }

$usedWinRt = $false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null
  $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
  $voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
  if ($Voice) {
    $match = $voices | Where-Object { $_.DisplayName -eq $Voice -or $_.Id -eq $Voice } | Select-Object -First 1
    if ($match) { $synth.Voice = $match }
  }
  $stream = Await-WinRt ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $reader = [Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
  $loaded = Await-WinRt ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
  $bytes = New-Object byte[] $loaded
  $reader.ReadBytes($bytes)
  [System.IO.File]::WriteAllBytes($OutputPath, $bytes)
  $reader.Dispose()
  $stream.Dispose()
  $synth.Dispose()
  $usedWinRt = $true
} catch {
  $usedWinRt = $false
}

if (-not $usedWinRt) {
  Add-Type -AssemblyName System.Speech
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  if ($Voice) {
    try { $synth.SelectVoice($Voice) } catch { }
  }
  $synth.Rate = [Math]::Max(-10, [Math]::Min(10, $Rate))
  $synth.SetOutputToWaveFile($OutputPath)
  $synth.Speak($text)
  $synth.Dispose()
}

if (-not (Test-Path $OutputPath) -or ((Get-Item $OutputPath).Length -lt 44)) {
  throw "Windows speech did not write a usable audio file."
}
