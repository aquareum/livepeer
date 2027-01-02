package org.livepeer.app

import android.net.Uri
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import org.livepeer.app.generated.SignInMethodName
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The main flows, against a mock-only instance (`MOCK_ONLY=1`, the dev config) at the build's instance address:
 * what a guest can do, and what a signed-in person does most.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ShotsTest {
    /** A local instance is a private address; from Android 17 the build needs this to reach it (see the debug manifest). */
    @get:Rule(order = 0)
    val localNetwork: GrantPermissionRule = GrantPermissionRule.grant("android.permission.ACCESS_LOCAL_NETWORK")

    @get:Rule(order = 1)
    val compose = createEmptyComposeRule()

    private val container get() = (InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as LivepeerApplication).container
    private var scenario: ActivityScenario<MainActivity>? = null

    /**
     * Animations off, as UI tests run: the aurora and the orb redraw every frame and would keep the screen from
     * ever settling. The app reads this as reduced motion.
     */
    @Before
    fun stillness() {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        for (scale in listOf("animator_duration_scale", "transition_animation_scale", "window_animation_scale")) {
            automation.executeShellCommand("settings put global $scale 0").close()
        }
    }

    @After
    fun close() {
        scenario?.close()
    }

    /**
     * Starts the app signed in or out. Signing in is the app's own native flow without the browser: the app starts
     * it, the test follows the mock provider's redirects to the app's callback, and the app redeems the code.
     */
    private fun launch(signedIn: Boolean) = runBlocking {
        container.account.signOut()
        if (signedIn) {
            val start = container.account.start(SignInMethodName.Email, "adam@example.test")
            container.account.finish(followToApp(start))
        }
        scenario = ActivityScenario.launch(MainActivity::class.java)
    }

    private suspend fun followToApp(start: Uri): Uri = withContext(Dispatchers.IO) {
        val http = OkHttpClient.Builder().followRedirects(false).build()
        var url = start.toString()
        var cookies = ""
        while (url.startsWith("http")) {
            http.newCall(Request.Builder().url(url).apply { if (cookies.isNotEmpty()) header("Cookie", cookies) }.build()).execute().use { response ->
                response.headers("Set-Cookie").takeIf { it.isNotEmpty() }?.let { set -> cookies = set.joinToString("; ") { it.substringBefore(';') } }
                val location = response.header("Location") ?: error("The sign-in stopped at $url")
                // The instance's own steps are relative or http; the last one is the app's own address.
                url = response.request.url.resolve(location)?.toString() ?: location
            }
        }
        Uri.parse(url)
    }

    private fun waitFor(matcher: androidx.compose.ui.test.SemanticsMatcher, seconds: Long = 15) =
        compose.waitUntilAtLeastOneExists(matcher, seconds * 1000)

    private fun tab(name: String) = compose.onAllNodes(hasText(name)).onFirst()

    private fun shot(name: String) {
        compose.waitForIdle()
        Thread.sleep(1500)
        val out = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand("screencap -p /sdcard/Pictures/ws-android-$name.png")
        android.os.ParcelFileDescriptor.AutoCloseInputStream(out).readBytes()
    }

    private fun press(matcher: androidx.compose.ui.test.SemanticsMatcher) { waitFor(matcher, 30); compose.onAllNodes(matcher).onFirst().performClick() }

    @Test
    fun pictures() {
        container.theme.set(ThemePreference.Choice.Dark)
        launch(signedIn = true)
        press(hasContentDescription("Account, ", substring = true))
        waitFor(hasContentDescription("Northlight Studio, workspace", substring = true), 30)
        shot("1-own")
        press(hasContentDescription("Northlight Studio, workspace", substring = true))
        press(hasContentDescription("working in Northlight Studio", substring = true))
        waitFor(hasContentDescription("Northlight Studio, workspace", substring = true), 30)
        shot("2-tray")
        press(hasContentDescription("Close"))
        Thread.sleep(1500)
        tab("Library").performClick()
        waitFor(hasContentDescription(", video", substring = true), 30)
        shot("3-private")
        press(hasContentDescription(", video", substring = true))
        waitFor(hasText("Share"), 30)
        shot("4-share")
        press(hasText("Share"))
        press(hasText("Stop sharing"))
        waitFor(hasText("Share"), 30)
        press(hasContentDescription("Close"))
        Thread.sleep(1500)
        press(hasText("Shared"))
        shot("5-shared")
    }
}
