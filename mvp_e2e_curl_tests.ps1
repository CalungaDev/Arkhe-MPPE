$ErrorActionPreference = 'Stop'

$BaseUrl = if ($env:BASE_URL) { $env:BASE_URL } else { 'http://localhost:3000/api/v1' }
$AdminUsername = if ($env:ADMIN_USERNAME) { $env:ADMIN_USERNAME } else { 'admin' }
$AdminPassword = $env:ADMIN_PASSWORD
$AdminMfaCode = $env:ADMIN_MFA_CODE

function Write-Step([string]$msg) { Write-Host "`n[STEP] $msg" }
function Write-Ok([string]$msg) { Write-Host "[OK] $msg" }
function Write-Info([string]$msg) { Write-Host "[INFO] $msg" }

function Invoke-ApiJson {
  param(
    [Parameter(Mandatory)] [string] $Method,
    [Parameter(Mandatory)] [string] $Url,
    [hashtable] $Headers,
    $Body
  )

  $headerArgs = @()
  foreach ($k in ($Headers.Keys | Sort-Object)) {
    $headerArgs += @('-H', "${k}: $($Headers[$k])")
  }

  $bodyJson = $null
  if ($null -ne $Body) {
    if ($Body -is [string]) {
      $bodyJson = $Body
    } else {
      $bodyJson = ($Body | ConvertTo-Json -Compress -Depth 20)
    }
  }

  $curlArgs = @('-sS', '-X', $Method, $Url) + $headerArgs
  if ($null -ne $bodyJson) {
    if ($env:ARKHE_E2E_DEBUG -eq '1') {
      Write-Host "[DEBUG] url=$Url"
      Write-Host "[DEBUG] body=$bodyJson"
    }

    # Evita problemas de quoting/escaping no Windows PowerShell passando o JSON via STDIN.
    $curlArgs += @('-H', 'Content-Type: application/json', '--data-binary', '@-')
    $raw = ($bodyJson | & curl.exe @curlArgs)
  } else {
    $raw = & curl.exe @curlArgs
  }
  $exitCode = $LASTEXITCODE

  if ($exitCode -ne 0) {
    if ($raw) { Write-Host $raw }
    throw "curl falhou. method=$Method url=$Url rc=$exitCode"
  }

  if (-not $raw) { return $null }
  return ($raw | ConvertFrom-Json)
}

Write-Info "BASE_URL=$BaseUrl"
Write-Info "ADMIN_USERNAME=$AdminUsername"

Write-Step "Admin login..."
$loginBody = @{
  username = $AdminUsername
  password = $AdminPassword
}
if ($AdminMfaCode) { $loginBody.mfaCode = $AdminMfaCode }

$login = Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/admin/auth/login" -Body $loginBody
$adminToken = $login.accessToken
if (-not $adminToken) {
  Write-Host ($login | ConvertTo-Json -Depth 10)
  throw "Nao foi possivel obter accessToken do login admin."
}
Write-Ok "Admin token obtido."

Write-Step "Create partner..."
$runId = [guid]::NewGuid().ToString('N').Substring(0, 12)
$partnerCode = "partner-$runId"
$partner = Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/admin/partners" -Headers @{
  Authorization = "Bearer $adminToken"
} -Body @{
  name = "Parceiro $partnerCode"
  code = $partnerCode
  webhookUrl = 'https://example.local/webhook'
  scopes = @('escrows:create', 'escrows:read', 'escrows:transition')
  defaultProviderCode = 'FAKE_PSP'
  requestSignatureRequired = $false
}

$partnerId = $partner.id
$partnerApiKey = $partner.apiKey
if (-not $partnerId -or -not $partnerApiKey) { throw "Falha ao criar partner." }
Write-Ok "Partner criado. partnerId=$partnerId"

#
# Scenario A: Deposit -> Delivered -> Release -> Completed
#
Write-Host "`n[SCENARIO A] deposit > delivered > release > completed"

$escrowA = Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/escrows" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
  'Idempotency-Key' = ("idemp-create-a-" + [guid]::NewGuid())
} -Body @{
  externalReference = "ORDER-$runId"
  amountMinor = '25000000'
  currency = 'AOA'
  buyerReference = '923000000'
  sellerReference = '924000000'
  description = 'Teste MVP'
}

$escrowAId = $escrowA.id
if (-not $escrowAId) { throw "Falha ao criar escrow (scenario A)." }
Write-Ok "Escrow criado. escrowId=$escrowAId"

Write-Step "Fetch DEPOSIT instruction id..."
$instructionsA = Invoke-ApiJson -Method 'GET' -Url "$BaseUrl/escrows/$escrowAId/payment-instructions" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
}
$depositA = $instructionsA | Where-Object { $_.type -eq 'DEPOSIT' } | Select-Object -First 1
if (-not $depositA) { throw "Nao encontrei DEPOSIT instruction (scenario A)." }
Write-Ok "depositInstructionId=$($depositA.id)"

Write-Step "Simulate provider webhook: DEPOSIT SUCCEEDED..."
Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/admin/dev/webhooks/fake-psp/simulate" -Headers @{
  Authorization = "Bearer $adminToken"
} -Body @{
  partnerId = $partnerId
  transactionId = $escrowAId
  paymentInstructionId = $depositA.id
  instructionType = 'DEPOSIT'
  instructionStatus = 'SUCCEEDED'
  reason = 'Deposito confirmado (simulado).'
} | Out-Null
Write-Ok "Deposit confirmado."

Write-Step "Transition to DELIVERED..."
Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/escrows/$escrowAId/transition-status" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
} -Body @{
  toStatus = 'DELIVERED'
  reason = 'Entrega confirmada (teste).'
} | Out-Null
Write-Ok "Escrow em DELIVERED."

Write-Step "Release payment..."
$releaseA = Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/escrows/$escrowAId/release-payment" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
  'Idempotency-Key' = ("idemp-release-a-" + [guid]::NewGuid())
} -Body @{}
if (-not $releaseA.id) { throw "Falha ao iniciar release (scenario A)." }
Write-Ok "releaseInstructionId=$($releaseA.id)"

Write-Step "Simulate provider webhook: RELEASE SUCCEEDED..."
Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/admin/dev/webhooks/fake-psp/simulate" -Headers @{
  Authorization = "Bearer $adminToken"
} -Body @{
  partnerId = $partnerId
  transactionId = $escrowAId
  paymentInstructionId = $releaseA.id
  instructionType = 'RELEASE'
  instructionStatus = 'SUCCEEDED'
  reason = 'Release confirmado (simulado).'
} | Out-Null
Write-Ok "Release confirmado."

Write-Step "Verify escrow is COMPLETED..."
$escrowAFinal = Invoke-ApiJson -Method 'GET' -Url "$BaseUrl/escrows/$escrowAId" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
}
if ($escrowAFinal.status -ne 'COMPLETED') { throw "Esperado COMPLETED no scenario A. status=$($escrowAFinal.status)" }
Write-Ok "Scenario A concluido."

#
# Scenario B: Deposit -> Dispute -> Admin resolve REFUND -> Refunded
#
Write-Host "`n[SCENARIO B] deposit > dispute > resolve(refund) > refunded"

$escrowB = Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/escrows" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
  'Idempotency-Key' = ("idemp-create-b-" + [guid]::NewGuid())
} -Body @{
  externalReference = "ORDER-DISPUTE-$runId"
  amountMinor = '1500000'
  currency = 'AOA'
  buyerReference = '923000001'
  sellerReference = '924000001'
  description = 'Teste disputa'
}

$escrowBId = $escrowB.id
if (-not $escrowBId) { throw "Falha ao criar escrow (scenario B)." }

$instructionsB = Invoke-ApiJson -Method 'GET' -Url "$BaseUrl/escrows/$escrowBId/payment-instructions" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
}
$depositB = $instructionsB | Where-Object { $_.type -eq 'DEPOSIT' } | Select-Object -First 1
if (-not $depositB) { throw "Nao encontrei DEPOSIT instruction (scenario B)." }

Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/admin/dev/webhooks/fake-psp/simulate" -Headers @{
  Authorization = "Bearer $adminToken"
} -Body @{
  partnerId = $partnerId
  transactionId = $escrowBId
  paymentInstructionId = $depositB.id
  instructionType = 'DEPOSIT'
  instructionStatus = 'SUCCEEDED'
  reason = 'Deposito confirmado (simulado).'
} | Out-Null

Write-Step "Open dispute..."
Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/escrows/$escrowBId/dispute" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
} -Body @{
  reason = 'Comprador reportou nao recebimento (teste).'
} | Out-Null
Write-Ok "Disputa aberta."

Write-Step "Admin resolve dispute = REFUND..."
$refundInst = Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/admin/escrows/$escrowBId/resolve-dispute" -Headers @{
  Authorization = "Bearer $adminToken"
  'Idempotency-Key' = ("idemp-resolve-b-" + [guid]::NewGuid())
} -Body @{
  partnerId = $partnerId
  resolution = 'REFUND'
  providerCode = 'FAKE_PSP'
  reason = 'Disputa resolvida a favor do comprador (teste).'
}
if (-not $refundInst.id) { throw "Falha ao resolver disputa (scenario B)." }

Write-Step "Simulate provider webhook: REFUND SUCCEEDED..."
Invoke-ApiJson -Method 'POST' -Url "$BaseUrl/admin/dev/webhooks/fake-psp/simulate" -Headers @{
  Authorization = "Bearer $adminToken"
} -Body @{
  partnerId = $partnerId
  transactionId = $escrowBId
  paymentInstructionId = $refundInst.id
  instructionType = 'REFUND'
  instructionStatus = 'SUCCEEDED'
  reason = 'Refund confirmado (simulado).'
} | Out-Null

Write-Step "Verify escrow is REFUNDED..."
$escrowBFinal = Invoke-ApiJson -Method 'GET' -Url "$BaseUrl/escrows/$escrowBId" -Headers @{
  'x-partner-id' = $partnerId
  'x-api-key' = $partnerApiKey
}
if ($escrowBFinal.status -ne 'REFUNDED') { throw "Esperado REFUNDED no scenario B. status=$($escrowBFinal.status)" }
Write-Ok "Scenario B concluido."

Write-Host "`n[DONE] MVP E2E tests concluido com sucesso."
