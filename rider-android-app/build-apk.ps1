$ErrorActionPreference = "Stop"

$SdkRoot = $env:ANDROID_HOME
if (-not $SdkRoot) { $SdkRoot = "D:\Android\Sdk" }
$BuildTools = Join-Path $SdkRoot "build-tools\34.0.0"
$AndroidJar = Join-Path $SdkRoot "platforms\android-34\android.jar"

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuildDir = Join-Path $AppDir "build"
$GenDir = Join-Path $BuildDir "gen"
$ObjDir = Join-Path $BuildDir "obj"
$ResFlatDir = Join-Path $BuildDir "res_flat"
$DexDir = Join-Path $BuildDir "dex"
$KeystorePath = Join-Path $AppDir "foodnex-rider.keystore"
$KeystorePass = $env:FOODNEX_KEYSTORE_PASS
if (-not $KeystorePass) {
    $KeystorePass = "foodnex2026"
    Write-Warning "FOODNEX_KEYSTORE_PASS not set; using local dev keystore password."
}

Remove-Item -Recurse -Force $BuildDir -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $GenDir, $ObjDir, $ResFlatDir, $DexDir | Out-Null

if (-not (Test-Path $KeystorePath)) {
    & keytool -genkeypair -v -keystore $KeystorePath -alias foodnexrider -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass $KeystorePass -keypass $KeystorePass `
        -dname "CN=FoodNex Rider, OU=Vayunex, O=Vayunex Solution, L=Chandigarh, S=PB, C=IN"
}

Write-Host "1. Compiling resources with aapt2..."
& (Join-Path $BuildTools "aapt2.exe") compile --dir (Join-Path $AppDir "res") -o (Join-Path $ResFlatDir "resources.zip")

Write-Host "2. Linking resources & generating R.java..."
& (Join-Path $BuildTools "aapt2.exe") link `
    -I $AndroidJar `
    --manifest (Join-Path $AppDir "AndroidManifest.xml") `
    --java $GenDir `
    -o (Join-Path $BuildDir "unsigned.apk") `
    (Join-Path $ResFlatDir "resources.zip")

Write-Host "3. Compiling Java sources..."
$JavaFiles = @(
    Get-ChildItem -Path (Join-Path $AppDir "src") -Filter *.java -Recurse | ForEach-Object { $_.FullName }
    Get-ChildItem -Path $GenDir -Filter *.java -Recurse | ForEach-Object { $_.FullName }
)
& javac -source 1.8 -target 1.8 -bootclasspath $AndroidJar -d $ObjDir $JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "4. Converting classes to DEX with d8..."
$ClassFiles = Get-ChildItem -Path $ObjDir -Filter *.class -Recurse | ForEach-Object { $_.FullName }
& (Join-Path $BuildTools "d8.bat") --lib $AndroidJar --min-api 24 --output $DexDir $ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Write-Host "5. Packaging classes.dex into APK..."
$UnsignedApk = Join-Path $BuildDir "unsigned.apk"
$ZipWork = Join-Path $BuildDir "unsigned_with_dex.apk"
Copy-Item $UnsignedApk $ZipWork -Force

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($ZipWork, [System.IO.Compression.ZipArchiveMode]::Update)
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $DexDir "classes.dex"), "classes.dex") | Out-Null
$zip.Dispose()

Write-Host "6. Aligning & signing APK..."
$AlignedApk = Join-Path $BuildDir "aligned.apk"
$FinalApk = Join-Path $AppDir "FoodNex-Rider.apk"
& (Join-Path $BuildTools "zipalign.exe") -f -p 4 $ZipWork $AlignedApk
& (Join-Path $BuildTools "apksigner.bat") sign --ks $KeystorePath --ks-pass "pass:$KeystorePass" --key-pass "pass:$KeystorePass" --out $FinalApk $AlignedApk

Write-Host "7. Copying APK to cpanel-delivery-relay/public and release/..."
$RepoRoot = Split-Path -Parent $AppDir
Copy-Item $FinalApk (Join-Path $RepoRoot "cpanel-delivery-relay\public\FoodNex-Rider.apk") -Force
Copy-Item $FinalApk (Join-Path $RepoRoot "release\FoodNex-Rider.apk") -Force

Get-Item $FinalApk | Select-Object Name, Length, LastWriteTime
