package app.echoscribe.local;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;

public class Main extends Activity {
    static final String MIC=android.Manifest.permission.RECORD_AUDIO;
    WebView web;
    PermissionRequest request;
    ValueCallback<Uri[]> picker;
    File temp;
    OutputStream sink;
    boolean checkingUpdates, destroyed;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        temp=new File(getCacheDir(),"export.wav");
        temp.delete();
        web=new WebView(this);
        setContentView(web);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setBlockNetworkLoads(true);
        web.setWebViewClient(new LocalAssets(this));
        web.setWebChromeClient(new WebChromeClient(){
            public void onPermissionRequest(PermissionRequest r){
                if(!LocalAssets.ORIGIN.equals(r.getOrigin().toString().replaceFirst("/$","")) ||
                    !java.util.Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)){
                    r.deny();return;
                }
                if(checkSelfPermission(MIC)==0)r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                else{request=r;requestPermissions(new String[]{MIC},1);}
            }
            public void onPermissionRequestCanceled(PermissionRequest r){if(request==r)request=null;}
            public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*"),2);
                return true;
            }
        });
        web.addJavascriptInterface(new Export(),"Device");
        web.loadUrl(LocalAssets.ORIGIN+"/index.html");
    }
    public void onRequestPermissionsResult(int code,String[] perms,int[] results){
        if(request!=null){
            if(checkSelfPermission(MIC)==0)request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else request.deny();
            request=null;
        }
    }
    String installedVersion(){
        try{return getPackageManager().getPackageInfo(getPackageName(),0).versionName;}
        catch(android.content.pm.PackageManager.NameNotFoundException e){return "";}
    }
    void checkUpdates(){
        if(checkingUpdates||destroyed)return;
        checkingUpdates=true;
        final String current=installedVersion();
        new Thread(()->{
            String status, latest="";
            try{
                latest=UpdateCheck.latestVersion();
                status=UpdateCheck.compareVersions(latest,current)>0?"update":"current";
            }catch(Exception e){status="error";}
            final String result=status, version=latest;
            runOnUiThread(()->{
                checkingUpdates=false;
                if(!destroyed)web.evaluateJavascript(
                    "window.updateCheckResult("+org.json.JSONObject.quote(result)+","+org.json.JSONObject.quote(version)+")",null);
            });
        },"update-check").start();
    }
    public class Export {
        @JavascriptInterface public String version(){return installedVersion();}
        @JavascriptInterface public void checkUpdates(){runOnUiThread(()->Main.this.checkUpdates());}
        @JavascriptInterface public void viewRelease(){
            runOnUiThread(()->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(UpdateCheck.RELEASE_PAGE)));}
                catch(ActivityNotFoundException e){
                    if(!destroyed)web.evaluateJavascript("window.updateCheckResult('browser-error','')",null);
                }
            });
        }
        @JavascriptInterface public void keyboard() {
            runOnUiThread(() -> startActivity(new Intent(Main.this, KeyboardSetup.class)));
        }
        @JavascriptInterface public void share(String text){
            runOnUiThread(()->{
                Intent send=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text);
                try{startActivity(Intent.createChooser(send,null));}
                catch(RuntimeException e){toast("Unable to share. Copy the text instead.");}
            });
        }
        @JavascriptInterface public void copy(String text){
            runOnUiThread(()->getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Transcript",text)));
        }
        @JavascriptInterface public void begin() throws IOException{
            if(sink!=null)sink.close();
            sink=new FileOutputStream(temp);
        }
        @JavascriptInterface public void append(String b64) throws IOException{
            sink.write(android.util.Base64.decode(b64,0));
        }
        @JavascriptInterface public void finish() throws IOException{
            sink.close();sink=null;
            runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("audio/wav")
                .putExtra(Intent.EXTRA_TITLE,"EchoScribe-"+System.currentTimeMillis()+".wav"),3));
        }
    }
    protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(code==2&&picker!=null){
            picker.onReceiveValue(uri!=null&&"content".equals(uri.getScheme())?new Uri[]{uri}:null);
            picker=null;
        }
        if(code==3){
            if(uri==null){temp.delete();return;}
            File pending=new File(getCacheDir(),"save-"+System.nanoTime());
            if(!temp.renameTo(pending)){toast("Unable to save");return;}
            new Thread(()->{
                try(InputStream in=new FileInputStream(pending);OutputStream out=getContentResolver().openOutputStream(uri)){
                    byte[] buf=new byte[65536];int n;
                    while((n=in.read(buf))!=-1)out.write(buf,0,n);
                }catch(Exception e){toast("Unable to save");return;}
                finally{pending.delete();}
                toast("Recording saved");
            }).start();
        }
    }
    void toast(String s){runOnUiThread(()->Toast.makeText(this,s,Toast.LENGTH_SHORT).show());}
    protected void onDestroy(){destroyed=true;web.destroy();super.onDestroy();}
}
