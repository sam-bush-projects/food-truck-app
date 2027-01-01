---
status: agreed
agreed-date: 2026-12-31
---

# live-map: a food truck map where every pin is real

## Goal

Help people find food trucks that are open right now, and let trucks say where they will be and when. The promise: if a pin says open, the truck is there.

## Who it is for

- Truck owners and staff, who need a quick way to say where they are and for how long.
- Hungry people nearby, who want to know what is open now and what is coming.

A side project that could grow. Ways to earn money come later.

## Success looks like

10 trucks still checking in every week, 2 months after launch. That is the signal to build a phone app for trucks.

## In

- A website with an open-now map and a separate coming-later view, for Provo and Orem, Utah.
- Food trucks, carts and stands. The product owner approves each truck once.
- Directions, and following a truck to get alerts.
- Schedules with weekly repeats, one-tap check-in, extend, back soon and leave.
- A "Not here" button for customers.

## Out

- Ordering, payments and reviews.
- Farmers markets and other pop-ups.
- Pins added by customers.
- Noticing that a truck drove away, until the phone app.

## How it works

1. A truck signs up and is approved once.
2. The owner posts a stop: place, start, end. It shows under coming later.
3. On arrival the owner taps "We're here". Only then is the pin open. A reminder comes at the start time, because prep is when owners forget.
4. Followers get a notification, or an email. The owner gets a ready-made post to copy to social media.
5. Fifteen minutes before the end, the owner gets a reminder and can extend. Otherwise the pin comes down on time.
6. For a supply run, the owner taps "Back soon".

When things go wrong:

- The truck never checks in: the stop never shows as open.
- The truck leaves early: after 2 "Not here" reports and no answer in 10 minutes, the pin stays but says "Not confirmed". It still comes down at its end time.
- The server is down: the site is offline until it is back. The product owner gets an alert, and backups are kept elsewhere.

Limits: under $25 a month. As much as possible runs on the product owner's own server; outside services are a tunnel for public access, Apple and Google for notifications, and an email sender.

## Decisions

- Compete on pins people can trust. Similar apps exist, and reviews of one describe a trip to a truck that was not open to the public.
- Only owners and staff add trucks. Customer reports can't create or remove a pin, because that could be abused.
- Check-in is required. A posted schedule doesn't prove the truck is there.
- Website first, truck phone app second. It tests demand sooner, and a website can't follow a locked phone.
- Own server behind a tunnel, so its address stays hidden.
- Launch in Provo and Orem: a hotspot for food trucks and student activity.

## Assumptions

Not confirmed by the person.

- There is no fixed deadline.
- The server is always on and can run containers.
- The app is free for trucks and customers at launch.
- Customers need an account only to follow trucks.
- The app has no name yet.

## Specs to write

1. `live-map`: sign-up, approval, schedule, check-in, the map and "Not here" reports.
2. `deploy`: containers, the tunnel, backups and an outage alert.
3. `alerts`: following a truck, and reminders to owners.
