package com.campusly.tpns;

import android.content.Context;

import com.alibaba.fastjson.JSON;
import com.alibaba.fastjson.JSONObject;
import com.tencent.android.tpush.XGIOperateCallback;
import com.tencent.android.tpush.XGPushConfig;
import com.tencent.android.tpush.XGPushManager;

import io.dcloud.feature.uniapp.annotation.UniJSMethod;
import io.dcloud.feature.uniapp.bridge.UniJSCallback;
import io.dcloud.feature.uniapp.common.UniModule;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * TPNS bridge exposed to JS as the uni-app native plugin "cams-tpns".
 *
 * Every JS callback resolves to { success: boolean, error?: String } as
 * declared by the Task 2 bridge contract. The device Token is only ever
 * returned from getToken() under an optional "data" key; the server-side
 * secret credential is never read, logged or returned here.
 *
 * API names/signatures are from Tencent's Android SDK 1.4.4.12-release
 * documentation (see docs_to_read/guides/tpns-android-push.md). This source is
 * documentation-verified only: no TPNS AAR was available to compile against.
 */
public class TpnsModule extends UniModule {

    private static final String ERR_NO_CONTEXT = "no_context";
    private static final String ERR_NO_ACCOUNT = "no_account";

    /** A JS handler registered via onMessage(); kept for the lifetime of the app. */
    private static volatile UniJSCallback messageHandler;

    @UniJSMethod(uiThread = false)
    public void init(Map<String, Object> options, UniJSCallback callback) {
        final Context context = context();
        if (context == null) {
            fail(callback, ERR_NO_CONTEXT);
            return;
        }
        boolean debug = false;
        if (options != null) {
            Object value = options.get("debug");
            if (value instanceof Boolean) {
                debug = (Boolean) value;
            }
        }
        try {
            XGPushConfig.enableDebug(context, debug);
            XGPushManager.registerPush(context, new XGIOperateCallback() {
                @Override
                public void onSuccess(Object data, int flag) {
                    succeed(callback);
                }

                @Override
                public void onFail(Object data, int errCode, String msg) {
                    fail(callback, describe(errCode, msg));
                }
            });
        } catch (Throwable error) {
            fail(callback, "register_failed:" + safeMessage(error));
        }
    }

    @UniJSMethod(uiThread = false)
    public void getToken(UniJSCallback callback) {
        final Context context = context();
        if (context == null) {
            fail(callback, ERR_NO_CONTEXT);
            return;
        }
        try {
            String token = XGPushConfig.getToken(context);
            if (token == null || token.length() == 0 || "0".equals(token)) {
                fail(callback, "not_registered");
                return;
            }
            Map<String, Object> result = result(true);
            result.put("data", token);
            invokeOnce(callback, result);
        } catch (Throwable error) {
            fail(callback, "get_token_failed:" + safeMessage(error));
        }
    }

    @UniJSMethod(uiThread = false)
    public void bindAccount(String account, UniJSCallback callback) {
        final Context context = context();
        if (context == null) {
            fail(callback, ERR_NO_CONTEXT);
            return;
        }
        if (account == null || account.length() == 0) {
            fail(callback, ERR_NO_ACCOUNT);
            return;
        }
        try {
            List<XGPushManager.AccountInfo> accounts = new ArrayList<XGPushManager.AccountInfo>();
            accounts.add(new XGPushManager.AccountInfo(
                    XGPushManager.AccountType.UNKNOWN.getValue(), account));
            XGPushManager.upsertAccounts(context, accounts, new XGIOperateCallback() {
                @Override
                public void onSuccess(Object data, int flag) {
                    succeed(callback);
                }

                @Override
                public void onFail(Object data, int errCode, String msg) {
                    fail(callback, describe(errCode, msg));
                }
            });
        } catch (Throwable error) {
            fail(callback, "bind_failed:" + safeMessage(error));
        }
    }

    @UniJSMethod(uiThread = false)
    public void unbindAccount(String account, UniJSCallback callback) {
        final Context context = context();
        if (context == null) {
            fail(callback, ERR_NO_CONTEXT);
            return;
        }
        if (account == null || account.length() == 0) {
            fail(callback, ERR_NO_ACCOUNT);
            return;
        }
        try {
            XGPushManager.delAccount(context, account, new XGIOperateCallback() {
                @Override
                public void onSuccess(Object data, int flag) {
                    succeed(callback);
                }

                @Override
                public void onFail(Object data, int errCode, String msg) {
                    fail(callback, describe(errCode, msg));
                }
            });
        } catch (Throwable error) {
            fail(callback, "unbind_failed:" + safeMessage(error));
        }
    }

    @UniJSMethod(uiThread = true)
    public void onMessage(UniJSCallback handler) {
        messageHandler = handler;
    }

    /**
     * Deliver a normalised message to the JS handler registered by onMessage().
     * Called by TpnsPushReceiver (and, once wired, by the launch Activity's
     * getCustomContentFromIntent path for click payloads).
     */
    static void dispatch(String kind, String customContent) {
        UniJSCallback handler = messageHandler;
        if (handler == null) {
            return;
        }
        Map<String, Object> message = new LinkedHashMap<String, Object>();
        message.put("kind", "click".equals(kind) ? "click" : "receive");
        message.put("payload", parsePayload(customContent));
        // Keep the callback alive: onMessage is a subscription, not a one-shot.
        try {
            handler.invokeAndKeepAlive(message);
        } catch (Throwable ignored) {
            /* a broken JS handler must never crash a broadcast receiver */
        }
    }

    /** Normalise TPNS custom content into the documented TpnsPayload shape. */
    static Map<String, Object> parsePayload(String customContent) {
        if (customContent == null || customContent.length() == 0) {
            return null;
        }
        JSONObject raw;
        try {
            raw = JSON.parseObject(customContent);
        } catch (Throwable ignored) {
            return null;
        }
        if (raw == null) {
            return null;
        }
        String type = raw.getString("type");
        if (!"activity".equals(type) && !"attendance".equals(type)) {
            type = "general";
        }
        Map<String, Object> payload = new LinkedHashMap<String, Object>();
        payload.put("type", type);
        if (raw.get("id") instanceof Number || raw.get("id") instanceof String) {
            payload.put("id", raw.get("id"));
        }
        String url = raw.getString("url");
        if (url != null) {
            payload.put("url", url);
        }
        return payload;
    }

    private Context context() {
        return mUniSDKInstance == null ? null : mUniSDKInstance.getContext();
    }

    private static Map<String, Object> result(boolean success) {
        Map<String, Object> map = new LinkedHashMap<String, Object>();
        map.put("success", Boolean.valueOf(success));
        return map;
    }

    private static void succeed(UniJSCallback callback) {
        invokeOnce(callback, result(true));
    }

    private static void fail(UniJSCallback callback, String error) {
        Map<String, Object> map = result(false);
        map.put("error", error);
        invokeOnce(callback, map);
    }

    private static void invokeOnce(UniJSCallback callback, Object value) {
        if (callback == null) {
            return;
        }
        try {
            callback.invoke(value);
        } catch (Throwable ignored) {
            /* a JS callback failure is non-fatal to the native side */
        }
    }

    private static String describe(int errCode, String msg) {
        return "code=" + errCode + (msg == null ? "" : ",msg=" + msg);
    }

    private static String safeMessage(Throwable error) {
        String message = error.getMessage();
        return message == null ? error.getClass().getSimpleName() : message;
    }
}
