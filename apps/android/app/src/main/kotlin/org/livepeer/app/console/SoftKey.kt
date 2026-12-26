package org.livepeer.app.console
import org.livepeer.app.api.ConsoleKey
import java.security.*
import java.security.spec.ECGenParameterSpec
import android.util.Base64
object SoftKey : ConsoleKey {
    private var pair: KeyPair? = null
    override val available = true
    override fun create(): String { pair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair(); return Base64.encodeToString(pair!!.public.encoded, Base64.NO_WRAP) }
    override suspend fun sign(message: String, reason: String): String = Signature.getInstance("SHA256withECDSA").run { initSign(pair!!.private); update(message.toByteArray()); Base64.encodeToString(sign(), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING) }
    override fun delete() { pair = null }
}
