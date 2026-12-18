# index.html 만들기 (tools\index.template.html + oreums.json -> index.html)
# 실행: powershell -ExecutionPolicy Bypass -File tools\build-index.ps1
# index.html은 이 템플릿에 oreums.json 내용을 끼워 넣어 만든 결과물이에요.
# 화면을 고칠 때는 index.html이 아니라 tools\index.template.html을 고치세요.
$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding $false
$tpl = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "index.template.html"), $utf8)
$json = [IO.File]::ReadAllText((Join-Path $root "oreums.json"), $utf8)
if (-not $tpl.Contains('/*OREUMS_JSON*/')) { throw "템플릿에 /*OREUMS_JSON*/ 자리표시자가 없어요." }
[IO.File]::WriteAllText((Join-Path $root "index.html"), $tpl.Replace('/*OREUMS_JSON*/', $json), $utf8)
Write-Host "index.html을 만들었어요."