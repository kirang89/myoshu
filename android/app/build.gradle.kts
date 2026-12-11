import javax.inject.Inject

// AGP 9 compiles Kotlin itself (built-in Kotlin), so there is no separate Kotlin plugin.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

/** A build setting from a Gradle property (-P or gradle.properties) or, failing that, the environment. */
fun setting(property: String, environment: String): String? =
    providers.gradleProperty(property).orElse(providers.environmentVariable(environment)).orNull?.ifBlank { null }

// The release signing key. CI decodes it from a secret; without it, assembleRelease still builds, but
// an unsigned APK (app-release-unsigned.apk) that Android won't install. Debug builds don't use it.
val releaseKeystore = setting("kimyou.keystoreFile", "KIMYOU_KEYSTORE_FILE")

android {
    // The Kotlin package; the application id below is what Android and the Play Store know the
    // app by. They differ because "in" (of in.kirang) is a Kotlin keyword.
    namespace = "kimyou"
    // Android 17 QPR2 (37.2): Compose 1.13 needs at least 37.1.
    compileSdk = 37
    compileSdkMinor = 2

    defaultConfig {
        applicationId = "in.kirang.kimyou"
        minSdk = 29
        targetSdk = 37
        // CI sets these per release (the run number makes each versionCode higher than the last).
        versionCode = setting("kimyou.versionCode", "KIMYOU_VERSION_CODE")?.toInt() ?: 1
        versionName = setting("kimyou.versionName", "KIMYOU_VERSION_NAME") ?: "0.1.0"

        // The OAuth application registered on OGS (a Public client: its id isn't a secret). Set
        // kimyou.ogsClientId in gradle.properties.
        buildConfigField("String", "OGS_CLIENT_ID", "\"${providers.gradleProperty("kimyou.ogsClientId").getOrElse("")}\"")
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = file(releaseKeystore)
                storePassword = setting("kimyou.keystorePassword", "KIMYOU_KEYSTORE_PASSWORD")
                keyAlias = setting("kimyou.keyAlias", "KIMYOU_KEY_ALIAS")
                keyPassword = setting("kimyou.keyPassword", "KIMYOU_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            if (releaseKeystore != null) signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    // Android Lint: slower than ktlint and detekt, so it runs on demand (just lint-android), not
    // before each commit. Warnings fail it too; the checks turned off are about newer versions
    // being available, which say nothing about the code.
    lint {
        warningsAsErrors = true
        abortOnError = true
        checkDependencies = true
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
    }
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.core)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.navigation3.runtime)
    implementation(libs.androidx.navigation3.ui)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.work)
    implementation(libs.haze)
    debugImplementation(libs.androidx.compose.ui.tooling)

    testImplementation(libs.junit)
    testImplementation(libs.org.json)
}

/** Builds the web app (../webview, with Vite) into a directory the app's assets come from. */
abstract class BuildWeb @Inject constructor(private val exec: ExecOperations) : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sources: ConfigurableFileCollection

    @get:Internal
    abstract val repoDir: DirectoryProperty

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @TaskAction
    fun build() {
        // Assets are served from /assets/web/, so the files go in a web/ folder of the assets root.
        val out = outputDir.get().asFile.resolve("web")
        exec.exec {
            workingDir(repoDir.get().asFile)
            commandLine("npm", "run", "build", "--", "--outDir", out.absolutePath)
        }
    }
}

val repo = rootProject.layout.projectDirectory.dir("..")
val buildWeb = tasks.register<BuildWeb>("buildWeb") {
    repoDir.set(repo)
    sources.from(
        repo.dir("core/src"),
        repo.dir("webview"),
        repo.file("package.json"),
        repo.file("package-lock.json"),
        repo.file("vite.config.ts"),
        repo.file("tsconfig.base.json")
    )
    outputDir.set(layout.buildDirectory.dir("generated/web"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(buildWeb, BuildWeb::outputDir)
    }
}
