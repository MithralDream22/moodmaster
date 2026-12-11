<div align="center">
  <img src="/assets/banner.png" alt="Moodist Logo Banner" />
  <h2>Moodist 🌲</h2>
  <p>Ambient sounds for focus and calm.</p>
  <a href="https://moodist.mvze.net">Visit <strong>Moodist</strong></a> | <a href="https://buymeacoffee.com/remvze">Buy Me a Coffee</a>
  <br/><br/>
  <div>
    <a href="https://gitviews.com/">
      <img src="https://gitviews.com/repo/remvze/moodist.svg" alt="Repo Views" />
    </a>
  </div>
</div>

---

## Features

- 84 curated ambient sounds you can layer into custom soundscapes.
- Smooth fade transitions on play/stop and sleep timer shutdown.
- Shareable mixes via URL with one-click import.
- Presets to save, rename, delete, and instantly reapply mixes.
- Built-in binaural beat and isochronic tone generators.
- Built-in breathing exercise, Pomodoro, countdown, todo, and notepad tools.
- Installable PWA with offline caching.
- Open-source and self-hostable with Docker.
- And much more!

### Generative layers (this fork)

- **Soundscapes**: six generative soundscapes (Focus, Deep Focus, Study, Relax, Meditate, Sleep) synthesized live with Web Audio. Harmony, melody and rhythm are generated continuously, so nothing repeats. They follow the time of day (brighter and busier by day, darker and sparser at night), and Sleep winds down over its first 30 minutes. Density and tone are adjustable.
- **Noise generator**: procedural noise in any colour from deep brown (−12 dB/oct) to violet (+6 dB/oct) and beyond, with presets (brown, pink, grey, white, blue, violet, soft violet, violet band), low/high cut, equal-loudness (grey) shaping and stereo width. Generated in an AudioWorklet, so it never loops. Levels are loudness-matched across colours.
- **Tinnitus tuning**: a matching tone to find your tinnitus pitch, then a notch or boost around it. The tuning is kept when you switch colours.
- **Anti-repetition for samples**: per-sound *Drift* (slight pitch/speed wander), *Gaps* (random silence between repeats, with a fresh pitch offset each time), *Wander* (slow stereo movement) alongside *Swell*. Loops also start at a random point. Settings stay with the sound.
- **Deep Focus beats**: synthesized electronic grooves in three styles (Minimal, Arpeggio, Downtempo, or off) with a gentle sidechain pump, bar-aligned harmony, a tempo-synced delay and arrangement changes every 8 bars. Tempo is adjustable from 56 to 140 bpm (Focus and Study pulses too).
- **Breathing**: a box-breathing timer modelled on [cosmoslab58/box-breathing](https://github.com/cosmoslab58/box-breathing) (MIT). A dot travels the box one side per phase, leaving a trail, while an inner square swells and shrinks with the breath. Presets (Box 4-4-4-4 by default, Long box, 4-7-8, Coherent), per-phase lengths, session length, get-ready countdown, tick/beep/voice counts, chime or spoken phase cues, and optional vibration.
- **Sleep timer in the mixer**: quick lengths (15 min to 2 h or a custom length), a live countdown with +15 min and cancel, and a 10-second fade so playback is silent exactly when the timer ends.
- **Sleep aid**: a talking voice in the background from your own list of YouTube videos (audiobooks, readings, slow commentary). Each time it's added to a mix, a video starts at a random point between 10% and 79% of its length, fades in, follows play/pause and the sleep timer, and moves on to another video when it ends. Add videos by pasting any YouTube link; ones YouTube refuses to embed are skipped. It uses YouTube's official embedded player (shown in the mixer), so YouTube's own ad rules apply; YouTube Premium removes ads when you're signed in to YouTube in the same browser.
- **Mixer layout**: sidebar navigation, a persistent mixer with every active layer, master volume, save/share/shuffle/clear. On narrower screens the mixer becomes a drawer with a now-playing bar; on phones navigation moves to a bottom bar.

All audio runs through one shared graph (`src/lib/audio/`) with a master gain, a sleep-timer fade stage and a soft limiter.

## Self-Hosting

### 1. Run with Docker

```bash
docker run -d \
  --name moodist \
  -p 8080:8080 \
  ghcr.io/remvze/moodist:latest
```

The open:

```
http://localhost:8080
```

### 2. Run with Docker Compose

A `docker-compose.yml` is included at the project root.

Run:

```bash
docker compose up -d
```

Then open:

```
http://localhost:8080
```

## Contributing

Please check [CONTRIBUTING.md](CONTRIBUTING.md) file.

## Support Moodist

Please give a star if you liked this project.

You can also [Buy Me a Coffee](https://buymeacoffee.com/remvze) to help me maintain Moodist.

## License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details.

### Third-Party Assets

Some sounds used in this project are sourced from third-party providers and **are subject to different licenses**:

- Sounds licensed under the **Pixabay Content License**: [Pixabay Content License](https://pixabay.com/service/license-summary/)
- Sounds licensed under **CC0**: [Creative Commons Zero License](https://creativecommons.org/publicdomain/zero/1.0/)
