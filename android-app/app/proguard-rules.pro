# Proguard rules for Rushtify
-keepattributes *Annotation*
-keepclasseswithmembernames class * {
    native <methods>;
}
-keep class com.aster.music.RushtifyMediaService {
    native <methods>;
}
-keep class com.aster.music.MainActivity {
    native <methods>;
}
-keep class com.aster.music.CastOptionsProvider { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
