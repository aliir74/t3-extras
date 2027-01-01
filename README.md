# T3 Extras

An unofficial custom frontend for [T3 Code desktop](https://github.com/pingdotgg/t3code). It adds 15 switches for the sidebar, composer and chat, plus text citations in HTML previews. You keep your existing desktop app, agents and threads.

This independent fork is not affiliated with, maintained by or endorsed by T3 Tools, Inc.

## Kilim

The Persian rug at the bottom of the sidebar changes as you settle threads. It has a different pattern for each day of the week. Thursday is **Cypress garden**.

![Cypress garden, a dark green woven rug with three diamond medallions and pairs of cypress trees](.github/readme/kilim.png)

Hover over the rug to see today's count, this week's breakdown and how many settled threads have merged pull requests. The design gains detail at 7 and 25 settled threads in a day. The lower border shows the week's mix of work, personal and side projects. Reopening a thread removes it from the count. The week starts on Monday in your local time zone.

**Just want the rug?** After setup, click the wand at the bottom of the sidebar. Open **Threads**, keep **Weave finished threads (Kilim)** on and switch off the other extras.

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
4. Open the **wand** at the bottom of the sidebar. All 15 switches start on. Open a section to change its switches. Your choices stay on this device.

Keep the build folder in place. You can close the terminal after the build finishes.

## What the switches do

**Focus** opens first. The other headings preview their settings. Hover over a switch for details. The switch beside **Extras** pauses all 15 features. Turn it back on to restore your choices.

| Section           | Switch                            | How to use it                                                                                                                                  |
| ----------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Focus             | Evening mode                      | Set when work threads dim. Choose **Day off** or **Working late** to override the schedule until 7 am. The theme warms at 9 pm on normal days. |
| Focus             | Dim panels while typing           | Start typing to dim the side panels. Hover over a panel to bring it back.                                                                      |
| Focus             | Keep status bars last             | Show the latest closing alerts once the run completes, even after a retry. Turn off to see them as they stream.                                |
| Focus             | Focus on one question             | Focus on the first decision in a reply with Markdown alerts. Hover over the reply to reveal the rest at full brightness.                       |
| Composer & layout | Compact composer                  | Attach a file beside the prompt and use the smaller controls below it.                                                                         |
| Composer & layout | Separate effort & speed           | Adjust effort and speed beside the model picker when the model supports them.                                                                  |
| Composer & layout | Compact sidebar                   | Scan threads by title and project icon, with the project name underneath.                                                                      |
| Composer & layout | Group color background            | Tint a group and its threads using the group icon color. Emoji and iconless groups stay plain.                                                 |
| Composer & layout | Workspace tray                    | Check usage limits and context beside the thread's workspace actions.                                                                          |
| Threads           | Inline replies                    | Send a choice from an HTML card to the current thread.                                                                                         |
| Threads           | Return to a thread (Tether)       | After spending two minutes in a thread, switch away. Use **Go back** in the strip to return.                                                   |
| Threads           | Jump to key moments (Story spine) | In a thread with at least three prompts, click a prompt under the brief to jump to it.                                                         |
| Threads           | Weave finished threads (Kilim)    | Settle a thread, then hover over the rug to see your counts.                                                                                   |
| Images            | Fold generated images             | Expand the image count after a closing alert to see unlabeled images appended by Codex. Labeled images stay in place.                          |
| Images            | Slide to compare                  | Drag the divider between matching **Before** and **After** images, or choose **Show side by side**.                                            |

**Inline replies** appear below HTML cards that opt in, only in the latest completed reply while the thread is idle. On a single-choice card, clicking a choice sends it immediately. On a multiple-choice card, select the options you want, then click the combined reply under **Send this reply**.

To add buttons, pass the [example card](apps/web/src/extras/inline-reply.example.html) to `html_render` or end your HTML with a single line like `<!--t3-reply:single ["Build the preview","Show the plan"]-->`. Use `multiple` instead of `single` to allow several choices. Use one to six distinct labels of up to 80 characters each.

**HTML citations** work independently of the switches. Select text in a rendered HTML preview and use the citation action to reference it in your next prompt.

**Keep status bars last** recognizes final Markdown alerts with bold headings matching their type (Caution / Went wrong, Warning / Needs your yes, Important / Your call, Note / Open, Tip / Done). Only successful runs release alerts. Turn the switch off to see alerts from failed or interrupted runs. Ordinary quotes and fenced examples stay in place. The switch only changes the display.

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
