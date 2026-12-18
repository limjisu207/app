# Test sign-up / login server (runs on this computer only).
# Run:  powershell -ExecutionPolicy Bypass -File auth-server.ps1
# Address: http://localhost:5502   (health check: /health)
#
# What it does
#  - POST /auth/signup  {id, password}  -> creates an account (id + password only)
#  - POST /auth/login   {id, password}  -> returns a session token and the saved state
#  - POST /auth/logout                  -> ends the session
#  - GET/PUT /api/state                 -> reads/writes the signed-in user's saved records
#
# Storage: data\users.json  (git-ignored). Passwords are NEVER stored as typed:
#   only a random salt and a PBKDF2-SHA256 hash (150000 rounds), which cannot be turned back into the password.
# This file is kept ASCII-only on purpose (Windows PowerShell 5.1 reads UTF-8 without BOM as ANSI).
# Error answers are short codes; the web page turns them into Korean messages.
# NOTE: for a real service this must run behind HTTPS. Over plain http (local test only) the password is readable on the network.
param([int]$Port = 5502)

Add-Type -AssemblyName System.Web.Extensions
$root = $PSScriptRoot
$dataDir = Join-Path $root "data"
$usersFile = Join-Path $dataDir "users.json"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding $false
$ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$ser.MaxJsonLength = 2147483647
$ITER = 150000
$MAX_USERS = 200
$MAX_BODY = 200000
$rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider

function New-Bytes([int]$n) { $b = New-Object byte[] $n; $rng.GetBytes($b); return ,$b }
function Get-Hash([string]$pw, [byte[]]$salt, [int]$iter) {
  $k = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($pw, $salt, $iter, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
  try { return ,$k.GetBytes(32) } finally { $k.Dispose() }
}
function Test-Same([byte[]]$a, [byte[]]$b) {
  if ($a.Length -ne $b.Length) { return $false }
  $d = 0; for ($i = 0; $i -lt $a.Length; $i++) { $d = $d -bor ($a[$i] -bxor $b[$i]) }
  return ($d -eq 0)
}

# ---- load / save the user file ----
$db = @{ users = @{} }; $dbStamp = 0
function Load-Db {
  $d = $null
  if (Test-Path $usersFile) { $script:dbStamp = (Get-Item $usersFile).LastWriteTimeUtc.Ticks; $d = $ser.DeserializeObject([IO.File]::ReadAllText($usersFile, $utf8)) } else { $script:dbStamp = 0 }
  if ($null -eq $d -or -not $d.ContainsKey("users")) { $d = @{ users = @{} } }
  $script:db = $d
}
# make-admin.ps1 writes the same file while this server runs, so re-read it whenever it changed on disk.
function Sync-Db {
  $t = 0; if (Test-Path $usersFile) { $t = (Get-Item $usersFile).LastWriteTimeUtc.Ticks }
  if ($t -ne $script:dbStamp) { Load-Db }
}
function Save-Db {
  $tmp = "$usersFile.tmp"
  [IO.File]::WriteAllText($tmp, $ser.Serialize($db), $utf8)
  Move-Item -Force $tmp $usersFile
  $script:dbStamp = (Get-Item $usersFile).LastWriteTimeUtc.Ticks
}
Load-Db
function Get-Role($u) { if ($u -and $u.ContainsKey("role") -and $u["role"] -eq "admin") { return "admin" } else { return "user" } }
# Admin check: who is asking comes only from the session token, and the role is read from the user file on EVERY request.
function Get-Admin($req) {
  $s = Get-Session $req
  if (-not $s) { return @{ code = 401 } }
  if (-not $db["users"].ContainsKey($s.id)) { return @{ code = 401 } }
  if ((Get-Role $db["users"][$s.id]) -ne "admin") { return @{ code = 403 } }
  return @{ code = 0; id = $s.id }
}

# ---- recommendation records: data\history.json (git-ignored). Names, minutes and difficulty are filled in HERE from oreums.json,
#      so the page can only say which oreum and why; it cannot make up the other fields. ----
$histFile = Join-Path $dataDir "history.json"
$oreumFile = Join-Path $root "oreums.json"
$oreums = @{}
try { $script:od = $ser.DeserializeObject([IO.File]::ReadAllText($oreumFile, $utf8)); foreach ($o in $script:od["oreums"]) { $oreums[[int]$o["id"]] = $o } } catch {}
# ---- oreum data management (admin only). The file is oreums.json itself; every change first copies the old file to data\backup\. ----
$OREUM_REGION = @("동", "서", "남", "북", "중산간"); $OREUM_DIFF = @("쉬움", "보통", "어려움"); $OREUM_WHO = @("혼자", "커플", "가족", "친구")
$OREUM_CHECK = @("name", "nameEn", "location", "region", "elevationM", "heightM", "walkMinutes", "walkingTime", "difficulty", "companions", "tags", "rainOk", "rainNote", "summary", "bestSeason", "story", "description")
$script:oerr = ""
function Oerr($c) { $script:oerr = $c; return $null }
function O-Str($v, [int]$max, [bool]$req) {
  if ($null -eq $v) { if ($req) { return (Oerr "need_text") } else { return "" } }
  if ($v -isnot [string]) { return (Oerr "bad_text") }
  $t = ($v -replace '[\x00-\x08\x0b\x0c\x0e-\x1f]', '').Trim()
  if ($req -and $t.Length -eq 0) { return (Oerr "need_text") }
  if ($t.Length -gt $max) { return (Oerr "too_long") }
  return $t
}
function O-Int($v, [int]$min, [int]$max) {
  if ($null -eq $v -or ($v -is [string] -and $v.Trim() -eq "")) { return @{ ok = $true; v = $null } }
  $n = 0; if (-not [int]::TryParse([string]$v, [ref]$n) -or $n -lt $min -or $n -gt $max) { Oerr "bad_number" | Out-Null; return @{ ok = $false } }
  return @{ ok = $true; v = $n }
}
# Applies the fields present in $b onto $o (a hashtable). Only the whitelisted keys below are ever taken; id and image are never taken from the request.
function Apply-Oreum($o, $b) {
  $script:oerr = ""
  foreach ($k in @("name", "nameEn", "location", "walkingTime", "rainNote", "summary", "bestSeason", "story", "description", "notice", "checkNote")) {
    if ($b.ContainsKey($k)) {
      $max = 60; if ($k -in @("walkingTime", "rainNote", "summary", "bestSeason", "notice", "checkNote")) { $max = 300 }; if ($k -in @("story", "description")) { $max = 600 }
      $r = O-Str $b[$k] $max ($k -eq "name"); if ($script:oerr) { return $false }
      if ($r -eq "" -and $k -ne "name" -and $k -ne "location") { $r = $null }
      $o[$k] = $r
    }
  }
  if ($b.ContainsKey("region")) { if ($b["region"] -notin $OREUM_REGION) { $script:oerr = "bad_choice"; return $false }; $o["region"] = $b["region"] }
  if ($b.ContainsKey("difficulty")) { if ($b["difficulty"] -notin $OREUM_DIFF) { $script:oerr = "bad_choice"; return $false }; $o["difficulty"] = $b["difficulty"] }
  foreach ($p in @(@("elevationM", 0, 2000), @("heightM", 0, 2000), @("walkMinutes", 1, 600))) {
    if ($b.ContainsKey($p[0])) { $r = O-Int $b[$p[0]] $p[1] $p[2]; if (-not $r.ok) { return $false }; $o[$p[0]] = $r.v }
  }
  if ($b.ContainsKey("rainOk")) { if ($b["rainOk"] -isnot [bool]) { $script:oerr = "bad_choice"; return $false }; $o["rainOk"] = $b["rainOk"] }
  if ($b.ContainsKey("companions")) {
    $l = @($b["companions"]); $out = @(); foreach ($x in $l) { if ($x -notin $OREUM_WHO) { $script:oerr = "bad_choice"; return $false }; if ($out -notcontains $x) { $out += $x } }
    $o["companions"] = $out
  }
  if ($b.ContainsKey("tags")) {
    $l = @($b["tags"]); if ($l.Count -gt 8) { $script:oerr = "too_long"; return $false }; $out = @()
    foreach ($x in $l) { $r = O-Str $x 12 $true; if ($script:oerr) { return $false }; if ($out -notcontains $r) { $out += $r } }
    $o["tags"] = $out
  }
  if ($b.ContainsKey("needsCheck")) {
    $l = @($b["needsCheck"]); $out = @(); foreach ($x in $l) { if ($x -notin $OREUM_CHECK) { $script:oerr = "bad_choice"; return $false }; if ($out -notcontains $x) { $out += $x } }
    $o["needsCheck"] = $out
    if ($out.Count -eq 0) { $o["checkNote"] = $null }
  }
  return $true
}
function O-Without([int]$oid) { $out = New-Object System.Collections.ArrayList; foreach ($x in $script:od["oreums"]) { if ([int]$x["id"] -ne $oid) { [void]$out.Add($x) } }; return ,$out.ToArray() }
function O-Replace([int]$oid, $nw) { $out = New-Object System.Collections.ArrayList; foreach ($x in $script:od["oreums"]) { if ([int]$x["id"] -eq $oid) { [void]$out.Add($nw) } else { [void]$out.Add($x) } }; return ,$out.ToArray() }
function O-NameTaken([string]$name, [int]$exceptId) { foreach ($x in $script:od["oreums"]) { if ($x["name"] -eq $name -and [int]$x["id"] -ne $exceptId) { return $true } }; return $false }
function Write-Oreums {
  $bk = Join-Path $dataDir "backup"; if (-not (Test-Path $bk)) { New-Item -ItemType Directory -Path $bk | Out-Null }
  if (Test-Path $oreumFile) { Copy-Item $oreumFile (Join-Path $bk ("oreums-" + (Get-Date).ToString("yyyyMMdd-HHmmss-fff") + ".json")) }
  $tmp = "$oreumFile.tmp"
  [IO.File]::WriteAllText($tmp, $ser.Serialize($script:od), $utf8)
  Move-Item -Force $tmp $oreumFile
  $script:oreums = @{}; foreach ($x in $script:od["oreums"]) { $script:oreums[[int]$x["id"]] = $x }
}
$hist = @{ users = @{} }; $histStamp = 0
function Load-Hist {
  $d = $null
  if (Test-Path $histFile) { $script:histStamp = (Get-Item $histFile).LastWriteTimeUtc.Ticks; $d = $ser.DeserializeObject([IO.File]::ReadAllText($histFile, $utf8)) } else { $script:histStamp = 0 }
  if ($null -eq $d -or -not $d.ContainsKey("users")) { $d = @{ users = @{} } }
  $script:hist = $d
}
function Sync-Hist { $t = 0; if (Test-Path $histFile) { $t = (Get-Item $histFile).LastWriteTimeUtc.Ticks }; if ($t -ne $script:histStamp) { Load-Hist } }
function Save-Hist {
  $tmp = "$histFile.tmp"
  [IO.File]::WriteAllText($tmp, $ser.Serialize($hist), $utf8)
  Move-Item -Force $tmp $histFile
  $script:histStamp = (Get-Item $histFile).LastWriteTimeUtc.Ticks
}
Load-Hist
function Dget($d, $k) { if ($d -is [System.Collections.IDictionary] -and $d.ContainsKey($k)) { return $d[$k] } else { return $null } }
function Clip($s, [int]$n) {
  if ($s -isnot [string]) { return $null }
  $t = ($s -replace '[\x00-\x1f]', ' ').Trim()
  if ($t.Length -eq 0) { return $null }
  if ($t.Length -gt $n) { $t = $t.Substring(0, $n) }
  return $t
}
# Conditions are stored in a fixed vocabulary so the statistics can group them.
function Norm-Who($s) { $t = Clip $s 40; if (-not $t) { return $null }; foreach ($w in @("혼자", "커플", "가족", "친구")) { if ($t.Contains($w)) { return $w } }; return $null }
function Norm-Transport($s) {
  $t = Clip $s 40; if (-not $t) { return $null }
  if ($t -match '대중|버스|지하철|택시') { return "대중교통" }
  if ($t -match '걷|걸어|도보') { return "걷기" }
  if ($t -match '차|카|운전') { return "차" }
  return $null
}
function Rec-Key($r) {
  $c = Dget $r "conditions"; $ids = @()
  foreach ($it in @(Dget $r "items")) { $ids += [string](Dget $it "oreumId") }
  return ((@((Dget $r "source"), (Dget $r "via"), (Dget $c "transport"), (Dget $c "time"), (Dget $c "who"), (Dget $c "condition"), (Dget $c "view"), (Dget $c "weather")) | ForEach-Object { [string]$_ }) -join "|") + "#" + ($ids -join ",")
}
function New-Record($b) {
  if ($b -isnot [System.Collections.IDictionary]) { return $null }
  $src = Dget $b "source"; if ($src -ne "helper" -and $src -ne "picks") { return $null }
  $via = Dget $b "via"; if ($via -ne "ai" -and $via -ne "rule") { return $null }
  $its = @(Dget $b "items"); if ($its.Count -lt 1 -or $its.Count -gt 3) { return $null }
  $items = @(); $seen = @{}; $n = 0
  foreach ($it in $its) {
    if ($it -isnot [System.Collections.IDictionary]) { return $null }
    $oid = 0; if (-not [int]::TryParse([string](Dget $it "oreumId"), [ref]$oid)) { return $null }
    if (-not $oreums.ContainsKey($oid) -or $seen.ContainsKey($oid)) { return $null }
    $seen[$oid] = $true; $n++
    $o = $oreums[$oid]
    $wm = $null; $chk = @(Dget $o "needsCheck") -contains "walkMinutes"
    if ($null -ne (Dget $o "walkMinutes") -and -not $chk) { $wm = [int](Dget $o "walkMinutes") }
    $items += @{ order = $n; oreumId = $oid; name = [string]$o["name"]; walkMinutes = $wm; difficulty = (Dget $o "difficulty"); reason = (Clip (Dget $it "reason") 200) }
  }
  $cd = Dget $b "conditions"; if ($cd -isnot [System.Collections.IDictionary]) { $cd = @{} }
  $w = Dget $cd "weather"; if ($w -ne "clear" -and $w -ne "rain") { $w = $null }
  $lang = Dget $b "lang"; if ($lang -ne "ko" -and $lang -ne "en") { $lang = "ko" }
  $rb = New-Bytes 2; $rid = "h-" + (Get-Date).ToString("yyyyMMdd-HHmmss") + "-" + $rb[0].ToString("x2") + $rb[1].ToString("x2")
  return @{ id = $rid; at = (Get-Date).ToString("s"); source = $src; via = $via
    conditions = @{ transport = (Norm-Transport (Dget $cd "transport")); time = (Clip (Dget $cd "time") 20); who = (Norm-Who (Dget $cd "who")); condition = (Clip (Dget $cd "condition") 20); view = (Clip (Dget $cd "view") 40); weather = $w }
    items = $items; note = (Clip (Dget $b "note") 300); lang = $lang }
}
# The leading comma keeps the list a list even when it holds exactly one record (otherwise PowerShell hands back the single item itself).
function Get-Recs([string]$id) { if ($hist["users"].ContainsKey($id)) { return ,@($hist["users"][$id]) } else { return ,@() } }
function Top-Counts($counts, [int]$n) {
  # counts: oreumId -> number of records. Returns plain hashtables (no PowerShell wrapper objects, so the JSON writer is happy).
  $rows = @($counts.GetEnumerator() | Sort-Object @{ Expression = { $_.Value }; Descending = $true }, @{ Expression = { $_.Key } })
  $out = @(); $i = 0
  foreach ($e in $rows) { if ($i -ge $n) { break }; $i++; $out += @{ oreumId = [int]$e.Key; name = [string]$oreums[[int]$e.Key]["name"]; count = [int]$e.Value } }
  return $out
}
function Get-Stats {
  $all = @{}; $who = @{}; $tr = @{}; $nrec = 0; $nmem = 0
  foreach ($uid in $hist["users"].Keys) {
    $recs = @($hist["users"][$uid]); if ($recs.Count -eq 0) { continue }; $nmem++
    foreach ($r in $recs) {
      $nrec++; $c = Dget $r "conditions"
      $w = Dget $c "who"; $t = Dget $c "transport"
      if ($w -and -not $who.ContainsKey($w)) { $who[$w] = @{ n = 0; counts = @{} } }
      if ($t -and -not $tr.ContainsKey($t)) { $tr[$t] = @{ n = 0; counts = @{} } }
      if ($w) { $who[$w].n++ }; if ($t) { $tr[$t].n++ }
      foreach ($it in @(Dget $r "items")) {
        $oid = [int](Dget $it "oreumId")
        $all[$oid] = 1 + [int]$all[$oid]
        if ($w) { $who[$w].counts[$oid] = 1 + [int]$who[$w].counts[$oid] }
        if ($t) { $tr[$t].counts[$oid] = 1 + [int]$tr[$t].counts[$oid] }
      }
    }
  }
  $byWho = @(); foreach ($k in @("혼자", "커플", "가족", "친구")) { if ($who.ContainsKey($k)) { $byWho += @{ key = $k; records = [int]$who[$k].n; top = (Top-Counts $who[$k].counts 3) } } }
  $byTr = @(); foreach ($k in @("차", "대중교통", "걷기")) { if ($tr.ContainsKey($k)) { $byTr += @{ key = $k; records = [int]$tr[$k].n; top = (Top-Counts $tr[$k].counts 3) } } }
  return @{ totalRecords = $nrec; membersWithRecords = $nmem; top = (Top-Counts $all 10); byWho = $byWho; byTransport = $byTr }
}

$sessions = @{}     # token -> @{ id; exp }
$fails = @{}        # id -> @{ n; until }
$dummySalt = New-Bytes 16

function Send($res, [int]$code, $obj) {
  $res.StatusCode = $code
  $res.ContentType = "application/json; charset=utf-8"
  $bytes = $utf8.GetBytes($ser.Serialize($obj))
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}
function Read-Json($req) {
  if ($req.ContentLength64 -gt $MAX_BODY) { return "too_big" }
  $sr = New-Object System.IO.StreamReader($req.InputStream, $utf8)
  $txt = $sr.ReadToEnd(); $sr.Close()
  if ($txt.Length -gt $MAX_BODY) { return "too_big" }
  try { $o = $ser.DeserializeObject($txt) } catch { return $null }
  if ($o -is [System.Collections.IDictionary]) { return $o }
  return $null
}
function New-Session([string]$id) {
  $raw = New-Bytes 32
  $t = ""; foreach ($x in $raw) { $t += $x.ToString("x2") }
  $sessions[$t] = @{ id = $id; exp = (Get-Date).AddHours(12) }
  return $t
}
function Get-Session($req) {
  $h = $req.Headers["Authorization"]
  if ($h -and $h -match '^Bearer ([0-9a-f]{64})$') {
    $t = $Matches[1]
    if ($sessions.ContainsKey($t)) {
      if ($sessions[$t].exp -gt (Get-Date)) { return @{ token = $t; id = $sessions[$t].id } }
      $sessions.Remove($t)
    }
  }
  return $null
}
function Test-Id($s) { return ($s -is [string]) -and ($s -match '^[a-z0-9_]{4,20}$') }

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Auth test server: http://localhost:$Port  (Ctrl+C to stop)"

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request; $res = $ctx.Response
    try {
      $origin = $req.Headers["Origin"]
      if ($origin -and $origin -match '^http://(localhost|127\.0\.0\.1)(:\d+)?$') { $res.Headers.Add("Access-Control-Allow-Origin", $origin); $res.Headers.Add("Vary", "Origin") }
      $res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
      $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization")
      $res.Headers.Add("Cache-Control", "no-store")
      $path = $req.Url.AbsolutePath; $m = $req.HttpMethod
      Sync-Db; Sync-Hist

      if ($m -eq "OPTIONS") { $res.StatusCode = 204 }
      elseif ($m -eq "GET" -and $path -eq "/health") { Send $res 200 @{ ok = $true; users = $db["users"].Count } }

      elseif ($m -eq "POST" -and $path -eq "/auth/signup") {
        $b = Read-Json $req
        if ($b -isnot [System.Collections.IDictionary]) { Send $res 400 @{ error = "bad_request" } }
        else {
          $id = $b["id"]; if ($id -is [string]) { $id = $id.Trim().ToLower() }; $pw = $b["password"]
          if (-not (Test-Id $id)) { Send $res 400 @{ error = "bad_id" } }
          elseif (($pw -isnot [string]) -or $pw.Length -lt 8 -or $pw.Length -gt 64) { Send $res 400 @{ error = "bad_password" } }
          elseif ($pw -eq $id) { Send $res 400 @{ error = "same_as_id" } }
          elseif ($db["users"].ContainsKey($id)) { Send $res 409 @{ error = "id_taken" } }
          elseif ($db["users"].Count -ge $MAX_USERS) { Send $res 503 @{ error = "full" } }
          else {
            $salt = New-Bytes 16
            $hash = Get-Hash $pw $salt $ITER
            $db["users"][$id] = @{ alg = "PBKDF2-SHA256"; iter = $ITER; salt = [Convert]::ToBase64String($salt); hash = [Convert]::ToBase64String($hash); created = (Get-Date).ToString("s"); lastUsed = (Get-Date).ToString("s"); state = $null; role = "user" }   # sign-up always makes a normal user; any "role" in the request is ignored
            Save-Db
            Send $res 201 @{ token = (New-Session $id); id = $id; state = $null; role = "user" }
          }
        }
      }

      elseif ($m -eq "POST" -and $path -eq "/auth/login") {
        $b = Read-Json $req
        if ($b -isnot [System.Collections.IDictionary]) { Send $res 400 @{ error = "bad_request" } }
        else {
          $id = $b["id"]; if ($id -is [string]) { $id = $id.Trim().ToLower() }; $pw = $b["password"]
          $key = if ($id -is [string] -and $id.Length -le 40) { $id } else { "?" }
          $f = $fails[$key]
          if ($f -and $f.until -gt (Get-Date)) { Send $res 429 @{ error = "too_many" } }
          elseif ($pw -isnot [string] -or $pw.Length -gt 64) { Send $res 401 @{ error = "bad_login" } }
          else {
            $u = $null; if ($id -is [string] -and $db["users"].ContainsKey($id)) { $u = $db["users"][$id] }
            if ($u) { $salt = [Convert]::FromBase64String($u["salt"]); $iter = [int]$u["iter"] } else { $salt = $dummySalt; $iter = $ITER }
            $h = Get-Hash $pw $salt $iter     # computed even for unknown ids so the time does not reveal which ids exist
            if ($u -and (Test-Same $h ([Convert]::FromBase64String($u["hash"])))) {
              $fails.Remove($key)
              $u["lastUsed"] = (Get-Date).ToString("s"); Save-Db
              Send $res 200 @{ token = (New-Session $id); id = $id; state = $u["state"]; role = (Get-Role $u) }
            } else {
              if (-not $f) { $f = @{ n = 0; until = [datetime]::MinValue }; $fails[$key] = $f }
              $f.n++; if ($f.n -ge 5) { $f.n = 0; $f.until = (Get-Date).AddSeconds(60) }
              Send $res 401 @{ error = "bad_login" }
            }
          }
        }
      }

      elseif ($m -eq "POST" -and $path -eq "/auth/logout") {
        $s = Get-Session $req
        if ($s) { $sessions.Remove($s.token) }
        Send $res 200 @{ ok = $true }
      }

      elseif ($path -eq "/api/state" -and ($m -eq "GET" -or $m -eq "PUT")) {
        $s = Get-Session $req
        if (-not $s) { Send $res 401 @{ error = "no_session" } }
        elseif (-not $db["users"].ContainsKey($s.id)) { Send $res 401 @{ error = "no_session" } }
        elseif ($m -eq "GET") { Send $res 200 @{ state = $db["users"][$s.id]["state"]; role = (Get-Role $db["users"][$s.id]) } }
        else {
          $b = Read-Json $req
          if ($b -is [string]) { Send $res 413 @{ error = "too_big" } }
          elseif ($b -isnot [System.Collections.IDictionary] -or $b["state"] -isnot [System.Collections.IDictionary]) { Send $res 400 @{ error = "bad_request" } }
          else {
            $db["users"][$s.id]["state"] = $b["state"]; $db["users"][$s.id]["lastUsed"] = (Get-Date).ToString("s")
            Save-Db
            Send $res 200 @{ ok = $true }
          }
        }
      }
      elseif ($path -eq "/api/history" -and $m -eq "POST") {
        $s = Get-Session $req
        if (-not $s -or -not $db["users"].ContainsKey($s.id)) { Send $res 401 @{ error = "no_session" } }
        else {
          $b = Read-Json $req
          if ($b -is [string]) { Send $res 413 @{ error = "too_big" } }
          else {
            $rec = New-Record $b        # the owner is always the session's user; nothing in the request can name another user
            if (-not $rec) { Send $res 400 @{ error = "bad_request" } }
            else {
              $mine = Get-Recs $s.id
              if (($mine.Count -gt 0) -and ((Rec-Key $mine[0]) -eq (Rec-Key $rec))) { Send $res 200 @{ ok = $true; saved = $false } }   # same result as the last one: do not save twice
              else {
                $arr = @($rec) + $mine; if ($arr.Count -gt 100) { $arr = $arr[0..99] }
                $hist["users"][$s.id] = $arr
                Save-Hist
                $db["users"][$s.id]["lastUsed"] = (Get-Date).ToString("s"); Save-Db
                Send $res 201 @{ ok = $true; saved = $true; id = $rec.id }
              }
            }
          }
        }
      }
      # ---- admin menu: every request is checked here on the server (hiding the menu in the page protects nothing) ----
      elseif ($path -eq "/admin/members" -and $m -eq "GET") {
        $a = Get-Admin $req
        if ($a.code -ne 0) { Send $res $a.code @{ error = $(if ($a.code -eq 403) { "forbidden" } else { "no_session" }) } }
        else {
          $q = ([string]$req.QueryString["q"]).Trim().ToLower()
          if ($q -notmatch '^[a-z0-9_]{0,20}$') { Send $res 400 @{ error = "bad_query" } }
          else {
            $pg = 1; [void][int]::TryParse([string]$req.QueryString["page"], [ref]$pg); if ($pg -lt 1) { $pg = 1 }
            $size = 20
            $keys = @($db["users"].Keys | Sort-Object { [string]$db["users"][$_]["created"] } -Descending | Where-Object { ([string]$_).Contains($q) })
            $total = $keys.Count; $list = @()
            for ($i = ($pg - 1) * $size; $i -lt [math]::Min($total, $pg * $size); $i++) {
              $k = [string]$keys[$i]; $u = $db["users"][$k]
              # Only these fields are ever sent. The hash, the salt and the saved state of an account never leave the server.
              $list += @{ id = $k; role = (Get-Role $u); created = [string](Dget $u "created"); lastUsed = [string](Dget $u "lastUsed"); recCount = (Get-Recs $k).Count }
            }
            Send $res 200 @{ total = $total; page = $pg; pageSize = $size; members = $list }
          }
        }
      }
      elseif ($path -match '^/admin/members/([a-z0-9_]{4,20})/history$' -and $m -eq "GET") {
        $target = $Matches[1]
        $a = Get-Admin $req
        if ($a.code -ne 0) { Send $res $a.code @{ error = $(if ($a.code -eq 403) { "forbidden" } else { "no_session" }) } }
        elseif (-not $db["users"].ContainsKey($target)) { Send $res 404 @{ error = "not_found" } }
        else {
          $u = $db["users"][$target]
          Send $res 200 @{ id = $target; role = (Get-Role $u); created = [string](Dget $u "created"); lastUsed = [string](Dget $u "lastUsed"); records = (Get-Recs $target) }
        }
      }
      elseif ($path -eq "/admin/oreums" -and $m -eq "GET") {
        $a = Get-Admin $req
        if ($a.code -ne 0) { Send $res $a.code @{ error = $(if ($a.code -eq 403) { "forbidden" } else { "no_session" }) } }
        else { Send $res 200 @{ oreums = $script:od["oreums"]; regions = $OREUM_REGION; difficulties = $OREUM_DIFF; companions = $OREUM_WHO; checkFields = $OREUM_CHECK } }
      }
      elseif ($path -eq "/admin/oreums" -and $m -eq "POST") {
        $a = Get-Admin $req
        if ($a.code -ne 0) { Send $res $a.code @{ error = $(if ($a.code -eq 403) { "forbidden" } else { "no_session" }) } }
        else {
          $b = Read-Json $req
          if ($b -isnot [System.Collections.IDictionary]) { Send $res 400 @{ error = "bad_request" } }
          else {
            $maxId = 0; foreach ($x in $script:od["oreums"]) { if ([int]$x["id"] -gt $maxId) { $maxId = [int]$x["id"] } }
            $o = @{ id = ($maxId + 1); image = $null; name = ""; nameEn = $null; location = ""; region = "동"; elevationM = $null; heightM = $null; walkMinutes = $null; walkingTime = $null; difficulty = "보통"; companions = @(); tags = @(); rainOk = $false; rainNote = $null; summary = $null; bestSeason = $null; story = $null; description = $null; notice = $null; needsCheck = @(); checkNote = $null }
            if (-not (Apply-Oreum $o $b)) { Send $res 400 @{ error = $script:oerr } }
            elseif (O-NameTaken $o["name"] 0) { Send $res 409 @{ error = "dup_name" } }
            else { $script:od["oreums"] = (O-Replace -1 $o) + @(,$o) ; Write-Oreums; Send $res 201 @{ ok = $true; id = $o["id"] } }
          }
        }
      }
      elseif ($path -match '^/admin/oreums/(\d{1,4})$' -and ($m -eq "PUT" -or $m -eq "DELETE")) {
        $oid = [int]$Matches[1]
        $a = Get-Admin $req
        if ($a.code -ne 0) { Send $res $a.code @{ error = $(if ($a.code -eq 403) { "forbidden" } else { "no_session" }) } }
        else {
          $cur = $null; foreach ($x in $script:od["oreums"]) { if ([int]$x["id"] -eq $oid) { $cur = $x } }
          if (-not $cur) { Send $res 404 @{ error = "not_found" } }
          elseif ($m -eq "DELETE") { $script:od["oreums"] = (O-Without $oid); Write-Oreums; Send $res 200 @{ ok = $true } }
          else {
            $b = Read-Json $req
            if ($b -isnot [System.Collections.IDictionary]) { Send $res 400 @{ error = "bad_request" } }
            else {
              $nw = @{}; foreach ($k in $cur.Keys) { $nw[$k] = $cur[$k] }     # work on a copy: a rejected request must change nothing
              if (-not (Apply-Oreum $nw $b)) { Send $res 400 @{ error = $script:oerr } }
              elseif (O-NameTaken $nw["name"] $oid) { Send $res 409 @{ error = "dup_name" } }
              else { $script:od["oreums"] = (O-Replace $oid $nw); Write-Oreums; Send $res 200 @{ ok = $true } }
            }
          }
        }
      }
      elseif ($path -eq "/admin/stats" -and $m -eq "GET") {
        $a = Get-Admin $req
        if ($a.code -ne 0) { Send $res $a.code @{ error = $(if ($a.code -eq 403) { "forbidden" } else { "no_session" }) } }
        else { Send $res 200 (Get-Stats) }
      }      elseif ($path -match '^/admin/users/([a-z0-9_]{4,20})$' -and $m -eq "DELETE") {
        $target = $Matches[1]
        $a = Get-Admin $req
        if ($a.code -ne 0) { Send $res $a.code @{ error = $(if ($a.code -eq 403) { "forbidden" } else { "no_session" }) } }
        elseif (-not $db["users"].ContainsKey($target)) { Send $res 404 @{ error = "not_found" } }
        elseif ((Get-Role $db["users"][$target]) -eq "admin") { Send $res 400 @{ error = "cannot_delete_admin" } }
        else {
          $db["users"].Remove($target)
          Save-Db
          if ($hist["users"].ContainsKey($target)) { $hist["users"].Remove($target); Save-Hist }
          foreach ($t in @($sessions.Keys)) { if ($sessions[$t].id -eq $target) { $sessions.Remove($t) } }
          Send $res 200 @{ ok = $true }
        }
      }
      else { Send $res 404 @{ error = "not_found" } }
    } catch {
      try { Send $res 500 @{ error = "server_error" } } catch {}
    } finally {
      $res.Close()
    }
  }
} finally {
  $listener.Stop()
}
