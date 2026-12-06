# The web app calls WebBridge's methods by name, through window.KimyouNative.
-keepclassmembers class kimyou.webview.WebBridge {
    @android.webkit.JavascriptInterface <methods>;
}
