# Creates the Android upload key for Google Play and hands it to GitHub
# Actions, so .github/workflows/android-play.yml can sign the app bundle.
#
# Run once, from anywhere:
#   powershell -ExecutionPolicy Bypass -File scripts\android-upload-key.ps1
#
# What it does:
#   1. Makes a new keystore with a random password in a folder in your home
#      directory (never inside this public repository).
#   2. Saves the password next to it, so you can back both up together.
#   3. Stores the keystore and password as GitHub repository secrets with
#      the GitHub CLI (`gh`), which must already be signed in.
#   4. Prints the key's SHA-256 fingerprint.
#
# Back up the folder it creates (a password manager or a private drive).
# Google Play App Signing means a lost upload key can be reset through Play
# Console support, but that takes days.

$ErrorActionPreference = 'Stop'

$Repo = 'roibenyaacov/royal-cash'
$Alias = 'upload'
$Dir = Join-Path $HOME 'RoyalCash-Android-Key'
$Keystore = Join-Path $Dir 'upload.jks'
$PasswordFile = Join-Path $Dir 'password.txt'

if (Test-Path $Keystore) {
    Write-Host "A keystore already exists at $Keystore - not overwriting it." -ForegroundColor Yellow
    Write-Host 'Delete that folder first if you really mean to make a new key.'
    exit 1
}

$keytool = (Get-Command keytool -ErrorAction SilentlyContinue).Source
if (-not $keytool) {
    throw 'keytool not found. Install a Java JDK (it ships keytool) and run this again.'
}
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw 'GitHub CLI (gh) not found. Install it and run "gh auth login" first.'
}

New-Item -ItemType Directory -Force $Dir | Out-Null

# Letters and digits only: nothing a shell or Gradle could misread.
$chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 32
$rng.GetBytes($bytes)
$Password = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })

# PKCS12 keystores use one password for the store and the key.
& $keytool -genkeypair -v `
    -keystore $Keystore -storetype PKCS12 `
    -alias $Alias -keyalg RSA -keysize 2048 -validity 10000 `
    -storepass $Password -keypass $Password `
    -dname 'CN=Royal Cash, O=Royal Cash' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'keytool failed to create the keystore.' }

Set-Content -Path $PasswordFile -Value $Password -Encoding ascii -NoNewline

$Base64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($Keystore))

Write-Host 'Saving GitHub secrets...'
$Base64   | gh secret set ANDROID_KEYSTORE_BASE64   --repo $Repo
$Password | gh secret set ANDROID_KEYSTORE_PASSWORD --repo $Repo
$Alias    | gh secret set ANDROID_KEY_ALIAS         --repo $Repo
$Password | gh secret set ANDROID_KEY_PASSWORD      --repo $Repo

$Fingerprint = (& $keytool -list -v -keystore $Keystore -alias $Alias -storepass $Password |
    Select-String 'SHA256:').ToString().Trim()

Write-Host ''
Write-Host "Done. Keystore and password are in: $Dir" -ForegroundColor Green
Write-Host 'Back that folder up somewhere private.'
Write-Host ''
Write-Host "Upload key fingerprint: $Fingerprint"
