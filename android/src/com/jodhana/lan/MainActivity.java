package com.jodhana.lan;

import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/**
 * जोधाणा बाज़ार - app.
 *
 * Two ways to play, kept apart on the first screen:
 *   1. ऑनलाइन  - the game from the internet (Firebase), any distance
 *   2. ऑफ़लाइन  - over the local WiFi, no internet at all. One phone hosts
 *                 (this app runs the server), the rest join by typing its
 *                 address.
 */
public class MainActivity extends Activity {
  private static final String ONLINE_URL = "https://jodhana.aankhepoetry.in/";

  private WebView web;
  private LanServer server;
  private boolean offlineMode = false;

  private int dp(int value) {
    return Math.round(value * getResources().getDisplayMetrics().density);
  }

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    showMenu();
  }

  // ------------------------------------------------------------------ screens

  /** First screen: online or offline. */
  private void showMenu() {
    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setGravity(Gravity.CENTER);
    root.setBackgroundColor(0xFF133C6C);
    root.setPadding(dp(28), dp(28), dp(28), dp(28));

    TextView title = new TextView(this);
    title.setText("जोधाणा बाज़ार");
    title.setTextSize(30);
    title.setGravity(Gravity.CENTER);
    title.setTextColor(0xFFFFDD84);
    root.addView(title);

    TextView sub = new TextView(this);
    sub.setText("सस्तो खरीदो, महँगो बेचो");
    sub.setTextSize(15);
    sub.setGravity(Gravity.CENTER);
    sub.setTextColor(0xFFFFDD84);
    sub.setPadding(0, dp(6), 0, dp(26));
    root.addView(sub);

    root.addView(button("ऑनलाइन खेल", new View.OnClickListener() {
      public void onClick(View v) {
        openWeb(ONLINE_URL, false);
      }
    }));

    root.addView(spacer(dp(16)));

    root.addView(button("ऑफ़लाइन खेल (यही WiFi)", new View.OnClickListener() {
      public void onClick(View v) {
        showOffline();
      }
    }));

    TextView note = new TextView(this);
    note.setText("ऑनलाइन: इंटरनेट चाहिए, कोड से कहीं से भी जुड़ें.\n"
        + "ऑफ़लाइन: इंटरनेट नहीं चाहिए, सब एक ही WiFi पर.");
    note.setTextSize(13);
    note.setTextColor(0xFFFFDD84);
    note.setGravity(Gravity.CENTER);
    note.setPadding(0, dp(26), 0, 0);
    root.addView(note);

    setContentView(root);
  }

  /** Offline: host this phone, or join one that is hosting. */
  private void showOffline() {
    ScrollView scroll = new ScrollView(this);
    scroll.setBackgroundColor(0xFF133C6C);

    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setPadding(dp(28), dp(40), dp(28), dp(28));
    scroll.addView(root);

    TextView title = new TextView(this);
    title.setText("ऑफ़लाइन - यही WiFi");
    title.setTextSize(24);
    title.setTextColor(0xFFFFDD84);
    root.addView(title);

    TextView help = new TextView(this);
    help.setText("एक फ़ोन मेज़बान बनता है, बाकी उसका पता डालकर जुड़ते हैं.");
    help.setTextSize(14);
    help.setTextColor(0xFFFFDD84);
    help.setPadding(0, dp(6), 0, dp(22));
    root.addView(help);

    root.addView(button("मेज़बान बनो (यह फ़ोन)", new View.OnClickListener() {
      public void onClick(View v) {
        hostGame();
      }
    }));

    TextView or = new TextView(this);
    or.setText("या मेज़बान का पता डालो");
    or.setTextSize(14);
    or.setTextColor(0xFFFFDD84);
    or.setPadding(0, dp(26), 0, dp(8));
    root.addView(or);

    final EditText address = new EditText(this);
    address.setHint("192.168.1.5:8080");
    address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
    address.setTextSize(17);
    address.setSingleLine(true);
    address.setTextColor(0xFFFFDD84);
    address.setHintTextColor(0x88FFDD84);
    address.setBackgroundColor(0xFF234A79);
    root.addView(address);

    root.addView(spacer(dp(12)));

    root.addView(button("जुड़ो", new View.OnClickListener() {
      public void onClick(View v) {
        String url = normaliseAddress(address.getText().toString());
        if (url == null) {
          Toast.makeText(MainActivity.this, "पता ठीक नहीं - जैसे 192.168.1.5:8080",
              Toast.LENGTH_SHORT).show();
          return;
        }
        openWeb(url, true);
      }
    }));

    root.addView(spacer(dp(22)));

    root.addView(button("वापस", new View.OnClickListener() {
      public void onClick(View v) {
        showMenu();
      }
    }));

    setContentView(scroll);
  }

  /** This phone becomes the server. */
  private void hostGame() {
    if (server == null) {
      server = new LanServer(getAssets());
      server.start();
    }
    openWeb("http://127.0.0.1:" + server.port() + "/", true);
  }

  /** "192.168.1.5", "192.168.1.5:8080" or a full http:// URL -> a URL. */
  private String normaliseAddress(String raw) {
    String text = raw.trim();
    if (text.isEmpty()) return null;
    if (!text.startsWith("http://") && !text.startsWith("https://")) {
      text = "http://" + text;
    }
    // no port given -> the game's usual one
    String rest = text.substring(text.indexOf("://") + 3);
    if (!rest.contains(":")) text = text + ":8080";
    return text.endsWith("/") ? text : text + "/";
  }

  // --------------------------------------------------------------------- web

  private void openWeb(String url, boolean offline) {
    offlineMode = offline;

    if (web == null) {
      web = new WebView(this);
      WebSettings settings = web.getSettings();
      settings.setJavaScriptEnabled(true);
      settings.setDomStorageEnabled(true);
      settings.setMediaPlaybackRequiresUserGesture(false);
      settings.setAllowFileAccess(false);
      web.setWebViewClient(new WebViewClient());
      web.setBackgroundColor(0xFF133C6C);
    }
    web.loadUrl(url);
    setContentView(web);
  }

  // ------------------------------------------------------------------- views

  private Button button(String label, View.OnClickListener onClick) {
    Button b = new Button(this);
    b.setText(label);
    b.setTextSize(18);
    b.setAllCaps(false);
    b.setBackgroundColor(0xFF234A79);
    b.setTextColor(0xFFFFDD84);
    b.setOnClickListener(onClick);
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    b.setLayoutParams(params);
    return b;
  }

  private View spacer(int height) {
    View v = new View(this);
    v.setLayoutParams(new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, height));
    return v;
  }

  // ------------------------------------------------------------- lifecycle

  @Override
  public void onBackPressed() {
    if (web != null && web.getParent() != null) {
      if (web.canGoBack()) {
        web.goBack();
      } else if (offlineMode) {
        showOffline();
      } else {
        showMenu();
      }
      return;
    }
    super.onBackPressed();
  }

  @Override
  protected void onDestroy() {
    if (server != null) server.stop();
    super.onDestroy();
  }
}
