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

[Android Developers guide to wireless watch debugging](https://developer.android.com/training/wearables/get-started/debug-wifi)
