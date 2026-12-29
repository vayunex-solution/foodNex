package com.vayunex.foodnex.rider;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class RiderForegroundService extends Service {
    private static final String CHANNEL_SERVICE = "foodnex_rider_service";
    private static final String CHANNEL_ALERTS = "foodnex_rider_new_orders";
    private static final int FG_NOTIFICATION_ID = 101;
    private static final int ORDER_ALERT_NOTIFICATION_ID = 202;

    private ScheduledExecutorService scheduler;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private final Set<String> knownBroadcastIds = new HashSet<>();
    private String lastDutyText = "";

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();

        tts = new TextToSpeech(getApplicationContext(), new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                if (status == TextToSpeech.SUCCESS) {
                    tts.setLanguage(Locale.US);
                    tts.setSpeechRate(1.02f);
                    ttsReady = true;
                }
            }
        });

        Notification fgNotif = buildServiceNotification("FoodNex Rider Active", "Listening for delivery orders...");
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(FG_NOTIFICATION_ID, fgNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(FG_NOTIFICATION_ID, fgNotif);
        }

        scheduler = Executors.newSingleThreadScheduledExecutor();
        scheduler.scheduleWithFixedDelay(new Runnable() {
            @Override
            public void run() {
                pollDashboardSafe();
            }
        }, 1, 5, TimeUnit.SECONDS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (scheduler != null) {
            scheduler.shutdownNow();
        }
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void pollDashboardSafe() {
        try {
            SharedPreferences prefs = getSharedPreferences(MainActivity.PREFS_NAME, MODE_PRIVATE);
            String token = prefs.getString(MainActivity.KEY_TOKEN, "");
            String baseUrl = prefs.getString(MainActivity.KEY_BASE_URL, "https://foodnex-delivery.vayunexsolution.com");
            boolean muted = prefs.getBoolean(MainActivity.KEY_MUTED, false);

            if (token == null || token.isEmpty()) {
                return;
            }

            URL url = new URL(baseUrl + "/api/rider/dashboard");
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(4500);
            conn.setRequestProperty("Authorization", "Bearer " + token);

            int code = conn.getResponseCode();
            if (code == 401) {
                prefs.edit().remove(MainActivity.KEY_TOKEN).apply();
                stopSelf();
                return;
            }
            if (code != 200) {
                conn.disconnect();
                return;
            }

            BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
            reader.close();
            conn.disconnect();

            JSONObject data = new JSONObject(sb.toString());
            JSONObject rider = data.optJSONObject("rider");
            boolean onDuty = rider != null && rider.optBoolean("is_on_duty", false);
            String riderName = rider != null ? rider.optString("name", "Rider") : "Rider";
            String statusText = onDuty
                ? riderName + " • On Duty (Live Alerts ON)"
                : riderName + " • Off Duty";

            if (!statusText.equals(lastDutyText)) {
                lastDutyText = statusText;
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.notify(FG_NOTIFICATION_ID, buildServiceNotification("FoodNex Rider", statusText));
                }
            }

            JSONArray broadcasting = data.optJSONArray("broadcasting");
            Set<String> currentIds = new HashSet<>();
            JSONObject newestOrder = null;

            if (broadcasting != null) {
                for (int i = 0; i < broadcasting.length(); i++) {
                    JSONObject o = broadcasting.optJSONObject(i);
                    if (o == null) continue;
                    String id = o.optString("id", "");
                    if (id.isEmpty()) continue;
                    currentIds.add(id);
                    if (!knownBroadcastIds.contains(id)) {
                        newestOrder = o;
                    }
                }
            }

            knownBroadcastIds.clear();
            knownBroadcastIds.addAll(currentIds);

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (currentIds.isEmpty()) {
                if (nm != null) nm.cancel(ORDER_ALERT_NOTIFICATION_ID);
            } else if (newestOrder != null) {
                String ordNum = newestOrder.optString("order_number", "New Order");
                double total = newestOrder.optDouble("total", 0);
                String area = newestOrder.optString("area", "Delivery area");
                fireNewOrderAlert(ordNum, total, area, currentIds.size(), muted);
            }
        } catch (Exception ignored) {
        }
    }

    private void fireNewOrderAlert(String orderNumber, double total, String area, int count, boolean muted) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        String title = count > 1
            ? count + " New Delivery Orders! (" + orderNumber + ")"
            : "New Delivery Order! " + orderNumber;
        String body = "₹" + Math.round(total) + " • " + area + " — Tap to Accept";

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ALERTS)
            : new Notification.Builder(this);

        builder.setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setOngoing(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(pi);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            builder.setPriority(Notification.PRIORITY_HIGH);
            if (!muted) {
                builder.setDefaults(Notification.DEFAULT_SOUND | Notification.DEFAULT_VIBRATE);
            }
        }

        nm.notify(ORDER_ALERT_NOTIFICATION_ID, builder.build());

        if (!muted) {
            try {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createWaveform(new long[]{0, 350, 150, 350}, -1));
                    } else {
                        v.vibrate(new long[]{0, 350, 150, 350}, -1);
                    }
                }
            } catch (Exception ignored) {}

            if (ttsReady && tts != null) {
                try {
                    tts.speak("New pickup order! " + orderNumber + ", rupees " + Math.round(total), TextToSpeech.QUEUE_FLUSH, null, "fn_order");
                } catch (Exception ignored) {}
            }
        }
    }

    private Notification buildServiceNotification(String title, String text) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(this, 1, openIntent, piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_SERVICE)
            : new Notification.Builder(this);

        builder.setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(pi);

        return builder.build();
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            NotificationChannel svcChannel = new NotificationChannel(
                CHANNEL_SERVICE,
                "Rider Duty Status",
                NotificationManager.IMPORTANCE_LOW
            );
            svcChannel.setDescription("Keeps FoodNex Rider connected for live delivery alerts");
            nm.createNotificationChannel(svcChannel);

            Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            AudioAttributes audioAttr = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();

            NotificationChannel alertChannel = new NotificationChannel(
                CHANNEL_ALERTS,
                "New Delivery Orders",
                NotificationManager.IMPORTANCE_HIGH
            );
            alertChannel.setDescription("Urgent sound & popup alerts for new delivery orders");
            alertChannel.enableVibration(true);
            alertChannel.setVibrationPattern(new long[]{0, 350, 150, 350});
            alertChannel.setSound(soundUri, audioAttr);
            alertChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(alertChannel);
        }
    }
}
