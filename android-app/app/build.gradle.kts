import java.io.FileInputStream
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.aster.music"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.rushtune.musik"
        minSdk = 24
        targetSdk = 35
        versionCode = 20
        versionName = "0.4.4.4.6"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    // Pisahkan APK per arsitektur: 64-bit (arm64-v8a) dan 32-bit (armeabi-v7a).
    // Hasil: app-arm64-v8a-<build>.apk dan app-armeabi-v7a-<build>.apk.
    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a")
            isUniversalApk = false
        }
    }

    signingConfigs {
        create("release") {
            val ksPropsFile = rootProject.file("keystore.properties")
            if (ksPropsFile.exists()) {
                val props = Properties().apply {
                    FileInputStream(ksPropsFile).use { load(it) }
                }
                storeFile = file(props.getProperty("storeFile"))
                storePassword = props.getProperty("storePassword")
                keyAlias = props.getProperty("keyAlias")
                keyPassword = props.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            // Varian rilis: SIGNED (pakai keystore.properties bila ada) atau
            // UNSIGNED (-Punsigned). Nama file APK selalu berlabel jelas:
            //   app-<abi>-signed-release.apk   /   app-<abi>-unsigned-release.apk
            // (splits ABI memastikan hanya satu ABI per APK).
            val buildUnsigned = project.hasProperty("unsigned")
            val hasReleaseKey = !buildUnsigned && rootProject.file("keystore.properties").exists()
            signingConfig = when {
                buildUnsigned -> null
                hasReleaseKey -> signingConfigs.getByName("release")
                else -> signingConfigs.getByName("debug")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        // Alias eksplisit agar empat varian bisa dibangun dengan nama task jelas:
        //   assembleArm64SignedRelease, assembleArm64UnsignedRelease,
        //   assembleArm32SignedRelease, assembleArm32UnsignedRelease
        // (diperlukan karena AGP membuang kata "Unsigned" dari nama task).
        create("releaseUnsigned") {
            initWith(getByName("release"))
            // "Unsigned" di sini = build-type tanpa keystore rilis,
            // tetapi tetap ditandatangani DEBUG key agar bisa dipasang
            // sebagai APK mandiri. Tanda tangannya BERBEDA dari rilis
            // terdaftar (CN=Ruselmi) — tidak bisa menimpa instalasi
            // versi signed yang sudah terpasang (harus uninstall dulu).
            signingConfig = signingConfigs.getByName("debug")
        }
        debug {
            applicationIdSuffix = ".beta"
            isDebuggable = true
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
        compose = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    // Nama file APK eksplisit per varian (signed/unsigned) agar tidak tertukar.
    applicationVariants.all {
        val variantName = name
        outputs.all {
            val output = this as com.android.build.gradle.internal.api.ApkVariantOutputImpl
            val abi = output.getFilter(com.android.build.gradle.internal.api.ApkVariantOutputImpl.ABI) ?: "universal"
            val signedLabel = if (variantName.contains("unsigned", ignoreCase = true) || variantName == "release" && project.hasProperty("unsigned")) "unsigned" else "signed"
            output.outputFileName = "rushtune-$abi-$signedLabel-$variantName.apk"
        }
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.material)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.mediarouter)
    implementation("androidx.media:media:1.7.0")
    implementation(libs.play.services.cast.framework)

    // Media3 ExoPlayer + MediaSession (proses :audio)
    implementation(libs.androidx.media3.exoplayer)
    implementation(libs.androidx.media3.session)
    implementation(libs.androidx.media3.common)
    implementation(libs.androidx.media3.database)

    // Jetpack Compose
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.coil.compose)
}

// Sinkronisasi otomatis dari satu sumber kebenaran: ../../web-ui
tasks.register("syncWebUiAssets") {
    doLast {
        val srcDir = file("../../web-ui")
        val dstRoot = file("src/main/assets")
        val dstWeb = file("src/main/assets/web")
        if (srcDir.exists()) {
            copy {
                from(srcDir)
                into(dstRoot)
            }
            copy {
                from(srcDir)
                into(dstWeb)
            }
        }
    }
}
tasks.named("preBuild") {
    dependsOn("syncWebUiAssets")
}
