#!/bin/bash
# Run in a fresh source extraction with the original APK and HTML in the parent folder.
set -euo pipefail
cd "$(dirname "$0")"
owner=$(gh api user --jq .login)
repo="$owner/EchoScribe-recorder"
sha256sum -c SHA256SUMS
if [ ! -d .git ]; then
 git init -b main
 git add README.md .gitignore LICENSE Silero-LICENSE android docs upstream build.sh offline.py publish.sh SHA256SUMS
 git commit -m "Release EchoScribe 1.0.0"
fi
if ! gh repo view "$repo" >/dev/null 2>&1; then
 gh repo create "$repo" --public -d "Local voice recording and TinyASR transcription for Android and the web"
fi
test "$(gh repo view "$repo" --json visibility --jq .visibility)" = PUBLIC
git push "https://github.com/$repo.git" main:main
gh release create v1.0.0 -R "$repo" --target "$(git rev-parse HEAD)" --title 'EchoScribe 1.0.0' --notes 'Download the signed Android APK or standalone web app below. Source and build instructions are included in this repository.' ../EchoScribe.apk ../EchoScribe.html SHA256SUMS
gh api -X POST "repos/$repo/pages" -f 'source[branch]=main' -f 'source[path]=/docs' --jq .html_url
