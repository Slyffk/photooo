param(
    [string]$FilePath,
    [string]$PrinterName = "EPSON L8050 Series",
    [int]$Copies = 1
)

Add-Type -AssemblyName System.Drawing

if (-not (Test-Path $FilePath)) {
    Write-Error "File not found: $FilePath"
    exit 1
}

$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
$doc.PrinterSettings.PrinterName = $PrinterName
$doc.PrinterSettings.Copies = [Math]::Max(1, $Copies)

if (-not $doc.PrinterSettings.IsValid) {
    Write-Error "Invalid printer: $PrinterName"
    exit 1
}

$image = [System.Drawing.Image]::FromFile($FilePath)

# Handle landscape vs portrait
if ($image.Width -gt $image.Height) {
    $doc.DefaultPageSettings.Landscape = $true
} else {
    $doc.DefaultPageSettings.Landscape = $false
}

# Center image with even white margins (~4mm) for easy cutting
$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
$doc.OriginAtMargins = $false

$printHandler = {
    param($sender, $ev)

    # Shift origin from printable area back to physical paper corner (0, 0)
    $ev.Graphics.TranslateTransform(-$ev.PageSettings.HardMarginX, -$ev.PageSettings.HardMarginY)

    $pageW = [double]$ev.PageBounds.Width
    $pageH = [double]$ev.PageBounds.Height
    $margin = 24.0 # 0.24 in (~6mm) crisp even border on all 4 sides

    $availW = $pageW - (2.0 * $margin)
    $availH = $pageH - (2.0 * $margin)
    $scale = [Math]::Min($availW / $image.Width, $availH / $image.Height)

    $drawW = $image.Width * $scale
    $drawH = $image.Height * $scale
    $drawX = ($pageW - $drawW) / 2.0
    $drawY = ($pageH - $drawH) / 2.0

    # Draw high quality
    $ev.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $ev.Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $ev.Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality

    $ev.Graphics.DrawImage($image, [float]$drawX, [float]$drawY, [float]$drawW, [float]$drawH)
    $ev.HasMorePages = $false
}.GetNewClosure()

$doc.add_PrintPage($printHandler)

try {
    $doc.Print()
    Write-Output "SUCCESS_PRINT_QUEUED"
} catch {
    Write-Error $_
    exit 1
} finally {
    $image.Dispose()
    $doc.Dispose()
}
