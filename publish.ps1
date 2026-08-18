# Публикация SplitFlow Pro на GitHub Pages
#
# Требования: git remote origin уже настроен (первый запуск: git remote add origin <url>)
# Выполняется: сборка -> ветка gh-pages -> push. URL: https://<user>.github.io/<repo>/
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

Write-Host '1/3 Сборка статики...' -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }

if (-not (Test-Path build)) { throw 'Папка build не найдена' }

$remote = git remote get-url origin 2>$null
if (-not $remote) {
    Write-Host 'Ремоут origin не настроен. Пропускаю публикацию.' -ForegroundColor Yellow
    Write-Host 'Команда для первого запуска:' -ForegroundColor Yellow
    Write-Host '  git remote add origin https://github.com/<user>/<repo>.git' -ForegroundColor Cyan
    exit 1
}
Write-Host "Ремоут: $remote" -ForegroundColor Gray

# Ветка gh-pages: отдельное рабочее дерево. Первый деплой — orphan-коммит (без истории main)
git fetch origin gh-pages 2>$null
$exists = git rev-parse --verify origin/gh-pages 2>$null

Remove-Item -Recurse -Force build-worktree -ErrorAction SilentlyContinue
if ($exists) {
    Write-Host '2/3 Обновляю существующую ветку gh-pages...' -ForegroundColor Cyan
    git worktree add build-worktree origin/gh-pages -f 2>$null
    if ($LASTEXITCODE -ne 0) { git worktree prune; git worktree add build-worktree origin/gh-pages -f }
    git -C build-worktree switch gh-pages 2>$null
} else {
    Write-Host '2/3 Создаю ветку gh-pages...' -ForegroundColor Cyan
    git worktree add --detach build-worktree HEAD 2>$null
    if ($LASTEXITCODE -ne 0) { git worktree prune; git worktree add --detach build-worktree HEAD }
    git -C build-worktree switch --orphan gh-pages
}

# Полная замена содержимого на свежую сборку
Get-ChildItem -LiteralPath build-worktree -Force | Remove-Item -Recurse -Force
Copy-Item -Recurse -Force build/* build-worktree/

git -C build-worktree add -A
if (git -C build-worktree diff --cached --quiet) {
    Write-Host 'Изменений нет — пропускаю коммит.' -ForegroundColor Yellow
} else {
    git -C build-worktree commit -m "deploy: SplitFlow Pro $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
    git -C build-worktree push -f origin HEAD:gh-pages
    Write-Host '3/3 Опубликовано на GitHub Pages.' -ForegroundColor Green
}
git worktree remove build-worktree --force
Write-Host 'Готово. URL: https://<user>.github.io/<repo>/?demo=1' -ForegroundColor Green