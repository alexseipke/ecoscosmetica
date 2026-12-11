param(
  [string]$SshHost = $(if ($env:ECOS_SSH_HOST) { $env:ECOS_SSH_HOST } else { "vps-ecos" }),
  [string]$RemoteDir = "/var/www/ecoscosmetica"
)

$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $PSScriptRoot

Write-Host "==> Empaquetando archivos de Ecos (preservando data/ y .env en produccion)..."
$Archive = Join-Path $env:TEMP "ecoscosmetica-deploy.tar.gz"
if (Test-Path $Archive) { Remove-Item $Archive -Force }

tar -czf $Archive -C $ProjectDir `
  package.json server.js server AGENTS.md README.md .env.example config public deploy

Write-Host "==> Subiendo al VPS ($SshHost -> $RemoteDir)..."
ssh $SshHost "mkdir -p $RemoteDir/data"
scp $Archive "${SshHost}:/tmp/ecoscosmetica-deploy.tar.gz"
ssh $SshHost "tar -xzf /tmp/ecoscosmetica-deploy.tar.gz -C $RemoteDir && rm -f /tmp/ecoscosmetica-deploy.tar.gz && cd $RemoteDir && npm install --omit=dev && (pm2 restart ecoscosmetica --update-env || (pm2 start server.js --name ecoscosmetica && pm2 save))"

Write-Host "==> Verificando healthcheck..."
ssh $SshHost "curl -fsS http://127.0.0.1:3095/api/health"
Write-Host ""
Write-Host "Despliegue completado."
