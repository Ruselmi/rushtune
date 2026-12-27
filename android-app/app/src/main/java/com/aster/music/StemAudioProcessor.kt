package com.aster.music

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Real-time stereo Mid/Side + 3-band Butterworth IIR PCM processor for ExoPlayer.
 * - Zero overhead bypass when all stems are at 100%.
 * - Mid vocal band (230Hz-4200Hz) isolates/attenuates center-panned vocals (AI Karaoke).
 * - Low band (<230Hz) controls bass & kick punch.
 * - Side mid band (230Hz-4200Hz) controls panned guitars/piano/keys.
 * - High band (>4200Hz) controls drums/cymbals/hi-hats/air.
 */
@OptIn(UnstableApi::class)
class StemAudioProcessor : BaseAudioProcessor() {

    @Volatile var vocalPct: Int = 100
    @Volatile var guitarPct: Int = 100
    @Volatile var bassPct: Int = 100
    @Volatile var drumPct: Int = 100

    private class Biquad {
        var b0 = 1f; var b1 = 0f; var b2 = 0f
        var a1 = 0f; var a2 = 0f
        var x1 = 0f; var x2 = 0f
        var y1 = 0f; var y2 = 0f

        fun reset() {
            x1 = 0f; x2 = 0f; y1 = 0f; y2 = 0f
        }

        fun setLowPass(sampleRate: Double, freq: Double) {
            val q = 1.0 / sqrt(2.0)
            val w0 = 2.0 * PI * freq / sampleRate
            val cosW0 = cos(w0)
            val sinW0 = sin(w0)
            val alpha = sinW0 / (2.0 * q)
            val a0 = 1.0 + alpha
            b0 = ((1.0 - cosW0) / 2.0 / a0).toFloat()
            b1 = ((1.0 - cosW0) / a0).toFloat()
            b2 = ((1.0 - cosW0) / 2.0 / a0).toFloat()
            a1 = (-2.0 * cosW0 / a0).toFloat()
            a2 = ((1.0 - alpha) / a0).toFloat()
        }

        fun setHighPass(sampleRate: Double, freq: Double) {
            val q = 1.0 / sqrt(2.0)
            val w0 = 2.0 * PI * freq / sampleRate
            val cosW0 = cos(w0)
            val sinW0 = sin(w0)
            val alpha = sinW0 / (2.0 * q)
            val a0 = 1.0 + alpha
            b0 = ((1.0 + cosW0) / 2.0 / a0).toFloat()
            b1 = (-(1.0 + cosW0) / a0).toFloat()
            b2 = ((1.0 + cosW0) / 2.0 / a0).toFloat()
            a1 = (-2.0 * cosW0 / a0).toFloat()
            a2 = ((1.0 - alpha) / a0).toFloat()
        }

        fun process(x: Float): Float {
            val y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x
            y2 = y1; y1 = y
            return y
        }
    }

    private val midLpLow = Biquad()
    private val midHpHigh = Biquad()

    private val sideLpLow = Biquad()
    private val sideHpHigh = Biquad()

    fun setStems(vocal: Int, guitar: Int, bass: Int, drum: Int) {
        vocalPct = vocal.coerceIn(0, 200)
        guitarPct = guitar.coerceIn(0, 200)
        bassPct = bass.coerceIn(0, 200)
        drumPct = drum.coerceIn(0, 200)
    }

    fun isBypass(): Boolean =
        vocalPct == 100 && guitarPct == 100 && bassPct == 100 && drumPct == 100

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT || inputAudioFormat.channelCount != 2) {
            return AudioProcessor.AudioFormat.NOT_SET
        }
        val sr = inputAudioFormat.sampleRate.toDouble().coerceAtLeast(8000.0)
        midLpLow.setLowPass(sr, 230.0)
        midHpHigh.setHighPass(sr, 4200.0)

        sideLpLow.setLowPass(sr, 230.0)
        sideHpHigh.setHighPass(sr, 4200.0)

        resetFilters()
        return inputAudioFormat
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val remaining = inputBuffer.remaining()
        if (remaining == 0) return

        if (isBypass() || inputAudioFormat.channelCount != 2) {
            val out = replaceOutputBuffer(remaining)
            out.put(inputBuffer)
            out.flip()
            return
        }

        val frameCount = remaining / 4
        val out = replaceOutputBuffer(frameCount * 4)

        val vG = vocalPct / 100f
        val gG = guitarPct / 100f
        val bG = bassPct / 100f
        val dG = drumPct / 100f
        val midLowGain = bG * 0.85f + dG * 0.15f

        for (i in 0 until frameCount) {
            val l = inputBuffer.short.toFloat()
            val r = inputBuffer.short.toFloat()

            val mid = (l + r) * 0.5f
            val side = (l - r) * 0.5f

            val midLow = midLpLow.process(mid)
            val midRest = mid - midLow
            val midHigh = midHpHigh.process(midRest)
            val midVocal = midRest - midHigh

            val sideLow = sideLpLow.process(side)
            val sideRest = side - sideLow
            val sideHigh = sideHpHigh.process(sideRest)
            val sideMid = sideRest - sideHigh

            val outMid = midLow * midLowGain + midVocal * vG + midHigh * dG
            val outSide = sideLow * bG + sideMid * gG + sideHigh * dG

            val outL = (outMid + outSide).coerceIn(-32768f, 32767f).toInt().toShort()
            val outR = (outMid - outSide).coerceIn(-32768f, 32767f).toInt().toShort()

            out.putShort(outL)
            out.putShort(outR)
        }
        // Discard any odd trailing bytes if present
        if (inputBuffer.hasRemaining()) {
            inputBuffer.position(inputBuffer.limit())
        }
        out.flip()
    }

    override fun onFlush() {
        resetFilters()
    }

    override fun onReset() {
        resetFilters()
    }

    private fun resetFilters() {
        midLpLow.reset(); midHpHigh.reset()
        sideLpLow.reset(); sideHpHigh.reset()
    }
}
