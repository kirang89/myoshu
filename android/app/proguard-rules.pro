# The core in the WebView calls the bridge's methods by name, through window.KimyouNative.
-keepclassmembers class kimyou.core.CoreHost$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
