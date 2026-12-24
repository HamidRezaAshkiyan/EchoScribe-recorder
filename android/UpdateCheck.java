package app.echoscribe.local;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

final class UpdateCheck {
    static final String RELEASE_PAGE =
            "https://github.com/HamidRezaAshkiyan/EchoScribe-recorder/releases/latest";
    private static final String API =
            "https://api.github.com/repos/HamidRezaAshkiyan/EchoScribe-recorder/releases/latest";
    private static final int MAX_RESPONSE_BYTES = 512 * 1024;

    private UpdateCheck() {}

    // Only called after an explicit user action. Never include user, device,
    // installed version, recording or transcript data in this request.
    static String latestVersion() throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) URI.create(API).toURL().openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "EchoScribe-UpdateCheck");
            if (connection.getResponseCode() != 200) throw new IOException("Release unavailable");
            return parseLatest(readResponse(connection.getInputStream()));
        } finally {
            connection.disconnect();
        }
    }

    static String readResponse(InputStream input) throws IOException {
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int n;
            while ((n = stream.read(buffer)) != -1) {
                if (output.size() + n > MAX_RESPONSE_BYTES) throw new IOException("Release response too large");
                output.write(buffer, 0, n);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    static String parseLatest(String body) throws Exception {
        JSONObject release = new JSONObject(body);
        if (release.getBoolean("draft") || release.getBoolean("prerelease")) {
            throw new IOException("Not a stable release");
        }
        String version = release.getString("tag_name");
        parseVersion(version);
        return version.startsWith("v") ? version.substring(1) : version;
    }

    static int compareVersions(String first, String second) {
        int[] a = parseVersion(first), b = parseVersion(second);
        for (int i = 0; i < a.length; i++) {
            int result = Integer.compare(a[i], b[i]);
            if (result != 0) return result;
        }
        return 0;
    }

    private static int[] parseVersion(String version) {
        // Bound components and accept only the stable x.y.z tags used by this project.
        if (version == null || !version.matches("v?(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})")) {
            throw new IllegalArgumentException("Invalid stable version");
        }
        if (version.startsWith("v")) version = version.substring(1);
        String[] parts = version.split("\\.");
        return new int[] {Integer.parseInt(parts[0]), Integer.parseInt(parts[1]), Integer.parseInt(parts[2])};
    }
}
