<#
.SYNOPSIS
  Local Windows sync helper for Capten Express Wholesale Market.
  Reads data/category-meta.json + raw_data/ and generates data/catalog.json, data/catalog-fallback.js, and sitemap.xml.
#>

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$RawDir = Join-Path $RootDir "raw_data"
$DataDir = Join-Path $RootDir "data"
$MetaPath = Join-Path $DataDir "category-meta.json"
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$ImageExts = @(".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif")

# Read UTF-8 category metadata safely regardless of Windows codepage
$MetaJson = [System.IO.File]::ReadAllText($MetaPath, $Utf8NoBom) | ConvertFrom-Json
$CategoryMeta = @{}
foreach ($prop in $MetaJson.PSObject.Properties) {
    $CategoryMeta[$prop.Name.ToLower()] = $prop.Value
}

function Get-CategoryInfo($folderName) {
    $key = $folderName.Trim().ToLower()
    if ($CategoryMeta.ContainsKey($key)) {
        $m = $CategoryMeta[$key]
        return [PSCustomObject]@{
            id = $folderName
            code = $m.code
            order = [int]$m.order
            names = [PSCustomObject]@{ en = $m.en; hi = $m.hi; bn = $m.bn }
        }
    }
    $clean = (($folderName -replace "[-_]+", " " -replace "'", "").Trim())
    $ti = (Get-Culture).TextInfo.ToTitleCase($clean.ToLower())
    $words = @($ti -split "\s+" | Where-Object { $_ })
    $code = if ($words.Count -ge 2) { ($words[0].Substring(0,1) + $words[1].Substring(0,1)).ToUpper() } elseif ($words.Count -eq 1 -and $words[0].Length -ge 2) { $words[0].Substring(0,2).ToUpper() } else { "PR" }
    return [PSCustomObject]@{
        id = $folderName
        code = $code
        order = 50
        names = [PSCustomObject]@{ en = $ti; hi = $ti; bn = $ti }
    }
}

function Clean-ProductTitle($fileName, $catLabelEn, $sku) {
    $stem = [System.IO.Path]::GetFileNameWithoutExtension($fileName)
    $s = $stem.Trim(" -_.")
    $s = $s -replace "\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b", ""
    $s = $s -replace "(?i)-(?:resized-)?original-imah[a-z0-9]+.*$", ""
    $s = $s -replace "(?i)-(?:resized-)?original-imaf[a-z0-9]+.*$", ""
    $s = $s -replace "(?i)-(?:resized-)?original-imae[a-z0-9]+.*$", ""
    $s = $s -replace "_[A-Z]{2}_[A-Z0-9_]+$", ""
    $s = $s -replace "(?i)\b[a-z0-9]{5,}_512\b", ""
    $s = $s -replace "(?i)_[0-9]+x[0-9]+px\b", ""
    $s = $s -replace "[_-]+", " "
    $s = $s -replace "[^\x20-\x7E]+", " "
    $s = $s -replace "(?i)\b(download|image|img|photo|pic|whatsapp image)\b", ""
    $s = $s -replace "\(\s*\d+\s*\)", ""
    $s = ($s -replace "\s+", " ").Trim(" -_.,:;!?|/")

    $rxMatches = [regex]::Matches($s, "[A-Za-z]{2,}") | Where-Object { $_.Value -notmatch "^[0-9a-fA-F]{5,}$" }
    if ($s.Length -lt 4 -or @($rxMatches).Count -eq 0) {
        $shortCat = ($catLabelEn -split "&")[0].Trim()
        return @{ Title = "$shortCat - Design $sku"; IsAuto = $true }
    }
    if ($s.Length -gt 64) {
        $sub = $s.Substring(0, 64)
        $lastSpace = $sub.LastIndexOf(" ")
        if ($lastSpace -ge 12) { $s = $sub.Substring(0, $lastSpace).Trim(" -_.,:;|/") } else { $s = $sub.Trim() }
    }
    if ($s -ceq $s.ToLower() -or $s -ceq $s.ToUpper()) {
        $s = (Get-Culture).TextInfo.ToTitleCase($s.ToLower())
    }
    return @{ Title = $s; IsAuto = $false }
}

$Categories = New-Object System.Collections.Generic.List[object]
$Items = New-Object System.Collections.Generic.List[object]

$Folders = Get-ChildItem -LiteralPath $RawDir -Directory | Sort-Object Name
foreach ($folder in $Folders) {
    $catInfo = Get-CategoryInfo $folder.Name
    $files = Get-ChildItem -LiteralPath $folder.FullName -File |
        Where-Object { $_.Name -notlike ".*" -and $_.Name -notin @("Thumbs.db", "desktop.ini") -and $ImageExts -contains $_.Extension.ToLower() } |
        Sort-Object Name

    $idx = 0
    foreach ($f in $files) {
        $idx++
        $sku = "CE-{0}-{1:D3}" -f $catInfo.code, $idx
        $cleaned = Clean-ProductTitle $f.Name $catInfo.names.en $sku
        $encCat = [Uri]::EscapeDataString($folder.Name)
        $encFile = [Uri]::EscapeDataString($f.Name)
        $Items.Add([PSCustomObject]@{
            id = "$($folder.Name)/$($f.Name)"
            sku = $sku
            category = $folder.Name
            categoryCode = $catInfo.code
            title = $cleaned.Title
            isAutoTitle = $cleaned.IsAuto
            image = "raw_data/$encCat/$encFile"
            rawPath = "raw_data/$($folder.Name)/$($f.Name)"
        })
    }

    if ($idx -gt 0) {
        $Categories.Add([PSCustomObject]@{
            id = $folder.Name
            code = $catInfo.code
            order = $catInfo.order
            names = $catInfo.names
            count = $idx
        })
    }
}

$SortedCategories = @($Categories | Sort-Object order, { $_.names.en })
$NowUtc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

$Payload = [PSCustomObject]@{
    brand = "Capten Express Wholesale Market"
    generatedAt = $NowUtc
    totalProducts = $Items.Count
    categories = $SortedCategories
    items = $Items.ToArray()
}

$JsonText = $Payload | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText((Join-Path $DataDir "catalog.json"), $JsonText, $Utf8NoBom)

$CompactJson = $Payload | ConvertTo-Json -Depth 6 -Compress
$JsText = "// Auto-generated catalog fallback for instant offline/file:// loading`nwindow.CAPTEN_CATALOG = $CompactJson;`n"
[System.IO.File]::WriteAllText((Join-Path $DataDir "catalog-fallback.js"), $JsText, $Utf8NoBom)

# Generate sitemap.xml
$Today = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd")
$Sb = New-Object System.Text.StringBuilder
[void]$Sb.AppendLine('<?xml version="1.0" encoding="UTF-8"?>')
[void]$Sb.AppendLine('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"')
[void]$Sb.AppendLine('        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">')
[void]$Sb.AppendLine('  <url>')
[void]$Sb.AppendLine('    <loc>https://captenexpress.github.io/</loc>')
[void]$Sb.AppendLine("    <lastmod>$Today</lastmod>")
[void]$Sb.AppendLine('    <changefreq>daily</changefreq>')
[void]$Sb.AppendLine('    <priority>1.0</priority>')
[void]$Sb.AppendLine('    <image:image>')
[void]$Sb.AppendLine('      <image:loc>https://captenexpress.github.io/assets/brand/capten-logo.png</image:loc>')
[void]$Sb.AppendLine('      <image:title>Capten Express Wholesale Market Logo</image:title>')
[void]$Sb.AppendLine('    </image:image>')
[void]$Sb.AppendLine('  </url>')
foreach ($cat in $SortedCategories) {
    $enc = [Uri]::EscapeDataString($cat.id)
    [void]$Sb.AppendLine('  <url>')
    [void]$Sb.AppendLine("    <loc>https://captenexpress.github.io/?category=$enc</loc>")
    [void]$Sb.AppendLine("    <lastmod>$Today</lastmod>")
    [void]$Sb.AppendLine('    <changefreq>daily</changefreq>')
    [void]$Sb.AppendLine('    <priority>0.85</priority>')
    [void]$Sb.AppendLine('  </url>')
}
[void]$Sb.AppendLine('</urlset>')
[System.IO.File]::WriteAllText((Join-Path $RootDir "sitemap.xml"), $Sb.ToString(), $Utf8NoBom)

Write-Output "Local sync complete: $($Items.Count) products across $($SortedCategories.Count) active categories."
