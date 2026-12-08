plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
android {
    namespace = "com.globalmoney.uae.demo"
    compileSdk = 35
    buildToolsVersion = "34.0.0"
    defaultConfig {
        applicationId = "com.globalmoney.uae.premium"
        minSdk = 26
        targetSdk = 35
        versionCode = 51
        versionName = "2.6.4"
        val apiUrl = providers.gradleProperty("API_BASE_URL").orElse("https://global-money-uae-staging-api.onrender.com").get()
        require(
            apiUrl.matches(Regex("https://[A-Za-z0-9.-]+(:[0-9]+)?")) ||
            apiUrl == "http://127.0.0.1:3129"
        ) { "Invalid API origin" }
        buildConfigField("String", "API_BASE_URL", "\"$apiUrl\"")
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("release") {
            storeFile = file(
                System.getProperty("user.home") +
                "/GM-RELEASE-KEY/global-money-uae-release.p12"
            )
            storePassword = System.getenv("GM_RELEASE_PASSWORD")
            keyAlias = "globalmoneyuae"
            keyPassword = System.getenv("GM_RELEASE_PASSWORD")
            storeType = "PKCS12"
        }
    }

    buildTypes {
        getByName("release") {
            buildConfigField(
                "String", "API_BASE_URL",
                "\"https://global-money-uae-staging-204.onrender.com\""
            )

            signingConfig = signingConfigs.getByName("release")
            isDebuggable = false
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )

        }

        getByName("debug") {
            applicationIdSuffix = ".preview"
            val debugApi = providers.gradleProperty("API_BASE_URL")
                .orElse("https://global-money-uae-staging-204.onrender.com").get()

            buildConfigField("String", "API_BASE_URL", "\"$debugApi\"")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    lint { abortOnError = true }
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }
}
dependencies {
    implementation("com.google.zxing:core:3.5.3")
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")
    androidTestImplementation(platform("androidx.compose:compose-bom:2024.12.01"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
