import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.openpa.app"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "com.openpa.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = false
    }

    testOptions {
        // android.util.Log 在 JVM 单测中是 stub；返回默认值以免 BridgeDispatcher 的 Log.w 抛异常。
        unitTests.isReturnDefaultValues = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    // 仅 WebViewAssetLoader 需要；M2 不引 OkHttp / EncryptedSharedPreferences / appcompat。
    implementation("androidx.webkit:webkit:1.12.1")

    // JVM 单测使用真实 org.json，而非 Android stub。
    testImplementation("org.json:json:20240303")
    testImplementation("junit:junit:4.13.2")
}

// ---------------------------------------------------------------------------
// WebView bundle 资产同步：仓库根 dist/openpa-webview.js -> app/src/main/assets/
// 注意：本工程的 Gradle rootProject 是 apps/android（settings.gradle.kts 所在目录），
// 因此仓库根的 dist 必须用 rootProject.file("../../dist/openpa-webview.js") 解析。
// 生成物，已在仓库根 .gitignore 中忽略；dist 不存在时给出可操作的中文报错。
// ---------------------------------------------------------------------------
val webviewBundleFile = rootProject.file("../../dist/openpa-webview.js")

val verifyWebviewBundle by tasks.registering {
    group = "build"
    description = "校验 dist/openpa-webview.js 是否存在。"
    doLast {
        if (!webviewBundleFile.isFile) {
            throw GradleException(
                "缺少 dist/openpa-webview.js：请先在仓库根目录执行 `pnpm bundle:webview` 生成 WebView bundle，再重新构建。",
            )
        }
    }
}

val copyWebviewBundle by tasks.registering(Copy::class) {
    group = "build"
    description = "把 dist/openpa-webview.js 复制到 app/src/main/assets/。"
    dependsOn(verifyWebviewBundle)
    from(webviewBundleFile)
    into(layout.projectDirectory.dir("src/main/assets"))
    rename { "openpa-webview.js" }
}

tasks.named("preBuild").configure {
    dependsOn(copyWebviewBundle)
}
