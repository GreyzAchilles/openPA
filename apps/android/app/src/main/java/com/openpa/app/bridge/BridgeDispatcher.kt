package com.openpa.app.bridge

import android.util.Log
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * Bridge 协议（M1 契约 §6）的纯 Kotlin 分发器。
 *
 * 该类刻意不持有 WebView / Activity 引用：响应经构造注入的 [sendResponse] 回调送出，
 * 权限状态经 [readCalendarPermissionState] 查询，因此分发逻辑可直接在 JVM 单测中验证。
 *
 * 线程约定：`postMessage` 由 `@JavascriptInterface` 的 JavaBridge 线程调用；
 * [sendResponse] 的实现者负责切回 UI 线程（MainActivity 用 Handler 完成）。
 *
 * 任何输入都不得抛出异常导致壳崩溃：非 JSON 消息只记日志并忽略。
 */
class BridgeDispatcher(
    private val sendResponse: (String) -> Unit,
    private val readCalendarPermissionState: () -> String,
) {

    fun postMessage(rawJson: String) {
        val message = try {
            JSONObject(rawJson)
        } catch (e: JSONException) {
            Log.w(TAG, "忽略无法解析的 Bridge 消息（非 JSON 对象）：${e.message}")
            return
        }

        // 没有合法 id 就无法回关联响应，只能忽略；不得崩溃。
        val idValue = message.opt("id")
        if (idValue !is String || idValue.isBlank()) {
            Log.w(TAG, "忽略缺少合法字符串 id 的 Bridge 消息")
            return
        }
        val id = idValue

        val version = message.opt("v")
        if (version !is Number || version.toDouble() != 1.0) {
            sendError(id, "不支持的 Bridge 协议版本：${version ?: "<缺失>"}（仅支持 v=1）")
            return
        }

        val kind = message.opt("kind")
        if (kind != KIND_REQUEST) {
            sendError(id, "不支持的 Bridge 消息 kind：${kind ?: "<缺失>"}（仅接受 req）")
            return
        }

        val methodValue = message.opt("method")
        if (methodValue !is String || methodValue.isBlank()) {
            sendError(id, "Bridge 消息缺少字符串类型的 method")
            return
        }
        val method = methodValue

        when (method) {
            METHOD_LIST_CAPABILITIES -> sendResult(id, listCapabilities())
            METHOD_AUTH_STATUS -> sendResult(id, null)
            else -> sendError(id, "$method 尚未实现（M3/M4）")
        }
    }

    private fun listCapabilities(): JSONArray = JSONArray()
        .put(calendarReadCapability())
        .put(alarmCreateCapability())

    private fun calendarReadCapability(): JSONObject {
        val parameters = JSONObject()
            .put("type", "object")
            .put(
                "properties",
                JSONObject()
                    .put(
                        "date",
                        JSONObject()
                            .put("type", "string")
                            .put("description", "起始日期，格式 YYYY-MM-DD；缺省为今天。"),
                    )
                    .put(
                        "days",
                        JSONObject()
                            .put("type", "number")
                            .put("description", "从起始日期起读取的天数，缺省为 1。"),
                    ),
            )
            .put("required", JSONArray())

        return JSONObject()
            .put("name", "calendar.read")
            .put(
                "description",
                "读取用户安卓日历中的日程安排。可指定起始日期 date（YYYY-MM-DD，缺省今天）" +
                    "与天数 days（缺省 1），返回日程的标题、开始/结束时间与可选地点。" +
                    "使用前需要用户已授予日历读取权限；未授权时先请求权限，被拒绝则如实告知用户。",
            )
            .put("parameters", parameters)
            .put("permissions", JSONArray().put(PERMISSION_READ_CALENDAR))
            .put("permissionState", normalizePermissionState(readCalendarPermissionState()))
    }

    private fun alarmCreateCapability(): JSONObject {
        val parameters = JSONObject()
            .put("type", "object")
            .put(
                "properties",
                JSONObject()
                    .put(
                        "hour",
                        JSONObject()
                            .put("type", "number")
                            .put("description", "闹钟小时，24 小时制，取值 0–23。"),
                    )
                    .put(
                        "minute",
                        JSONObject()
                            .put("type", "number")
                            .put("description", "闹钟分钟，取值 0–59。"),
                    )
                    .put(
                        "message",
                        JSONObject()
                            .put("type", "string")
                            .put("description", "闹钟标签或备注，可选。"),
                    )
                    .put(
                        "date",
                        JSONObject()
                            .put("type", "string")
                            .put("description", "响铃日期，格式 YYYY-MM-DD；缺省为最近的该时刻。"),
                    ),
            )
            .put("required", JSONArray().put("hour").put("minute"))

        return JSONObject()
            .put("name", "alarm.create")
            .put(
                "description",
                "在用户安卓手机上创建一个系统闹钟。需要 hour（0–23）与 minute（0–59），" +
                    "可选 message 作为闹钟标签、date（YYYY-MM-DD）指定响铃日期；" +
                    "缺省日期时使用最近的该时刻。SET_ALARM 为普通权限，无需运行时弹窗。",
            )
            .put("parameters", parameters)
            .put("permissions", JSONArray().put(PERMISSION_SET_ALARM))
            .put("permissionState", PERMISSION_STATE_GRANTED)
    }

    private fun sendResult(id: String, result: Any?) {
        val response = JSONObject()
            .put("v", PROTOCOL_VERSION)
            .put("kind", KIND_RESPONSE)
            .put("id", id)
            .put("ok", true)
            .put("result", result ?: JSONObject.NULL)
        sendResponse(response.toString())
    }

    private fun sendError(id: String, message: String) {
        val error = JSONObject()
            .put("code", ERROR_CODE_NATIVE)
            .put("message", message)
            .put("retryable", false)
        val response = JSONObject()
            .put("v", PROTOCOL_VERSION)
            .put("kind", KIND_RESPONSE)
            .put("id", id)
            .put("ok", false)
            .put("error", error)
        sendResponse(response.toString())
    }

    private fun normalizePermissionState(raw: String): String =
        if (raw == PERMISSION_STATE_GRANTED || raw == PERMISSION_STATE_DENIED) {
            raw
        } else {
            PERMISSION_STATE_NOT_REQUESTED
        }

    companion object {
        private const val TAG = "OpenPABridge"

        private const val PROTOCOL_VERSION = 1
        private const val KIND_REQUEST = "req"
        private const val KIND_RESPONSE = "res"

        const val METHOD_LIST_CAPABILITIES = "device.listCapabilities"
        const val METHOD_AUTH_STATUS = "auth.status"

        const val ERROR_CODE_NATIVE = "native_error"

        const val PERMISSION_STATE_GRANTED = "granted"
        const val PERMISSION_STATE_DENIED = "denied"
        const val PERMISSION_STATE_NOT_REQUESTED = "not_requested"

        const val PERMISSION_READ_CALENDAR = "android.permission.READ_CALENDAR"
        const val PERMISSION_SET_ALARM = "com.android.alarm.permission.SET_ALARM"
    }
}
