# Pulse Reminders for Android

Pulse Reminders schedules water and walk breaks on the phone. Choose an interval for each reminder and the hours when they can appear. Both are off on first launch. Settings are stored locally. **Open Pulse** opens the web app for your timeline and workouts.

1. Install the APK and open **Pulse Reminders**.
2. Choose the intervals and hours, tap **Save reminders**, and allow notifications.
3. Tap **Allow exact alarms** and enable **Alarms & reminders** for Pulse Reminders for closer timing. Android may delay delivery when exact alarms are disabled. If you revoke exact alarm access or force-stop the app, reopen Pulse Reminders to rearm it.

Reminders work offline and resume after the phone restarts and unlocks. Turn off Water and Movement under **Me → Notifications** in the web app if it is also delivering those notifications.

## Development build

Use JDK 17, Android SDK Platform 34, Build Tools 34 and Platform Tools. The phone app shares the Gradle wrapper with the watch app.

```sh
./wear/gradlew -p wear :reminders:assembleDebug :reminders:testDebugUnitTest
adb install -r android/reminders/build/outputs/apk/debug/reminders-debug.apk
```

[Android Developers guide to alarms and reminders](https://developer.android.com/develop/background-work/services/alarms)
