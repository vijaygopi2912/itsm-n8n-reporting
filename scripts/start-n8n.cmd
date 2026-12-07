@echo off
rem Starts n8n with the Execute Command node allowed. Keep this window open.
set NODES_EXCLUDE=["n8n-nodes-base.localFileTrigger"]
call n8n
pause
