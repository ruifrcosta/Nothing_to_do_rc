import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Versão em watch/versao.properties. O versionCode vem da versão (1.2.3 dá 401002003): o prefixo 4
// mantém os números do relógio sempre acima dos do telefone, como pede a Play Store para várias APK na mesma ficha.
val versao = Properties().apply { rootProject.file("versao.properties").inputStream().use { load(it) } }
val nomeVersao: String = versao.getProperty("versionName", "1.0.0")
val codigoVersao: Int = nomeVersao.split(".").map { it.toIntOrNull() ?: 0 }.let { p ->
    400_000_000 + p.getOrElse(0) { 0 } * 1_000_000 + p.getOrElse(1) { 0 } * 1_000 + p.getOrElse(2) { 0 }
}

// Assinatura: o Wear OS só liga o relógio ao telefone quando as duas apps têm o mesmo nome de pacote
// e a mesma chave. Com os segredos NOTHING_KEYSTORE* usa a chave de lançamento do responsável;
// sem eles usa a chave de depuração do template Expo (app/nothing-debug.keystore), a mesma do telefone.
val chaveLancamento: String? = System.getenv("NOTHING_KEYSTORE")?.takeIf { it.isNotBlank() }
val chaveDepuracao = file("nothing-debug.keystore")

android {
    namespace = "com.osam.nothing.watch"
    compileSdk = 35

    defaultConfig {
        // Igual à app do telefone (app.json): é o que liga os dois aparelhos pela Data Layer.
        applicationId = "com.osam.nothingapp"
        minSdk = 30
        targetSdk = 35
        versionCode = codigoVersao
        versionName = nomeVersao
    }

    signingConfigs {
        create("nothing") {
            if (chaveLancamento != null) {
                storeFile = file(chaveLancamento)
                storePassword = System.getenv("NOTHING_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("NOTHING_KEY_ALIAS")
                keyPassword = System.getenv("NOTHING_KEY_PASSWORD")
            } else if (chaveDepuracao.exists()) {
                storeFile = chaveDepuracao
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            } else {
                // Sem nenhuma das duas: chave de depuração desta máquina. Compila, mas não liga ao telefone.
                val local = File(System.getProperty("user.home"), ".android/debug.keystore")
                storeFile = local
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("nothing")
        }
        release {
            // Sem R8 de propósito: a app é pequena e assim evita-se perder classes usadas por reflexão.
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("nothing")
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
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.wear.compose.material)
    implementation(libs.wear.compose.foundation)
    implementation(libs.wear.compose.navigation)

    implementation(libs.wear.tiles)
    implementation(libs.wear.protolayout)
    implementation(libs.wear.protolayout.material)
    implementation(libs.wear.protolayout.expression)
    implementation(libs.wear.complications.data.source.ktx)

    implementation(libs.play.services.wearable)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.guava)
}
