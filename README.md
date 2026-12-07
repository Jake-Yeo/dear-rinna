# Dear Rinna

A birthday site for Mom: Marina Bay at night in 3D, with Memory Bay (photos by year), Layers of Love (a kueh lapis of messages), an ang bao letter, and fireworks she can set off.

Live at **https://jake-yeo.github.io/dear-rinna/**. Every push to `main` rebuilds and republishes it in about two minutes.

## Change the words

Everything personal is in **`content.js`**: the greeting, each family member's kueh lapis message and the letter. Lines starting with ✏️ are samples; replace them with your own words (the ✏️ itself never shows on the site).

## Add photos

Put photos in the folder for their year: `photos/2002/`, `photos/2003/` … `photos/2026/`.

- **From your Mac:** copy them into the folders, then
  ```bash
  git add photos && git commit -m "Add photos" && git push
  ```
- **From your phone or browser:** on github.com open the repo → `photos` → the year folder → **Add file → Upload files**.

Any format works, including iPhone HEIC. The site makes small and large web copies automatically and **removes location and camera data**, so the published photos don't reveal where they were taken. Your originals stay in the repo untouched.

Photos within a year are ordered by the date they were taken. Memory Bay shows up to 14 per year in the spiral; tapping one opens all of that year's photos.

**Captions** (optional) go in `photos/captions.txt`:
```
2005 | The year we moved
2005/IMG_1234.jpg | First day at the new house
```

Keep the total to a few hundred favourites rather than every photo since 2002. GitHub repos work best under about 1 GB.

The site is public: anyone with the link can see it. It isn't listed anywhere or searchable, but choose photos with that in mind.

## Preview on your Mac before pushing

```bash
npm install          # once
npm run dev          # builds, then open http://localhost:5173
```

## How it's built

- `src/scene.js`: Marina Bay at night: sky with city-lit clouds, reflective water, SkyPark, Flyer, Esplanade, skylines, boats
- `src/shore.js`: shorelines, embankments, promenade lamps, trees, traffic, mist, and the foreground promenade with palms
- `src/models.js`: loads the real models in `models/` (Marina Bay Sands towers, Supertree Grove, ArtScience Museum, Helix Bridge) and lights them for night
- `src/memories.js`: the photo spiral
- `src/fireworks.js`: fireworks
- `src/main.js`: camera, opening sequence, rooms
- `scripts/build.mjs`: processes photos and bundles everything into `dist/`
- `.github/workflows/publish.yml`: builds and publishes on every push

3D models: Helix Bridge by Sengchor (CC BY 4.0, Sketchfab); Marina Bay Sands by Hafidh I.; Supertrees and ArtScience Museum by wilbert J. (3D Warehouse). The originals live outside the repo; `models/` holds compressed copies.

Fonts: Cormorant Garamond, Manrope and Noto Serif CJK (all SIL Open Font License; licences in `fonts/`).
