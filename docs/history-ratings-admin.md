# Order history and ratings: setup, admin and test guide

**History.** Customers see **Your orders** on home and riders see **Your jobs**. Each
lists orders that have ended (delivered, cancelled, not delivered because unpaid),
newest first, 20 at a time with **Load more**. Tapping one opens the usual order or job
screen; the customer's receipt is already on the order screen. Orders still in progress,
and searches that found no rider, stay on home instead. There is no new table or
function for history: each person reads only their own orders, as before.

**Ratings.**
- **Only customers rate riders**, 1 to 5 stars, with an optional comment.
- **Only after a successful delivery:** the order is delivered, payment is confirmed,
  and it is within `rating_window_days` (7) of delivery.
- **One rating per order.** It cannot be changed or deleted from the app.
- **Comments:** at most 200 characters, no phone or account numbers (7 or more digits in
  a row, ignoring spaces, dots and dashes, are refused, and the table refuses them too).
- **A suspended customer** can't rate.
- **Who sees what:**
  - the customer sees the rating they gave (on the order and as stars in history);
  - the rider sees only their **average and count** on home, and the average only from
    3 ratings, so they can't tell who gave which score;
  - admins see everything (SQL Editor, §2).
- Customers' details are not rated and nothing is shown to riders on offers.
- Ratings never touch money or the commission ledger.

Orders delivered before the delivery and payment migration have no delivery time, so
they can't be rated. In practice those are only TEST orders.

> **Privacy:** some queries below show names or addresses. Use them only to run
> deliveries, and don't share screenshots of them.

---

## 0. Before deploying the migration (read-only, once)

The migration adds a one-rating-per-order rule and a comment rule, which check rows that
already exist. Nobody could rate before (the old rule needed a status no order reaches),
so this should be 0:

```sql
SELECT count(*) AS existing_ratings FROM public.ratings;   -- expect 0
```

If it isn't 0, stop and look at those rows before pushing.

**After the push:**

```sql
SELECT
  (SELECT rating_window_days FROM public.app_settings)                                     AS window_days,   -- 7
  (SELECT count(*) FROM pg_proc WHERE proname IN ('rate_order', 'get_order_rating', 'get_my_rider_rating')) AS functions, -- 3
  (SELECT count(*) FROM pg_policies WHERE tablename = 'ratings' AND cmd = 'INSERT')         AS insert_policies, -- 0
  (SELECT count(*) FROM pg_indexes WHERE indexname IN ('orders_customer_created_idx', 'orders_rider_created_idx',
                                                       'ratings_one_per_order'))           AS indexes;        -- 3
```

---

## 1. Settings

| Setting | Default | Allowed | Meaning |
|---|---|---|---|
| `rating_window_days` | 7 | 1 to 30 | Days after delivery during which the customer can rate |

```sql
UPDATE public.app_settings SET rating_window_days = 7;
```

Widening the window reopens rating for older deliveries that haven't been rated yet.

---

## 2. Admin queries (read-only)

**Ratings on one order** (use the order's `DSP-` reference):

```sql
SELECT o.payment_reference, r.score, r.comment, r.created_at, rd.full_name AS rider
FROM public.orders o
JOIN public.ratings r ON r.order_id = o.id
JOIN public.rider_details rd ON rd.user_id = r.to_id
WHERE o.payment_reference = 'DSP-XXXXXX';
```

**Riders with a low average** (below 3, from at least 5 ratings). There is no automatic
review flag in the pilot; check this weekly and decide by hand:

```sql
SELECT rd.full_name AS rider, rd.plate_number,
       round(avg(r.score), 1) AS average, count(*) AS ratings,
       max(r.created_at) AS last_rating
FROM public.ratings r
JOIN public.rider_details rd ON rd.user_id = r.to_id
GROUP BY rd.full_name, rd.plate_number
HAVING count(*) >= 5 AND avg(r.score) < 3
ORDER BY average, ratings DESC;
```

**Recent low ratings with comments** (last 14 days, 1 or 2 stars):

```sql
SELECT r.created_at, rd.full_name AS rider, r.score, r.comment, o.payment_reference
FROM public.ratings r
JOIN public.rider_details rd ON rd.user_id = r.to_id
JOIN public.orders o ON o.id = r.order_id
WHERE r.score <= 2 AND r.created_at >= now() - interval '14 days'
ORDER BY r.created_at DESC;
```

**A rating with something it shouldn't contain** (abuse, for example). Ratings have no
admin function yet. In the SQL Editor an admin can blank the comment and keep the score:

```sql
UPDATE public.ratings SET comment = NULL
WHERE order_id = (SELECT id FROM public.orders WHERE payment_reference = 'DSP-XXXXXX');
```

---

## 3. Testing with one phone (SQL Editor)

The phone stays signed in as the **customer** `0800 000 0102`; rider `0101` is played in
SQL. Run the migration first (§0). Restart Expo on the branch with this feature, so the
new screens load.

### 3a. Three delivered, paid TEST orders, and one too old to rate

These are created already delivered and paid, so they skip the payment flow (tested in
the delivery and payment guide). Created this way they are **not charged commission**
and don't block the customer.

```sql
DO $$
DECLARE
  v_rider uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000101');
  v_customer uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000102');
  v_age interval;
BEGIN
  IF v_rider IS NULL OR v_customer IS NULL THEN
    RAISE EXCEPTION 'Sign in with the rider and the customer numbers in the app once first';
  END IF;
  FOREACH v_age IN ARRAY ARRAY[interval '5 minutes', interval '1 hour', interval '2 days', interval '8 days'] LOOP
    INSERT INTO public.orders
      (customer_id, rider_id, status, payment_status, pickup_address, pickup_lat, pickup_lng,
       dropoff_address, dropoff_lat, dropoff_lng, price_kobo, commission_kobo, distance_m, distance_source,
       package_description, created_at, accepted_at, picked_up_at, arrived_dropoff_at,
       payment_confirmed_at, payment_confirmed_by, delivered_at, payee_account_id)
    VALUES (v_customer, v_rider, 'delivered', 'paid',
            'TEST ORDER (rating test) pickup, Ede', 7.7350, 4.4360,
            'TEST ORDER (rating test) drop-off, Ede', 7.7450, 4.4450,
            205000, 30750, 2350, 'routes', 'TEST package',
            now() - v_age - interval '30 minutes', now() - v_age, now() - v_age, now() - v_age,
            now() - v_age, 'rider', now() - v_age,
            (SELECT id FROM public.rider_bank_accounts WHERE rider_id = v_rider AND status = 'verified'));
  END LOOP;
END $$;
```

**Check (R):**

```sql
SELECT o.payment_reference, o.delivered_at, r.score, r.comment
FROM public.orders o LEFT JOIN public.ratings r ON r.order_id = o.id
WHERE o.pickup_address LIKE 'TEST ORDER (rating test)%'
ORDER BY o.delivered_at DESC;
```

Expect 4 rows, none rated.

### 3b. History on the phone

1. Home: tap **Your orders**. The 4 TEST orders show as **Delivered**, newest first,
   with date, drop-off and ₦2,050. Older TEST orders from earlier tests show too.
2. If you have more than 20 ended orders, **Load more** appears at the bottom.
3. Open the newest. The receipt shows, and below it **Rate your rider**.

### 3c. Rate on the phone

1. On the newest order, try **Send rating** with no stars: the button stays disabled.
2. Type `call 0803 123 4567` in the comment: the field shows "Don't include phone or
   account numbers". Clear it.
3. Choose 5 stars, type `Fast and polite`, tap **Send rating**. The card changes to
   **Your rating ★★★★★** with the comment, and the form is gone.
4. Back in **Your orders**, that order shows ★★★★★.
5. Rate the next two orders 4 stars each (no comment).
6. Open the 8-day-old order: no rating card (outside the 7-day window).

Run **R**: three rows rated (5, 4, 4), the 8-day-old one not rated.

### 3d. Rules the app can't show (SQL)

Each line plays the customer or the rider and should fail with the message shown.

```sql
-- Rate the same order twice: "You have already rated this delivery"
DO $$
DECLARE v_customer uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000102');
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_customer, 'role', 'authenticated')::text, true);
  PERFORM public.rate_order((SELECT o.id FROM public.orders o JOIN public.ratings r ON r.order_id = o.id
                              WHERE o.pickup_address LIKE 'TEST ORDER (rating test)%' LIMIT 1), 1);
END $$;
```

```sql
-- The rider tries to rate: "Order not found"
DO $$
DECLARE v_rider uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000101');
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_rider, 'role', 'authenticated')::text, true);
  PERFORM public.rate_order((SELECT id FROM public.orders WHERE pickup_address LIKE 'TEST ORDER (rating test)%'
                              ORDER BY delivered_at LIMIT 1), 5);
END $$;
```

```sql
-- The 8-day-old order: "You can rate a rider only after a successful delivery, for a few days"
DO $$
DECLARE v_customer uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000102');
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_customer, 'role', 'authenticated')::text, true);
  PERFORM public.rate_order((SELECT id FROM public.orders WHERE pickup_address LIKE 'TEST ORDER (rating test)%'
                              ORDER BY delivered_at LIMIT 1), 5);
END $$;
```

### 3e. What the rider sees

The rider's home card shows their average once they have 3 ratings. Without a second
phone, check it in SQL as rider 0101:

```sql
DO $$
DECLARE
  v_rider uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000101');
  s record;
  n integer;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_rider, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT * INTO s FROM public.get_my_rider_rating();
  SELECT count(*) INTO n FROM public.ratings;
  RESET ROLE;
  RAISE NOTICE 'average %, count %, single ratings the rider can read: %', s.average, s.rating_count, n;
END $$;
```

Expect `average 4.3, count 3, single ratings the rider can read: 0` (more if rider 0101
was rated before). If you sign in as 0101 on the phone, home shows **Your rating
★★★★☆ 4.3 out of 5, from 3 ratings** and **Your jobs** lists these orders as
**Delivered**.

---

## 4. Clean up TEST data

Ratings on TEST orders change the TEST rider's average, so remove them. The TEST orders
stay (orders are never deleted); they are delivered and paid, so they don't block anyone.

```sql
DELETE FROM public.ratings
WHERE order_id IN (SELECT id FROM public.orders WHERE pickup_address LIKE 'TEST ORDER (rating test)%');
```

Check:

```sql
SELECT
  (SELECT count(*) FROM public.ratings r JOIN public.orders o ON o.id = r.order_id
    WHERE o.pickup_address LIKE 'TEST ORDER (rating test)%')                             AS test_ratings,     -- 0
  (SELECT count(*) FROM public.commission_entries e JOIN public.orders o ON o.id = e.order_id
    WHERE o.pickup_address LIKE 'TEST ORDER (rating test)%')                             AS test_commission;  -- 0
```
