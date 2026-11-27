package com.thesystem.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.thesystem.app.resttimer.RestTimerPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The app's own plugins (Phase 2.5, N6) register before the bridge starts.
        registerPlugin(RestTimerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
