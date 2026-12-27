plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val kioskStartUrl: String =
    (project.findProperty("KIDSAFE_TV_URL") as String?)
        ?: System.getenv("KIDSAFE_TV_URL")
        ?: "https://t-limited.pages.dev/tv"

android {
    namespace = "com.kidsafetv.kiosk"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.kidsafetv.kiosk"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "KIDSAFE_TV_URL", "\"$kioskStartUrl\"")
    }

    signingConfigs {
        val ksPath = System.getenv("KIDSAFE_KEYSTORE_PATH")
        val ksPass = System.getenv("KIDSAFE_KEYSTORE_PASS")
        val keyAlias = System.getenv("KIDSAFE_KEY_ALIAS") ?: "kidsafetv"
        val keyPass = System.getenv("KIDSAFE_KEY_PASS") ?: ksPass

        if (!ksPath.isNullOrBlank() && !ksPass.isNullOrBlank() && file(ksPath).exists()) {
            create("release") {
                storeFile = file(ksPath)
                storePassword = ksPass
                this.keyAlias = keyAlias
                this.keyPassword = keyPass
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            signingConfig = signingConfigs.findByName("release")
                ?: signingConfigs.getByName("debug")
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    packaging {
        resources {
            excludes += listOf(
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/*.kotlin_module",
            )
        }
    }
}

dependencies {
    // Không kéo AppCompat/Compose/Material để giữ file APK siêu nhẹ (~1.5 - 2 MB)
    // và khởi động tức thì trên Android TV Box RAM 2GB (Onn 4K, Xiaomi TV Stick 4K).
}
