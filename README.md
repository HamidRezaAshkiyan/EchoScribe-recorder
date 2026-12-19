# EchoScribe

A local voice recorder with live captions and audio file transcription for Android and the web. Inspired by [Avak](https://github.com/singhaf9270/Obsidian--Avak/). Powered by [TinyASR](https://github.com/dkaraush/tinyasr).

## Use

- On Android 8 or later, install EchoScribe.apk from Releases. Keep Android System WebView current. The APK includes all models and requests no internet permission.
- On the web use HTTPS or run `python3 -m http.server 3000 --directory docs --bind 127.0.0.1` and open http://localhost:3000 in a recent Chromium browser. A session loads about 36–40 MB of static files. The standalone HTML edition embeds both model packs.
- Choose English, Persian, Russian or Ukrainian. Tap **Record**, grant microphone access and wait for **Recording** before speaking. Get consent first. Tap **Stop** to finalize the words, play the recording and save a mono 16 kHz WAV.
- **Import audio** accepts files supported by your browser or WebView. Try WAV or MP3. Edit the completed text and tap **Copy text**.

Keep the app visible. Hiding it requests a stop. Save before closing or switching sessions. There is no history or background recording. Audio and transcripts are processed locally in memory. Long files may exhaust memory, especially on phones. Recognition can make mistakes and does not identify speakers.

## Build

On Linux install JDK 17, zip, Android platform 35 and Build Tools 35.0.0. Set ANDROID_HOME to the SDK root. Set KEYSTORE to the absolute path of a private signing keystore and KS_PASS to its password. Use a single signing key with the same password. For example, to create a new key outside the repository:

    export KEYSTORE="$PWD/../echoscribe.p12"
    read -rsp "New keystore password " KS_PASS
    export KS_PASS
    keytool -genkeypair -keystore "$KEYSTORE" -alias release -storepass:env KS_PASS -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=EchoScribe"
    bash build.sh
    python3 offline.py

The outputs are build/EchoScribe.apk and build/EchoScribe.html. Keep the signing key private and back it up for updates. A different signing key requires uninstalling the previous APK. The build also supports ECJ via its jar path in ECJ, TOOLS for the build tools directory and ANDROID_JAR for android.jar.

## License and credits

GPL-3.0-or-later. See LICENSE. The TinyASR WebAssembly binary, gzip model files (renamed from .gz to .pack for Android), and worker extracted and adapted from web/index.html come from [TinyASR](https://github.com/dkaraush/tinyasr/tree/27a9038d667b49350b529dfcadb45c210f98be75). Its Rust source and build script are in upstream. For the single-threaded engine install the wasm32-unknown-unknown target and run the first cargo build command in upstream/web/build.sh from upstream/web/wasm. Copy target/wasm32-unknown-unknown/release/tinyasr_web.wasm to docs/tinyasr.wasm.

Silero VAD is MIT licensed, see Silero-LICENSE. TinyASR credits [ESPnet YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (CC BY 3.0). See upstream/README.md for training data and model details.
