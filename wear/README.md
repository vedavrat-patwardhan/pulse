# Pulse for Wear OS

The watch app runs independently of the phone PWA. It downloads the signed-in user's coached workout for today and up to 15 saved workouts after pairing. Downloaded workouts, local timers and recent sessions also work without a connection. Workout results stay on the watch in this build.

## Build on a development Mac

Use JDK 17, Android SDK Platform 34, Build Tools 34 and Platform Tools. Set `ANDROID_HOME` to the SDK path or put `sdk.dir` in `wear/local.properties`.

```sh
./wear/gradlew -p wear assembleDebug testDebugUnitTest
```

The debug APK is under `wear/app/build/outputs/apk/debug/app-debug.apk`.

## Test on a watch

Enable developer options and Wireless debugging on the watch. Keep the watch and Mac on the same Wi-Fi network. The pairing and connection addresses use different ports.

```sh
adb pair WATCH_IP:PAIRING_PORT
adb connect WATCH_IP:CONNECTION_PORT
adb -s WATCH_IP:CONNECTION_PORT install -r wear/app/build/outputs/apk/debug/app-debug.apk
```

Open Pulse on the watch and choose **Connect to Pulse**. In the Pulse PWA, go to **Me → Wear OS** and generate a one-time code. Enter it on the watch within 10 minutes. Use **Refresh workouts** after updating the programme. To revoke a watch's access, use **Disconnect** on the Pulse website.

The workout player uses timed intervals, automatic rests and manual rep advancement. Sensor tracking and synchronization of completed results back to Pulse are outside this first build. The APK is signed for development testing.

## Water and walk reminders

On the watch, open **Water & walk reminders → Turn on reminders** and allow notifications. Allow exact alarms for closer timing if the watch offers that option. Watches paired with an earlier build need a new Pulse pairing code to grant access to the reminder schedule.

The watch downloads the enabled **Water** and **Movement breaks** rules, their times, quiet hours, pauses and vacations. It delivers alerts from the saved schedule even when offline or disconnected from the phone. Use **Refresh schedule** to apply changes immediately when the watch is online. The watch also checks for changes in the background when Android permits. To avoid duplicate phone alerts on the watch, turn off mirroring for the phone’s Pulse app in Galaxy Wearable.

In **Water & walk reminders**, open **Water reminder sound** or **Walk reminder sound**. Tap one of the ten tones to preview and save it. Use **Send test** to check system delivery. Sound and vibration also follow the watch’s notification volume and sound mode. [Sound credits](../android/README.md#sound-credits)

[Android Developers guide to wireless watch debugging](https://developer.android.com/training/wearables/get-started/debug-wifi)
