package com.jodhana.lan;

import android.content.res.AssetManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * The LAN relay: serves the bundled site (assets/www) and the two API calls the
 * game needs. Same protocol as scripts/lan-server.mjs, so a laptop can host
 * instead of the phone.
 */
public class LanServer {
  private final AssetManager assets;
  private ServerSocket socket;
  private int port = 8080;
  private volatile boolean running = false;

  /** room code -> events, in order */
  private final Map<String, List<JSONObject>> rooms =
      Collections.synchronizedMap(new HashMap<String, List<JSONObject>>());

  public LanServer(AssetManager assets) {
    this.assets = assets;
  }

  public int port() {
    return port;
  }

  public void start() {
    for (int attempt = 0; attempt < 12; attempt++) {
      try {
        socket = new ServerSocket(port);
        break;
      } catch (IOException busy) {
        port += 1;
      }
    }
    if (socket == null) return;
    running = true;
    Thread accept = new Thread(new Runnable() {
      public void run() {
        while (running) {
          try {
            final Socket client = socket.accept();
            new Thread(new Runnable() {
              public void run() {
                handle(client);
              }
            }).start();
          } catch (IOException closed) {
            if (!running) break;
          }
        }
      }
    });
    accept.setDaemon(true);
    accept.start();
  }

  public void stop() {
    running = false;
    try {
      if (socket != null) socket.close();
    } catch (IOException ignored) {
    }
  }

  // ------------------------------------------------------------------ request

  private void handle(Socket client) {
    try {
      client.setSoTimeout(15000);
      InputStream in = client.getInputStream();
      OutputStream out = client.getOutputStream();

      String requestLine = readLine(in);
      if (requestLine == null) {
        client.close();
        return;
      }
      String[] parts = requestLine.split(" ");
      if (parts.length < 2) {
        client.close();
        return;
      }
      String method = parts[0];
      String target = parts[1];

      int contentLength = 0;
      String header;
      while ((header = readLine(in)) != null && header.length() > 0) {
        String lower = header.toLowerCase(Locale.ROOT);
        if (lower.startsWith("content-length:")) {
          try {
            contentLength = Integer.parseInt(header.substring(15).trim());
          } catch (NumberFormatException ignored) {
          }
        }
      }

      // Content-Length is in BYTES. A Hindi name is 3 bytes per letter, so the
      // body must be read as bytes and decoded once at the end - reading
      // `contentLength` chars would wait forever for characters that never come.
      String body = "";
      if (contentLength > 0) {
        byte[] buf = new byte[contentLength];
        int read = 0;
        while (read < contentLength) {
          int n = in.read(buf, read, contentLength - read);
          if (n < 0) break;
          read += n;
        }
        body = new String(buf, 0, read, StandardCharsets.UTF_8);
      }

      String path = target;
      int q = path.indexOf('?');
      if (q >= 0) path = path.substring(0, q);

      if (path.startsWith("/api/")) {
        api(method, path, body, out);
      } else {
        staticFile(path, out);
      }
      out.flush();
      client.close();
    } catch (Exception e) {
      try {
        client.close();
      } catch (IOException ignored) {
      }
    }
  }

  /** One header line, read as bytes and decoded as UTF-8. */
  private static String readLine(InputStream in) throws IOException {
    java.io.ByteArrayOutputStream line = new java.io.ByteArrayOutputStream();
    int b;
    while ((b = in.read()) != -1) {
      if (b == '\n') break;
      if (b != '\r') line.write(b);
    }
    if (b == -1 && line.size() == 0) return null;
    return new String(line.toByteArray(), StandardCharsets.UTF_8);
  }

  // ---------------------------------------------------------------------- api

  private void api(String method, String path, String body, OutputStream out) throws IOException {
    if (path.equals("/api/ping")) {
      JSONObject json = new JSONObject();
      try {
        json.put("ok", true);
        json.put("url", "http://" + lanIp() + ":" + port);
      } catch (Exception ignored) {
      }
      sendJson(out, 200, json.toString());
      return;
    }

    // /api/rooms/{code}  or  /api/rooms/{code}/events
    String rest = path.substring("/api/rooms/".length());
    boolean events = rest.endsWith("/events");
    String code = (events ? rest.substring(0, rest.length() - "/events".length()) : rest)
        .toUpperCase(Locale.ROOT);

    if (!code.matches("[A-Z0-9]{4,8}")) {
      sendJson(out, 404, "{\"error\":\"bad room\"}");
      return;
    }

    if (!events && method.equals("GET")) {
      boolean exists = rooms.containsKey(code);
      sendJson(out, 200, "{\"exists\":" + exists + "}");
      return;
    }

    if (events && method.equals("GET")) {
      JSONArray array = new JSONArray();
      List<JSONObject> list = rooms.get(code);
      if (list != null) {
        synchronized (list) {
          for (JSONObject event : list) array.put(event);
        }
      }
      JSONObject json = new JSONObject();
      try {
        json.put("events", array);
      } catch (Exception ignored) {
      }
      sendJson(out, 200, json.toString());
      return;
    }

    if (events && method.equals("POST")) {
      try {
        JSONObject incoming = new JSONObject(body);
        String type = incoming.optString("type", "");
        if (type.isEmpty()) {
          sendJson(out, 400, "{\"error\":\"bad event\"}");
          return;
        }
        String actorUid = incoming.optString("actorUid", "");
        int clientSeq = incoming.optInt("clientSeq", 0);

        List<JSONObject> list = rooms.get(code);
        if (list == null) {
          list = new ArrayList<JSONObject>();
          rooms.put(code, list);
        }
        JSONObject event = new JSONObject();
        synchronized (list) {
          event.put("id", actorUid + "-" + String.format(Locale.ROOT, "%08d", clientSeq));
          event.put("type", type);
          event.put("payload", incoming.optJSONObject("payload") != null
              ? incoming.optJSONObject("payload") : new JSONObject());
          event.put("actorUid", actorUid);
          event.put("clientSeq", clientSeq);
          event.put("createdAtMillis", System.currentTimeMillis());
          event.put("schemaVersion", 1);
          event.put("reducerVersion", 1);
          list.add(event);
        }
        sendJson(out, 200, "{\"ok\":true}");
      } catch (Exception bad) {
        sendJson(out, 400, "{\"error\":\"bad request\"}");
      }
      return;
    }

    sendJson(out, 405, "{\"error\":\"method not allowed\"}");
  }

  private void sendJson(OutputStream out, int status, String json) throws IOException {
    byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
    String head = "HTTP/1.1 " + status + " " + (status == 200 ? "OK" : "Error") + "\r\n"
        + "Content-Type: application/json; charset=utf-8\r\n"
        + "Content-Length: " + bytes.length + "\r\n"
        + "Cache-Control: no-store\r\n"
        + "Connection: close\r\n\r\n";
    out.write(head.getBytes(StandardCharsets.UTF_8));
    out.write(bytes);
  }

  // ------------------------------------------------------------------- static

  private void staticFile(String path, OutputStream out) throws IOException {
    String clean = path.replaceAll("^/+", "");
    if (clean.isEmpty()) clean = "index.html";
    if (clean.contains("..")) {
      sendText(out, 404, "not found");
      return;
    }

    String[] candidates = new String[] { clean, clean + ".html", clean + "/index.html" };
    for (String candidate : candidates) {
      try {
        InputStream file = assets.open("www/" + candidate);
        byte[] bytes = readAll(file);
        file.close();
        String head = "HTTP/1.1 200 OK\r\n"
            + "Content-Type: " + mime(candidate) + "\r\n"
            + "Content-Length: " + bytes.length + "\r\n"
            + "Cache-Control: no-store\r\n"
            + "Connection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.UTF_8));
        out.write(bytes);
        return;
      } catch (IOException missing) {
        // try the next candidate
      }
    }

    try {
      InputStream fallback = assets.open("www/404.html");
      byte[] bytes = readAll(fallback);
      fallback.close();
      String head = "HTTP/1.1 200 OK\r\n"
          + "Content-Type: text/html; charset=utf-8\r\n"
          + "Content-Length: " + bytes.length + "\r\n"
          + "Connection: close\r\n\r\n";
      out.write(head.getBytes(StandardCharsets.UTF_8));
      out.write(bytes);
      return;
    } catch (IOException ignored) {
    }
    sendText(out, 404, "not found");
  }

  private void sendText(OutputStream out, int status, String text) throws IOException {
    byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
    String head = "HTTP/1.1 " + status + " Error\r\n"
        + "Content-Type: text/plain; charset=utf-8\r\n"
        + "Content-Length: " + bytes.length + "\r\n"
        + "Connection: close\r\n\r\n";
    out.write(head.getBytes(StandardCharsets.UTF_8));
    out.write(bytes);
  }

  private static byte[] readAll(InputStream in) throws IOException {
    java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
    byte[] chunk = new byte[8192];
    int n;
    while ((n = in.read(chunk)) > 0) buffer.write(chunk, 0, n);
    return buffer.toByteArray();
  }

  private static String mime(String path) {
    String lower = path.toLowerCase(Locale.ROOT);
    if (lower.endsWith(".html")) return "text/html; charset=utf-8";
    if (lower.endsWith(".js")) return "text/javascript; charset=utf-8";
    if (lower.endsWith(".css")) return "text/css; charset=utf-8";
    if (lower.endsWith(".json")) return "application/json; charset=utf-8";
    if (lower.endsWith(".webmanifest")) return "application/manifest+json";
    if (lower.endsWith(".svg")) return "image/svg+xml";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".mp3")) return "audio/mpeg";
    if (lower.endsWith(".wav")) return "audio/wav";
    return "application/octet-stream";
  }

  /** The phone's WiFi address, so the others know what to type. */
  private String lanIp() {
    try {
      Enumeration<NetworkInterface> nets = NetworkInterface.getNetworkInterfaces();
      while (nets.hasMoreElements()) {
        NetworkInterface net = nets.nextElement();
        if (net.isLoopback() || !net.isUp()) continue;
        Enumeration<InetAddress> addrs = net.getInetAddresses();
        while (addrs.hasMoreElements()) {
          InetAddress addr = addrs.nextElement();
          if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
            return addr.getHostAddress();
          }
        }
      }
    } catch (Exception ignored) {
    }
    return "127.0.0.1";
  }
}
