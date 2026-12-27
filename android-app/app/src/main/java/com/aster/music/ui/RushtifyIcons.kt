package com.aster.music.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/**
 * Clean vector icons (viewBox 24x24, round stroke) matching RushTune web-ui/icons.js.
 */
object RushtifyIcons {
    private data class P(val d: String, val fill: Boolean, val stroke: Boolean, val w: Float)

    private fun icon(name: String, vararg paths: P): ImageVector =
        ImageVector.Builder(
            name = name, defaultWidth = 24.dp, defaultHeight = 24.dp,
            viewportWidth = 24f, viewportHeight = 24f
        ).apply {
            for (p in paths) {
                addPath(
                    pathData = addPathNodes(p.d),
                    fill = if (p.fill) SolidColor(Color.Black) else null,
                    stroke = if (p.stroke) SolidColor(Color.Black) else null,
                    strokeLineWidth = p.w,
                    strokeLineCap = StrokeCap.Round,
                    strokeLineJoin = StrokeJoin.Round
                )
            }
        }.build()

    private fun p(d: String, fill: Boolean = false, stroke: Boolean = true, w: Float = 2f) = P(d, fill, stroke, w)

    val Home: ImageVector by lazy {
        icon("home",
            p("M3 9 L12 2 L21 9 V20 A2 2 0 0 1 19 22 H5 A2 2 0 0 1 3 20 Z"),
            p("M9 22 V12 H15 V22")
        )
    }
    val Search: ImageVector by lazy {
        icon("search",
            p("M3,11 a8,8 0 1,0 16,0 a8,8 0 1,0 -16,0 Z"),
            p("M21 21 L16.7 16.7")
        )
    }
    val Sparkles: ImageVector by lazy {
        icon("sparkles",
            p("M12 3 L13.9 8.8 A2 2 0 0 0 15.2 10.1 L21 12 L15.2 13.9 A2 2 0 0 0 13.9 15.2 L12 21 L10.1 15.2 A2 2 0 0 0 8.8 13.9 L3 12 L8.8 10.1 A2 2 0 0 0 10.1 8.8 Z")
        )
    }
    val Heart: ImageVector by lazy {
        icon("heart",
            p("M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z")
        )
    }
    val HeartFilled: ImageVector by lazy {
        icon("heart_filled",
            p("M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z", fill = true)
        )
    }
    val Settings: ImageVector by lazy {
        icon("settings",
            p("M9,12 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0 Z"),
            p("M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z")
        )
    }
    val Play: ImageVector by lazy {
        icon("play", p("M6 4 L20 12 L6 20 Z", fill = true, stroke = false, w = 0f))
    }
    val Pause: ImageVector by lazy {
        icon("pause",
            p("M6 4 H10 V20 H6 Z", fill = true, stroke = false, w = 0f),
            p("M14 4 H18 V20 H14 Z", fill = true, stroke = false, w = 0f)
        )
    }
    val Next: ImageVector by lazy {
        icon("next",
            p("M5 4 L15 12 L5 20 Z", fill = true),
            p("M19 5 L19 19")
        )
    }
    val Prev: ImageVector by lazy {
        icon("prev",
            p("M19 20 L9 12 L19 4 Z", fill = true),
            p("M5 5 L5 19")
        )
    }
    val Shuffle: ImageVector by lazy {
        icon("shuffle",
            p("M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.8-1.1 2-1.7 3.3-1.7H22"),
            p("M18 2 L22 6 L18 10"),
            p("M2 6h1.4c1.3 0 2.5.6 3.3 1.7l6.1 8.6c.8 1.1 2 1.7 3.3 1.7H22"),
            p("M18 14 L22 18 L18 22")
        )
    }
    val Repeat: ImageVector by lazy {
        icon("repeat",
            p("M17 2 L21 6 L17 10"),
            p("M3 11v-1a4 4 0 0 1 4-4h14"),
            p("M7 22 L3 18 L7 14"),
            p("M21 13v1a4 4 0 0 1-4 4H3")
        )
    }
    val Lyrics: ImageVector by lazy {
        icon("lyrics",
            p("M9 18 V5 L21 3 V16"),
            p("M3,18 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0 Z"),
            p("M15,16 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0 Z")
        )
    }
    val Queue: ImageVector by lazy {
        icon("queue",
            p("M8 6 L21 6"), p("M8 12 L21 12"), p("M8 18 L21 18"),
            p("M3 6 L3.01 6"), p("M3 12 L3.01 12"), p("M3 18 L3.01 18")
        )
    }
    val Downloads: ImageVector by lazy {
        icon("downloads",
            p("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"),
            p("M7 10 L12 15 L17 10"),
            p("M12 15 L12 3")
        )
    }
    val History: ImageVector by lazy {
        icon("history",
            p("M2,12 a10,10 0 1,0 20,0 a10,10 0 1,0 -20,0 Z"),
            p("M12 6 V12 L16 14")
        )
    }
    val Playlist: ImageVector by lazy {
        icon("playlist",
            p("M21 15 V6"),
            p("M16,18 a2.5,2.5 0 1,0 5,0 a2.5,2.5 0 1,0 -5,0 Z"),
            p("M12 12 H3"), p("M16 6 H3"), p("M12 18 H3")
        )
    }
    val Plus: ImageVector by lazy {
        icon("plus", p("M12 5 V19"), p("M5 12 H19"))
    }
    val Close: ImageVector by lazy {
        icon("close", p("M18 6 L6 18"), p("M6 6 L18 18"))
    }
    val Back: ImageVector by lazy {
        icon("back", p("M15 18 L9 12 L15 6"))
    }
    val ChevronDown: ImageVector by lazy {
        icon("chevronDown", p("M6 9 L12 15 L18 9"))
    }
    val ChevronUp: ImageVector by lazy {
        icon("chevronUp", p("M18 15 L12 9 L6 15"))
    }
    val DotsVertical: ImageVector by lazy {
        icon("dotsVertical",
            p("M10.5,5 a1.5,1.5 0 1,0 3,0 a1.5,1.5 0 1,0 -3,0 Z", fill = true, stroke = false, w = 0f),
            p("M10.5,12 a1.5,1.5 0 1,0 3,0 a1.5,1.5 0 1,0 -3,0 Z", fill = true, stroke = false, w = 0f),
            p("M10.5,19 a1.5,1.5 0 1,0 3,0 a1.5,1.5 0 1,0 -3,0 Z", fill = true, stroke = false, w = 0f)
        )
    }
    val Send: ImageVector by lazy {
        icon("send",
            p("M22 2 L11 13"),
            p("M22 2 L15 22 L11 13 L2 9 Z")
        )
    }
    val Trash: ImageVector by lazy {
        icon("trash",
            p("M3 6 H21"),
            p("M19 6 V20 A2 2 0 0 1 17 22 H7 A2 2 0 0 1 5 20 V6"),
            p("M8 6 V4 A2 2 0 0 1 10 2 H14 A2 2 0 0 1 16 4 V6")
        )
    }
    val Globe: ImageVector by lazy {
        icon("globe",
            p("M2,12 a10,10 0 1,0 20,0 a10,10 0 1,0 -20,0 Z"),
            p("M2 12 H22"),
            p("M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z")
        )
    }
    val User: ImageVector by lazy {
        icon("user",
            p("M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"),
            p("M8,7 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 Z")
        )
    }
    val Check: ImageVector by lazy {
        icon("check", p("M20 6 L9 17 L4 12"))
    }
}
