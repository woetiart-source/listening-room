package io.github.woetiart.listeningroom;

import android.app.Activity;
import android.graphics.Color;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * Google TV wrapper for the Listening Room.
 * The room video plays in the TV's own video player on a SurfaceView at the bottom (straight from the
 * video chip to the screen, like Netflix); the web page with the records, covers and dust lies on top, transparent.
 */
public class MainActivity extends Activity {
    private static final String BASE = "https://woetiart-source.github.io/listening-room/";
    private static final String URL = BASE + "?tv=1";
    private String video = null;          // chosen by the page (one loop per setting)
    private SurfaceHolder holder = null;
    private WebView web;
    private SurfaceView surface;
    private MediaPlayer player;
    private volatile boolean videoPlaying = false;

    /** Lets the page ask whether the native room video is on screen (then it hides its own still). */
    public class Bridge {
        @JavascriptInterface public boolean videoPlaying() { return videoPlaying; }
        @JavascriptInterface public void setVideo(String file) {
            runOnUiThread(() -> { video = BASE + file; videoPlaying = false; if (holder != null) startVideo(holder); });
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // the visualizer is meant to stay on: never let the screen sleep or the screensaver take over
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF1E1A17);

        surface = new SurfaceView(this);
        root.addView(surface, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        surface.getHolder().addCallback(new SurfaceHolder.Callback() {
            @Override public void surfaceCreated(SurfaceHolder h) { holder = h; if (video != null) startVideo(h); }
            @Override public void surfaceChanged(SurfaceHolder h, int f, int w, int hh) {}
            @Override public void surfaceDestroyed(SurfaceHolder h) { holder = null; stopVideo(); }
        });

        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);   // the video shows through wherever the page is transparent
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " ListeningRoomTV LRNativeVideo");
        web.addJavascriptInterface(new Bridge(), "LRNative");
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);
        if (state != null) web.restoreState(state); else web.loadUrl(URL);
        web.requestFocus();
        hideBars();
    }

    private void startVideo(SurfaceHolder h) {
        stopVideo();
        try {
            player = new MediaPlayer();
            player.setDataSource(this, Uri.parse(video));
            player.setDisplay(h);
            player.setLooping(true);
            player.setVolume(0f, 0f);
            player.setVideoScalingMode(MediaPlayer.VIDEO_SCALING_MODE_SCALE_TO_FIT_WITH_CROPPING);
            player.setOnPreparedListener(MediaPlayer::start);
            player.setOnInfoListener((mp, what, extra) -> {
                if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) videoPlaying = true;
                return false;
            });
            player.setOnErrorListener((mp, what, extra) -> {
                videoPlaying = false;   // the page keeps (or brings back) its own still
                web.post(() -> web.evaluateJavascript("window.lrNativeVideo && lrNativeVideo(false)", null));
                return true;
            });
            player.prepareAsync();
        } catch (Exception e) {
            videoPlaying = false;
        }
    }

    private void stopVideo() {
        videoPlaying = false;
        if (player != null) { try { player.release(); } catch (Exception ignored) {} player = null; }
    }

    private void hideBars() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onResume() { super.onResume(); web.onResume(); hideBars(); if (player != null && !player.isPlaying()) try { player.start(); } catch (Exception ignored) {} }
    @Override protected void onPause() { web.onPause(); if (player != null) try { player.pause(); } catch (Exception ignored) {} super.onPause(); }
    @Override protected void onDestroy() { stopVideo(); super.onDestroy(); }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && web.canGoBack()) { web.goBack(); return true; }
        return super.onKeyDown(keyCode, event);
    }
}
