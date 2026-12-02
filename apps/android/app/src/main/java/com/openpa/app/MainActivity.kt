package com.openpa.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import com.openpa.app.bridge.BridgeDispatcher
import org.json.JSONObject

/**
 * M2 壳的主入口：一个承载 TS 内核的 WebView + Bridge 胶水。
 *
 * - assets 经 WebViewAssetLoader 以 https://appassets.androidplatform.net/assets/ 提供，
 *   不使用 file://（IndexedDB 在文件源下不可靠，M3 持久化依赖它）。
 * - TS 侧入口：assets/www/index.html；内核 bundle：assets/openpa-webview.js（Gradle 复制）。
 * - Bridge 协议 v1 的分发逻辑在 [BridgeDispatcher]，本类只负责线程切换与 WebView 注入。
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var dispatcher: BridgeDispatcher
    private val mainHandler = Handler(Looper.getMainLooper())

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        dispatcher = BridgeDispatcher(
            sendResponse = ::postBridgeResponse,
            readCalendarPermissionState = ::currentCalendarPermissionState,
        )

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest,
                ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)
            }
            addJavascriptInterface(JsBridge(dispatcher), BRIDGE_OBJECT_NAME)
        }

        setContentView(webView)
        webView.loadUrl(ENTRY_URL)
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface(BRIDGE_OBJECT_NAME)
            webView.destroy()
        }
        super.onDestroy()
    }

    /**
     * JavaBridge 线程入口。所有协议校验 / 分发在 [BridgeDispatcher] 内完成，
     * 本方法不抛异常，避免 JS 调用导致壳崩溃。
     *
     * **必须是 public 静态嵌套类**（lead 真机门修复，2026-12-02）：Chromium Java Bridge
     * 不为非 public 类注入 @JavascriptInterface 方法——原 `private inner class` 在真机
     * 报「Java bridge method can't be invoked on a non-injected object」。
     */
    class JsBridge(private val dispatcher: BridgeDispatcher) {
        @JavascriptInterface
        fun postMessage(json: String) {
            dispatcher.postMessage(json)
        }
    }

    /**
     * 切回 UI 线程执行 `window.__openpaOnBridgeMessage(<json 字符串字面量>)`。
     *
     * 必须用 JSONObject.quote 把 JSON 文本包成 JS 字符串字面量：TS 侧收到 string 后再
     * JSON.parse，直接拼裸 JSON 对象会破坏契约 §6 的传输形状。
     */
    private fun postBridgeResponse(responseJson: String) {
        val script = "window.__openpaOnBridgeMessage(" + JSONObject.quote(responseJson) + ")"
        mainHandler.post {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(script, null)
            }
        }
    }

    /** READ_CALENDAR 当前状态；M2 只读，不发起权限请求（device.requestPermission 在 M4）。 */
    private fun currentCalendarPermissionState(): String {
        if (checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED) {
            return BridgeDispatcher.PERMISSION_STATE_GRANTED
        }
        return if (shouldShowRequestPermissionRationale(Manifest.permission.READ_CALENDAR)) {
            BridgeDispatcher.PERMISSION_STATE_DENIED
        } else {
            BridgeDispatcher.PERMISSION_STATE_NOT_REQUESTED
        }
    }

    companion object {
        const val BRIDGE_OBJECT_NAME = "OpenPABridge"
        const val ENTRY_URL = "https://appassets.androidplatform.net/assets/www/index.html"
    }
}
