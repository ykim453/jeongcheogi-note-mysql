param([string]$BaseUrl = 'http://127.0.0.1:5080')
$ErrorActionPreference = 'Stop'
if (([Uri]$BaseUrl).Host -notin @('localhost','127.0.0.1','::1')) {throw 'Run against a disposable local database only.'}
$script:checks = 0
function Assert-Check($condition, [string]$message) {
    if (-not $condition) {throw $message}
    $script:checks++; Write-Output "PASS $message"
}
function Request($client,[string]$method,[string]$path,$body=$null,$id=$null,$origin=$BaseUrl) {
    $headers = @{Origin=$origin}
    if ($id) {$headers['X-Account-Id']=$id}
    $args = @{Uri="$BaseUrl$path";Method=$method;WebSession=$client;Headers=$headers;SkipHttpErrorCheck=$true}
    if ($null -ne $body) {$args.ContentType='application/json; charset=utf-8';$args.Body=($body | ConvertTo-Json -Depth 30 -Compress)}
    $response = Invoke-WebRequest @args
    $json = $null
    if ($response.Headers['Content-Type'] -match 'application/json') {$json=$response.Content | ConvertFrom-Json -AsHashtable}
    return @{status=[int]$response.StatusCode;json=$json;response=$response}
}
$a=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$b=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$a2=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$guest=New-Object Microsoft.PowerShell.Commands.WebRequestSession
$suffix=[Guid]::NewGuid().ToString('N').Substring(0,12)
$name="qa-$suffix"
$password='1'
Assert-Check ((Request $guest GET '/readyz').status -eq 200) 'MySQL readiness'
Assert-Check ((Request $guest GET '/api/account-config').json.enabled -eq $true) 'MySQL account enabled'
Assert-Check ((Request $guest GET '/api/notebook').status -eq 401) 'Anonymous notebook access denied'
Assert-Check ((Request $guest POST '/api/auth/signup' @{username=' ';password='1'}).status -eq 400) 'Empty identity rejected'
Assert-Check ((Request $guest POST '/api/auth/signup' @{username=$name;password=$password} $null 'https://other.example').status -eq 403) 'Cross-origin mutation denied'
$signup=Request $a POST '/api/auth/signup' @{username=$name;password=$password}
Assert-Check ($signup.status -eq 200) 'Signup accepts short password'
$idA=$signup.json.user.id
Assert-Check ($signup.response.Headers['Set-Cookie'] -match 'httponly' -and $signup.response.Headers['Set-Cookie'] -match 'samesite=lax') 'HttpOnly session cookie'
Assert-Check ((Request $a2 POST '/api/auth/signup' @{username=$name.ToUpper();password=$password}).status -eq 409) 'Normalized duplicate identity rejected'
Assert-Check ((Request $a2 POST '/api/auth/login' @{username=$name;password='wrong'}).status -eq 401) 'Wrong password rejected'
$signupB=Request $b POST '/api/auth/signup' @{username="other-$suffix";password='b'}
$idB=$signupB.json.user.id
Assert-Check ($signupB.status -eq 200) 'Independent second account'
Assert-Check ((Request $b GET '/api/notebook' $null $idA).status -eq 409) 'Stale account header rejected'
$before=(Request $a GET '/api/notebook' $null $idA).json
$payload=@{bank=@{fixture=@{id='fixture';subject='소프트웨어 설계';stem='테스트 문제';options=@('가','나','다','라');answer=1}};records=@{fixture=@{memo='개인 메모';review='pending'}};studyHistory=@{'2026-11-25'=@{reviewed=@{fixture=@{questionId='fixture';answeredAt=1;correct=$true}}}}}
$saved=Request $a PUT '/api/notebook' @{expectedRevision=$before.revision;expectedGeneration=$before.generation;payload=$payload} $idA
Assert-Check ($saved.json.saved -eq $true) 'Question memo and calendar saved in MySQL'
$secondLogin=Request $a2 POST '/api/auth/login' @{username=$name;password=$password}
Assert-Check ($secondLogin.json.user.id -eq $idA) 'Second device logs into same account'
$loaded=(Request $a2 GET '/api/notebook' $null $idA).json
Assert-Check ($loaded.payload.records.fixture.memo -eq '개인 메모') 'Second device loads saved memo'
Assert-Check ($loaded.payload.studyHistory['2026-11-25'].reviewed.Count -eq 1) 'Daily review history persists'
$other=(Request $b GET '/api/notebook' $null $idB).json
Assert-Check ($other.payload.bank.Count -eq 0) 'Another account cannot see records'
$stale=Request $a2 PUT '/api/notebook' @{expectedRevision=$before.revision;expectedGeneration=$before.generation;payload=$payload} $idA
Assert-Check ($stale.json.saved -eq $false -and $stale.json.revision -eq $saved.json.revision) 'Stale write returns current version without overwrite'
$png=[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=')
$upload=Invoke-WebRequest -Uri "$BaseUrl/api/documents/test-original" -Method Put -WebSession $a -Headers @{Origin=$BaseUrl;'X-Account-Id'=$idA} -ContentType 'image/png' -Body $png -SkipHttpErrorCheck
Assert-Check ($upload.StatusCode -eq 200) 'Original attachment stored in MySQL'
Assert-Check ((Request $a2 GET '/api/documents/test-original' $null $idA).status -eq 200) 'Second device retrieves attachment'
Assert-Check ((Request $b GET '/api/documents/test-original' $null $idB).status -eq 404) 'Attachment isolation enforced'
$reset=(Request $a POST '/api/notebook/reset' @{} $idA).json
Assert-Check ($reset.payload.bank.Count -eq 0 -and $reset.generation -ne $before.generation) 'Reset changes generation'
$resurrect=Request $a2 PUT '/api/notebook' @{expectedRevision=$loaded.revision;expectedGeneration=$loaded.generation;payload=$payload} $idA
Assert-Check ($resurrect.json.saved -eq $false -and $resurrect.json.payload.bank.Count -eq 0) 'Old device cannot resurrect reset records'
$restore=Request $a PUT '/api/notebook' @{expectedRevision=$reset.revision;expectedGeneration=$reset.generation;payload=$payload} $idA
Assert-Check ($restore.json.saved -eq $true) 'Intentional undo can restore snapshot'
Assert-Check ((Request $a POST '/api/auth/logout' @{}).status -eq 200) 'Logout succeeds'
Assert-Check ((Request $a GET '/api/notebook' $null $idA).status -eq 401) 'Logged-out cookie cannot access records'
Assert-Check ((Request $a2 GET '/api/notebook' $null $idA).json.payload.records.fixture.memo -eq '개인 메모') 'Logout keeps another device session and records'
Assert-Check ((Request $guest GET '/api/tutor').json.provider -eq 'gemini') 'AI provider contract preserved'
Write-Output "Completed $script:checks checks."
