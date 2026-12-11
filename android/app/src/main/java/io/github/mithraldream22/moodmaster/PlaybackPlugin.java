package io.github.mithraldream22.moodmaster;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the web app start and stop the background playback service. */
@CapacitorPlugin(name = "Playback")
public class PlaybackPlugin extends Plugin {

    private static PlaybackPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    /** Called by the notification's Pause button. */
    static void emitPause() {
        if (instance != null) {
            instance.notifyListeners("pause", new JSObject());
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
        // Android 13+: ask once so the playback notification can be shown.
        if (
            Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED &&
            getActivity() != null
        ) {
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 4711);
        }

        Intent intent = new Intent(getContext(), PlaybackService.class).setAction(PlaybackService.ACTION_START);
        intent.putExtra(PlaybackService.EXTRA_TEXT, call.getString("text", "Playing your mix"));

        try {
            ContextCompat.startForegroundService(getContext(), intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not start background playback", e);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), PlaybackService.class));
        call.resolve();
    }
}
