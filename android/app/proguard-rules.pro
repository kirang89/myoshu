# The core in the WebView calls the bridge's methods by name, through window.MyoshuNative.
-keepclassmembers class myoshu.core.CoreHost$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
