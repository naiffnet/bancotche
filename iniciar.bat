@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem O PIN do banqueiro e sorteado a cada inicio e aparece nesta janela.
rem Para usar um PIN proprio, tire o "rem" da linha abaixo e troque 0000 (evite 1234).
rem set PIN=0000
echo Iniciando Banco Tche (servidor local)...
node server.js
pause
