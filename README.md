
<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/GenPlay-dark.svg">
  <img src="assets/GenPlay.svg" alt="GenPlay" width="420">
</picture>

# GenPlay

**AI-Native Interactive Game Agent Platform**

> Describe the first version. Play your way to the next.


[GenPlay](#what-is-genplay) · [Weave](#weave) · [One Run, Three Ways](#one-run-three-ways) · [Getting Started](#getting-started) · [Runtime](docs/agent-runtime.md)

#### [English](./README.md) | [中文文档](./README_CN.md)

</div>



## What is GenPlay?

GenPlay is a game studio where you can design by playing. Describe a game to the agent, try it on the canvas, then tune it with your own inputs. The studio includes 20 preset games, a programmable Weave mode, conversational editing, snapshots, automated playtests and single-file HTML export.

## Plan a playable draft

Select **规划一款游戏** in chat to preview a four-step creation plan. Edit the third step to read **把玩家速度改为 7，敌人速度改为 2** to set player and enemy speed independently. Choose **只做下一步** to create a draft. Reopen the conversation in **历史会话** and select **继续计划** to apply the theme, adjust movement and compare scores with the same inputs. Send **回顾上次创作** to review the last actions and their measured duration.

## Weave

**Your route becomes the score for the next level.**

1. Ask the agent to “create a branching Weave world” or choose **创作织境**. Click stars to sail toward them. Rescue the little white light and finish the round to gain a companion on your next trip.
2. Choose **用本局路线和规则** under the preview. Move a star higher to raise its pitch, choose a sky, animation and instrument, then combine triggers with effects. Try clearing hazards every four beats.
3. Choose **从本章开始试演** to try the score without recording progress. Save it as a separate draft when ready. You can also turn movement from games like Snake into a new score.

The first harbor has three exits. Finish normally to play a reversed melody, touch the white beacon before winning to collect echoes across the islands, or survive 20 seconds in a sheltered bay after a loss. Select any chapter to add a branch. A game can contain up to nine chapters.

Progress stays in this browser per game. After three wins the lighthouse clears hazards every eight beats. Sharing a game or exporting its HTML carries the design without the player's history.

## One Run, Three Ways

**Would a faster ship dodge the enemy or overshoot the target?**

1. Create a shooter in the studio and save it.
2. Ask the agent to “compare feel” or select **一局三变** beside the preview. The same inputs now drive three ships at different speeds.
3. Jump to the first scoring difference, rewind a few frames and take control. Try releasing the arrow key a little earlier.
4. Save your favorite version as a new draft. The original stays in your library.

With the default shooter and seed 42, two ships score by frame 104. The fastest one misses. Rewind and see if you can change that.

### Test three paths

Select **录一局** to record a run with the keyboard or on-screen controls. Choose **用这局进化** to try eight settings. Record up to two more runs with different movement patterns. GenPlay selects one pair of settings across all recordings and replays each run alongside the original. Ask **回顾三局** in the same chat to see which runs improved, tied or regressed.

The ten-second comparison changes one parameter at a time. It supports shooters, collection adventures, platformers, racing, brick breakers and Snake.

### One move apart

**Could you land that shot without changing the ship’s speed?** GenPlay Agent replays your recording with the original settings and seed, changing one action at a time. If a move helps, choose **试这一招** to watch it, then **回到出招前** to take control just before the move. You can restore your recording at any time.

Ask **下一局怎么试** in the same chat. If none of the tested moves helped, the agent says so and suggests an experiment for the next run.

### Echo Voyage

**Which note holds the move that changed your score?**

1. Record one to three runs of at least a second each. After comparing the runs, select **试演回声航路**.
2. Each recording becomes a chapter. Direction shapes pitch and the rhythm of your inputs sets the tempo. Light the stars in sequence to sail to the next chapter.
3. When GenPlay Agent finds a better move, touch the white beacon before finishing that chapter. Follow the new branch to hear the change marked in gold on the score.
4. Choose **另存并打开航路** to open a separate draft in Weave and edit its sounds, animation and rules.

To reopen the latest score, select the original in the same chat and type **Echo Voyage**. Record again after editing the original, resetting the session or restarting the service.

## Getting Started

GenPlay is engineered as a **full-stack, modular architecture** — three layers work together as one seamless system.

```
GenPlay/
├── agent/       # Agent 智能体核心层（编排/上下文/任务拆解/工具链）
├── backend/     # 后端 API 服务层（端口 7500）
├── web/         # Web 前端交互层（端口 4399）
└── website/     # 官方展示站（端口 5500，独立）
```

### One-Click Startup

```bash
# Run from the extracted project root

# Node.js >= 22.19.0 (root + agent + web + backend)
npm run setup

# start backend (7500) + web (4399) together
npm run dev
```

- **Web Frontend** → http://localhost:4399
- **Backend API** → http://localhost:7500

GenPlay Agent plans, edits and playtests locally by default. Configure `GENPLAY_MODEL_KEY`, `GENPLAY_MODEL_URL` and `GENPLAY_MODEL` on the server for online planning.

Create a shooter and change the player speed in chat. The playtest card compares scores and the first scoring frame using the same inputs. You can repeat the test on the latest saved version. See [runtime notes](docs/agent-runtime.md).

### Run Layers Individually

```bash
npm run backend   # 仅启动后端 (7500)
npm run web       # 仅启动前端 (4399)
npm run website   # 仅启动官方展示站 (5500)
```


## License

GenPlay is licensed under the MIT License. See [LICENSE](./LICENSE) for details.

See [deployment and data handling](SECURITY.md).
