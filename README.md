<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/GenPlay-dark.svg">
  <img src="assets/GenPlay.svg" alt="GenPlay" width="320">
</picture>

**Describe a game. Play a round. Turn that round into the next level.**

English · [简体中文](README_CN.md)

[Quick start](#quick-start) · [Try the demo](#one-run-three-ships) · [Weave](#weave-a-world) · [Roadmap](docs/roadmap.md) · [Development](#development) · [MIT](LICENSE)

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

## Resonance branches

Try `Plan first create an adventure game, dash then crystal then dash then crystal within 1 second for a shield, on return bonus, ice star`. Edit the chain, time window and rewards before creating the game. Select **Test 3 routes** to scrub through the action or jump to the first trigger. Switch to **Simulated return** to check the reward on a lit stage. Each route runs for up to 15 seconds using only this step’s settings. No player history or draft is written.

GenPlay retests longer windows with the same seed. If all three routes miss, it can also try shorter chains that keep the finishing move. Only changes that trigger on more routes appear as suggestions. After creation, choose **Preview suggested branch** in the playtest report or type `Plan first: tested change`. Running the plan creates and checks a separate draft while preserving the original.

Play a shooter, platformer or collection adventure to the end. Open **Resonance branch** below the playfield. In adaptive mode, GenPlay picks an action chain for the next run from combos you actually performed. It favors familiar moves after a loss and longer chains after repeated success.

With a collection adventure selected, try `Create a resonance branch, dash then crystal within 4 seconds, shield, on return bonus, ice star`. The Agent saves a separate draft. Dash and collect a crystal within four seconds to earn a shield. Finish the run to light that room. Come back and repeat the chain to score a bonus.

Adjust the order of one to four actions, set the time window and preview the colors, motion and sound. **Test 3 routes** runs three automated play styles. A miss means that route did not trigger the chain. **Test branch** lets you play without changing your world.

Each game keeps its lit stages and combo summaries from the last three completed runs in this browser. **Clear memory** resets them. A new draft carries the rule and starts with its own memory.

## Weave a world

Type `create a branching Weave world` in studio chat. Click stars to sail between them. Touch the white beacon before finishing to discover a different route.

| Try this | What changes |
| --- | --- |
| Move a star higher on the map | Its note rises in pitch. The route doubles as a score. |
| Set a dash rule to trigger every two dashes | Clear hazards, sound a bass note and trigger a burst together. |
| Finish a chapter and choose **Try chapter** | Preview a new route shaped by your dashes, hits and results. **Add to map** keeps it editable. |
| Choose **Remember run** | Keep up to six summaries per game in this browser. **Forget run** removes a summary. |

**Give the next run a memory.** Try `Plan first: Create a Weave world, melody C4 E4 G4 C5, dash to score and remember ember, with ember dash followed by lighting a star to clear hazards and switch to sky dusk`. Run the plan and choose **Simulate two runs from the start**. The second run unlocks a combo. Light a star within two beats of a dash to change the sky and clear hazards. Marks earned in actual play stay in this browser, per game.

After a run, the agent uses your play summary to generate nine routes. It simulates two visits to each and keeps three alternatives. Choose **Watch both runs** to compare them before adding one to the map.

You can also turn a recorded run into music. Record at least one second, evolve the run and choose **Preview voyage**. Each recording becomes a chapter. Save the voyage as a separate Weave draft to edit its notes, rules and branches.

## Working with GenPlay Agent

### Direct a campaign

Open a saved platformer, shooter or adventure and select **Campaign director**. The agent tries three routes per scene, compares the first visit with a simulated return and preserves authored scene rules. Waves and boss fights get separate rules. A result of 2/3 means two routes triggered the rule on both visits.

1. Select **Preview campaign**. Choose a route, jump to its first trigger or scrub to any frame and select **Play from here**.
2. Try **Assist** or **Combo challenge** where available. **Edit cues** sets the character, camera, effect and sound timing for that scene. Select **Update campaign plan** to keep your choices.
3. Preview the updated plan and select **Save as branch**. The agent creates one independent draft. In platformers, **Stage run** shows a complete three-stage route for the selected combination.

To work from your own inputs, record two or three different scenes in one group. Choose **Direct campaign from replays** when at least two scenes qualify. The session keeps derived measurements and rules. Raw inputs expire when the recording window closes. In this mode you can play each scene from its starting point.

**Repair a missed jump.** Choose any of the three stages and record the jump through the fall. The agent can adjust lift timing, crumble time, spring strength or footing on a single island. Choose **Evolve this run** and, when available, **Repair landing from replays**. Compare the new footing, take over before the jump and [test the three-stage route](docs/roadmap.md#2--keep-the-first-jump) before saving a branch.

**Combine replay edits.** Select **Preview together** to try up to three landing changes with one rule and its timing. Compare the first visit with a simulated return, then save the changes in a single new draft. To reopen the recommendation, type `Combine replay edits` in the same session while the original is unchanged.

**Turn a replay into a rule.** Start at a boss or an adventure room. Choose the stage, room or boss the rule applies to. Try a firing lane or a shortcut, compare both visits and [time the character, camera, motion and sound](docs/roadmap.md#5--direct-a-scene). Save the pattern locally to try it in another campaign.

**Compare pacing.** For racing, snake and brick breaker, switch between verified layouts at the same replay frame. When available, shorter and longer options show the mean time for full automatic runs. See the [roadmap and examples](docs/roadmap.md) for the checks behind each option.

- **Build a board from a playthrough.** Start with `Create Lotus Gates, seed 4399` or `Create Star Forge, seed 4399`. Place paired gates, reefs and lotuses, or paint a chain of cores, relays and armored bricks. In the preview, open **Test routes** to scrub a verified route, take control or capture a silent clip.
- **Replay a missed turn or rebound.** On a 24 × 16 snake grid or 10 × 5 brick field, choose **Record** and **Evolve this run**. GenPlay compares up to 24 layouts using the same inputs from up to three ten-second recordings. When a layout improves the recordings, **Evolve board from replays** shows both runs. You can jump to the first difference, edit the board and save a separate game. Full test runs use automated controls.
- **Design a race around a playthrough.** Type `Create a sunset sprint, seed 4399 then add an ember motion companion`. Edit the 18 rows of traffic, choose a sky, and open **Test drive** in the plan preview. Scrub to a lane change, take the wheel or record a silent clip. In any three-lane race, choose **Record** and **Evolve this run**. When a course improves the recorded runs, **Build track from replays** shows the same inputs side by side. Approving the plan saves a separate game.
- **Film a playable scene.** Type `Create 4 dusk 3D phase rooms, seed 4399 then add an ember motion companion`. In **Phase Ruins**, open **Route replay**, set the camera to **Follow events**, and select a switch, pickup or hit on the timeline to play from that frame. **Record video** captures the full route from the start. Keep the tab visible, then download the silent MP4 or WebM. Only the game canvas is recorded.
- **Tune a patrol.** When a guard defeats the guide, select **Tune patrols** or open **Play full plan**. The Agent tries moving one guard in the failed room and replays the entire route with the same guard types, count and player stats. If a move clears every room, compare the two runs before adding the change to the plan.
- **Draw a playable puzzle.** Type `Create 4 phase rooms, seed 4399`. Open the map step and paint switches, gates, crystals or guards. Amber gates start open. Each switch flips which gates you can cross. If a map is blocked, the editor looks for a single tile that can open a route. In **Play full plan**, select **Route replay**, scrub to a turn and choose **Play from here**. The guide uses ordinary movement and can lose to a guard. Press **H** or tap **?** during play to see the next moves. On a saved adventure, `Reroll room 2, seed 73` keeps the other rooms intact.
- **Animate a companion.** With an adventure, shooter, platformer, racing, snake, breakout or Weave game selected, type `Animate companion`. Edit the first step to move keyframes and tune the wings, glow, tilt and lift. Try the full plan, dash or jump, and check which reactions fired in the automated playtest. After running the plan, try `Set the companion score reaction to 0.6 seconds` to retime one reaction without changing the poses. You can also open **Motion companion** above the game, choose **Add & play**, and save before exporting.
- **Build a rule from a replay.** Record a shooter, platformer or adventure run and choose **Evolve this run**. If a sequence works on both visits, **Branch from replays** lets you compare the two with identical controls. For example, earn a shield by dashing and collecting a crystal. On a return to that stage, dash again after the crystal to recharge. Check each trigger frame, play both versions, then save a separate branch. The return is a simulation. In the saved game, completing a run with a lit stage unlocks its return rule in this browser.
- **Tune the opening.** Select a shooter, platformer, adventure, racing, brick breaker or snake game and type `Optimize opening`. Three simulated play styles try up to six settings. The best candidate must shorten time to the first meaningful event again on a second seed with four frames of input delay, without losing a previously successful run. Try it in **Play full plan** before applying it. If recordings exist for this version in the current session, they also inform the choice.
- **Use your own controls.** Choose **Record** → **Evolve this run** → **Optimize from replays**. Scrub the original and the candidate together. If a faster setting made a run worse, **Inspect regression** jumps to the affected run. **Draft plan for review** keeps changes pending until you approve them. The local session retains measurements for the latest group of up to three runs per game, across six recent games. The action sequence is discarded after analysis on the server and only remains in the open replay window. Reopen the session and type `Optimize from replays` to reuse measurements for an unchanged game.
- **Play before saving.** Try `Plan first: Create an adventure game, dash then crystal for a shield`. Choose **Play full plan** to take the controls. When you adjust a saved game, switch between the original and the proposed settings. Return to the plan to revise it or run it to save.
- **Change direction mid-run.** During live online creation, send an update such as `Keep the level, give the player 6 HP`. The current action finishes. GenPlay skips the remaining outdated steps and replans with the latest game state and playtest results.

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
