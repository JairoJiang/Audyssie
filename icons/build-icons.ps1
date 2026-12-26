Add-Type -AssemblyName System.Drawing
$base = Split-Path -Parent $PSScriptRoot
$original = [Drawing.Bitmap]::new("$PSScriptRoot/sail-source.png")
$size = [Math]::Max($original.Width,$original.Height)
$src = [Drawing.Bitmap]::new($size,$size)
$canvas = [Drawing.Graphics]::FromImage($src)
try {
 $canvas.Clear($original.GetPixel(0,0))
 $canvas.DrawImageUnscaled($original,[int](($size-$original.Width)/2),[int](($size-$original.Height)/2))
} finally { $canvas.Dispose(); $original.Dispose() }
$area = [Drawing.RectangleF]::new(0,0,$size,$size)
$wrap = [Drawing.Imaging.ImageAttributes]::new()
$wrap.SetWrapMode([Drawing.Drawing2D.WrapMode]::TileFlipXY)
try {
 foreach ($n in 64,180,192,512) {
  $bitmap = [Drawing.Bitmap]::new($n,$n,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [Drawing.Graphics]::FromImage($bitmap)
  try {
   $g.Clear([Drawing.Color]::FromArgb(20,3,25))
   $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
   $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
   $g.DrawImage($src,[Drawing.Rectangle]::new(0,0,$n,$n),$area.X,$area.Y,$area.Width,$area.Height,[Drawing.GraphicsUnit]::Pixel,$wrap)
   $bitmap.Save("$PSScriptRoot/sail-$n.png",[Drawing.Imaging.ImageFormat]::Png)
  } finally { $g.Dispose(); $bitmap.Dispose() }
 }
} finally { $wrap.Dispose(); $src.Dispose() }
foreach ($n in 192,512) { Copy-Item "$PSScriptRoot/sail-$n.png" "$PSScriptRoot/icon-$n.png" }
foreach ($path in 'apple-touch-icon.png','apple-touch-icon-v2.png','icons/apple-touch-icon.png','apple-touch-icon-precomposed.png') {
 Copy-Item "$PSScriptRoot/sail-180.png" "$base/$path"
}
$png = [IO.File]::ReadAllBytes("$PSScriptRoot/sail-64.png")
$ico = [IO.BinaryWriter]::new([IO.File]::Create("$base/favicon.ico"))
try {
 $ico.Write([byte[]](0,0,1,0,1,0,64,64,0,0,1,0,32,0))
 $ico.Write([int]$png.Length); $ico.Write([int]22); $ico.Write($png)
} finally { $ico.Dispose() }
$data = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PSScriptRoot/sail-512.png"))
[IO.File]::WriteAllText("$PSScriptRoot/logo.svg",'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image width="512" height="512" href="data:image/png;base64,'+$data+'"/></svg>')
foreach ($folder in "$base/flow-reader","$base/../audyssie-local/flow-reader/public") {
 if (Test-Path -LiteralPath $folder) {
  Copy-Item "$PSScriptRoot/logo.svg" "$folder/flow-icon.svg"
  foreach ($n in 64,180) { Copy-Item "$PSScriptRoot/sail-$n.png" "$folder/sail-$n.png" }
 }
}
