package com.aster.music.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

data class AccentPreset(val id: String, val label: String, val color: Color)

val RushtifyAccents = listOf(
    AccentPreset("emerald", "Emerald", Color(0xFF1ED760)),
    AccentPreset("cyan", "Cyan", Color(0xFF22D3EE)),
    AccentPreset("violet", "Violet", Color(0xFFA78BFA)),
    AccentPreset("rose", "Rose", Color(0xFFFB7185)),
    AccentPreset("amber", "Amber", Color(0xFFFBBF24))
)

@Composable
fun RushtifyTheme(
    accentId: String = "emerald",
    amoled: Boolean = false,
    content: @Composable () -> Unit
) {
    val accent = RushtifyAccents.firstOrNull { it.id == accentId }?.color ?: Color(0xFF1ED760)
    val bg = if (amoled) Color(0xFF000000) else Color(0xFF090C10)
    val surface = if (amoled) Color(0xFF08080A) else Color(0xFF12171E)
    val surfaceHigh = if (amoled) Color(0xFF121216) else Color(0xFF19202A)

    val colors = darkColorScheme(
        primary = accent,
        onPrimary = Color(0xFF04130A),
        secondary = accent.copy(alpha = 0.85f),
        background = bg,
        onBackground = Color(0xFFF1F5F9),
        surface = surface,
        onSurface = Color(0xFFF1F5F9),
        surfaceVariant = surfaceHigh,
        onSurfaceVariant = Color(0xFF94A3B8),
        outline = Color(0x26FFFFFF),
        error = Color(0xFFF87171)
    )

    MaterialTheme(
        colorScheme = colors,
        content = content
    )
}
