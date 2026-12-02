// 仓库源顺序（lead 2026-12-02 构建门裁定，M2 PRD v0.1.2）：
// google() 直连 dl.google.com 实测稳定；Maven Central 大文件下载 TLS 握手被断
// （kotlin-gradle-plugin jar 实测失败），按 M1 npmmirror 先例加阿里云镜像作回退源，
// 官方源保留在链尾兜底。镜像只影响下载路由，不改变任何依赖坐标与版本。
pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        maven("https://maven.aliyun.com/repository/gradle-plugin")
        maven("https://maven.aliyun.com/repository/public")
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven("https://maven.aliyun.com/repository/google")
        maven("https://maven.aliyun.com/repository/public")
        mavenCentral()
    }
}

rootProject.name = "openPA"
include(":app")
