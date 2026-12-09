@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Banco Tche - servidor local

rem O PIN do banqueiro e sorteado a cada inicio e aparece nesta janela.
rem Para usar um PIN proprio, tire o "rem" da linha abaixo e troque 0000 (evite 1234).
rem set PIN=0000

rem ---- 1. Node.js instalado? ----
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [ERRO] O Node.js nao esta instalado neste computador.
  echo.
  echo  1. Baixe a versao LTS em https://nodejs.org
  echo  2. Instale com as opcoes padrao
  echo  3. Feche esta janela e abra o iniciar.bat de novo
  echo.
  start "" "https://nodejs.org"
  pause
  exit /b 1
)

rem ---- 2. Versao 18 ou mais nova? ----
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)"
if errorlevel 1 (
  echo.
  for /f "delims=" %%v in ('node -v') do echo  [ERRO] O Node.js instalado e o %%v. O jogo precisa da versao 18 ou mais nova.
  echo  Baixe a versao LTS em https://nodejs.org e instale por cima.
  echo.
  pause
  exit /b 1
)

rem ---- 3. Primeira vez: instala os extras (QR Code e leitura da foto do tabuleiro) ----
if not exist "node_modules\" (
  echo.
  echo  Primeira vez neste computador: instalando os complementos.
  echo  Precisa de internet so agora; leva uns minutos.
  echo.
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo  [AVISO] Nao consegui instalar os complementos. O jogo funciona mesmo assim,
    echo  mas sem QR Code na TV e sem ler a foto do tabuleiro. Tente de novo com internet.
    echo.
  )
)

rem ---- 4. Sobe o servidor ----
echo Iniciando Banco Tche (servidor local)...
node server.js
echo.
echo  O servidor parou. Se apareceu um erro acima, tire uma foto desta tela.
pause
