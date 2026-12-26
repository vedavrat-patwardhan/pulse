# Pulse for Android

The Pulse Android app opens the full Pulse website and adds on-device water and walk notifications. Under **Me → Notifications**, turn on Android notifications and choose schedules using the existing **Water** and **Movement breaks** controls. Enable **Alarms & reminders** there for closer timing.

Time-based water and walk reminders use the account's timezone, weekdays, quiet hours, pauses and vacation dates. The phone saves the schedule for offline delivery and refreshes it when the app opens or reconnects. If you change the schedule on another device, open Pulse on the phone to update its local copy. A reminder tap opens Today in Pulse. If this phone also receives the same reminders from the browser version, turn off browser notifications on that phone.

Use **Me → Notifications → Reminder sounds** to pick a tone for each reminder. Tap a tone to preview and save it, or tap **Send test** to check system delivery. Waterdrop is suggested for water and Positive Chime for walking. Both reminders use high-priority channels with vibration. The device’s notification volume, silent mode and Do Not Disturb settings apply.

## Timeline widget

Touch and hold the Android home screen, open **Widgets → Pulse → Pulse Timeline**, and add or resize the widget. It scrolls through today's scheduled and logged activities. Tap the title to open Today, the refresh icon to reload, or **Update with Tempo** to open a draft for today's date.

The widget refreshes when you use the signed-in Pulse Android app and periodically while it is installed. It keeps today's snapshot on the phone for offline viewing. Signing out or removing the last widget clears the snapshot.

Tempo can use the phone's speech recognition app to dictate into its composer. The website handles login, training and health records.

## Sound credits

- Waterdrop by casstway via freesound_community. [Pixabay](https://pixabay.com/sound-effects/film-special-effects-waterdrop-40044/)
- Notification (Positive) by RibhavAgrawal. [Pixabay](https://pixabay.com/sound-effects/film-special-effects-notification-positive-230572/)

Both clips are bundled as normalized mono audio under the [Pixabay Content License](https://pixabay.com/service/license-summary/).

## Development build

Use JDK 17, Android SDK Platform 34, Build Tools 34 and Platform Tools. The phone app and Wear OS app share the Gradle wrapper.

```sh
./wear/gradlew -p wear :phone:assembleDebug :phone:testDebugUnitTest :phone:lintDebug
adb install -r android/app/build/outputs/apk/debug/pulse-android-debug.apk
```

The development APK upgrades the previous Android test build when installed with the same signing key.

## Health Connect and workout handoff

On Android 14 or newer, open Me → Wear OS & Health Connect → Connect. Select individual read and write permissions. Give your activity source permission to write to Health Connect too. Foreground sync imports up to seven daily step totals in your Pulse timezone and the latest weight and resting heart rate in the last week. Pulse exports up to 20 completed sessions from the last seven days with timestamps, titles and up to 3,000 heart samples per workout when allowed. Exercise permission is required for exports. The phone syncs on opening Pulse, periodically in the foreground and on Sync now. Return to Pulse from Gym for Health Connect sync. Disconnect stops future sync and keeps existing records. Use Permissions to revoke system access.

In a supported workout choose Send to watch. Keep both devices online during handoff. The watch becomes the active player and the phone displays its progress. Stay on phone cancels a pending transfer. Cancelling after the watch starts keeps only the prior phone progress. Finish with Save & sync on the watch. See wear/README.md for offline behaviour.
