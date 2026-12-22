<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/GenPlay-dark.svg">
  <img src="assets/GenPlay.svg" alt="GenPlay" width="320">
</picture>

**Describe a game. Play a round. Turn that round into the next level.**

English · [简体中文](README_CN.md)

[Quick start](#quick-start) · [Try the demo](#one-run-three-ships) · [Weave](#weave-a-world) · [Development](#development) · [MIT](LICENSE)

</div>

GenPlay is an open-source game studio that runs on your computer. Build a playable draft with GenPlay Agent, replay your inputs across different settings, and export your favorite version as a single HTML file.

![GenPlay Studio with a space shooter prompt and a gallery of playable starting points](assets/home-en.jpg)

## Quick start

Install **Node.js 22.19.0 or newer** with npm. The built-in planner and game engines work without a model key.

```sh
git clone https://github.com/Yuan-ManX/GenPlay.git
cd GenPlay
npm run setup
npm run dev
```

Open [GenPlay Studio](http://localhost:4399). If you downloaded the source archive, run the last two commands from the extracted folder.

The interface starts in English. Use the globe menu for 简体中文, 日本語, 한국어 or Español.

## One run, three ships

**Does a faster ship help you land the first shot?** Try this with the built-in replay.

1. Select **Space shooter** on the home screen and press **Enter**.
2. Choose **Try 3 variants** above the preview. All three ships receive the same inputs and random seed. Only movement speed changes.
3. Select **First difference**. In the default setup with seed 42, the original and slower ships score 10 points by frame 104. The fastest ship misses.
4. Rewind a few frames, choose **Play from here**, and release the movement key earlier. Save a variant as a new draft to keep the original.

![Frame 104 of the same replay at speeds 4.6, 3.22 and 5.98, with scores of 10, 10 and 0](assets/trial-en.png)

To use your own inputs, choose **Record** and then **Evolve this run**. GenPlay tests eight settings and selects two variants to compare with the original. Add up to two more runs to see where the same change helps or hurts.

Replay comparisons support shooters, collection adventures, platformers, racing, brick breakers and Snake. Each run lasts up to ten seconds.

## Weave a world

Type `create a branching Weave world` in studio chat. Click stars to sail between them. Touch the white beacon before finishing to discover a different route.

| Try this | What changes |
| --- | --- |
| Move a star higher on the map | Its note rises in pitch. The route doubles as a score. |
| Set a dash rule to trigger every two dashes | Clear hazards, sound a bass note and trigger a burst together. |
| Finish a chapter and choose **Try chapter** | Preview a new route shaped by your dashes, hits and results. **Add to map** keeps it editable. |
| Choose **Remember run** | Keep up to six summaries per game in this browser. **Forget run** removes a summary. |

You can also turn a recorded run into music. Record at least one second, evolve the run and choose **Preview voyage**. Each recording becomes a chapter. Save the voyage as a separate Weave draft to edit its notes, rules and branches.

## Working with GenPlay Agent

- **Plan before building.** Choose **Plan first** and enter `Create a branching Weave world`. Change a rule to clear dark stars every third dash, then run the plan. The playtest shows how often the rule fired and the first frame it triggered. Resume unfinished plans from chat history.
- **Check an edit.** Gameplay changes trigger a local engine simulation. Compare the score, first scoring frame and time survived under matching inputs. These runs measure behavior. You decide how the controls feel.
- **Choose a model.** Local mode uses built-in commands and 20 game presets plus Weave. For open-ended planning, set `GENPLAY_MODEL_KEY`, `GENPLAY_MODEL_URL` and `GENPLAY_MODEL` in the backend environment before starting. The URL should include the API version, such as `/v1`. The server appends `/chat/completions`.

Online requests can include chat history, game settings and tool results. Keep keys on the server. The local studio is designed for one trusted user. Read the [deployment notes](SECURITY.md) before exposing it to a network.

## Development

Run all commands from the repository root. One manifest and lockfile cover the studio, agent, API and website.

| Command | Purpose |
| --- | --- |
| `npm run setup` | Install locked dependencies with `npm ci` |
| `npm run dev` | Start the studio on 4399 and the API on 7500 |
| `npm run web` · `npm run backend` | Start either service independently |
| `npm test` | Run agent, gameplay, streaming and localization tests |
| `npm run build` · `npm run preview` | Build and preview the studio with the API running |
| `npm run website` · `npm run build:website` | Serve the public site on 5500 or build it into `public/` |
| `npm run release:source` | Create a source archive from a Git checkout with Python 3 |

Start with the [agent runtime](agent/core/genplayRuntime.js), [game engines](web/src/gameplay/registry.js), or [HTML exporter](agent/export/playableBuilder.js). The [detailed runtime guide](docs/agent-runtime.md) is in Chinese.

## Contributing

For gameplay changes, include the game type, seed, inputs and expected outcome so others can replay the same moment. Run `npm test` and `npm run build` before submitting a pull request.

GenPlay is available under the [MIT License](LICENSE).
