<#
.SYNOPSIS
  Planifie une sauvegarde automatique quotidienne de la base de données Holcim Trucks.

.DESCRIPTION
  Crée une tâche planifiée Windows qui exécute "npm run backup" chaque jour à 2h00.
  La tâche s'exécute avec les droits de l'utilisateur actuel et ne nécessite pas
  de privilèges administrateur.

.NOTES
  Auteur   : Holcim Trucks DevOps
  Version  : 1.0
#>

$ErrorActionPreference = "Stop"
$TaskName = "HolcimTrucks-DB-Backup"
$TaskDescription = "Sauvegarde quotidienne de la base de donnees Holcim Trucks (SQLite)"

$ProjectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot -ErrorAction Stop)
$NpmCmd = "npm"
$ScriptArgs = "run backup"
$WorkingDir = $ProjectRoot

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  HOLCIM TRUCKS - SAUVEGARDE PLANIFIEE" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Projet    : $ProjectRoot"
Write-Host "Tache     : $TaskName"
Write-Host "Horaire   : Tous les jours a 02:00"
Write-Host "Commande  : $NpmCmd $ScriptArgs"
Write-Host ""

# Vérifier la tâche existante
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    $answer = Read-Host "La tache '$TaskName' existe deja. La remplacer ? (o/N)"
    if ($answer -ne "o" -and $answer -ne "O") {
        Write-Host "Operation annulee par l'utilisateur." -ForegroundColor Yellow
        exit 0
    }
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Ancienne tache supprimee." -ForegroundColor Yellow
}

# Créer l'action
$Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c cd /d `"$WorkingDir`" && $NpmCmd $ScriptArgs" -WorkingDirectory $WorkingDir

# Créer le déclencheur : quotidien à 2h
$Trigger = New-ScheduledTaskTrigger -Daily -At 02:00

# Paramètres : exécuter même si l'utilisateur est déconnecté
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew

# Créer la tâche pour l'utilisateur actuel
$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U -RunLevel Limited

try {
    Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Principal $Principal -Description $TaskDescription -Force
    Write-Host ""
    Write-Host "=============================================" -ForegroundColor Green
    Write-Host "  ✅ TACHE PLANIFIEE CREEE AVEC SUCCES" -ForegroundColor Green
    Write-Host "=============================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Nom      : $TaskName"
    Write-Host "  Horaire  : Tous les jours a 02:00"
    Write-Host "  Commande : cmd /c cd /d `"$WorkingDir`" && npm run backup"
    Write-Host "  Utilisateur : $env:USERNAME"
    Write-Host ""
    Write-Host "Prochaine execution prevue :" -ForegroundColor Gray

    $nextRun = (Get-ScheduledTask -TaskName $TaskName).NextRunTime
    if ($nextRun) {
        Write-Host "  $nextRun" -ForegroundColor White
    } else {
        Write-Host "  (a calculer par le planificateur)" -ForegroundColor Yellow
    }
    Write-Host ""
    Write-Host "Pour tester immediatement :" -ForegroundColor Gray
    Write-Host "  Start-ScheduledTask -TaskName `"$TaskName`"" -ForegroundColor White
    Write-Host ""
    Write-Host "Pour supprimer la planification :" -ForegroundColor Gray
    Write-Host "  Unregister-ScheduledTask -TaskName `"$TaskName`" -Confirm:`$false" -ForegroundColor White
    Write-Host ""
    Write-Host "=============================================" -ForegroundColor Green

} catch {
    Write-Host ""
    Write-Host "=============================================" -ForegroundColor Red
    Write-Host "  ❌ ERREUR LORS DE LA CREATION DE LA TACHE" -ForegroundColor Red
    Write-Host "=============================================" -ForegroundColor Red
    Write-Host ""
    Write-Host "  $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
    Write-Host "Causes possibles :" -ForegroundColor Yellow
    Write-Host "  1. Vous devez avoir les droits suffisants (essayez 'Run as Administrator')"
    Write-Host "  2. Le service 'Task Scheduler' n'est pas en cours d'execution"
    Write-Host ""
    Write-Host "Solution manuelle :" -ForegroundColor Yellow
    Write-Host "  1. Ouvrez 'Task Scheduler' (taskschd.msc)"
    Write-Host "  2. Creez une tache de base avec :" -ForegroundColor Gray
    Write-Host "     - Nom : $TaskName"
    Write-Host "     - Declencheur : Quotidien a 02:00"
    Write-Host "     - Action : demarrer un programme" -ForegroundColor Gray
    Write-Host "     - Programme : cmd.exe" -ForegroundColor Gray
    Write-Host "     - Arguments : /c cd /d `"$WorkingDir`" && npm run backup" -ForegroundColor Gray
    Write-Host ""
    exit 1
}
