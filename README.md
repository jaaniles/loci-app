# Loci

Loci is a notebook and canvas app for writing and storing thoughts and memories. Notes are local Markdown files placed on a zoomable map. Loci makes no network requests.

Loci is an early Windows prototype, and its storage format may still change. macOS and Linux are untested.

## Install

Download `Loci-Setup-<version>.exe` from the [latest release](https://github.com/jaaniles/loci-app/releases/latest). It installs per user without admin rights. The installer is unsigned, so SmartScreen asks for confirmation: choose **More info → Run anyway**. Data lives in `%APPDATA%\Loci` and survives uninstall.

## Build

Requires Node.js 22.12 or later.

```
npm ci
npm start       # build and launch
npm test        # build and run tests
npm run dist    # build the installer into release/
```

Pushing a `v*` tag builds the installer in CI and attaches it to a draft release.

UI sound clips are not included. Loci plays them if `renderer/sounds/` contains the MP3s named in [ui-sounds.ts](src/ui-sounds.ts), and otherwise runs silent.

## Docs

[Design](docs/design.md), [technical spec](docs/spec.md) and [color bible](docs/COLOR_BIBLE.md).

## License

[MIT](LICENSE). Open Sans is under the [SIL Open Font License](renderer/open-sans-OFL.txt).
