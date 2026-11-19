package com.campusly.tpns;

import android.content.Context;

import com.tencent.android.tpush.XGPushBaseReceiver;
import com.tencent.android.tpush.XGPushClickedResult;
import com.tencent.android.tpush.XGPushRegisterResult;
import com.tencent.android.tpush.XGPushShowedResult;
import com.tencent.android.tpush.XGPushTextMessage;

/**
 * Receives TPNS events and forwards normalised messages to TpnsModule.
 *
 * The app's merged AndroidManifest.xml must declare this receiver with actions
 * com.tencent.android.xg.vip.action.PUSH_MESSAGE (透传) and FEEDBACK (results),
 * exactly as required by the TPNS SDK integration doc. No AccessID/AccessKey
 * or server-side secret is referenced here.
 *
 * Note: notification-click custom content is not available on the receiver in
 * SDK 1.4.4.12-release; it is read in the launch Activity with
 * XGPushManager.getCustomContentFromIntent(Context, Intent). Wiring that path
 * (and calling TpnsModule.dispatch("click", customContent)) is a manual,
 * device-verified step documented in the TPNS guide.
 */
public class TpnsPushReceiver extends XGPushBaseReceiver {

    @Override
    public void onTextMessage(Context context, XGPushTextMessage message) {
        TpnsModule.dispatch("receive", message == null ? null : message.getCustomContent());
    }

    @Override
    public void onNotificationClickedResult(Context context, XGPushClickedResult message) {
        // Route only on click; payload custom content is supplied by the
        // launch Activity path until that wiring is verified on a device.
        TpnsModule.dispatch("click", null);
    }

    @Override
    public void onNotificationShowedResult(Context context, XGPushShowedResult message) {
        // Deliberately ignored: 'receive' must not trigger navigation.
    }

    @Override
    public void onRegisterResult(Context context, int errorCode, XGPushRegisterResult message) {
        // Registration is reported to JS through init()'s XGIOperateCallback.
    }
}
