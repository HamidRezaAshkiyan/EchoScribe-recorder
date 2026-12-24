package app.echoscribe.local;

import java.io.ByteArrayInputStream;
import java.io.IOException;

/**
 * Host-JVM unit tests. Compile UpdateCheck and this class with org.json on
 * the test classpath (Android supplies org.json in the actual app).
 */
public class UpdateCheckTest {
    public static void main(String[] args) throws Exception {
        equal(0, UpdateCheck.compareVersions("v1.3.0", "1.3.0"));
        equal(1, UpdateCheck.compareVersions("1.10.0", "1.3.0"));
        equal(-1, UpdateCheck.compareVersions("1.2.9", "1.3.0"));
        equal(1, UpdateCheck.compareVersions("2.0.0", "1.99.99"));
        equal(1, UpdateCheck.compareVersions("1.3.1", "1.3.0"));
        reject(() -> UpdateCheck.compareVersions("v1.3.0-beta.1", "1.3.0"));
        reject(() -> UpdateCheck.compareVersions("1.03.0", "1.3.0"));
        reject(() -> UpdateCheck.compareVersions("9999999999.0.0", "1.3.0"));
        reject(() -> UpdateCheck.compareVersions("", "1.3.0"));
        equal("1.3.0", UpdateCheck.parseLatest("{\"draft\":false,\"prerelease\":false,\"tag_name\":\"v1.3.0\"}"));
        reject(() -> UpdateCheck.parseLatest("{\"draft\":true,\"prerelease\":false,\"tag_name\":\"v1.3.0\"}"));
        reject(() -> UpdateCheck.parseLatest("{\"draft\":false,\"prerelease\":true,\"tag_name\":\"v1.3.0\"}"));
        reject(() -> UpdateCheck.parseLatest("{\"tag_name\":\"v1.3.0\"}"));
        reject(() -> UpdateCheck.parseLatest("invalid body"));
        equal("EchoScribe", UpdateCheck.readResponse(new ByteArrayInputStream("EchoScribe".getBytes("UTF-8"))));
        reject(() -> UpdateCheck.readResponse(new ByteArrayInputStream(new byte[512 * 1024 + 1])));
        System.out.println("All 16 update-check tests passed");
    }

    private static void equal(Object expected, Object actual) {
        if (!expected.equals(actual)) throw new AssertionError(expected + " != " + actual);
    }

    private interface Checked { void run() throws Exception; }
    private static void reject(Checked action) throws Exception {
        try { action.run(); }
        catch (IOException | IllegalArgumentException | org.json.JSONException expected) { return; }
        throw new AssertionError("Expected failure");
    }
}
