package com.aster.music.data

data class TrackItem(
    val id: String,
    val title: String,
    val artist: String,
    val duration: String = "",
    val thumbnail: String = "",
    val album: String = ""
) {
    val safeThumb: String
        get() = when {
            thumbnail.startsWith("http") -> thumbnail
            id.isNotBlank() && !id.startsWith("dl_") -> "https://i.ytimg.com/vi/$id/hqdefault.jpg"
            else -> ""
        }
}

data class LyricLine(
    val timeMs: Long,
    val text: String,
    val translation: String = ""
)

data class LyricsPayload(
    val source: String = "",
    val synced: Boolean = false,
    val lines: List<LyricLine> = emptyList(),
    val plainText: String = ""
)

data class PlaylistSummary(
    val id: String,
    val name: String,
    val description: String = "",
    val trackCount: Int = 0
)

data class AiModelItem(
    val value: String,
    val label: String,
    val provider: String = ""
)

data class QuizOption(
    val key: String,
    val text: String
)

data class QuizBlock(
    val question: String,
    val options: List<QuizOption>
)

data class ChatMessage(
    val id: String,
    val isUser: Boolean,
    val text: String,
    val meta: String = "",
    val quiz: QuizBlock? = null,
    val canvasLang: String? = null,
    val canvasContent: String? = null
)

data class ChatSession(
    val id: String,
    val title: String,
    val updatedAt: Long,
    val messages: List<ChatMessage>
)
