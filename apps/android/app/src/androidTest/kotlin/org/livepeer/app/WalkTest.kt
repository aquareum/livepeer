package org.livepeer.app

import android.net.Uri
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performTextInput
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
class WalkTest {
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


    private val out = java.io.File(InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null), "shots").apply { mkdirs() }
    private fun shot(name: String) { compose.waitForIdle(); Thread.sleep(1500); InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot().compress(android.graphics.Bitmap.CompressFormat.PNG, 100, java.io.File(out, "$name.png").outputStream()) }
    private fun theme(dark: Boolean) { InstrumentationRegistry.getInstrumentation().runOnMainSync { container.theme.set(if (dark) org.livepeer.app.ThemePreference.Choice.Dark else org.livepeer.app.ThemePreference.Choice.Light) } }
    private fun both(name: String) { theme(true); shot("$name-dark"); theme(false); shot("$name-light"); theme(true) }
    private fun click(m: androidx.compose.ui.test.SemanticsMatcher) { waitFor(m, 60); compose.onAllNodes(m).onFirst().performClick() }

    @Test
    fun chat() {
        launch(signedIn = true)
        waitFor(hasContentDescription("Describe what you want to make"), 90)
        compose.onNode(hasContentDescription("Describe what you want to make")).performTextReplacement("Write three lines for a rainy chase")
        click(hasContentDescription("Send"))
        waitFor(hasContentDescription("Report this reply"), 120)
        both("chat-reply-flag")
        click(hasContentDescription("Report this reply"))
        waitFor(hasText("the message it answers", substring = true), 30)
        click(hasText("Hateful or harassing"))
        both("reply-report")
        compose.onNode(hasText("Send report")).performScrollTo().performClick()
        waitFor(hasText("Thanks.", substring = true), 60)
        both("reply-report-sent")
    }

    @Test
    fun console() {
        launch(signedIn = true)
        val session = container.console.session
        runBlocking {
            val start = withContext(Dispatchers.Main) { session.start(SignInMethodName.Email, "sam@example.test")!! }
            val end = followToApp(Uri.parse(start))
            withContext(Dispatchers.Main) { session.finish(end.queryParameterNames.associateWith { end.getQueryParameter(it)!! }); session.present() }
        }
        click(hasText("Reports"))
        waitFor(hasText("Picture"), 90)
        both("console-reports-all")
        click(hasText("It insulted my crew", substring = true))
        waitFor(hasText("The reply"), 30)
        both("console-reply")
        compose.onNode(hasText("Close the report")).performScrollTo().performClick()
        waitFor(hasText("Close this report?"), 30)
        both("console-reply-close")
        compose.onAllNodes(hasText("Close the report")).let { it[it.fetchSemanticsNodes().size - 1].performClick() }
        waitFor(hasText("Closed"), 60)
        both("console-reply-closed")
        click(hasContentDescription("Back"))
        click(hasText("Picture"))
        waitFor(hasText("Show the picture"), 30)
        both("console-result")
        compose.onNode(hasText("Show the picture")).performScrollTo().performClick()
        waitFor(hasContentDescription("The reported picture"), 60)
        Thread.sleep(4000)
        both("console-result-shown")
        compose.onNode(hasText("Delete it")).performScrollTo().performClick()
        waitFor(hasText("Delete this picture?"), 30)
        both("console-result-delete")
        compose.onAllNodes(hasText("Delete it")).let { it[it.fetchSemanticsNodes().size - 1].performClick() }
        waitFor(hasText("Deleted"), 60)
        shot("console-result-deleted-dark")
    }
}
