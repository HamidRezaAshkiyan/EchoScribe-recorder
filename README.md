# EchoScribe · اکواسکرایب

**English** · [راهنمای فارسی](README.fa.md)

Record a conversation, watch the words appear as people speak, or turn an existing audio file into editable text. [TinyASR](https://github.com/dkaraush/tinyasr) processes the audio on your device. Inspired by [Avak](https://github.com/singhaf9270/Obsidian--Avak/).

<div dir="rtl">

با اکواسکرایب می‌توانید هم‌زمان با ضبط، متن گفت‌وگو را ببینید یا یک فایل صوتی را به متن تبدیل کنید. صدا روی دستگاه شما پردازش می‌شود. [راهنمای فارسی](README.fa.md)

</div>

[Download Android APK](https://github.com/HamidRezaAshkiyan/EchoScribe-recorder/releases/latest/download/EchoScribe.apk) · [Download offline web app](https://github.com/HamidRezaAshkiyan/EchoScribe-recorder/releases/latest/download/EchoScribe.html) · [Releases](https://github.com/HamidRezaAshkiyan/EchoScribe-recorder/releases)

<p align="center">
<img src="screenshots/en.png" width="300" alt="English recorder with microphone, audio import and copy controls">
<img src="screenshots/fa.png" width="300" alt="نمای فارسی ضبط صدا و تبدیل گفتار به متن">
</p>

## Start a session

1. Choose the **spoken language** from the menu above the timer. English, Persian, Russian and Ukrainian are available. The **فارسی / English** button changes the interface independently.
2. Tap **Record**, allow microphone access and wait for **Recording**. Get permission from everyone before recording. Tap **Stop** to finish, play back the audio or save a mono 16 kHz WAV.
3. For an existing recording, choose **Import audio** instead. Try MP3 or WAV if your browser cannot decode the file.
4. Review the transcript, correct any mistakes and tap **Copy text**.

## Android voice keyboard

1. Open EchoScribe and tap **Set up voice keyboard**. Enable **EchoScribe Voice** in Android keyboard settings and allow microphone access.
2. Focus a text field in another app and select **EchoScribe Voice** from Android’s keyboard picker.
3. Choose **Auto**, **فارسی**, or **English**. Tap **Listen** and speak. Words appear in the focused field as the on-device decoder produces them; unfinished words may be revised. Tap **Stop listening** to finalize the text. **Cancel** removes the active dictation when the editor still owns its composing region.

Auto detects the main language from the first few seconds of speech before streaming text. Choose a language directly for short phrases or when Auto guesses incorrectly. Each dictation is limited to 30 seconds. Use **Switch keyboard** to return to your regular keyboard. Dictation works offline, discards the audio afterward, and keeps dictation out of recorder history. Password fields do not accept dictation.

## Transcript history

EchoScribe saves completed transcripts and nonempty edits on this device. Open **History** and tap a dated entry to read, copy, share or delete it. **Clear** resets the current session while keeping saved entries. On browsers without a share sheet, **Save TXT** exports a text file you can share.

History contains text, date and speech language. Save audio separately. Each app installation and browser origin has separate storage. Clearing app or site data can erase history. Private browsing and standalone HTML storage may be temporary. Copy important text elsewhere, especially if a storage warning appears.

The waveform follows the microphone level during recording and gently pulses during file transcription. Enable reduced motion on your device for a still waveform.

## Privacy and offline use

[Android privacy policy](PRIVACY.md)

Keep the recorder visible. Hiding it requests a stop. Save audio before closing or starting over. Long recordings can exhaust memory. The app does not label individual speakers.

- **Android** requires Android 8 or later and a current Android System WebView. Both models are bundled. Internet permission is used only when you tap **Check for updates** below History. Dictation and recording stay offline. Update checking compares the installed version with GitHub’s latest stable release; it does not download or install updates automatically.
- **Offline HTML** includes both models. Download the file and open it in a current desktop Chromium browser.
- **Web** loads about 36–40 MB of static files for the selected language. For local use, run `python3 -m http.server 3000 --directory docs --bind 127.0.0.1` from the repository and open http://localhost:3000. Use HTTPS for remote hosting.

## Build

On Linux install JDK 17, zip, Android platform 35 and Build Tools 35.0.0. Set ANDROID_HOME to the SDK root. Set KEYSTORE to the absolute path of a private signing keystore and KS_PASS to its password. Use a single signing key with the same password. For example, to create a new key outside the repository:

    export KEYSTORE="$PWD/../echoscribe.p12"
    read -rsp "New keystore password " KS_PASS
    export KS_PASS
    keytool -genkeypair -keystore "$KEYSTORE" -alias release -storepass:env KS_PASS -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=EchoScribe"
    bash build.sh
    python3 offline.py

The outputs are build/EchoScribe.apk and build/EchoScribe.html. Keep the signing key private and back it up for updates. A different signing key requires uninstalling the previous APK. Use `UNSIGNED=1 bash build.sh` to create an aligned APK at `build/EchoScribe-unsigned.apk` for signing on a separate machine. The build also supports ECJ via its jar path in ECJ, TOOLS for the build tools directory and ANDROID_JAR for android.jar.

## License and credits

GPL-3.0-or-later. See LICENSE. The TinyASR WebAssembly binary, gzip model files (renamed from .gz to .pack for Android), and worker extracted and adapted from web/index.html come from [TinyASR](https://github.com/dkaraush/tinyasr/tree/27a9038d667b49350b529dfcadb45c210f98be75). Its Rust source and build script are in upstream. For the single-threaded engine install the wasm32-unknown-unknown target and run the first cargo build command in upstream/web/build.sh from upstream/web/wasm. Copy target/wasm32-unknown-unknown/release/tinyasr_web.wasm to docs/tinyasr.wasm.

The Android keyboard’s Auto mode uses the TinyLID weights from the same TinyASR revision. Silero VAD is MIT licensed, see Silero-LICENSE. TinyASR credits [ESPnet YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (CC BY 3.0). See upstream/README.md for training data and model details.

[Vazirmatn](https://github.com/rastikerdar/vazirmatn) is bundled under the [SIL Open Font License 1.1](docs/OFL.txt).
