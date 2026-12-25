package org.livepeer.app

import kotlinx.coroutines.runBlocking
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.livepeer.app.api.ApiTransport
import org.livepeer.app.generated.Api
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.ReportReason
import org.livepeer.app.generated.ResultReport
import org.livepeer.app.generated.ResultReportState
import org.livepeer.app.reporting.REPORT_REASONS
import org.livepeer.app.reporting.ResultReporting
import org.livepeer.app.reporting.label
import java.io.File
import java.io.IOException

/** Reporting something made here: what the person is told first, and what is sent. */
class ReportingTest {
    private val answer = File("../../../docs/mobile/fixtures/report_result.json").readText()

    /** An instance that gives one answer, or none at all with a null status. */
    private class Wire(private val status: Int?, private val body: String) : Interceptor {
        lateinit var request: Request

        override fun intercept(chain: Interceptor.Chain): Response {
            request = chain.request()
            if (status == null) throw IOException("No connection")
            return Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(status).message("").body(body.toResponseBody("application/json".toMediaType())).build()
        }

        val reporting = ResultReporting(Api(ApiTransport("http://instance.test", token = { "aqd_token" }, client = OkHttpClient.Builder().addInterceptor(this).build())), "Livepeer")
        val sent: String get() = Buffer().also { request.body?.writeTo(it) }.readUtf8()
    }

    @Test
    fun aReportNamesTheResultAndTheReason() = runBlocking {
        val wire = Wire(200, answer)
        assertTrue(wire.reporting.report("med 1/2", ReportReason.Spam, "  Pushes the same shop.  "))
        assertEquals("POST http://instance.test/api/v1/library/med%201%2F2/report", "${wire.request.method} ${wire.request.url}")
        assertEquals("""{"reason":"spam","note":"Pushes the same shop."}""", wire.sent)
    }

    @Test
    fun anEmptyNoteIsNotSent() = runBlocking {
        val wire = Wire(200, answer)
        assertTrue(wire.reporting.report("med_1", ReportReason.Other, "   "))
        assertEquals("""{"reason":"other"}""", wire.sent)
    }

    @Test
    fun aReportThatDidntArriveIsNotSaidToHave() = runBlocking {
        assertFalse(Wire(null, "").reporting.report("med_1", ReportReason.Spam, ""))
        assertFalse(Wire(404, """{"error":{"status":404,"message":"Result not found.","code":"not_found"}}""").reporting.report("med_1", ReportReason.Spam, ""))
    }

    @Test
    fun thePersonIsToldWhoCanOpenItAndForHowLong() {
        val note = Wire(200, answer).reporting.note(MediaKind.Audio)
        assertEquals("The people who run Livepeer will be able to open this audio clip and read the words it was made from, until they've decided. Your name isn't shown.", note)
        assertEquals("Report this picture", ResultReporting.title(MediaKind.Image))
    }

    @Test
    fun theAnswerDecodesAndEveryReasonReadsDifferently() {
        val report = ApiTransport.json.decodeFromString(ResultReport.serializer(), answer)
        assertEquals(MediaKind.Video, report.kind)
        assertEquals(ResultReportState.Open, report.state)
        assertEquals(REPORT_REASONS.size, REPORT_REASONS.map { it.label }.toSet().size)
    }
}
