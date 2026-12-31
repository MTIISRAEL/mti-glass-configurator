# Builds mti-catalog.apk on Windows, without Android Studio.
#   powershell -ExecutionPolicy Bypass -File phone-app\build.ps1 -Jdk <JDK folder> -Sdk <Android SDK folder> -Keys <folder with signing.keystore and signing.txt>
# -Sdk needs build-tools\<version> and platforms\android-34.
# Keep the same keystore for every update, or the phone will refuse it. It never goes into git.
# Raise android:versionCode in AndroidManifest.xml for every update.
param([Parameter(Mandatory)][string]$Jdk, [Parameter(Mandatory)][string]$Sdk, [Parameter(Mandatory)][string]$Keys)
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$env:JAVA_HOME = $Jdk
$env:Path = "$Jdk\bin;$env:Path"
$tools = (Get-ChildItem "$Sdk\build-tools" -Directory | Sort-Object Name | Select-Object -Last 1).FullName
$jar = "$Sdk\platforms\android-34\android.jar"
$out = Join-Path ([IO.Path]::GetTempPath()) ("mti-catalog-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory "$out\cls", "$out\dex" | Out-Null

function Invoke-Tool([string]$Exe, [string[]]$Arguments) {
  & $Exe @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Exe failed ($LASTEXITCODE)" }
}

Invoke-Tool "$Jdk\bin\javac.exe" @("-nowarn", "-encoding", "UTF-8", "-source", "8", "-target", "8", "-Xlint:-options", "-bootclasspath", "$jar;$tools\core-lambda-stubs.jar", "-d", "$out\cls", "$here\src\il\co\mti\catalog\MainActivity.java")
$classes = (Get-ChildItem "$out\cls" -Recurse -Filter *.class).FullName
Invoke-Tool "$tools\d8.bat" (@("--release", "--min-api", "24", "--lib", $jar, "--output", "$out\dex") + $classes)
Invoke-Tool "$tools\aapt2.exe" @("compile", "--dir", "$here\res", "-o", "$out\res.zip")
Invoke-Tool "$tools\aapt2.exe" @("link", "-I", $jar, "--manifest", "$here\AndroidManifest.xml", "-o", "$out\a.apk", "$out\res.zip")
Push-Location "$out\dex"
try { Invoke-Tool "$tools\aapt.exe" @("add", "$out\a.apk", "classes.dex") } finally { Pop-Location }
Invoke-Tool "$tools\zipalign.exe" @("-f", "-p", "4", "$out\a.apk", "$out\b.apk")
$env:KS_PASS = ((Get-Content "$Keys\signing.txt" -Raw).Trim() -replace "^KS_PASS=", "")
try { Invoke-Tool "$tools\apksigner.bat" @("sign", "--ks", "$Keys\signing.keystore", "--ks-pass", "env:KS_PASS", "--v4-signing-enabled", "false", "--out", "$here\mti-catalog.apk", "$out\b.apk") } finally { $env:KS_PASS = $null }
Invoke-Tool "$tools\apksigner.bat" @("verify", "--verbose", "$here\mti-catalog.apk")
Remove-Item -Recurse -Force $out
Get-Item "$here\mti-catalog.apk" | Select-Object FullName, Length
