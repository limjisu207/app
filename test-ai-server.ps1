# AI 추천 시험용 서버 (내 컴퓨터에서만 씀)
# 하는 일: 화면(index.html)이 보낸 AI 요청을 받아서 ai-test\inbox 폴더에 파일로 놓고,
#          누군가(시험용 하위 에이전트)가 ai-test\outbox 에 답 파일을 놓으면 그 답을 화면에 돌려줍니다.
# 실행:  powershell -ExecutionPolicy Bypass -File test-ai-server.ps1
# 주소:  http://localhost:5501/ai   (상태 확인: http://localhost:5501/health)
# 이 서버에는 API 키가 필요 없고, 인터넷으로 아무것도 보내지 않습니다.
param([int]$Port = 5501, [int]$WaitSec = 110)

$root = $PSScriptRoot
$inbox = Join-Path $root "ai-test\inbox"
$outbox = Join-Path $root "ai-test\outbox"
$log = Join-Path $root "ai-test\log.txt"
$chatIn = Join-Path $root "ai-test\chat-inbox"
$chatOut = Join-Path $root "ai-test\chat-outbox"
New-Item -ItemType Directory -Force -Path $inbox, $outbox, $chatIn, $chatOut | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding $false

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "AI test server: http://localhost:$Port/ai  (Ctrl+C to stop)"

function Send($res, $code, $text) {
  $res.StatusCode = $code
  $res.ContentType = "application/json; charset=utf-8"
  $bytes = $utf8.GetBytes($text)
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request; $res = $ctx.Response
    try {
      $res.Headers.Add("Access-Control-Allow-Origin", "*")
      $res.Headers.Add("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
      $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type")
      $res.Headers.Add("Cache-Control", "no-store")
      $path = $req.Url.AbsolutePath
      if ($req.HttpMethod -eq "OPTIONS") { $res.StatusCode = 204 }
      elseif ($req.HttpMethod -eq "GET" -and $path -eq "/health") {
        $n = @(Get-ChildItem $inbox -Filter *.json -ErrorAction SilentlyContinue).Count
        Send $res 200 ('{"ok":true,"pending":' + $n + '}')
      }
      elseif ($req.HttpMethod -eq "POST" -and ($path -eq "/ai" -or $path -eq "/chat")) {
        # /ai = 추천 AI, /chat = 오름 도우미 챗봇. 서로 섞이지 않게 폴더를 따로 써요.
        $in = if ($path -eq "/chat") { $chatIn } else { $inbox }
        $out = if ($path -eq "/chat") { $chatOut } else { $outbox }
        $sr = New-Object System.IO.StreamReader($req.InputStream, $utf8)
        $body = $sr.ReadToEnd(); $sr.Close()
        $id = Get-Date -Format "yyyyMMdd-HHmmss-fff"
        $tmp = Join-Path $in "$id.tmp"; $final = Join-Path $in "$id.json"
        [IO.File]::WriteAllText($tmp, $body, $utf8)
        Move-Item $tmp $final            # 다 쓴 뒤에 .json 이 되게 해서, 반쯤 쓴 파일을 읽지 않게 해요
        $t0 = Get-Date; $answer = $null
        $outFile = Join-Path $out "$id.json"
        while (((Get-Date) - $t0).TotalSeconds -lt $WaitSec) {
          if (Test-Path $outFile) { Start-Sleep -Milliseconds 150; $answer = [IO.File]::ReadAllText($outFile, $utf8); break }
          Start-Sleep -Milliseconds 400
        }
        $sec = [math]::Round(((Get-Date) - $t0).TotalSeconds, 1)
        if ($answer) { Send $res 200 $answer; Add-Content $log "$id 답함 ${sec}초" -Encoding UTF8 }
        else { Send $res 200 '{"error":"시험용 AI가 시간 안에 답하지 못했어요"}'; Add-Content $log "$id 시간초과 ${sec}초" -Encoding UTF8 }
        Remove-Item $final, $outFile -ErrorAction SilentlyContinue
      }
      else { Send $res 404 '{"error":"not found"}' }
    } catch {
      try { Send $res 500 ('{"error":"server error"}') } catch {}
    } finally {
      $res.Close()
    }
  }
} finally {
  $listener.Stop()
}
