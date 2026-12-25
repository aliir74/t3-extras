# T3 Extras

An unofficial custom frontend for [T3 Code desktop](https://github.com/pingdotgg/t3code). It adds 12 switches for the sidebar, composer and chat, plus text citations in HTML previews. You keep your existing desktop app, agents and threads.

This independent fork is not affiliated with, maintained by or endorsed by T3 Tools, Inc.

## Kilim

The Persian rug at the bottom of the sidebar changes as you settle threads. It has a different pattern for each day of the week. Thursday is **Cypress garden**.

![Cypress garden, a dark green woven rug with three diamond medallions and pairs of cypress trees](.github/readme/kilim.png)

Hover over the rug to see today's count, this week's breakdown and how many settled threads have merged pull requests. The design gains detail at 7 and 25 settled threads in a day. The lower border shows the week's mix of work, personal and side projects. Reopening a thread removes it from the count. The week starts on Monday in your local time zone.

**Just want the rug?** After setup, click the wand at the bottom of the sidebar. Turn off the top **Extras** switch, then turn on **Kilim**.

## Install

You need [T3 Code desktop](https://t3.codes/download), [Git](https://git-scm.com/downloads) and [Vite+](https://viteplus.dev/guide/) (`vp`). This is a source build for desktop. The phone apps are unchanged.

This revision is based on T3 Code Nightly `0.1.18-nightly.20261224.6733`. Check **About T3 Code** for your version. Other builds may use a different desktop or server API.

> [!WARNING]
> A custom frontend can read conversations, access connected environments and run commands with your desktop permissions. Review the code before building it. Only load a folder you trust.

1. Open a terminal in a folder you want to keep. Run these commands in order.

   ```bash
   git clone --branch extras https://github.com/aliir74/t3-extras.git
   cd t3-extras
   vp i
   cd apps/web
   vp build
   ```

2. Save any unsent drafts. In the desktop app, choose **View → Use Custom Frontend…**.
3. Choose **Browse…** and select the **t3-extras/apps/web/dist** folder containing `index.html`. Choose **Trust and Use**. The window reloads.
4. Open the **wand** at the bottom of the sidebar. All 12 switches start on. Switch off any you don't want. Your choices stay on this device.

Keep the build folder in place. You can close the terminal after the build finishes.

## What the switches do

| Switch                | How to use it                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Kilim                 | Settle a thread, then hover over the rug to see your counts.                                                                                   |
| Separate reasoning    | Adjust effort and speed beside the model picker when the model supports them.                                                                  |
| Compact composer      | Attach a file beside the prompt and use the smaller controls below it.                                                                         |
| Compact sidebar       | Scan threads by title and project icon, with the project name underneath.                                                                      |
| Workspace tray        | Check usage limits and context beside the thread's workspace actions.                                                                          |
| Evening mode          | Set when work threads dim. Choose **Day off** or **Working late** to override the schedule until 7 am. The theme warms at 9 pm on normal days. |
| Tether                | After spending two minutes in a thread, switch away. Use **Go back** in the strip to return.                                                   |
| Story spine           | In a thread with at least three prompts, click a prompt under the brief to jump to it.                                                         |
| Quiet margins         | Start typing to dim the side panels. Hover over a panel to bring it back.                                                                      |
| One call at a time    | Focus on the first decision in a reply with Markdown alerts. Hover over the reply to reveal the rest at full brightness.                       |
| Fold generated images | Expand the image count after a closing alert to see unlabeled images appended by Codex. Labeled images stay in place.                          |
| Slide to compare      | Drag the divider between matching **Before** and **After** images, or choose **Show side by side**.                                            |

**HTML citations** work independently of the switches. Select text in a rendered HTML preview and use the citation action to reference it in your next prompt.

Kilim and Evening mode infer work from names such as `Office` for an environment, `work-` for a repository prefix or `TASK-123` in a thread title. These guesses may differ from how you organize projects. You can [adjust the rules](apps/web/src/extras/evening.logic.ts) and rebuild.

## Update or switch back

Choose **View → Restore Bundled Frontend** to return to the standard interface. This also works if the custom page is blank.

To update, restore the bundled frontend first so the app won't reload during a build. From the root of your existing `t3-extras` checkout, run the following commands.

```bash
git pull --ff-only origin extras
vp i
cd apps/web
vp build
```

Select the rebuilt folder again under **View → Use Custom Frontend…**. If an app update causes problems, use the bundled frontend until the versions match. See the [custom frontend guide](docs/user/custom-frontends.md) for compatibility and recovery.

## Source

[Extras code and extension guide](apps/web/src/extras/README.md) · [Upstream project](https://github.com/pingdotgg/t3code) · [MIT license](LICENSE) · [Trademark policy](TRADEMARK.md)
