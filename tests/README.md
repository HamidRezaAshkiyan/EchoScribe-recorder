# EchoScribe tests

Use Node 22 or newer for the streaming keyboard protocol tests:

    node --test tests/keyboard-stream.test.cjs

The optional real-model smoke uses an existing 16 kHz mono PCM16 WAV speech
recording. It feeds half-second chunks at recording speed and asserts that
nonempty text is emitted while the session is still listening:

    node tests/keyboard-model-smoke.cjs /path/to/speech.wav en
    node tests/keyboard-model-smoke.cjs /path/to/speech.wav fa
    node tests/keyboard-model-smoke.cjs /path/to/speech.wav auto

For the update checker host tests, use a JVM and the org.json JSON library on
the classpath (Android provides this library on devices):

    javac -cp json.jar -d /tmp/echo-tests android/UpdateCheck.java tests/UpdateCheckTest.java
    java -cp /tmp/echo-tests:json.jar app.echoscribe.local.UpdateCheckTest

To test update check UI, install jsdom as a development-only dependency in a
temporary directory and make it available on Node's module path:

    NODE_PATH=/path/to/test/node_modules node tests/update-check-ui.cjs

These tests do not substitute for a device smoke test: check actual microphone
capture, composing text in at least two Android editors, cancellation, changing
focus mid-dictation, password fields, both language selections, and the manual
update check over a live connection.
