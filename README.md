# Ghoraghuri (ঘোরাঘুরি)

Turns a Google Timeline export into a travel video, a poster, a map picture and "year in review" story cards. Everything happens in the visitor's browser. No file is ever uploaded.

Created by [@sams.jpeg__](https://www.instagram.com/sams.jpeg__) and [Sams Bin Shahadat](https://www.facebook.com/samsbinshahadat).

## Put it online with Vercel

1. Upload everything in this folder to a GitHub repository. `index.html` must be at the top level.
2. In Vercel, choose **Add New > Project** and import the repository.
3. Leave the framework as **Other** and the build settings empty, then press **Deploy**.

There is no build step. `vercel.json` adds the security headers.

## Run it on a computer

Browsers block some features when a page is opened as a file, so use a small local server:

```
npx serve .
```

The visit counter only works on Vercel, so a "not found" message for `/_vercel/insights/script.js` is normal here.

## Folders

| Folder | What is inside |
| --- | --- |
| `index.html` | The page |
| `css/` | Page colours and layout. The colours are at the top of `app.css` |
| `js/app/` | The three steps: upload, options, making and saving |
| `js/data/` | Reading the Timeline file, place names, the example trip |
| `js/film/` | Planning and drawing the video, poster and story cards. Map styles are in `looks.js` |
| `js/map/` | The map |
| `js/visits.js` | The visit counter |
| `js/lib/` | Small shared helpers |
| `data/` | Built-in world map and town names |
| `fonts/`, `vendor/` | Font and MP4 library, with their licences |

## Privacy

Never add your own `Timeline.json` to this repository. `.gitignore` blocks the usual file names when you use Git, but not when you upload through the GitHub website.

Visits are counted with Vercel Web Analytics, without cookies. It records the time, approximate location, device, browser and the site a visitor came from. It never gets the Timeline file or anything made from it. To see the numbers, open **Analytics** in the Vercel project. To stop counting, delete `js/visits.js` and the last two script lines in `index.html`, and remove the note about visits at the bottom of the page.

The map comes from OpenFreeMap, which can see which map areas a visitor's browser loads.

## Credits

- Map data © OpenStreetMap contributors, OpenMapTiles, OpenFreeMap
- Wide maps: Natural Earth (public domain)
- Town names: GeoNames (CC BY 4.0)
- Fonts: Red Hat Display and Noto Sans Bengali (SIL Open Font License)
- MP4 files: Mediabunny 1.66.8 (MPL 2.0)
