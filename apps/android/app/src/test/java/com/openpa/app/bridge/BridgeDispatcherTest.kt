package com.openpa.app.bridge

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * BridgeDispatcher 的 JVM 单测：直测 M1 契约 §6 的消息形状与 M2 的方法覆盖，
 * 不依赖 WebView / Android 运行时（android.util.Log 由 unitTests.isReturnDefaultValues 处理）。
 */
class BridgeDispatcherTest {

    private val sent = mutableListOf<String>()
    private var calendarPermissionState = BridgeDispatcher.PERMISSION_STATE_NOT_REQUESTED
    private lateinit var dispatcher: BridgeDispatcher

    @Before
    fun setUp() {
        sent.clear()
        calendarPermissionState = BridgeDispatcher.PERMISSION_STATE_NOT_REQUESTED
        dispatcher = BridgeDispatcher(
            sendResponse = { response -> sent.add(response) },
            readCalendarPermissionState = { calendarPermissionState },
        )
    }

    // ------------------------------------------------------------------
    // device.listCapabilities
    // ------------------------------------------------------------------

    @Test
    fun listCapabilities_returnsTwoDescriptorsWithContractShape() {
        dispatch(request(BridgeDispatcher.METHOD_LIST_CAPABILITIES, "cap-1"))

        val response = singleResponse()
        assertTrue(response.getBoolean("ok"))
        assertEquals(1, response.getInt("v"))
        assertEquals("res", response.getString("kind"))
        assertEquals("cap-1", response.getString("id"))

        val capabilities = response.getJSONArray("result")
        assertEquals(2, capabilities.length())
        assertEquals(
            listOf("calendar.read", "alarm.create"),
            capabilities.mapObjects { it.getString("name") },
        )

        for (index in 0 until capabilities.length()) {
            val descriptor = capabilities.getJSONObject(index)
            assertTrue(descriptor.getString("description").isNotBlank())
            val parameters = descriptor.getJSONObject("parameters")
            assertEquals("object", parameters.getString("type"))
            assertTrue(parameters.getJSONObject("properties").length() > 0)
            assertTrue(parameters.has("required"))
            assertTrue(descriptor.getJSONArray("permissions").mapStrings().isNotEmpty())
            assertTrue(
                descriptor.getString("permissionState") in
                    setOf("granted", "denied", "not_requested"),
            )
        }
    }

    @Test
    fun listCapabilities_exposesCalendarParametersAndPermissions() {
        dispatch(request(BridgeDispatcher.METHOD_LIST_CAPABILITIES, "cap-2"))
        val calendar = singleResponse().getJSONArray("result").getJSONObject(0)

        assertEquals("calendar.read", calendar.getString("name"))
        assertEquals(
            listOf(BridgeDispatcher.PERMISSION_READ_CALENDAR),
            calendar.getJSONArray("permissions").mapStrings(),
        )

        val properties = calendar.getJSONObject("parameters").getJSONObject("properties")
        assertEquals("string", properties.getJSONObject("date").getString("type"))
        assertEquals("number", properties.getJSONObject("days").getString("type"))
    }

    @Test
    fun listCapabilities_alarmCreateIsAlwaysGrantedAndMarksRequiredParams() {
        calendarPermissionState = BridgeDispatcher.PERMISSION_STATE_NOT_REQUESTED
        dispatch(request(BridgeDispatcher.METHOD_LIST_CAPABILITIES, "cap-3"))
        val alarm = singleResponse().getJSONArray("result").getJSONObject(1)

        assertEquals("alarm.create", alarm.getString("name"))
        assertEquals(
            listOf(BridgeDispatcher.PERMISSION_SET_ALARM),
            alarm.getJSONArray("permissions").mapStrings(),
        )
        assertEquals("granted", alarm.getString("permissionState"))

        val parameters = alarm.getJSONObject("parameters")
        val properties = parameters.getJSONObject("properties")
        assertEquals("number", properties.getJSONObject("hour").getString("type"))
        assertEquals("number", properties.getJSONObject("minute").getString("type"))
        assertEquals("string", properties.getJSONObject("message").getString("type"))
        assertEquals("string", properties.getJSONObject("date").getString("type"))
        assertEquals(
            listOf("hour", "minute"),
            parameters.getJSONArray("required").mapStrings(),
        )
    }

    @Test
    fun listCapabilities_reflectsInjectedCalendarPermissionState() {
        calendarPermissionState = BridgeDispatcher.PERMISSION_STATE_DENIED
        dispatch(request(BridgeDispatcher.METHOD_LIST_CAPABILITIES, "cap-denied"))
        val denied = singleResponse().getJSONArray("result").getJSONObject(0)
        assertEquals("denied", denied.getString("permissionState"))

        calendarPermissionState = BridgeDispatcher.PERMISSION_STATE_GRANTED
        dispatch(request(BridgeDispatcher.METHOD_LIST_CAPABILITIES, "cap-granted"))
        val granted = singleResponse().getJSONArray("result").getJSONObject(0)
        assertEquals("granted", granted.getString("permissionState"))
    }

    // ------------------------------------------------------------------
    // auth.status
    // ------------------------------------------------------------------

    @Test
    fun authStatus_returnsNullResult() {
        dispatch(request(BridgeDispatcher.METHOD_AUTH_STATUS, "auth-1"))

        val response = singleResponse()
        assertTrue(response.getBoolean("ok"))
        assertEquals("auth-1", response.getString("id"))
        assertTrue(response.isNull("result"))
        assertFalse(response.has("error"))
    }

    // ------------------------------------------------------------------
    // 未实现方法（M3/M4）
    // ------------------------------------------------------------------

    @Test
    fun unimplementedMethods_returnNativeErrorWithMethodName() {
        val methods = listOf(
            "net.complete",
            "net.embed",
            "auth.setApiKey",
            "auth.beginOAuth",
            "auth.exchange",
            "auth.revoke",
            "device.requestPermission",
            "device.invoke",
        )

        methods.forEachIndexed { index, method ->
            dispatch(request(method, "todo-$index"))
            val response = singleResponse()
            assertEquals("todo-$index", response.getString("id"))
            assertFalse("$method 必须返回 ok:false", response.getBoolean("ok"))
            assertFalse(response.has("result"))

            val error = response.getJSONObject("error")
            assertEquals("native_error", error.getString("code"))
            assertTrue(error.getString("message").contains(method))
            assertTrue(error.getString("message").contains("尚未实现（M3/M4）"))
            assertFalse(error.getBoolean("retryable"))
        }
    }

    @Test
    fun unknownMethod_isAlsoReportedAsUnimplementedNativeError() {
        dispatch(request("custom.unknown", "unknown-1"))

        val response = singleResponse()
        assertFalse(response.getBoolean("ok"))
        val error = response.getJSONObject("error")
        assertEquals("native_error", error.getString("code"))
        assertTrue(error.getString("message").contains("custom.unknown"))
    }

    // ------------------------------------------------------------------
    // 畸形消息：结构化错误或忽略，绝不崩溃
    // ------------------------------------------------------------------

    @Test
    fun rejectsProtocolVersionOtherThanOne() {
        dispatch(
            JSONObject()
                .put("v", 2)
                .put("kind", "req")
                .put("id", "v2")
                .put("method", BridgeDispatcher.METHOD_AUTH_STATUS)
                .toString(),
        )

        val response = singleResponse()
        assertEquals("v2", response.getString("id"))
        assertFalse(response.getBoolean("ok"))
        val error = response.getJSONObject("error")
        assertEquals("native_error", error.getString("code"))
        assertTrue(error.getString("message").contains("v=1"))
        assertFalse(error.getBoolean("retryable"))
    }

    @Test
    fun rejectsMissingVersion() {
        dispatch(
            JSONObject()
                .put("kind", "req")
                .put("id", "no-version")
                .put("method", BridgeDispatcher.METHOD_AUTH_STATUS)
                .toString(),
        )

        val response = singleResponse()
        assertFalse(response.getBoolean("ok"))
        assertTrue(response.getJSONObject("error").getString("message").contains("版本"))
    }

    @Test
    fun rejectsUnknownKind() {
        dispatch(
            JSONObject()
                .put("v", 1)
                .put("kind", "evt")
                .put("id", "evt-1")
                .put("event", "something")
                .toString(),
        )

        val response = singleResponse()
        assertEquals("evt-1", response.getString("id"))
        assertFalse(response.getBoolean("ok"))
        assertTrue(response.getJSONObject("error").getString("message").contains("kind"))
    }

    @Test
    fun rejectsMissingOrNonStringMethod() {
        dispatch(
            JSONObject()
                .put("v", 1)
                .put("kind", "req")
                .put("id", "no-method")
                .toString(),
        )
        assertFalse(singleResponse().getBoolean("ok"))

        dispatch(
            JSONObject()
                .put("v", 1)
                .put("kind", "req")
                .put("id", "numeric-method")
                .put("method", 42)
                .toString(),
        )
        assertFalse(singleResponse().getBoolean("ok"))
    }

    @Test
    fun ignoresMessageWithoutIdWithoutThrowing() {
        dispatcher.postMessage(
            JSONObject()
                .put("v", 1)
                .put("kind", "req")
                .put("method", BridgeDispatcher.METHOD_AUTH_STATUS)
                .toString(),
        )
        dispatcher.postMessage(
            JSONObject()
                .put("v", 1)
                .put("kind", "req")
                .put("id", "")
                .put("method", BridgeDispatcher.METHOD_AUTH_STATUS)
                .toString(),
        )
        dispatcher.postMessage(
            JSONObject()
                .put("v", 1)
                .put("kind", "req")
                .put("id", 123)
                .put("method", BridgeDispatcher.METHOD_AUTH_STATUS)
                .toString(),
        )

        assertTrue("缺 id / id 非字符串的消息无法关联响应，必须忽略", sent.isEmpty())
    }

    @Test
    fun ignoresNonJsonPayloadWithoutCrashing() {
        listOf(
            "",
            "not json",
            "{unclosed",
            "null",
            "[1,2,3]",
        ).forEach { raw ->
            dispatcher.postMessage(raw)
        }

        assertTrue("非 JSON 消息不得产生响应", sent.isEmpty())
    }

    @Test
    fun everyResponseIsParseableJsonStringWithProtocolEnvelope() {
        dispatch(request(BridgeDispatcher.METHOD_LIST_CAPABILITIES, "shape-1"))
        dispatch(request(BridgeDispatcher.METHOD_AUTH_STATUS, "shape-2"))
        dispatch(request("net.embed", "shape-3"))

        assertEquals(3, sent.size)
        sent.forEach { raw ->
            assertNotNull(raw)
            val parsed = JSONObject(raw) // 抛异常即测试失败
            assertEquals(1, parsed.getInt("v"))
            assertEquals("res", parsed.getString("kind"))
            assertTrue(parsed.getString("id").isNotBlank())
            assertTrue(parsed.has("ok"))
            if (parsed.getBoolean("ok")) {
                assertTrue(parsed.has("result"))
            } else {
                val error = parsed.getJSONObject("error")
                assertTrue(error.getString("code").isNotBlank())
                assertTrue(error.getString("message").isNotBlank())
                assertTrue(error.has("retryable"))
            }
        }
    }

    // ------------------------------------------------------------------
    // helpers
    // ------------------------------------------------------------------

    private fun request(method: String, id: String): String = JSONObject()
        .put("v", 1)
        .put("kind", "req")
        .put("id", id)
        .put("method", method)
        .toString()

    private fun dispatch(rawJson: String) {
        dispatcher.postMessage(rawJson)
    }

    private fun singleResponse(): JSONObject {
        assertEquals("期望恰好一个响应，实际 ${sent.size} 个", 1, sent.size)
        return JSONObject(sent.removeAt(0))
    }

    private fun JSONArray.mapObjects(transform: (JSONObject) -> String): List<String> =
        (0 until length()).map { transform(getJSONObject(it)) }

    private fun JSONArray.mapStrings(): List<String> =
        (0 until length()).map { getString(it) }
}
