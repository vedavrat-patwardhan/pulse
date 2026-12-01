# Pulse for Android

The Pulse Android app opens the full Pulse website and adds on-device water and walk notifications. Under **Me → Notifications**, turn on Android notifications and choose schedules using the existing **Water** and **Movement breaks** controls. Enable **Alarms & reminders** there for closer timing.

Time-based water and walk reminders use the account's timezone, weekdays, quiet hours, pauses and vacation dates. The phone saves the schedule for offline delivery and refreshes it when the app opens or reconnects. If you change the schedule on another device, open Pulse on the phone to update its local copy. A reminder tap opens Today in Pulse. If this phone also receives the same reminders from the browser version, turn off browser notifications on that phone.

Tempo can use the phone's speech recognition app to dictate into its composer. The website handles login, training and health records.

## Development build

Use JDK 17, Android SDK Platform 34, Build Tools 34 and Platform Tools. The phone app and Wear OS app share the Gradle wrapper.

```sh
./wear/gradlew -p wear :phone:assembleDebug :phone:testDebugUnitTest :phone:lintDebug
adb install -r android/app/build/outputs/apk/debug/pulse-android-debug.apk
```

The development APK upgrades the previous Android test build when installed with the same signing key.
