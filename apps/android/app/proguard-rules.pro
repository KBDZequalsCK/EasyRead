# Bridge methods are called from JavaScript via reflection on their names and signatures.
-keep class com.kbdz.easyread.Bridge { *; }
-keepattributes JavascriptInterface,Signature,InnerClasses,EnclosingMethod,Exceptions
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.kbdz.easyread.MainActivity { *; }

# OkHttp / Okio optional platform integrations referenced reflectively.
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.jetbrains.annotations.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn java.nio.charset.**
