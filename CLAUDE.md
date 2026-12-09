# Dear Rinna

A three.js night scene of Marina Bay (birthday site). Built with `npm run build` into `dist/`; pushing to `main`
deploys to GitHub Pages.

## Before saying a change is done, and before every commit/deploy

```
npm run ship-check
```

Builds, then renders every tour stop and every known problem close-up at desktop and phone size into `checks/`
(contact sheet: `checks/sheet.png`), reports console errors, and flags flicker (z-fighting) by rendering each view
twice with the camera nudged while time is frozen (`window.__freeze`). Look over the whole sheet, not only the
view you changed. When a new problem spot is reported, add its camera to `VIEWS` in `scripts/check.mjs`.

The bar is realism, as the real Marina Bay looks at night: no visible tiling or mesh patterns, no blotchy painted
light, lit and lively rather than dull. Don't change what wasn't asked for.

## Testing hooks

`?skip=1&clean=1&snap=1&cam=x,y,z,lx,ly,lz` opens straight onto a view; `window.__cam([...])` moves the camera;
`window.__bay` exposes the scene. Scale: 1 unit = 5.1888 m; ground level y = 0.75.
