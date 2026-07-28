allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")
    
    val configureNamespace = Action<Project> {
        if (plugins.hasPlugin("com.android.application") || plugins.hasPlugin("com.android.library")) {
            val android = extensions.findByName("android")
            if (android != null) {
                try {
                    val getNamespace = android.javaClass.getMethod("getNamespace")
                    val namespace = getNamespace.invoke(android)
                    if (namespace == null || (namespace is String && namespace.isEmpty())) {
                        val setNamespace = android.javaClass.getMethod("setNamespace", String::class.java)
                        val fallback = "com.founderhq." + name.replace("-", "_").replace(":", "_")
                        setNamespace.invoke(android, fallback)
                        println("Injecting namespace '$fallback' into subproject '$name'")
                    }
                } catch (e: Exception) {
                    println("Failed to inject namespace for subproject '$name': ${e.message}")
                }
            }
            
            // Clean up AndroidManifest.xml package attribute for AGP 8+ compliance
            try {
                val manifestFile = file("src/main/AndroidManifest.xml")
                if (manifestFile.exists()) {
                    var content = manifestFile.readText()
                    if (content.contains("package=")) {
                        val replaced = content.replace(Regex("""\bpackage\s*=\s*"[^"]*""""), "")
                        if (replaced != content) {
                            manifestFile.writeText(replaced)
                            println("Stripped package attribute from subproject '$name' manifest: ${manifestFile.absolutePath}")
                        }
                    }
                }
            } catch (e: Exception) {
                println("Failed to strip package attribute for subproject '$name': ${e.message}")
            }

            // Fix upi_india deprecated Registrar import
            if (name == "upi_india") {
                try {
                    val pluginFile = file("src/main/java/com/az/upi_india/UpiIndiaPlugin.java")
                    if (pluginFile.exists()) {
                        var content = pluginFile.readText()
                        if (content.contains("import io.flutter.plugin.common.PluginRegistry.Registrar;")) {
                            content = content.replace("import io.flutter.plugin.common.PluginRegistry.Registrar;", "")
                            pluginFile.writeText(content)
                            println("Stripped deprecated Registrar import from UpiIndiaPlugin.java: ${pluginFile.absolutePath}")
                        }
                    }
                } catch (e: Exception) {
                    println("Failed to patch UpiIndiaPlugin.java: ${e.message}")
                }
            }
        }
    }

    if (state.executed) {
        configureNamespace.execute(this)
    } else {
        afterEvaluate(configureNamespace)
    }
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
