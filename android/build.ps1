#requires -Version 7.0
[CmdletBinding()]
param(
    [string] $SdkRoot = (Join-Path $env:LOCALAPPDATA 'RoyalGC\heart-note-sdk'),
    [string] $JavaHome = 'C:\Program Files\Java\jdk-17',
    [string] $OutputApk = (Join-Path $PSScriptRoot '..\output\心上铃.apk')
)

$ErrorActionPreference = 'Stop'
$PlatformJar = Join-Path $SdkRoot 'platforms\android-35\android.jar'
$BuildTools = Join-Path $SdkRoot 'build-tools\35.0.1'
$Aapt = Join-Path $BuildTools 'aapt2.exe'
$D8 = Join-Path $BuildTools 'd8.bat'
$ZipAlign = Join-Path $BuildTools 'zipalign.exe'
$ApkSigner = Join-Path $BuildTools 'apksigner.bat'
$Javac = Join-Path $JavaHome 'bin\javac.exe'
$Jar = Join-Path $JavaHome 'bin\jar.exe'
$Keytool = Join-Path $JavaHome 'bin\keytool.exe'
$Source = Join-Path $PSScriptRoot 'app\src\main'
$Manifest = Join-Path $Source 'AndroidManifest.xml'
$OutputApk = [System.IO.Path]::GetFullPath($OutputApk)

foreach ($file in @($PlatformJar, $Aapt, $D8, $ZipAlign, $ApkSigner, $Javac, $Jar, $Keytool, $Manifest)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Required build input is missing: $file"
    }
}

function Invoke-Tool {
    param([string] $Executable, [string[]] $Arguments)

    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$(Split-Path -Leaf $Executable) exited with status $LASTEXITCODE."
    }
}

$localState = Join-Path $env:LOCALAPPDATA 'RoyalGC\heart-note'
$signingDirectory = Join-Path $localState 'signing'
$temporaryRoot = Join-Path $localState 'build'
$working = Join-Path $temporaryRoot ([Guid]::NewGuid().ToString('N'))
$keystore = Join-Path $signingDirectory 'heart-note-release.p12'
$protectedPassword = Join-Path $signingDirectory 'heart-note-release.dpapi'
$passwordEnvironment = 'ROYALGC_HEART_NOTE_SIGNING_PASSWORD'
$keyAlias = 'heart-note-release'
$priorPassword = [Environment]::GetEnvironmentVariable($passwordEnvironment)
$priorJavaHome = $env:JAVA_HOME
$priorPath = $env:PATH
$env:JAVA_HOME = $JavaHome
$env:PATH = "$(Join-Path $JavaHome 'bin');$priorPath"

try {
    $generated = Join-Path $working 'generated'
    $classes = Join-Path $working 'classes'
    $dex = Join-Path $working 'dex'
    New-Item -ItemType Directory -Path $signingDirectory, $generated, $classes, $dex -Force | Out-Null

    $link = @('link', '-I', $PlatformJar, '--manifest', $Manifest, '--java', $generated)
    $resources = Join-Path $Source 'res'
    if (Test-Path -LiteralPath $resources -PathType Container) {
        $compiledResources = Join-Path $working 'resources.zip'
        Invoke-Tool $Aapt @('compile', '--dir', $resources, '-o', $compiledResources)
        $link += $compiledResources
    }
    $sharedDrawables = Join-Path $working 'shared-res/drawable-nodpi'
    New-Item -ItemType Directory -Path $sharedDrawables -Force | Out-Null
    Copy-Item -Path (Join-Path $PSScriptRoot '../shared/icons/hn_*.png') -Destination $sharedDrawables
    $compiledIcons = Join-Path $working 'shared-icons.zip'
    Invoke-Tool $Aapt @('compile', '--dir', (Split-Path $sharedDrawables), '-o', $compiledIcons)
    $link += $compiledIcons
    $assets = Join-Path $working 'assets'
    $houseAssets = Join-Path $assets 'home'
    New-Item -ItemType Directory -Path $assets, $houseAssets -Force | Out-Null
    $existingAssets = Join-Path $Source 'assets'
    if (Test-Path -LiteralPath $existingAssets -PathType Container) {
        foreach ($asset in Get-ChildItem -LiteralPath $existingAssets -Force) {
            Copy-Item -LiteralPath $asset.FullName -Destination $assets -Recurse -Force
        }
    }
    $webSource = Join-Path $PSScriptRoot '..\server\web'
    $houseFiles = Get-Content -LiteralPath (Join-Path $PSScriptRoot '../shared/home-assets.txt')
    foreach ($name in $houseFiles) {
        if ($name -cnotmatch '^home(?:-[a-z0-9-]+)?[.](js|css|html|webp|glb)$') { throw "Invalid home asset $name" }
        Copy-Item -LiteralPath (Join-Path $webSource $name) -Destination $houseAssets
    }
    $unsigned = Join-Path $working 'unsigned.apk'
    Invoke-Tool $Aapt ($link + @('-o', $unsigned))

    $javaSources = @(Get-ChildItem -LiteralPath (Join-Path $Source 'java'), $generated -Filter '*.java' -File -Recurse |
        ForEach-Object FullName)
    Invoke-Tool $Javac (@('--release', '8', '-encoding', 'UTF-8', '-classpath', $PlatformJar, '-d', $classes) + $javaSources)
    $classArchive = Join-Path $working 'classes.jar'
    Invoke-Tool $Jar @('--create', '--file', $classArchive, '-C', $classes, '.')
    $androidNamespace = @{ android = 'http://schemas.android.com/apk/res/android' }
    $minSdk = (Select-Xml -LiteralPath $Manifest -XPath '/manifest/uses-sdk/@android:minSdkVersion' -Namespace $androidNamespace).Node.Value
    Invoke-Tool $D8 @('--release', '--min-api', $minSdk, '--lib', $PlatformJar, '--output', $dex, $classArchive)

    $apk = [System.IO.Compression.ZipFile]::Open($unsigned, [System.IO.Compression.ZipArchiveMode]::Update)
    try {
        # Windows AAPT2 can emit assets/home\name. Android AssetManager
        # requires a slash even when Windows ZIP readers display both alike.
        foreach ($resource in Get-ChildItem -LiteralPath $assets -Recurse -File) {
            $relative = [IO.Path]::GetRelativePath($assets, $resource.FullName).Replace('\', '/')
            $entryName = "assets/$relative"
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($apk, $resource.FullName, $entryName) | Out-Null
        }
        foreach ($dexFile in Get-ChildItem -LiteralPath $dex -Filter 'classes*.dex' -File) {
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($apk, $dexFile.FullName, $dexFile.Name) | Out-Null
        }
    }
    finally {
        $apk.Dispose()
    }
    $aligned = Join-Path $working 'aligned.apk'
    Invoke-Tool $ZipAlign @('-P', '16', '-f', '4', $unsigned, $aligned)

    $signingLock = [System.IO.File]::Open(
        (Join-Path $signingDirectory 'signing.lock'),
        [System.IO.FileMode]::OpenOrCreate,
        [System.IO.FileAccess]::ReadWrite,
        [System.IO.FileShare]::None
    )
    try {
        if (-not (Test-Path -LiteralPath $protectedPassword -PathType Leaf)) {
            if (Test-Path -LiteralPath $keystore -PathType Leaf) {
                throw 'Restore the saved signing password before using the existing release key.'
            }
            $newPassword = [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
            $newPassword | ConvertTo-SecureString -AsPlainText -Force |
                ConvertFrom-SecureString | Set-Content -LiteralPath $protectedPassword -NoNewline
        }
        $secured = Get-Content -LiteralPath $protectedPassword -Raw | ConvertTo-SecureString
        $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secured)
        try {
            [Environment]::SetEnvironmentVariable(
                $passwordEnvironment, [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
            )
        }
        finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
            $secured.Dispose()
        }
        if (-not (Test-Path -LiteralPath $keystore -PathType Leaf)) {
            $newKeystore = Join-Path $working 'new-release.p12'
            Invoke-Tool $Keytool @(
                '-genkeypair', '-storetype', 'PKCS12', '-keystore', $newKeystore, '-alias', $keyAlias,
                '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Heart Note',
                '-storepass:env', $passwordEnvironment
            )
            Move-Item -LiteralPath $newKeystore -Destination $keystore
        }
    }
    finally {
        $signingLock.Dispose()
    }

    $signed = Join-Path $working 'signed.apk'
    Invoke-Tool $ApkSigner @(
        'sign', '--ks', $keystore, '--ks-pass', "env:$passwordEnvironment", '--ks-key-alias', $keyAlias,
        '--v4-signing-enabled', 'false', '--out', $signed, $aligned
    )
    $verify = [System.IO.Compression.ZipFile]::OpenRead($signed)
    try {
        foreach ($name in $houseFiles) {
            if ($null -eq $verify.GetEntry("assets/home/$name")) { throw "Missing Android scene resource $name" }
        }
    } finally { $verify.Dispose() }
    Invoke-Tool $ApkSigner @('verify', '--print-certs', $signed)
    Invoke-Tool $ZipAlign @('-c', '-P', '16', '4', $signed)
    New-Item -ItemType Directory -Path (Split-Path -Parent $OutputApk) -Force | Out-Null
    Copy-Item -LiteralPath $signed -Destination $OutputApk -Force
    Get-Item -LiteralPath $OutputApk | Select-Object FullName, Length
}
finally {
    [Environment]::SetEnvironmentVariable($passwordEnvironment, $priorPassword)
    $env:JAVA_HOME = $priorJavaHome
    $env:PATH = $priorPath

    $workingPath = [System.IO.Path]::GetFullPath($working)
    $safeRoot = [System.IO.Path]::GetFullPath($temporaryRoot) + [System.IO.Path]::DirectorySeparatorChar
    if ($workingPath.StartsWith($safeRoot, [StringComparison]::OrdinalIgnoreCase) -and
        (Test-Path -LiteralPath $workingPath -PathType Container)) {
        Remove-Item -LiteralPath $workingPath -Recurse -Force
    }
}
