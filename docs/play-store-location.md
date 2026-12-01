# Google Play: location declarations for riders (prepared, not submitted)

Dispatch uses **Option A**: a **location foreground service**, started from the rider's
own "Go online" tap, with only the **"While using the app"** location permission. The
app does **not** request `ACCESS_BACKGROUND_LOCATION` ("Allow all the time").

So in Play Console you expect:
- the **Foreground service permissions** declaration (type **Location**);
- the **Data safety** form, including location;
- **no** "Location permissions" (background location) declaration, because the
  permission isn't in the app.

> **Before submitting anything, re-read the current Google Play policy pages.** They
> change often. Find them in Play Console Help:
> - "Understanding foreground service and full-screen intent requirements"
>   (foreground service types and the declaration);
> - "Location permissions" / "Permissions and APIs that access sensitive information";
> - "User Data" (prominent disclosure and consent);
> - "Provide information for Google Play's Data safety section".
>
> If Play Console asks for the background location declaration anyway (for example,
> because a library adds `ACCESS_BACKGROUND_LOCATION`, or Google's reading of the policy
> changes), see §6.

---

## 0. Check the release build first

1. Build the release (`npx eas-cli@latest build --profile production --platform android`).
2. In Play Console, after uploading, open **App bundle explorer** → the bundle →
   **Permissions**. Confirm:
   - `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `FOREGROUND_SERVICE`,
     `FOREGROUND_SERVICE_LOCATION` and `POST_NOTIFICATIONS` **are** listed;
   - `ACCESS_BACKGROUND_LOCATION` is **not** listed.
3. The development build also lists `SYSTEM_ALERT_WINDOW`, `RECORD_AUDIO` and the old
   storage permissions, which come from the development tools and libraries. Check
   whether the production bundle still has them. Any you don't use need removing (Expo
   `android.blockedPermissions` in `app.json`) **before** the Data safety form, because
   Play asks about every sensitive permission. That is a separate small change: ask
   before making it.

---

## 1. In-app prominent disclosure (already in the app)

Shown before the location permission prompt, the first time a rider taps **Go online**
(and again whenever the wording changes). Riders can open it again from "What location
we share, and when" on the online card.

> **Share your location while you're online**
>
> While you are online, Dispatch collects your phone's precise location, about once a
> minute, including when the app is closed or not in use and when your screen is off.
>
> We use it to offer you nearby deliveries, and to show your customer where you are
> after you accept their order.
>
> Sharing stops as soon as you go offline or sign out. We keep only your latest
> position, never a history.
>
> A notification stays on your phone the whole time sharing is on.
>
> **[Continue]** **[Not now]**

The permission prompt's wording (`app.json`, `locationWhenInUsePermission`):

> Dispatch shares your location only while you are online as a rider, including when
> the app is in the background or your screen is off, so we can send you nearby
> deliveries.

The service's notification: **"Dispatch: you're online"**, with the text "Sharing your
location for delivery requests. Open Dispatch and go offline to stop."

---

## 2. Foreground service declaration (Play Console → App content → Foreground service permissions)

**Foreground service type:** Location

**Describe the task the app performs with this foreground service:**

> Dispatch is a delivery app for motorbike riders and customers in Ede, Nigeria. When a
> rider taps "Go online", the app starts a location foreground service that shares the
> rider's precise location with our server about once a minute while they are
> available for work, including when the screen is off. We use it to offer the rider
> nearby delivery requests, and to show the customer where their assigned rider is
> after the rider accepts their order. The service starts only from the rider's own
> tap, shows a persistent notification ("Dispatch: you're online") the whole time it
> runs, and stops when the rider goes offline, signs out, or their rider account is
> suspended. We keep only the rider's latest position, never a history.

**What would the user impact be if the task were deferred or interrupted by the system?**

> The rider would stop receiving delivery requests near them while they are online and
> available for work, and a customer would no longer see where their rider is. After a
> few minutes without a location the rider is set offline and told so by a
> notification.

**Video link:** an unlisted YouTube link to the video in §3.

---

## 3. Demo video (30–45 s, screen recording on an Android phone)

Use a **TEST** rider account. Turn on screen recording with touches shown. No real
names, phone numbers, addresses or bank details may be visible: crop or blur them.

| Time | On screen | Say or caption |
|---|---|---|
| 0–5 s | Home screen, rider card "You are offline" | "A Dispatch rider is offline. No location is shared." |
| 5–12 s | Tap the **Go online** switch. The disclosure appears; scroll it slowly | "Before anything, Dispatch explains what it collects, when, and why." |
| 12–17 s | Tap **Continue**. Android's prompt appears; choose **While using the app** with **Precise** | "The rider allows location only while using the app." |
| 17–23 s | Card shows "You are online · Sharing your location". Pull down the notification shade: **"Dispatch: you're online"** | "Online starts a foreground service with a permanent notification." |
| 23–32 s | Lock the phone, wait a moment, unlock: a "New delivery request" notification arrives; tap it | "With the screen off, the rider still gets nearby requests, because the service keeps sharing their location." |
| 32–40 s | Back in the app, flip the switch to **offline**. Pull down the shade: the notification is gone | "Going offline stops the service and the sharing at once." |

To make the request arrive while recording, run the test order from
`docs/push-notifications-admin.md` §6 with the TEST rider online.

---

## 4. Data safety (Play Console → App content → Data safety)

Location only; the rest of the form (name, phone number, photos, financial info for
the rider's bank account, app activity) is a separate exercise.

**Location → Precise location**
- **Collected:** Yes.
- **Shared:** No. It is shown to the customer of the rider's own active order inside the
  app, as part of the service the rider uses; it is not transferred to third parties.
  Check this answer against Google's current definition of "sharing" before submitting.
- **Processed ephemerally:** No. The latest position is stored on our server while the
  rider is online and deleted when they go offline.
- **Required or optional:** Required for riders (they cannot work without it). Customers
  may choose "Use my current location" for the pickup, which is optional.
- **Why is this data collected:** App functionality. (Not advertising, not analytics, not
  personalisation, not fraud prevention.)

**Location → Approximate location**
- Collected: Yes (Android grants it with precise location). Same answers as above.

**Security practices**
- **Data is encrypted in transit:** Yes (HTTPS to Supabase).
- **You can request that data is deleted:** Yes. Give the support email or form that the
  privacy policy names; a rider's position is deleted automatically when they go offline.

**Privacy policy:** it must describe rider location collection in the same terms as the
disclosure in §1 (what, when, why, retention, who sees it).

---

## 5. Store listing

Mention in the full description, for riders: "While you are online, Dispatch shares
your location (also with the screen off) so we can send you nearby deliveries. A
notification shows the whole time; go offline to stop."

---

## 6. If Play requires the background location declaration instead (Option B)

Only if Play Console insists, or you decide riders must be able to recover after a
phone restart without opening the app.

**App changes** (a new feature task, with a new build):
1. `app.json` → `expo-location` plugin: `isAndroidBackgroundLocationEnabled: true`
   (adds `ACCESS_BACKGROUND_LOCATION`).
2. After the "While using the app" permission, ask for background access with
   `requestBackgroundPermissionsAsync()`. On Android 11+ this opens Settings, where the
   rider must pick **Allow all the time**. Explain that first, in-app, in plain words.
3. Handle the extra states: background permission denied (keep foreground service
   only), and permission removed later.
4. Update the source check in `lib/backgroundSharing.test.ts`, which currently fails if
   the app asks for background permission.

**Play Console → App content → Location permissions** (the background declaration):

> **Core functionality:** riders receive nearby delivery requests while online.
>
> Dispatch shares an online rider's precise location with our server about once a
> minute, including when the app is closed or not in use, so we can offer the rider
> nearby delivery requests and show the customer where their assigned rider is. Riders
> must be available for work with their phone in their pocket, so foreground-only
> location would mean they miss deliveries. Location is collected only while the rider
> is online, stops when they go offline or sign out, and only the latest position is
> kept.

**Video for Option B:** as §3, but at 12–17 s show the rider choosing **Allow all the
time** in Settings, and keep the disclosure on screen long enough to read "including
when the app is closed or not in use".

**Data safety:** unchanged answers. **Privacy policy and disclosure:** unchanged wording
already covers background collection.

Expect a longer review for Option B.
