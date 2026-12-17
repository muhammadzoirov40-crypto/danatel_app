$ErrorActionPreference = 'Stop'
$auditRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$tracked = @(git -C $auditRoot ls-files -- frontend/public/assets/products icons-fallback/catalog)
if ($tracked.Count -gt 0) { throw 'Тозакунии худкор танҳо барои файлҳои нави ҳамин аудит иҷозат аст.' }
$provenance = Get-Content -LiteralPath (Join-Path $auditRoot 'audit\image-provenance.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$previous = Get-Content -LiteralPath (Join-Path $auditRoot 'audit\after.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$keep = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($entry in $provenance.PSObject.Properties) {
    [void]$keep.Add([System.IO.Path]::GetFullPath((Join-Path $auditRoot ('frontend\public' + $entry.Name.Replace('/', '\')))))
    [void]$keep.Add([System.IO.Path]::GetFullPath((Join-Path $auditRoot $entry.Value.source)))
}
$allowed = @(
    ([System.IO.Path]::GetFullPath((Join-Path $auditRoot 'frontend\public\assets\products')) + '\'),
    ([System.IO.Path]::GetFullPath((Join-Path $auditRoot 'icons-fallback\catalog')) + '\')
)
$candidates = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
# Танҳо файлҳои дар натиҷаи қаблии ҳамин аудит сабтшуда интихоб мешаванд.
foreach ($product in $previous.products) {
    if ($product.file.path -match '^/assets/products/[a-f0-9]{20}\.webp$') {
        [void]$candidates.Add([System.IO.Path]::GetFullPath((Join-Path $auditRoot ('frontend\public' + $product.file.path.Replace('/', '\')))))
    }
    if ($product.provenance.source -match '^icons-fallback/catalog/[a-f0-9]{20}\.svg$') {
        [void]$candidates.Add([System.IO.Path]::GetFullPath((Join-Path $auditRoot $product.provenance.source)))
    }
}
$removed = 0
foreach ($candidate in $candidates) {
    if ($keep.Contains($candidate)) { continue }
    if (-not ($allowed | Where-Object { $candidate.StartsWith($_, [System.StringComparison]::OrdinalIgnoreCase) })) {
        throw 'Роҳи файл берун аз папкаҳои расмҳои ҳамин аудит аст.'
    }
    if (Test-Path -LiteralPath $candidate -PathType Leaf) {
        Remove-Item -LiteralPath $candidate
        $removed++
    }
}
Write-Output "Нусхаҳои миёнарави худи аудит тоза шуданд: $removed"
