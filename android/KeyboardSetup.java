package app.echoscribe.local;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class KeyboardSetup extends Activity {
    private static final int MIC_REQUEST = 1;
    private Button microphone;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        content.setPadding(padding, padding, padding, padding);
        setContentView(content);

        TextView title = new TextView(this);
        title.setText(R.string.keyboard_name);
        title.setTextSize(24);
        content.addView(title);

        TextView help = new TextView(this);
        help.setText(R.string.keyboard_setup);
        help.setPadding(0, padding, 0, padding);
        content.addView(help);

        Button enable = new Button(this);
        enable.setText(R.string.keyboard_settings);
        enable.setOnClickListener(view -> startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)));
        content.addView(enable);

        microphone = new Button(this);
        microphone.setOnClickListener(view -> {
            if (getPreferences(MODE_PRIVATE).getBoolean("micRequested", false)
                    && !shouldShowRequestPermissionRationale(Main.MIC)) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null)));
            } else {
                requestPermissions(new String[]{Main.MIC}, MIC_REQUEST);
            }
        });
        content.addView(microphone);

        Button switcher = new Button(this);
        switcher.setText(R.string.keyboard_switch);
        switcher.setOnClickListener(view -> getSystemService(InputMethodManager.class).showInputMethodPicker());
        content.addView(switcher);
    }

    @Override protected void onResume() {
        super.onResume();
        updatePermission();
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == MIC_REQUEST && results.length != 0) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("micRequested", true).apply();
            updatePermission();
        }
    }

    private void updatePermission() {
        boolean granted = checkSelfPermission(Main.MIC) == PackageManager.PERMISSION_GRANTED;
        microphone.setEnabled(!granted);
        microphone.setText(granted ? R.string.keyboard_permission_granted : R.string.keyboard_permission);
    }
}
