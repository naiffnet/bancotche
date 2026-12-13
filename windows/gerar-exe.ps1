# Gera dist\Banco Tche.exe: um unico arquivo com o Node, o servidor e os complementos dentro.
# Quem recebe o .exe nao precisa instalar nada nem ter internet.
#
# Uso (na pasta do projeto):  powershell -ExecutionPolicy Bypass -File windows\gerar-exe.ps1
# Precisa: Node.js 18+ instalado (o node.exe deste computador vai dentro do .exe)
#          e a pasta node_modules (o script roda "npm install" se faltar; so ai precisa de internet).
param([switch]$Testar)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.Drawing

$raiz = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $raiz 'dist'
$obra = Join-Path $dist 'obra'
$carga = Join-Path $obra 'payload'
$saida = Join-Path $dist 'Banco Tche.exe'

function Passo($t) { Write-Host "==> $t" -ForegroundColor Green }

# ---- 1. Ferramentas ----
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw 'Node.js nao encontrado. Instale a versao LTS em https://nodejs.org' }
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'Compilador do .NET Framework 4 (csc.exe) nao encontrado.' }

Push-Location $raiz
try {
  if (-not (Test-Path (Join-Path $raiz 'node_modules'))) {
    Passo 'Instalando complementos (npm install)'
    & npm install --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'npm install falhou.' }
  }

  # ---- 2. Monta a carga ----
  Passo 'Copiando servidor, telas e complementos'
  if (Test-Path $obra) { Remove-Item $obra -Recurse -Force }
  New-Item -ItemType Directory -Force $carga | Out-Null
  foreach ($item in 'server.js', 'package.json', 'src', 'public', 'edicoes', 'ocr', 'node_modules') {
    Copy-Item (Join-Path $raiz $item) (Join-Path $carga $item) -Recurse
  }
  Copy-Item $node (Join-Path $carga 'node.exe')
  Write-Host ("    Node {0}" -f (& $node -v))

  Passo 'Compactando'
  $zip = Join-Path $obra 'payload.zip'
  [System.IO.Compression.ZipFile]::CreateFromDirectory($carga, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
  $versao = (Get-FileHash $zip -Algorithm SHA256).Hash.Substring(0, 12).ToLower()
  [System.IO.File]::WriteAllText((Join-Path $obra 'versao.txt'), $versao)

  # ---- 3. Icone (verde, amarelo e vermelho do RS) ----
  Passo 'Desenhando o icone'
  $ico = Join-Path $obra 'icone.ico'
  $tamanhos = 256, 48, 32, 16
  $pngs = @()
  foreach ($t in $tamanhos) {
    $bmp = New-Object System.Drawing.Bitmap $t, $t
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.TextRenderingHint = 'AntiAliasGridFit'
    $g.Clear([System.Drawing.Color]::Transparent)
    $m = [single]($t * 0.04)
    $d = [single]($t - 2 * $m)
    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(0, 122, 61))), $m, $m, $d, $d)
    $faixa = New-Object System.Drawing.Drawing2D.GraphicsPath
    $faixa.AddEllipse($m, $m, $d, $d)
    $g.SetClip($faixa)
    $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 205, 0))), 0, [single]($t * 0.70), $t, [single]($t * 0.10))
    $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(200, 16, 46))), 0, [single]($t * 0.80), $t, [single]($t * 0.20))
    $g.ResetClip()
    $fonte = New-Object System.Drawing.Font 'Segoe UI', ([single]($t * 0.44)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
    $fmt = New-Object System.Drawing.StringFormat
    $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
    $g.DrawString('$', $fonte, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF 0, 0, $t, ([single]($t * 0.74))), $fmt)
    $g.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    $pngs += , $ms.ToArray()
  }
  $fs = [System.IO.File]::Create($ico)
  $w = New-Object System.IO.BinaryWriter $fs
  $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$tamanhos.Count)
  $offset = 6 + 16 * $tamanhos.Count
  for ($i = 0; $i -lt $tamanhos.Count; $i++) {
    $t = $tamanhos[$i]; $lado = if ($t -ge 256) { 0 } else { $t }
    $w.Write([byte]$lado); $w.Write([byte]$lado); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([uint16]1); $w.Write([uint16]32)
    $w.Write([uint32]$pngs[$i].Length); $w.Write([uint32]$offset)
    $offset += $pngs[$i].Length
  }
  foreach ($p in $pngs) { $w.Write($p) }
  $w.Close()

  # ---- 4. Compila ----
  Passo 'Compilando Banco Tche.exe'
  if (Test-Path $saida) { Remove-Item $saida -Force }
  & $csc /nologo /target:winexe /optimize+ /codepage:65001 /platform:anycpu `
    "/out:$saida" "/win32icon:$ico" "/win32manifest:$(Join-Path $PSScriptRoot 'app.manifest')" `
    "/resource:$zip,payload.zip" "/resource:$(Join-Path $obra 'versao.txt'),versao.txt" `
    /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll `
    (Join-Path $PSScriptRoot 'Lancador.cs')
  if ($LASTEXITCODE -ne 0) { throw 'A compilacao falhou.' }

  Remove-Item $obra -Recurse -Force
  $mb = [math]::Round((Get-Item $saida).Length / 1MB, 1)
  Passo "Pronto: $saida ($mb MB, versao $versao)"

  if ($Testar) {
    Passo 'Testando: abre o .exe, espera o jogo entrar no ar e tira uma foto da janela'
    $foto = Join-Path $dist 'janela.png'
    if (Test-Path $foto) { Remove-Item $foto }
    $p = Start-Process $saida -ArgumentList '--captura', "`"$foto`"" -PassThru
    if (-not $p.WaitForExit(180000)) { $p.Kill(); throw 'O teste passou de 3 minutos.' }
    if (-not (Test-Path $foto)) { throw 'O jogo nao entrou no ar durante o teste.' }
    Passo "Teste ok: $foto"
  }
}
finally {
  Pop-Location
}
