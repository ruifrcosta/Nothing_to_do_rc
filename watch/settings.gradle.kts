// NOTHING Watch: app Wear OS do ecossistema NOTHING. Projecto Gradle à parte do telefone (Expo),
// compilado pelo workflow .github/workflows/watch.yml.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "nothing-watch"
include(":app")
