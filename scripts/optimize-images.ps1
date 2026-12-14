$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

$sourceRoot = (Resolve-Path "images").Path
$outputRoot = Join-Path (Get-Location) "public\images"
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.MimeType -eq "image/jpeg" }
$qualityEncoder = [System.Drawing.Imaging.Encoder]::Quality
$encoderParameters = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encoderParameters.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter($qualityEncoder, [long] 82)

Get-ChildItem -LiteralPath $sourceRoot -Recurse -File |
    Where-Object { $_.Extension.ToLowerInvariant() -in @(".jpg", ".jpeg", ".png") } |
    ForEach-Object {
        $relativeDirectory = $_.DirectoryName.Substring($sourceRoot.Length).TrimStart("\")
        $destinationDirectory = Join-Path $outputRoot $relativeDirectory
        $destinationPath = Join-Path $destinationDirectory ($_.BaseName + ".jpg")
        New-Item -ItemType Directory -Path $destinationDirectory -Force | Out-Null

        $sourceImage = [System.Drawing.Image]::FromFile($_.FullName)
        $bitmap = $null
        $graphics = $null
        try {
            $scale = [Math]::Min(1.0, [Math]::Min(1800.0 / $sourceImage.Width, 1600.0 / $sourceImage.Height))
            $width = [Math]::Max(1, [int][Math]::Round($sourceImage.Width * $scale))
            $height = [Math]::Max(1, [int][Math]::Round($sourceImage.Height * $scale))
            $bitmap = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            $graphics.Clear([System.Drawing.Color]::White)
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $graphics.DrawImage($sourceImage, 0, 0, $width, $height)
            $bitmap.Save($destinationPath, $jpegCodec, $encoderParameters)
            Write-Output "$($_.Name) -> $destinationPath"
        }
        finally {
            if ($graphics) { $graphics.Dispose() }
            if ($bitmap) { $bitmap.Dispose() }
            $sourceImage.Dispose()
        }
    }

$encoderParameters.Dispose()
