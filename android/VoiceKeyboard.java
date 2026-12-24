package app.echoscribe.local;

import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.inputmethodservice.InputMethodService;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.Base64;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class VoiceKeyboard extends InputMethodService {
    private static final int SAMPLE_RATE = 16000;
    private static final int MAX_BYTES = SAMPLE_RATE * 30 * 2;
    private static final int[] MODES = {
        R.string.keyboard_auto, R.string.keyboard_persian, R.string.keyboard_english
    };
    private static final String[] LANGUAGES = {"auto", "fa", "en"};
    private static final String PAGE = LocalAssets.ORIGIN + "/keyboard.html";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService recorder = Executors.newSingleThreadExecutor();
    private LinearLayout panel;
    private TextView status;
    private Button[] modes;
    private Button microphone;
    private Button cancel;
    private WebView engine;
    private Runnable timeout;
    private ObjectAnimator pulse;
    private Dictation active;
    private boolean acceptsSpeech;
    private int mode;

    private static final class Dictation {
        final String language;
        volatile boolean stop;
        volatile boolean canceled;
        boolean processing;
        boolean started;
        boolean listening;
        boolean composing;
        String prefix = "";
        String applied = "";
        final InputConnection connection;

        Dictation(String language, InputConnection connection) {
            this.language = language;
            this.connection = connection;
        }
    }

    @Override public View onCreateInputView() {
        discard();
        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        int padding = Math.round(8 * getResources().getDisplayMetrics().density);
        panel.setPadding(padding, padding, padding, padding);
        mode = getSharedPreferences("keyboard", MODE_PRIVATE).getInt("mode", 0);
        if (mode < 0 || mode >= MODES.length) mode = 0;

        LinearLayout languages = row();
        modes = new Button[MODES.length];
        for (int i = 0; i < MODES.length; i++) {
            int selected = i;
            modes[i] = button(languages, MODES[i], () -> {
                mode = selected;
                getSharedPreferences("keyboard", MODE_PRIVATE).edit().putInt("mode", mode).apply();
                refresh(0);
            });
        }
        status = new TextView(this);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        panel.addView(status);

        LinearLayout capture = row();
        microphone = button(capture, R.string.keyboard_record, this::toggleMicrophone);
        cancel = button(capture, R.string.keyboard_cancel, () -> {
            cancelDictation();
            refresh(0);
        });

        LinearLayout editing = row();
        button(editing, R.string.keyboard_switch,
                () -> {
                    endForEditing();
                    getSystemService(InputMethodManager.class).showInputMethodPicker();
                });
        button(editing, R.string.keyboard_space, () -> {
            endForEditing();
            InputConnection connection = getCurrentInputConnection();
            if (connection != null) connection.commitText(" ", 1);
        });
        button(editing, R.string.keyboard_delete, () -> {
            endForEditing();
            sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL);
        });
        button(editing, R.string.keyboard_enter, () -> {
            endForEditing();
            if (!sendDefaultEditorAction(true)) sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER);
        });
        refresh(0);
        return panel;
    }

    private LinearLayout row() {
        LinearLayout row = new LinearLayout(this);
        panel.addView(row);
        return row;
    }

    private Button button(LinearLayout row, int label, Runnable action) {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setMinWidth(0);
        button.setMinimumWidth(0);
        button.setPadding(0, 0, 0, 0);
        button.setText(label);
        button.setOnClickListener(view -> action.run());
        row.addView(button, new LinearLayout.LayoutParams(0, -2, 1));
        return button;
    }

    @Override public void onStartInput(EditorInfo info, boolean restarting) {
        discard();
        super.onStartInput(info, restarting);
        acceptsSpeech = isTextField(info);
        refresh(0);
    }

    @Override public void onStartInputView(EditorInfo info, boolean restarting) {
        super.onStartInputView(info, restarting);
        acceptsSpeech = isTextField(info);
        refresh(0);
    }

    @Override public void onUpdateSelection(int oldSelStart, int oldSelEnd,
            int newSelStart, int newSelEnd, int candidatesStart, int candidatesEnd) {
        super.onUpdateSelection(oldSelStart, oldSelEnd, newSelStart, newSelEnd,
                candidatesStart, candidatesEnd);
        Dictation session = active;
        if (session == null) return;
        // A cursor move or selection change by the editor must not let late
        // recognition results overwrite text in the wrong location.
        if (!session.composing) {
            if (oldSelStart >= 0 && oldSelEnd >= 0
                    && (newSelStart != oldSelStart || newSelEnd != oldSelEnd))
                finish(session, 0);
        } else if (newSelStart != newSelEnd
                || candidatesEnd >= 0 && newSelEnd != candidatesEnd) {
            try {
                if (!ownsComposition(session)) finish(session, 0);
            } catch (RuntimeException error) {
                finish(session, R.string.keyboard_insert_error);
            }
        }
    }

    @Override public boolean onEvaluateFullscreenMode() {
        return false;
    }

    @Override public void onFinishInputView(boolean finishingInput) {
        discard();
        super.onFinishInputView(finishingInput);
    }

    @Override public void onFinishInput() {
        discard();
        acceptsSpeech = false;
        super.onFinishInput();
    }

    @Override public void onWindowHidden() {
        discard();
        super.onWindowHidden();
    }

    @Override public void onDestroy() {
        discard();
        recorder.shutdownNow();
        super.onDestroy();
    }

    private static boolean isTextField(EditorInfo info) {
        if (info == null || (info.inputType & InputType.TYPE_MASK_CLASS) != InputType.TYPE_CLASS_TEXT) {
            return false;
        }
        int variation = info.inputType & InputType.TYPE_MASK_VARIATION;
        return variation != InputType.TYPE_TEXT_VARIATION_PASSWORD
                && variation != InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
                && variation != InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD;
    }

    private boolean hasMicrophone() {
        return checkSelfPermission(Main.MIC) == PackageManager.PERMISSION_GRANTED;
    }

    private void refresh(int message) {
        if (status == null) return;
        if (!acceptsSpeech) message = R.string.keyboard_private;
        else if (!hasMicrophone()) message = R.string.keyboard_no_permission;
        else if (message == 0) message = R.string.keyboard_ready;
        status.setText(message);
        for (int i = 0; i < modes.length; i++) {
            Button choice = modes[i];
            choice.setEnabled(active == null && acceptsSpeech);
            choice.setSelected(i == mode);
            choice.setAlpha(i == mode ? 1f : .68f);
            choice.setContentDescription(i == mode ? getString(R.string.keyboard_selected, getString(MODES[i]))
                    : getString(MODES[i]));
        }
        microphone.setEnabled(acceptsSpeech && (active == null || !active.stop && !active.processing));
        microphone.setText(active == null ? (hasMicrophone() ? R.string.keyboard_record : R.string.keyboard_permission)
                : R.string.keyboard_stop);
        cancel.setVisibility(active == null ? View.GONE : View.VISIBLE);
        animateListening(active != null && active.listening && !active.stop);
    }

    private void animateListening(boolean listening) {
        if (listening && pulse == null) {
            pulse = ObjectAnimator.ofPropertyValuesHolder(microphone,
                    PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, .95f, 1f),
                    PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, .95f, 1f),
                    PropertyValuesHolder.ofFloat(View.ALPHA, 1f, .65f, 1f));
            pulse.setDuration(1050);
            pulse.setRepeatCount(ValueAnimator.INFINITE);
            pulse.start();
        } else if (!listening && pulse != null) {
            pulse.cancel();
            pulse = null;
            microphone.setScaleX(1f);
            microphone.setScaleY(1f);
            microphone.setAlpha(1f);
        }
    }

    private void toggleMicrophone() {
        if (!acceptsSpeech || !isInputViewShown() || getCurrentInputConnection() == null) return;
        if (active != null) {
            active.stop = true;
            refresh(R.string.keyboard_processing);
            return;
        }
        if (!hasMicrophone()) {
            startActivity(new Intent(this, KeyboardSetup.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        Dictation session = new Dictation(LANGUAGES[mode], getCurrentInputConnection());
        active = session;
        refresh(R.string.keyboard_starting);
        startEngine(session);
    }

    private void capture(Dictation session) {
        AudioRecord audio = null;
        ByteArrayOutputStream pcm = new ByteArrayOutputStream();
        int total = 0;
        boolean failed = false;
        try {
            if (session.stop || session.canceled) return;
            int minimum = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT);
            if (minimum <= 0) throw new IllegalStateException("Unsupported capture format");
            byte[] block = new byte[3200];
            audio = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
                    Math.max(minimum, block.length * 2));
            if (audio.getState() != AudioRecord.STATE_INITIALIZED) {
                throw new IllegalStateException("Microphone initialization failed");
            }
            if (session.stop || session.canceled) return;
            audio.startRecording();
            if (audio.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                throw new IllegalStateException("Microphone did not start");
            }
            main.post(() -> {
                if (active == session && !session.stop) {
                    session.listening = true;
                    refresh(R.string.keyboard_recording);
                }
            });
            while (!session.stop && !session.canceled && total < MAX_BYTES) {
                int read = audio.read(block, 0, Math.min(block.length, MAX_BYTES - total));
                if (read < 0) throw new IllegalStateException("Microphone read failed");
                pcm.write(block, 0, read);
                total += read;
                if (pcm.size() >= 16000) {
                    enqueueAudio(session, pcm.toByteArray());
                    pcm.reset();
                }
            }
        } catch (RuntimeException error) {
            failed = true;
        } finally {
            if (audio != null) {
                try {
                    if (audio.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) audio.stop();
                } catch (IllegalStateException ignored) {
                    // Release capture even if Android has already stopped it.
                } finally {
                    audio.release();
                }
            }
            if (!session.canceled) {
                if (pcm.size() > 0) enqueueAudio(session, pcm.toByteArray());
                boolean error = failed;
                main.post(() -> {
                    if (active != session) return;
                    if (error) finish(session, R.string.keyboard_mic_error);
                    else {
                        session.processing = true;
                        session.listening = false;
                        refresh(R.string.keyboard_processing);
                        engine.evaluateJavascript("stopListening()", null);
                    }
                });
            }
        }
    }

    private void enqueueAudio(Dictation session, byte[] samples) {
        // PCM_16BIT buffers are even length. No audio is written to disk.
        String chunk = Base64.encodeToString(samples, Base64.NO_WRAP);
        main.post(() -> {
            if (active != session || engine == null) return;
            engine.evaluateJavascript("appendPcm('" + chunk + "')", null);
        });
    }

    private void startEngine(Dictation session) {
        try {
            WebView view = new WebView(this);
            engine = view;
            view.getSettings().setJavaScriptEnabled(true);
            view.getSettings().setAllowFileAccess(false);
            view.getSettings().setAllowContentAccess(false);
            view.getSettings().setBlockNetworkLoads(true);
            view.setAlpha(0);
            view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            view.addJavascriptInterface(new Result(session), "KeyboardResult");
            view.setWebViewClient(new LocalAssets(this) {
                @Override public void onPageFinished(WebView page, String url) {
                    if (active != session || !PAGE.equals(url) || session.started) return;
                    session.started = true;
                    page.evaluateJavascript("startListening('" + session.language
                            + "').catch(() => KeyboardResult.failed())", null);
                    recorder.execute(() -> capture(session));
                }

                @Override public boolean onRenderProcessGone(WebView page, RenderProcessGoneDetail detail) {
                    finish(session, R.string.keyboard_engine_error);
                    return true;
                }
            });
            panel.addView(view, new LinearLayout.LayoutParams(1, 1));
            timeout = () -> finish(session, R.string.keyboard_engine_error);
            main.postDelayed(timeout, 120000);
            view.loadUrl(PAGE);
        } catch (RuntimeException error) {
            finish(session, R.string.keyboard_engine_error);
        }
    }

    public final class Result {
        private final Dictation session;

        Result(Dictation session) {
            this.session = session;
        }

        @JavascriptInterface public void partial(String transcript) {
            main.post(() -> applyTranscript(session, transcript));
        }

        @JavascriptInterface public void complete(String transcript) {
            main.post(() -> {
                if (active != session || !applyTranscript(session, transcript)) return;
                finish(session, transcript == null || transcript.trim().isEmpty()
                        ? R.string.keyboard_empty : 0);
            });
        }

        @JavascriptInterface public void failed() {
            main.post(() -> finish(session, R.string.keyboard_engine_error));
        }
    }

    // Use Android's composing region so decoder revisions replace our own partial
    // text instead of duplicating words or deleting surrounding user text.
    private boolean applyTranscript(Dictation session, String transcript) {
        if (active != session || !acceptsSpeech || !isInputViewShown()
                || session.connection != getCurrentInputConnection()) return false;
        String text = transcript == null ? "" : transcript.trim();
        try {
            if (session.composing && !ownsComposition(session)) {
                finish(session, R.string.keyboard_insert_error);
                return false;
            }
            if (!session.composing && text.isEmpty()) return true;
            if (!session.composing) {
                CharSequence before = session.connection.getTextBeforeCursor(1, 0);
                CharSequence selected = session.connection.getSelectedText(0);
                session.prefix = (selected == null || selected.length() == 0)
                        && before != null && before.length() > 0
                        && Character.isLetterOrDigit(before.charAt(0)) ? " " : "";
            }
            String composed = text.isEmpty() ? "" : session.prefix + text;
            if (session.composing && composed.equals(session.applied)) return true;
            if (!session.connection.setComposingText(composed, 1)) {
                finish(session, R.string.keyboard_insert_error);
                return false;
            }
            session.applied = composed;
            session.composing = true;
            return true;
        } catch (RuntimeException error) {
            finish(session, R.string.keyboard_insert_error);
            return false;
        }
    }

    private boolean ownsComposition(Dictation session) {
        if (session.connection != getCurrentInputConnection()) return false;
        CharSequence selected = session.connection.getSelectedText(0);
        if (selected != null && selected.length() > 0) return false;
        if (session.applied.isEmpty()) return true;
        CharSequence before = session.connection.getTextBeforeCursor(session.applied.length(), 0);
        return session.applied.contentEquals(before == null ? "" : before);
    }

    private void cancelDictation() {
        Dictation session = active;
        if (session != null && session.composing) {
            try {
                // Never delete arbitrary text if the editor/cursor changed.
                if (ownsComposition(session)) session.connection.setComposingText("", 1);
            } catch (RuntimeException ignored) {}
        }
        discard();
    }

    private void endForEditing() {
        discard();
        refresh(0);
    }

    private void finish(Dictation session, int message) {
        if (active != session) return;
        discard();
        refresh(message);
    }

    private void discard() {
        Dictation session = active;
        active = null; // invalidate every queued audio/engine callback immediately
        if (session != null) {
            session.canceled = true;
            if (session.composing && session.connection == getCurrentInputConnection()) {
                try { session.connection.finishComposingText(); }
                catch (RuntimeException ignored) {}
            }
        }
        animateListening(false);
        if (timeout != null) main.removeCallbacks(timeout);
        timeout = null;
        if (engine != null) {
            if (panel != null) panel.removeView(engine);
            engine.destroy();
            engine = null;
        }
    }
}
