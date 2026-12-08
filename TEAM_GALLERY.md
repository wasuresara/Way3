# Team work photos

Each person in `src/components/Staff/StaffData.js` has a `works` array. The card stays closed until that array contains at least one photo with a `src`. Placeholder entries and an empty array render nothing: no button, no strip, no blank space.

## Add photos

1. Put the images in `public/team/<member>/works/`. Use the folder name in lowercase, for example `public/team/svitlana/works/01.jpg`.
2. Replace that person’s `works` list with the public paths:

```js
works: [
  { src: "/team/svitlana/works/01.jpg", alt: "Balayage" },
  { src: "/team/svitlana/works/02.jpg", alt: "Kurzer Schnitt" },
],
```

3. On the site, the card opens a horizontal strip. Visitors swipe or drag through it. No site rebuild is required for files in `public/`, but the `works` list is in source, so that edit does need a deploy.

Leave `works: []` if that person has no photos yet.
