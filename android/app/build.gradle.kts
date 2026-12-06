import javax.inject.Inject

// AGP 9 compiles Kotlin itself (built-in Kotlin), so there is no separate Kotlin plugin.
plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "in.kirang.kimyou"
    compileSdk = 37

    defaultConfig {
        applicationId = "in.kirang.kimyou"
        minSdk = 29
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

dependencies {
    implementation(libs.androidx.activity)
    implementation(libs.androidx.core)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.work)
}

/** Builds the web app (../web, with Vite) into a directory the app's assets come from. */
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
        repo.dir("web"),
        repo.file("package.json"),
        repo.file("package-lock.json"),
        repo.file("vite.config.ts"),
        repo.file("tsconfig.json"),
    )
    outputDir.set(layout.buildDirectory.dir("generated/web"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(buildWeb, BuildWeb::outputDir)
    }
}
