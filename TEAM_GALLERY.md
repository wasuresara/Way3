# Team work photos

Each person in `src/components/Staff/StaffData.js` has a `works` array. An empty array shows “coming soon” in the current language. Placeholder entries are the soft frames you see until real photos are added.

## Add photos

1. Put the images in `public/team/<member>/works/`. Use the folder name in lowercase, for example `public/team/svitlana/works/01.jpg`.
2. Replace that person’s `works` list with the public paths:

```js
works: [
  { src: "/team/svitlana/works/01.jpg", alt: "Balayage" },
  { src: "/team/svitlana/works/02.jpg", alt: "Kurzer Schnitt" },
],
```

3. The card opens the gallery on click. Visitors can swipe, use the arrows, or use the keyboard arrows. No site rebuild is required for files in `public/`, but the `works` list is in source, so that edit does need a deploy.

Leave `works: []` if that person has no photos yet.
