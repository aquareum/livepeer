package org.livepeer.app

import org.livepeer.app.account.MoneyShown
import org.livepeer.app.api.ApiError
import org.livepeer.app.api.ApiTransport
import org.livepeer.app.chat.canRetry
import org.livepeer.app.generated.Api
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationFailureCode
import org.livepeer.app.generated.GenerationInputRole
import org.livepeer.app.generated.GenerationState
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Quote
import org.livepeer.app.generated.StudioMedium
import org.livepeer.app.studio.StudioModel
import org.livepeer.app.studio.StudioState
import org.livepeer.app.studio.inputStill
import org.livepeer.app.studio.named
import org.livepeer.app.studio.takes
import org.livepeer.app.studio.wants
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.builtins.ListSerializer
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException

/** The studio as the instance describes it, what the phone offers of it, and its quotes. */
class StudioTest {
    private fun <T> fixture(name: String, serializer: DeserializationStrategy<T>): T =
        ApiTransport.json.decodeFromString(serializer, File("../../../docs/mobile/fixtures/$name.json").readText())

    private val mediums get() = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer()))
    private fun item(id: String, kind: MediaKind) = fixture("search_library", ListSerializer(MediaItem.serializer())).first().copy(id = id, kind = kind)

    @Test
    fun thePhoneOffersEveryModeTheInstanceDoes() {
        assertEquals(listOf(MediaKind.Video, MediaKind.Image, MediaKind.Audio), mediums.map { it.kind })
        val video = StudioState(loading = false, mediums = mediums)
        assertEquals(listOf("frames", "references", "edit"), video.modes.map { it.value })
        assertEquals(StudioState(loading = false, mediums = mediums, kind = MediaKind.Audio).modes.map { it.value }, listOf("music", "voice"))
    }

    @Test
    fun aModeSaysWhatItTakes() {
        val state = StudioState(loading = false, mediums = mediums)
        // Frames works from words alone, and runs another capability once it has a frame.
        assertEquals(listOf(GenerationInputRole.FirstFrame, GenerationInputRole.LastFrame), state.slots.map { it.role })
        assertEquals(null, state.missing)
        assertEquals("text-to-video", state.app)
        val picture = item("med_a", MediaKind.Image)
        val framed = state.copy(drafts = mapOf(MediaKind.Video to state.withInput(1, picture)))
        assertEquals("image-to-video", framed.app)
        assertEquals(listOf(null, picture), framed.draft.inputs)
        assertEquals("text-to-video", framed.copy(drafts = mapOf(MediaKind.Video to framed.withInput(1, null))).app)
    }

    @Test
    fun aModeThatNeedsAnInputWaitsForIt() {
        val start = StudioState(loading = false, mediums = mediums)
        val edit = start.copy(drafts = mapOf(MediaKind.Video to start.fresh(MediaKind.Video).copy(mode = "edit", prompt = "Make it night")))
        assertEquals("a source video", edit.missing?.named)
        assertEquals("video", edit.slots.first().wants)
        assertFalse(edit.slots.first().takes(item("med_a", MediaKind.Image)))
        assertTrue(edit.slots.first().takes(item("med_b", MediaKind.Video)))
        val filled = edit.copy(drafts = mapOf(MediaKind.Video to edit.withInput(0, item("med_b", MediaKind.Video))))
        assertEquals(null, filled.missing)
        // Offered, it waits for the video's price too, and is on again when reading the price failed, to ask once more.
        val offered = filled.copy(mediums = mediums.map { medium -> medium.copy(modes = medium.modes.map { it.copy(available = true) }) })
        assertFalse(offered.ready)
        assertTrue(offered.copy(quoted = fixture("quote_generation", Quote.serializer())).ready)
        assertTrue(offered.copy(error = "The price couldn’t be read.").ready)
        // A file on its way holds Generate too.
        assertFalse(filled.copy(sending = 1).ready)
        // A slot the mode doesn't have changes nothing.
        assertEquals(filled.draft, filled.withInput(5, item("med_c", MediaKind.Image)))
    }

    @Test
    fun aGenerationCarriesWhatItWasMadeFrom() {
        val made = fixture("get_generation_with_inputs", Generation.serializer())
        assertEquals(2, made.request.references?.size)
        assertEquals(listOf(GenerationInputRole.Reference, GenerationInputRole.Reference), made.inputs.map { it.role })
        assertEquals("/showcase/poster.webp", made.inputStill)
        assertEquals(null, fixture("get_generation", Generation.serializer()).inputStill)
    }

    @Test
    fun aFreshDraftTakesEachMediumsFirstSettings() {
        val state = StudioState(loading = false, mediums = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer())))
        val video = state.fresh(MediaKind.Video)
        assertEquals("16:9", video.aspect)
        assertEquals(5.0, video.durationSeconds)
        assertEquals("720p", video.resolution)
        assertEquals(null, state.fresh(MediaKind.Image).durationSeconds)
    }

    @Test
    fun wordsOpenedBeforeTheStudioLoadsGetItsDefaults() {
        val early = StudioState().let { it.copy(drafts = mapOf(MediaKind.Video to it.fresh(MediaKind.Video).copy(prompt = "A paper boat"))) }
        assertEquals("", early.draft.mode)
        val loaded = early.copy(loading = false, mediums = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer()))).settled()
        assertEquals("frames", loaded.draft.mode)
        assertEquals(5.0, loaded.draft.durationSeconds)
        assertEquals("A paper boat", loaded.draft.prompt)
    }

    @Test
    fun aMediumTheInstanceDoesntOfferOpensOneItDoes() {
        val mediums = fixture("list_studio_mediums", ListSerializer(StudioMedium.serializer())).filter { it.kind != MediaKind.Video }
        val loaded = StudioState().loaded(mediums)
        assertEquals(MediaKind.Image, loaded.kind)
        assertEquals("create", loaded.draft.mode)
        assertEquals(MediaKind.Audio, StudioState(kind = MediaKind.Audio).loaded(mediums).kind)
    }

    @Test
    fun aQuoteIsCreditsAndWhetherTheBalanceCoversThem() {
        val quote = fixture("quote_generation", Quote.serializer())
        assertEquals(55.0, quote.credits, 0.0)
        assertTrue(quote.affordable)
        assertFalse(quote.approximate)
    }

    @Test
    fun aDraftTheBalanceDoesntCoverIsShort() {
        val quote = Quote(credits = 4.0, approximate = false, affordable = true)
        val start = StudioState(loading = false, mediums = mediums, kind = MediaKind.Image, quoted = quote)
        val three = start.copy(drafts = mapOf(MediaKind.Image to start.draft.copy(variants = 3)))
        assertEquals(12.0, three.cost)
        assertFalse(three.short(12.0))
        // The instance prices one; how many is checked here.
        assertTrue(three.short(11.0))
        assertTrue(start.copy(quoted = quote.copy(affordable = false)).short(100.0))
        // Nothing is said before the price or the balance is known.
        assertFalse(start.copy(quoted = null).short(0.0))
        assertFalse(three.short(null))
        // What is said under the button: the numbers when they are the reason, and none when they aren't.
        assertEquals("You have 11 credits. This needs 12.", three.shortfall(11.9))
        assertEquals("You have 1 credit. This needs 4.", start.shortfall(1.0))
        // Where the owner pays, the same in dollars.
        val dollars = MoneyShown(100.0)
        assertEquals("You have $0.11. This needs $0.12.", three.shortfall(11.0, dollars))
        assertEquals("Your budget can’t pay for this right now.", three.shortfall(100.0, dollars))
        assertEquals("Your credits can’t pay for this right now.", start.copy(quoted = quote.copy(affordable = false)).shortfall(100.0))
        // In a workspace: a person's own limit, and a member who isn't told its balance.
        val limited = three.copy(quoted = quote.copy(limitLeft = 10.0))
        assertTrue(limited.short(null))
        assertEquals("You have $0.10 left of your monthly limit. Ask an owner or admin to raise it.", limited.shortfall(null, dollars, withheldBy = "Northlight Studio"))
        assertEquals("You’ve reached your monthly limit. Ask an owner or admin to raise it.", three.copy(quoted = quote.copy(limitLeft = 0.0)).shortfall(100.0))
        assertEquals("Northlight Studio doesn’t have enough left for this. Ask its owner to add more.", three.shortfall(null, withheldBy = "Northlight Studio"))
    }

    @Test
    fun aRefusalIsShownInTheInstancesWords() {
        for ((status, code, message) in listOf(
            Triple(402, "insufficient_credits", "That costs 55 credits and you have 12."),
            Triple(429, "too_many_in_progress", "Four are already being made. Wait for one to finish."),
            Triple(503, "not_available", "This isn’t available right now."),
            Triple(400, "input_wrong_kind", "That picture can't be used here."),
        )) assertEquals(message, StudioModel.words(ApiError(status, message, code)))
        // Anything else is not the person's to read.
        val generic = "That didn’t start. Nothing was charged — try again."
        assertEquals(generic, StudioModel.words(ApiError(500, "upstream timeout", null)))
        assertEquals(generic, StudioModel.words(ApiError(409, "Not the person's words.", "another_code")))
        assertEquals(generic, StudioModel.words(IOException("offline")))
    }

    @Test
    fun tryAgainIsOfferedUnlessSomethingElseIsNeededFirst() {
        val failed = fixture("get_generation_failed", Generation.serializer())
        assertTrue(failed.canRetry)
        assertTrue(fixture("cancel_generation", Generation.serializer()).canRetry)
        assertFalse(failed.copy(failure = failed.failure!!.copy(code = GenerationFailureCode.InsufficientCredits)).canRetry)
        assertFalse(failed.copy(failure = failed.failure.copy(code = GenerationFailureCode.AccountPaused)).canRetry)
        assertFalse(fixture("get_generation", Generation.serializer()).canRetry)
    }

    @Test
    fun openWorkGoesFirstUnderItsOwnMedium() {
        val open = fixture("list_generations_open", ListSerializer(Generation.serializer()))
        val done = fixture("get_generation", Generation.serializer()).copy(id = "done", state = GenerationState.Succeeded)
        val found = StudioState(made = mapOf(MediaKind.Video to listOf(done))).withOpen(open)
        assertEquals(open.filter { it.request.kind == MediaKind.Image }.map { it.id }, found.made[MediaKind.Image]?.map { it.id })
        assertEquals(open.filter { it.request.kind == MediaKind.Video }.map { it.id } + "done", found.made[MediaKind.Video]?.map { it.id })
        // Asked again, nothing is shown twice.
        assertEquals(found, found.withOpen(open))
    }

    @Test
    fun aGenerationThatEndedStaysEnded() {
        val cancelled = fixture("cancel_generation", Generation.serializer())
        val state = StudioState(made = mapOf(MediaKind.Image to listOf(cancelled)))
        // A read that left before the cancel and arrived after it.
        assertEquals(state, state.settled(listOf(cancelled.copy(state = GenerationState.Queued, failure = null))))
    }

    /** An instance that answers each request in turn, keeping what was asked. */
    private class Wire(vararg val answers: Pair<Int, String>) : Interceptor {
        val asked = mutableListOf<String>()
        val bodies = mutableListOf<String>()

        @Synchronized
        override fun intercept(chain: Interceptor.Chain): Response {
            val request = chain.request()
            asked += "${request.method} ${request.url.encodedPath}${request.url.encodedQuery?.let { "?$it" }.orEmpty()}"
            bodies += Buffer().also { request.body?.writeTo(it) }.readUtf8()
            val (status, body) = answers.getOrElse(asked.lastIndex) { error("Nothing to answer ${asked.last()} with") }
            return Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(status).message("")
                .body(body.toResponseBody("application/json".toMediaType())).build()
        }

        fun studio() = StudioModel(Api(ApiTransport("http://instance.test", token = { "aqd_token" }, client = OkHttpClient.Builder().addInterceptor(this).build())))
    }

    private fun raw(name: String) = File("../../../docs/mobile/fixtures/$name.json").readText()
    private fun refusal(status: Int, code: String, message: String) = status to """{"error":{"status":$status,"message":"$message","code":"$code"}}"""
    private val openImage get() = fixture("list_generations_open", ListSerializer(Generation.serializer())).first()

    @Test
    fun cancellingShowsTheAnswer() = runBlocking {
        val wire = Wire(200 to raw("list_generations_open"), 200 to raw("cancel_generation"))
        val studio = wire.studio().apply { findOpen() }
        studio.cancel(openImage)
        assertEquals(listOf("GET /api/v1/generations?open=true", "POST /api/v1/generations/${openImage.id}/cancel"), wire.asked)
        val shown = studio.state.value.made.getValue(MediaKind.Image).first { it.id == openImage.id }
        assertEquals(GenerationFailureCode.Cancelled, shown.failure?.code)
    }

    @Test
    fun oneThatStartedInTheMeantimeIsReadAgain() = runBlocking {
        val running = ApiTransport.json.encodeToString(Generation.serializer(), openImage.copy(state = GenerationState.Running))
        val wire = Wire(200 to raw("list_generations_open"), refusal(409, "already_started", "It has started."), 200 to running)
        val studio = wire.studio().apply { findOpen() }
        studio.cancel(openImage)
        assertEquals("GET /api/v1/generations/${openImage.id}", wire.asked.last())
        assertEquals(GenerationState.Running, studio.state.value.made.getValue(MediaKind.Image).first { it.id == openImage.id }.state)
    }

    @Test
    fun aCancelThatDidntArriveChangesNothing() = runBlocking {
        val wire = Wire(200 to raw("list_generations_open"), refusal(404, "not_found", "Gone."))
        val studio = wire.studio().apply { findOpen() }
        val before = studio.state.value
        studio.cancel(openImage)
        assertEquals(before, studio.state.value)
    }

    @Test
    fun tryingAgainTakesTheFailedOnesPlace() = runBlocking {
        val failed = fixture("get_generation_failed", Generation.serializer())
        val fresh = openImage.copy(id = "gen_fresh", request = failed.request)
        // Shown while it was in flight, then read as failed.
        val wire = Wire(
            200 to raw("list_generations_open"), 200 to raw("get_generation_failed"),
            200 to ApiTransport.json.encodeToString(Generation.serializer(), fresh), refusal(429, "too_many_in_progress", "Four are already being made."),
        )
        val studio = wire.studio().apply { findOpen() }
        studio.cancel(failed)
        val before = studio.state.value.made.getValue(MediaKind.Image).map { it.id }
        assertTrue(studio.retry(failed))
        assertEquals(before.map { if (it == failed.id) "gen_fresh" else it }, studio.state.value.made.getValue(MediaKind.Image).map { it.id })
        assertEquals("POST /api/v1/generations", wire.asked.last())
        assertTrue(wire.bodies.last().contains("\"prompt\":\"${failed.request.prompt}\""))
        // Refused: it says why, and leaves what is there.
        assertFalse(studio.retry(failed))
        assertEquals("Four are already being made.", studio.state.value.error)
        // One that needs something else first is never asked for.
        assertFalse(studio.retry(failed.copy(failure = failed.failure!!.copy(code = GenerationFailureCode.AccountPaused))))
        assertEquals(4, wire.asked.size)
    }

    @Test
    fun aSecondTapOnTryAgainStartsNothing() = runBlocking {
        val failed = fixture("get_generation_failed", Generation.serializer())
        val wire = Wire(200 to raw("get_generation_failed"), 200 to raw("get_generation_failed"))
        val studio = wire.studio()
        val taps = coroutineScope { listOf(async { studio.retry(failed) }, async { studio.retry(failed) }).awaitAll() }
        assertEquals(listOf(true, false), taps)
        assertEquals(1, wire.asked.size)
    }

    @Test
    fun variantsThatStartedAreKeptWhenAnotherIsRefused() = runBlocking {
        val started = ApiTransport.json.encodeToString(Generation.serializer(), openImage)
        val wire = Wire(200 to raw("list_studio_mediums"), 200 to raw("quote_generation"), 200 to started, refusal(429, "too_many_in_progress", "Four are already being made."))
        val studio = wire.studio().apply { load() }
        studio.choose(MediaKind.Image)
        studio.setDraft(studio.state.value.draft.copy(prompt = "A lighthouse in fog", variants = 2))
        assertTrue(studio.generate())
        assertEquals(listOf(openImage.id), studio.state.value.results.map { it.id })
        assertEquals("Four are already being made.", studio.state.value.error)
        assertFalse(studio.state.value.generating)
    }

    @Test
    fun oneThatEndedIsNeverAskedAboutAgain() = runBlocking {
        val open = fixture("list_generations_open", ListSerializer(Generation.serializer())).take(1)
        val wire = Wire(200 to ApiTransport.json.encodeToString(ListSerializer(Generation.serializer()), open), 200 to raw("cancel_generation"))
        val studio = wire.studio().apply { findOpen() }
        studio.follow()
        assertEquals(2, wire.asked.size)
        studio.follow()
        assertEquals(2, wire.asked.size)
    }
}
