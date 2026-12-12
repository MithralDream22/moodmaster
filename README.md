# Moodmaster

A fork of [Moodist](https://github.com/remvze/moodist) by [MAZE (remvze)](https://github.com/remvze), reworked to take as much friction as possible out of using it.

**Use it:** <https://mithraldream22.github.io/moodmaster/>. In Chrome or Edge you can install it as an app from the address bar, on desktop or Android.

---

## Why this fork exists

This fork is purely a utility. It isn't a product, a brand or a business, and it has no accounts or analytics.

Its one goal is to make the interface get out of the way. Friction that's a small annoyance for most people can stop someone who is struggling with their mental health or living with ADHD, and small obstacles add up much faster than they seem to. Scrolling to find a control, a modal in the way, a loop you can hear repeating, a sudden jump in volume, or a setting that resets every time can each be enough to end a session before it starts.

Every change here was judged against a few rules:

- **One tap to start.** Pick a soundscape, a noise colour or a sound, and it plays.
- **Everything in one place.** Every active layer has its own controls in the mixer, which is always visible on desktop.
- **Nothing that nags.** No audible loops where they can be avoided, no abrupt starts or stops, and settings that stick.
- **Works on a phone.** The layout adapts, and the audio engine is light enough for Android.

## What changed compared to Moodist

### New sound layers

- **Generative soundscapes**, in the spirit of Endel: Focus, Deep Focus, Study, Relax, Meditate and Sleep. They're synthesized live in the browser, so they never loop. They follow the time of day (brighter and busier by day, darker and sparser at night), and Sleep winds down over its first 30 minutes. Density, tone and tempo are adjustable.
- **Deep Focus beats**: soft electronic grooves in three styles (Minimal, Arpeggio, Downtempo) with an adjustable tempo of 56–140 bpm, or off for the drone alone.
- **Noise generator** in place of Moodist's short recorded noise loops, which are removed. Old presets and share links that used them switch to the matching generator colour automatically. The generator offers any colour from deep brown to violet, with presets including soft violet and violet band. It never loops and is volume-matched across colours. Adjustable low and high cut, equal-loudness (grey) shaping and stereo width.
- **Tinnitus tuning**: a quiet matching tone to find your tinnitus pitch, then a notch or a boost in the noise around it. Your tuning is kept when you change colour.
- **Sleep aid**: a calm voice in the background from your own list of YouTube videos (audiobooks, readings, slow commentary). Each time you add it, a video starts at a random point between 10% and 79% of its length, fades in, and hands over to another video when it ends.

### Less repetition in recorded sounds

Each sound now has four variation options, and its settings stay with that sound:
- **Swell** (from Moodist): a slow rise and fall in volume.
- **Drift:** a very slight wander in pitch and speed.
- **Gaps:** a random pause between repeats, good for birds, chimes or bubbles.
- **Wander:** slow movement across the stereo field.

Loops also start at a random point each time.

### Interface

- **Opens straight into the player.** The landing page is gone.
- **Sidebar and mixer:** navigation and tools sit in a sidebar, and a persistent mixer on the right holds everything playing. It has master volume, per-layer controls, the sleep timer, and save, share, shuffle and clear.
- **Phones:** the sidebar becomes a left drawer and the mixer a bottom drawer with a now-playing bar. There's also a bottom navigation bar.
- **Sleep timer:** set it from inside the mixer (15 min to 2 h, or a custom length), with a live countdown, +15 min and cancel. It fades out so playback is silent exactly at zero.
- **Breathing:** rebuilt around the box visual from [Box Breathing](https://github.com/cosmoslab58/box-breathing). A dot travels the square one side per phase while an inner square swells and shrinks with the breath. Box 4-4-4-4 is the default, and Long box, 4-7-8 and Coherent are available. Optional ticks, chimes, voice cues and vibration.
- **Presets and share links** include the soundscape, noise and sleep aid settings.

### Under the hood

- All audio runs through one shared Web Audio graph (`src/lib/audio/`) with master volume, a sleep-timer fade and a soft limiter, replacing Howler for ambient playback.
- A light engine for phones and tablets keeps soundscapes from stuttering: a cheaper reverb and fewer voices, at the same volume. You can change it in Settings → Soundscape quality.
- The site deploys automatically to GitHub Pages on every push to `main`.

### Kept from Moodist

The library of recorded sounds, favourites, presets, shareable mixes, the binaural and isochronic generators, Pomodoro, countdown, to-do list, notepad, lofi and radio players, offline support, and self-hosting.

## Android app

Moodmaster is also built as a native Android app (Capacitor). It bundles all sounds, works offline, and keeps playing with the screen off. A notification lets you pause.

- **Install:** open the [latest release](https://github.com/MithralDream22/moodmaster/releases/latest) on your phone, tap the `.apk` file, and allow your browser to install unknown apps when asked. Newer builds install over older ones.
- **Builds** run on GitHub (`.github/workflows/android.yml`) on pushes to `android/*` branches, or by hand under Actions -> Build Android app -> Run workflow.
- **Signing:** every update must be signed with the same key. Until a permanent key is stored as repository secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), the workflow uses a key it generated and keeps in the Actions cache. GitHub drops that cache after 7 days without a build. Switching keys means uninstalling the app once, which clears its saved settings.

## Running it yourself

```bash
pnpm install
pnpm dev          # http://localhost:4321
pnpm build        # static site in dist/
```

To build for a sub-path, as GitHub Pages needs, set `BASE_PATH`:

```bash
BASE_PATH=/moodmaster/ pnpm build
```

For Docker, note that `docker-compose.yml` and the published image `ghcr.io/remvze/moodist` are the **original Moodist**, not this fork. To run this fork, build the image yourself:

```bash
docker build -t moodmaster .
docker run -d --name moodmaster -p 8080:8080 moodmaster
```

## Credit and supporting the original authors

This fork exists because other people built something good and shared it. If it helps you, please consider supporting them directly.

- **[Moodist](https://github.com/remvze/moodist)** by MAZE (remvze) is the app this fork is built on: its sound library, tools and the original idea. You can [buy them a coffee](https://buymeacoffee.com/remvze) and star the [original repository](https://github.com/remvze/moodist). The original is at [moodist.mvze.net](https://moodist.mvze.net).
- **[Box Breathing](https://github.com/cosmoslab58/box-breathing)** by Nathan Crosty (cosmoslab58) is the model for the breathing tool's design; it was reimplemented here for the web, not copied. It's a lightweight, ad-free Android app worth having on its own. Its author welcomes, but never expects, a [donation via PayPal](https://www.paypal.com/donate/?business=nathancrosty%40gmail.com&item_name=Box+Breathing&currency_code=USD).
- **Sleep aid videos.** The default videos are by [Niccyan](https://www.youtube.com/watch?v=fDAnmujWlsM) and [pannenkoek2012](https://www.youtube.com/watch?v=vgDRSQnd8yw). Watching, liking or subscribing on YouTube supports them and anyone else whose videos you add.
- **Recorded sounds** come from the creators credited in the original project, under the licences listed below.

## A note on health

This is a tool for focus and relaxation, not a medical device. The tinnitus tuning and noise colours aren't a treatment; if you're working with an audiologist, ask which approach suits you. When doing breathing exercises, breathe gently, stop if you feel dizzy, and never practise them while driving or in water.

## Licence

MIT, as in the original project. The copyright notice for MAZE is kept in [LICENSE](LICENSE). Box Breathing is also MIT-licensed.

### Third-party assets

Some sounds come from third-party providers and **are subject to different licences**:

- Sounds under the [Pixabay Content License](https://pixabay.com/service/license-summary/)
- Sounds under [CC0](https://creativecommons.org/publicdomain/zero/1.0/)
