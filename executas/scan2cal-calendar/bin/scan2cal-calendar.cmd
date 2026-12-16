@echo off
if "%ANNA_NODE_EXECUTABLE%"=="" (
  echo scan2cal-calendar: ANNA_NODE_EXECUTABLE is not set. Upgrade your Anna Agent to a release with shared Node 22. 1>&2
  exit /b 78
)
if "%EXECUTA_HOME%"=="" (set "EXECUTA_HOME=%~dp0..")
"%ANNA_NODE_EXECUTABLE%" "%EXECUTA_HOME%\plugin.mjs" %*
