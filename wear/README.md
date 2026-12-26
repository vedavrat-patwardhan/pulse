# Pulse for Wear OS

The watch app runs independently of the phone PWA. Pair once to download today’s programme, scheduled activity blocks and saved workouts. Downloaded workouts, timers, movement guides and the last ten results for this account are available offline.

## Build on a development Mac

Use JDK 17, Android SDK Platforms 34 and 36, Build Tools 34 and Platform Tools. Set `ANDROID_HOME` to the SDK path or put `sdk.dir` in `wear/local.properties`.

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

## Record a workout

After updating from 0.3, select **Pair to sync workouts** and generate a fresh code in **Me → Wear OS**. This grants the additional workout upload permission. Disconnect the older entry on the phone once the new one is working. The APK is signed for development testing.

1. Select a workout and scroll through the sequence. Use **Rest** to follow the plan, count down a fixed break between intervals or wait for a tap. A fixed or manual break replaces the plan’s breaks for this run.
2. Tap **Start workout**. Allow heart rate and physical activity when prompted. Pulse uses Wear OS Health Services during the workout. It leaves another app’s active recording alone. The timer also works without sensor access.
3. Scroll for cues, rep adjustments, weight in kg, pause, restart, skip and early finish. Tap **Confirm set** after completing the displayed reps. During a rest use **+30 seconds**, **Wait for tap** or **Start next**. Pausing suspends exercise tracking. Rest keeps tracking active.
4. Review your results and tap **Save & sync**. **Recent workouts** shows pending uploads. The watch retries over the network even without the phone. Pairing with a different account never redirects a pending upload. Unpaired recordings stay local.
5. In **Me → Wear OS**, open an entry for its chart and intervals. Saving a scheduled session completes the original timeline entry only if it is still upcoming and unchanged. Other uploads appear as completed workouts. Tempo receives summaries and set details for workout conversations and programme generation.

The watch keeps up to six hours of one-second heart rate samples per session, with gaps when readings are unavailable. It requests calories, steps, distance, floors, elevation gain, cadence, speed and detected repetitions where supported by the workout type. GPS is off. Watch estimates and confirmed sets are separate.

## Offline exercise guides

The 873 position sequences come from Pulse’s pinned [Free Exercise DB](https://github.com/yuhonas/free-exercise-db/tree/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5) under its [public domain license](https://github.com/yuhonas/free-exercise-db/blob/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/LICENSE.md). To repack the assets, install cwebp and run `node wear/pack-guides.mjs /path/to/free-exercise-db/exercises` at the repository root. The player loops the positions when it finds a match. Other movements use the plan’s name, target and any available cues.

## Water and walk reminders

On the watch, open **Water & walk reminders → Turn on reminders** and allow notifications. Allow exact alarms for closer timing if the watch offers that option. Watches paired with an earlier build need a new Pulse pairing code to grant access to the reminder schedule.

The watch downloads the enabled **Water** and **Movement breaks** rules, their times, quiet hours, pauses and vacations. It delivers alerts from the saved schedule even when offline or disconnected from the phone. Use **Refresh schedule** to apply changes immediately when the watch is online. The watch also checks for changes in the background when Android permits. To avoid duplicate phone alerts on the watch, turn off mirroring for the phone’s Pulse app in Galaxy Wearable.

In **Water & walk reminders**, open **Water reminder sound** or **Walk reminder sound**. Tap one of the ten tones to preview and save it. Use **Send test** to check system delivery. Sound and vibration also follow the watch’s notification volume and sound mode. [Sound credits](../android/README.md#sound-credits)

[Android Developers guide to wireless watch debugging](https://developer.android.com/training/wearables/get-started/debug-wifi)

## Continue from phone

Use Pulse phone 0.6.0 and watch 0.5.0 or newer. Update both apps in place. The phone and watch have different package IDs, so the relay uses authenticated HTTPS through Pulse. No new pairing is needed if the existing watch token has recording access. Open Me → Wear OS & Health Connect on the phone to pair if needed.

In Gym, strength, guided or custom workouts tap Send to watch. On the paired watch tap Continue from phone, choose the rest mode, check the remaining sets, start and allow optional sensor permissions. Keep both online to start. The watch can continue offline after it takes control. The phone polls while the session is visible and shows the last progress and available heart rate. Save & sync queues the recording on the watch and attempts upload immediately. Avoid cancelling a handoff while an offline recording is waiting. If discarded offline, cancel the waiting session on the phone as well. On completion the original workout is updated once. The phone and watch do not edit it concurrently.
