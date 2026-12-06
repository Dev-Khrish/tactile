param(
  [string]$Command = "status",
  [string]$Arg = ""
)

$ErrorActionPreference = "SilentlyContinue"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaPlaybackAutoRepeatMode, Windows.Media, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]

function AwaitOp($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

$mgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$sessions = $mgr.GetSessions()
$session = $sessions | Where-Object { $_.SourceAppUserModelId -match 'Spotify' } | Select-Object -First 1

if (-not $session) {
  @{ active = $false } | ConvertTo-Json -Compress
  exit 0
}

if ($Command -eq "control") {
  $ok = $false
  switch ($Arg) {
    "toggle" { $ok = AwaitOp ($session.TryTogglePlayPauseAsync()) ([bool]) }
    "play"   { $ok = AwaitOp ($session.TryPlayAsync()) ([bool]) }
    "pause"  { $ok = AwaitOp ($session.TryPauseAsync()) ([bool]) }
    "next"   { $ok = AwaitOp ($session.TrySkipNextAsync()) ([bool]) }
    "prev"   { $ok = AwaitOp ($session.TrySkipPreviousAsync()) ([bool]) }
    default {
      if ($Arg -match '^seek:(\d+(?:\.\d+)?)$') {
        $ticks = [long]([double]$Matches[1] * 10000000)
        $ok = AwaitOp ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
      } elseif ($Arg -match '^shuffle:(true|false)$') {
        $val = ($Matches[1] -eq 'true')
        $ok = AwaitOp ($session.TryChangeShuffleActiveAsync($val)) ([bool])
      } elseif ($Arg -match '^repeat:(true|false)$') {
        $mode = if ($Matches[1] -eq 'true') { [Windows.Media.MediaPlaybackAutoRepeatMode]::Track } else { [Windows.Media.MediaPlaybackAutoRepeatMode]::None }
        $ok = AwaitOp ($session.TryChangeAutoRepeatModeAsync($mode)) ([bool])
      }
    }
  }
  @{ ok = $ok } | ConvertTo-Json -Compress
  exit 0
}

$props = AwaitOp ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
$pb = $session.GetPlaybackInfo()
$tl = $session.GetTimelineProperties()

$thumbBase64 = $null
if ($null -ne $props.Thumbnail) {
  try {
    $stream = AwaitOp ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $size = [uint32]$stream.Size
    if ($size -gt 0 -and $size -lt 5000000) {
      $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
      $loaded = AwaitOp ($reader.LoadAsync($size)) ([uint32])
      $bytes = New-Object byte[] $loaded
      $reader.ReadBytes($bytes)
      $ct = if ($stream.ContentType) { $stream.ContentType } else { "image/jpeg" }
      $thumbBase64 = "data:$ct;base64," + [Convert]::ToBase64String($bytes)
      $reader.Dispose()
    }
    $stream.Dispose()
  } catch {}
}

$pos = $tl.Position.TotalSeconds
$dur = $tl.EndTime.TotalSeconds
if ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing) {
  $elapsedSinceUpdate = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
  if ($elapsedSinceUpdate -gt 0 -and $elapsedSinceUpdate -lt 3600) {
    $pos = [Math]::Min($dur, $pos + $elapsedSinceUpdate)
  }
}

$shuffleActive = ($pb.IsShuffleActive -eq $true)
$repeatActive = ($null -ne $pb.AutoRepeatMode -and $pb.AutoRepeatMode.ToString() -ne 'None')

@{
  active = $true
  app = $session.SourceAppUserModelId
  title = $props.Title
  artist = $props.Artist
  album = $props.AlbumTitle
  playing = ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
  shuffle = $shuffleActive
  repeat = $repeatActive
  position = [Math]::Round($pos, 2)
  duration = [Math]::Round($dur, 2)
  thumbnail = $thumbBase64
} | ConvertTo-Json -Compress
