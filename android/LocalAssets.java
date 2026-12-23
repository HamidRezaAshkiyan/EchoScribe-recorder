package app.echoscribe.local;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;

class LocalAssets extends WebViewClient {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    private final Context context;

    LocalAssets(Context context) {
        this.context = context;
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return true;
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if ("https".equals(url.getScheme()) && "appassets.androidplatform.net".equals(url.getEncodedAuthority())
                && url.getQuery() == null) {
            String path = url.getEncodedPath();
            if (path != null && path.matches("/[a-zA-Z0-9._-]+")) {
                String name = path.substring(1);
                String mime = "application/octet-stream";
                if (name.endsWith(".js")) mime = "application/javascript";
                if (name.endsWith(".html")) mime = "text/html";
                if (name.endsWith(".woff2")) mime = "font/woff2";
                if (name.endsWith(".wasm")) mime = "application/wasm";
                try {
                    return new WebResourceResponse(mime, null, context.getAssets().open(name));
                } catch (IOException ignored) {
                    // Fall through to a local 404.
                }
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
    }
}
