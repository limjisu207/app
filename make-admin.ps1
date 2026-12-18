# 관리자 계정 만들기 (내 컴퓨터에서 직접 한 번만 실행해요)
# 실행:  powershell -ExecutionPolicy Bypass -File make-admin.ps1
#   - 아이디와 비밀번호를 물어봐요. 비밀번호는 화면에 보이지 않아요.
#   - 관리자는 딱 한 명만 만들 수 있어요. 이미 있으면 만들지 않아요.
#   - 가입 화면으로는 관리자를 만들 수 없어요. 이 스크립트가 유일한 방법이에요.
#   - 이미 가입한 일반 계정을 관리자로 바꾸지는 않아요. 아직 없는 새 아이디를 쓰세요.
#   - 비밀번호는 가입자와 똑같이 PBKDF2-SHA256 해시로만 data\users.json에 저장돼요.
# 서버(auth-server.ps1)가 켜져 있어도 괜찮아요. 서버가 파일이 바뀐 것을 알아채고 다시 읽어요.
param([string]$Id, [System.Security.SecureString]$Password)

Add-Type -AssemblyName System.Web.Extensions
$dataDir = Join-Path $PSScriptRoot "data"
$usersFile = Join-Path $dataDir "users.json"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding $false
$ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$ser.MaxJsonLength = 2147483647
$ITER = 150000

function Stop-Here($msg) { Write-Host $msg -ForegroundColor Red; exit 1 }

if (Test-Path $usersFile) { $db = $ser.DeserializeObject([IO.File]::ReadAllText($usersFile, $utf8)) } else { $db = @{ users = @{} } }
if ($null -eq $db -or -not $db.ContainsKey("users")) { $db = @{ users = @{} } }

foreach ($k in $db["users"].Keys) {
  $u = $db["users"][$k]
  if ($u.ContainsKey("role") -and $u["role"] -eq "admin") { Stop-Here "관리자 계정이 이미 있어요 ($k). 관리자는 한 명만 만들 수 있어서 새로 만들지 않았어요." }
}

if (-not $Id) { $Id = Read-Host "관리자 아이디 (영문 소문자, 숫자, 밑줄 4~20자)" }
$Id = "$Id".Trim().ToLower()
if ($Id -notmatch '^[a-z0-9_]{4,20}$') { Stop-Here "아이디는 영문 소문자, 숫자, 밑줄(_)로 4~20자여야 해요." }
if ($db["users"].ContainsKey($Id)) { Stop-Here "이미 있는 아이디예요. 아직 쓰지 않은 새 아이디를 정해 주세요." }

function ConvertTo-Plain([System.Security.SecureString]$s) {
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
if (-not $Password) {
  $p1 = Read-Host "관리자 비밀번호 (8~64자, 화면에 보이지 않아요)" -AsSecureString
  $p2 = Read-Host "비밀번호를 한 번 더 입력해 주세요" -AsSecureString
  if ((ConvertTo-Plain $p1) -ne (ConvertTo-Plain $p2)) { Stop-Here "두 번 입력한 비밀번호가 달라요." }
  $Password = $p1
}
$pw = ConvertTo-Plain $Password
if ($pw.Length -lt 8 -or $pw.Length -gt 64) { Stop-Here "비밀번호는 8~64자여야 해요." }
if ($pw -eq $Id) { Stop-Here "아이디와 같은 비밀번호는 쓸 수 없어요." }

$rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
$salt = New-Object byte[] 16; $rng.GetBytes($salt)
$k = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($pw, $salt, $ITER, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
$hash = $k.GetBytes(32); $k.Dispose(); $pw = $null

$db["users"][$Id] = @{ alg = "PBKDF2-SHA256"; iter = $ITER; salt = [Convert]::ToBase64String($salt); hash = [Convert]::ToBase64String($hash); created = (Get-Date).ToString("s"); state = $null; role = "admin" }
$tmp = "$usersFile.tmp"
[IO.File]::WriteAllText($tmp, $ser.Serialize($db), $utf8)
Move-Item -Force $tmp $usersFile
Write-Host "관리자 계정을 만들었어요: $Id" -ForegroundColor Green
Write-Host "이제 앱에서 '로그인하고 쓰기'로 이 아이디와 비밀번호로 로그인하면 '관리자 메뉴'가 보여요."
