package com.thesystem.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.thesystem.app.reliability.ReliabilityPlugin;
import com.thesystem.app.resttimer.RestTimerPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The app's own plugins (Phase 2.5, N6 and N8) register before the bridge starts.
        registerPlugin(RestTimerPlugin.class);
        registerPlugin(ReliabilityPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
