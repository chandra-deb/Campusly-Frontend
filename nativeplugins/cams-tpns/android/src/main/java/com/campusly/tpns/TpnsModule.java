package com.campusly.tpns;

import io.dcloud.feature.uniapp.annotation.UniJSMethod;
import io.dcloud.feature.uniapp.bridge.UniJSCallback;
import io.dcloud.feature.uniapp.common.UniModule;

import java.util.HashMap;
import java.util.Map;

/**
 * TPNS bridge exposed to JS as the uni-app native plugin "cams-tpns".
 *
 * This is the Task 1 contract stub: every method has an empty body that
 * immediately returns a success-shaped result. The real TPNS SDK integration
 * is implemented in Task 5 and replaces these bodies.
 */
public class TpnsModule extends UniModule {

    private UniJSCallback messageHandler;

    @UniJSMethod
    public void init(Map<String, Object> options, UniJSCallback callback) {
        succeed(callback, null);
    }

    @UniJSMethod
    public void getToken(UniJSCallback callback) {
        succeed(callback, null);
    }

    @UniJSMethod
    public void bindAccount(String account, UniJSCallback callback) {
        succeed(callback, null);
    }

    @UniJSMethod
    public void unbindAccount(String account, UniJSCallback callback) {
        succeed(callback, null);
    }

    @UniJSMethod(uiThread = true)
    public void onMessage(UniJSCallback handler) {
        this.messageHandler = handler;
    }

    private static void succeed(UniJSCallback callback, Object extra) {
        if (callback == null) {
            return;
        }
        Map<String, Object> result = new HashMap<>();
        result.put("success", Boolean.TRUE);
        if (extra != null) {
            result.put("data", extra);
        }
        callback.invoke(result);
    }
}
