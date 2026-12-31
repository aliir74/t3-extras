import { readReplyCard } from "./inlineReply.logic";
import { deriveMessagesTimelineRows } from "../components/chat/MessagesTimeline.logic";
import { MessageId, RunId } from "@t3tools/contracts/baseSchemas";
import type { TimelineEntry } from "../session-logic";
import { streamingBody, withClosingStatus } from "./statusBars.logic";
import { appendGeneratedImageEmbeds } from "@t3tools/shared/generatedImageMarkdown";
import { splitGeneratedImages } from "./generatedImages.logic";
import { describe, expect, it } from "vite-plus/test";

import { eveningPhase, extrasDay, namesWork, threadKind } from "./evening.logic";
import { layoutCloth, weave, type Cloth } from "./kilim.logic";
import { spineLabel, spineNodes } from "./spine.logic";
import { ANCHOR_DWELL_MS, cut, IDLE_TETHER, look, MOVED_ON_MS, visit } from "./tether.logic";

const auto = { fadeHour: 16, today: { day: "", mode: "auto" as const } };
// Tuesday.
const at = (hour: number, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute);

describe("evening", () => {
  it("fades work at the chosen hour and warms at 9 pm and 11:30 pm", () => {
    expect(eveningPhase(at(15, 59), auto)).toEqual({ rest: false, warm: 0 });
    expect(eveningPhase(at(16), auto)).toEqual({ rest: true, warm: 0 });
    expect(eveningPhase(at(21), auto)).toEqual({ rest: true, warm: 1 });
    expect(eveningPhase(at(23, 30), auto)).toEqual({ rest: true, warm: 2 });
    expect(eveningPhase(at(6, 59), auto)).toEqual({ rest: true, warm: 2 });
    expect(eveningPhase(at(7), auto)).toEqual({ rest: false, warm: 0 });
  });

  it("rests work all day on a weekend and on a day marked off", () => {
    expect(eveningPhase(at(11, 0, 26), auto).rest).toBe(true);
    const off = { ...auto, today: { day: extrasDay(at(11)), mode: "off" as const } };
    expect(eveningPhase(at(11), off).rest).toBe(true);
    expect(eveningPhase(at(11, 0, 23), off).rest).toBe(false);
  });

  it("holds a late night back past midnight, until the morning", () => {
    const late = { ...auto, today: { day: extrasDay(at(22)), mode: "late" as const } };
    expect(eveningPhase(at(1, 0, 23), late)).toEqual({ rest: false, warm: 0 });
    expect(eveningPhase(at(21, 0, 23), late).warm).toBe(1);
  });

  it("tells the three worlds apart", () => {
    const project = { workspaceRoot: "/Users/a/x", repositoryKey: null, machine: "Laptop" };
    expect(threadKind({ ...project, repositoryKey: "github.com/work-inc/backend" })).toBe("work");
    expect(threadKind({ ...project, repositoryKey: "gitlab.com/work-production/x" })).toBe("work");
    expect(threadKind({ ...project, machine: "Office" })).toBe("work");
    expect(threadKind({ ...project, repositoryKey: "github.com/personal/example" })).toBe("own");
    expect(threadKind(project)).toBe("personal");
  });

  it("knows work done in the vault by its pull request or its name", () => {
    const work = (title: string, ...pullRequestRepositories: string[]) =>
      namesWork({ title, pullRequestRepositories });
    expect(work("Fix the card", "work-inc/work-platform")).toBe(true);
    expect(work("Review TASK-123")).toBe(true);
    expect(work("Fix the card", "personal/example")).toBe(false);
    expect(work("Discuss dinner")).toBe(false);
  });
});

describe("kilim", () => {
  const weft = (date: Date) => ({ at: date.getTime(), kind: "work" as const, merged: false });

  it("keeps a woven thread the list dropped, unpicks a reopened one and clears last week", () => {
    const cloth: Cloth = {
      dropped: weft(at(9)),
      reopened: weft(at(10)),
      old: weft(at(9, 0, 18)),
    };
    const next = weave(cloth, [{ key: "reopened", weft: null }], at(12));
    expect(Object.keys(next)).toEqual(["dropped"]);
    expect(weave(next, [], at(12))).toBe(next);
  });

  it("rotates at local midnight and repeats next Monday", () => {
    const names = [
      "Crown jewel",
      "Star chain",
      "Ram’s horns",
      "Cypress garden",
      "Jewel lattice",
      "Silk road",
      "Pomegranate orchard",
      "Crown jewel",
    ];
    for (const [offset, name] of names.entries()) {
      expect(layoutCloth({}, at(0, 0, 21 + offset)).pattern).toBe(name);
      expect(layoutCloth({}, at(23, 59, 21 + offset)).pattern).toBe(name);
    }
  });

  it("counts today's detail separately from this week's border and merged threads", () => {
    const cloth: Record<string, ReturnType<typeof weft>> = {
      monday: { ...weft(at(23, 59, 21)), merged: true },
      lastWeek: weft(at(23, 59, 20)),
    };
    for (let i = 0; i < 96; i++) cloth[`t${i}`] = weft(at(0, i));
    expect(layoutCloth(cloth, at(12))).toMatchObject({ today: 96, work: 97, merged: 1 });
    expect(layoutCloth(cloth, at(0, 0, 23))).toMatchObject({ today: 0, work: 97, merged: 1 });
  });
});

describe("tether", () => {
  const settled = visit(look(IDLE_TETHER, true, 0), "a", 0);

  it("ties to the thread you were really in, counts hops, and lets go when you are home", () => {
    let tether = visit(settled, "b", ANCHOR_DWELL_MS);
    expect(tether).toMatchObject({ anchor: "a", hops: 1, leftAt: ANCHOR_DWELL_MS });
    tether = visit(tether, "c", ANCHOR_DWELL_MS + 1_000);
    expect(tether).toMatchObject({ anchor: "a", hops: 2 });
    expect(visit(tether, "a", ANCHOR_DWELL_MS + 2_000)).toMatchObject({ anchor: "a", hops: 0 });
    expect(cut(tether).anchor).toBeNull();
  });

  it("ignores a glance, time spent in another app, and pages that are not threads", () => {
    expect(visit(settled, "b", 5_000).anchor).toBeNull();
    const away = look(settled, false, 5_000);
    expect(visit(away, "b", ANCHOR_DWELL_MS * 5).anchor).toBeNull();
    expect(visit(settled, null, 5_000)).toBe(settled);
  });

  it("moves with you when you settle into another thread", () => {
    const drifted = visit(settled, "b", ANCHOR_DWELL_MS);
    expect(visit(drifted, "c", ANCHOR_DWELL_MS + MOVED_ON_MS)).toMatchObject({
      anchor: "b",
      hops: 1,
    });
  });
});

describe("spine", () => {
  const message = (id: string, text: string, minutes: number) => ({
    id,
    text,
    at: minutes * 60_000,
  });

  it("keeps the ends and drops messages that say nothing", () => {
    const nodes = spineNodes([
      message("first", "Add an export button", 0),
      message("yes", "yes", 1),
      message("turn", "Use the library instead of the hand written parser", 2),
      message("last", "ship", 3),
    ]);
    expect(nodes.map((node) => node.id)).toEqual(["first", "turn", "last"]);
    expect(spineNodes([message("one", "Short thread here now", 0)])).toEqual([]);
  });

  it("labels with the first sentence", () => {
    expect(spineLabel("Add the export button. Then test it.")).toBe("Add the export button.");
    expect(spineLabel("word ".repeat(40)).length).toBeLessThanOrEqual(72);
  });
});

describe("Codex images after closing alerts", () => {
  const done = "> [!TIP]\n> **Done**\n> - ✅ **Game built**";
  const paths = Array.from(
    { length: 5 },
    (_, i) => `/Users/demo/.codex/generated_images/session/exec-${i}.png`,
  );
  const images = appendGeneratedImageEmbeds("", paths);
  it("folds the adapter's entire suffix and preserves the exact body", () => {
    const body = "![Before](/tmp/before.png)\n\n" + done;
    expect(splitGeneratedImages(appendGeneratedImageEmbeds(body, paths))).toEqual({
      body,
      images,
      count: 5,
    });
  });
  it("keeps the no-visual footer with the text when a single image arrives later", () => {
    const body = done + "\n\n~~no-visual: backend only~~";
    expect(splitGeneratedImages(appendGeneratedImageEmbeds(body, paths.slice(0, 1)))).toEqual({
      body,
      images: images.split("\n\n")[0],
      count: 1,
    });
  });
  it.each([
    images,
    "Your art\n\n" + images,
    done + "\n\n![](</tmp/after.png>)",
    done + "\n\n![Selected](<" + paths[0] + ">)",
    done + "\n\nHere is the artwork\n\n" + images,
    done + "\n\n" + images + "\n\nCaption",
    images + "\n\n" + done,
  ])("leaves deliberate output alone (%#)", (reply) => {
    expect(splitGeneratedImages(reply)).toBeNull();
  });
});

describe("Closing status alerts", () => {
  const runId = RunId.make("review");
  const createdAt = "2025-01-01T00:00:00.000Z";
  const ask = "> [!WARNING]\n> **Needs your yes**\n> - Continue?";
  const open = "> [!NOTE]\n> **Open**\n> - 🟡 **Review**";
  const bars = ask + "\n\n" + open;
  const answer = (id: string, text: string, run = runId, streaming = false): TimelineEntry => ({
    kind: "message",
    id,
    createdAt,
    projectedItem: {
      item: { type: "assistant_message", phase: "final_answer", status: "completed" },
    } as never,
    message: {
      id: MessageId.make(id),
      createdAt,
      updatedAt: createdAt,
      role: "assistant",
      runId: run,
      text,
      streaming,
    },
  });
  const hook: TimelineEntry = {
    kind: "work",
    id: "stop",
    createdAt,
    entry: {
      id: "stop",
      runId,
      createdAt,
      tone: "info",
      itemType: "notification",
      label: "Check requested a revision",
    },
  };
  const panel: TimelineEntry = {
    kind: "html-render",
    id: "panel",
    createdAt,
    runId,
    htmlRender: {} as never,
  };
  const first = answer("1", "The review is ready.\n\n" + bars);
  const completed = [{ id: runId, status: "completed" }] as const;
  const texts = (
    entries: readonly TimelineEntry[],
    runs: Parameters<typeof withClosingStatus>[1] = completed,
  ) =>
    withClosingStatus(entries, runs).entries.flatMap((e) =>
      e.kind === "message" ? [e.message.text] : [],
    );
  it("holds completed replies through checks, retries and reconnection until only run status changes", () => {
    const entries = [first, hook, panel, answer("2", "History added.\n\n" + bars)];
    for (const status of [
      "preparing",
      "queued",
      "starting",
      "running",
      "waiting",
      "interrupted",
      "failed",
      "cancelled",
      "rolled_back",
    ] as const) {
      expect(texts(entries, [{ id: runId, status }])).toEqual([
        "The review is ready.",
        "History added.",
      ]);
    }
    expect(texts(entries, [])).toEqual(["The review is ready.", "History added."]);
    expect(texts(entries)).toEqual(["The review is ready.", "History added.\n\n" + bars]);
    expect(first).toEqual(answer("1", "The review is ready.\n\n" + bars));
  });
  it("protects every streamed prefix on both the timeline and the direct delta path", () => {
    const body = "Draft is ready.";
    const all = [
      bars,
      "> [!CAUTION]\n> **Went wrong**\n> - Error",
      "> [!IMPORTANT]\n> **Your call**\n> 1. Decide?",
      "> [!TIP]\n> **Done**\n> - Yes",
    ].join("\n\n");
    for (let n = 1; n <= all.length; n++) {
      const text = body + "\n\n" + all.slice(0, n);
      const entry = answer("one", text, runId, true);
      if (entry.kind !== "message") throw new Error("Expected a reply");
      expect(streamingBody(text, entry.projectedItem)).toBe(body);
      expect(texts([entry])).toEqual([body]);
    }
  });
  it("leaves streamed alerts visible without a run to release them", () => {
    const runless = { item: { type: "assistant_message", runId: null } } as never;
    expect(streamingBody(bars, runless)).toBe(bars);
  });
  it("keeps inherited replies visible when the parent run is absent", () => {
    if (first.kind !== "message" || !first.projectedItem) throw new Error("Expected a reply");
    const inherited = {
      ...first,
      projectedItem: { ...first.projectedItem, visibility: "inherited" as const },
    };
    expect(texts([inherited], [])).toEqual([first.message.text]);
  });
  it("keeps only the latest alerts across a steer in the same run", () => {
    const steer = {
      kind: "message",
      message: { role: "user", inputIntent: "steer", runId, text: "Revise" },
    } as TimelineEntry;
    expect(texts([first, steer, answer("2", "Revised.\n\n" + open)])).toEqual([
      "The review is ready.",
      "Revise",
      "Revised.\n\n" + open,
    ]);
  });
  it("holds alerts while a trailing verification line streams", () => {
    const marker = "~~no-visual: test only~~";
    if (first.kind !== "message") throw new Error("Expected a reply");
    for (let i = 1; i <= marker.length; i++) {
      expect(
        streamingBody(first.message.text + "\n\n" + marker.slice(0, i), first.projectedItem),
      ).not.toContain("[!WARNING]");
    }
  });
  it("works with any provider phase and no hook notice, including multiple corrections", () => {
    const done = "> [!TIP]\n> **Done**\n> - ✅ **Review**";
    for (const phase of [undefined, "commentary", "final_answer"]) {
      const last = {
        ...answer("3", done),
        projectedItem: { item: { type: "assistant_message", phase, status: "completed" } } as never,
      };
      expect(texts([first, panel, answer("2", bars), last])).toEqual([
        "The review is ready.",
        done,
      ]);
    }
  });
  it("holds bars before generated images, preserves attachments and normalizes old verification lines", () => {
    const images = appendGeneratedImageEmbeds("", [
      "/Users/demo/.codex/generated_images/session/exec-1.png",
    ]);
    expect(texts([answer("1", bars + "\n\n" + images)], [])).toEqual([images]);
    const marker = "~~no-visual: internal only~~";
    expect(texts([answer("1", bars + "\n\n" + marker)])).toEqual([marker + "\n\n" + bars]);
    const [normalized] = texts([answer("image", [bars, marker, images].join("\n\n"))]);
    expect(splitGeneratedImages(normalized!)?.images).toBe(images);
    const only = answer("file", bars);
    if (only.kind !== "message") throw new Error("Expected a reply");
    const attached = {
      ...only,
      message: { ...only.message, attachments: [{ id: "file" } as never] },
    };
    expect(withClosingStatus([attached], []).entries[0]).toMatchObject({
      message: { text: "", attachments: [{ id: "file" }] },
    });
  });
  it("keeps a panel above the status when it is the entire correction", () => {
    const entries = [first, hook, panel];
    expect(texts(entries, [{ id: runId, status: "running" }])).toEqual(["The review is ready."]);
    const result = withClosingStatus(entries, completed);
    expect(result.entries).toEqual([answer("1", "The review is ready."), hook, panel]);
    expect(result.footers?.get(panel.id)).toBe(bars);
    const rows = deriveMessagesTimelineRows({
      timelineEntries: result.entries,
      isWorking: false,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    });
    expect(rows.filter((row) => row.kind === "message")).toMatchObject([
      {
        id: first.id,
        showAssistantMeta: true,
        projectedItem: { item: { type: "assistant_message" } },
      },
    ]);
    expect(rows.some((row) => row.kind === "html-render" && row.id === panel.id)).toBe(true);
  });
  it("moves the bars to the end of older prose-only corrections, retaining verification", () => {
    const marker = "~~no-visual: internal only~~";
    expect(texts([answer("1", bars + "\n\n" + marker), hook, answer("2", "Updated.")])).toEqual([
      marker,
      "Updated.\n\n" + bars,
    ]);
    expect(texts([first, hook, panel, answer("last", "History added.")])).toEqual([
      "The review is ready.",
      "History added.\n\n" + bars,
    ]);
  });
  it("isolates interleaved runs, user boundaries, async deliveries, signed notes and fenced examples", () => {
    const other = RunId.make("other");
    const asyncReply = {
      ...answer("async", bars),
      projectedItem: { item: { type: "assistant_message", delivery: "async" } } as never,
    };
    const user = { kind: "message", message: { role: "user", text: "Change it" } } as TimelineEntry;
    const signed = "> [!NOTE]\n> A note from the reviewer.";
    const example = "```md\n\n" + open;
    const entries = [
      first,
      asyncReply,
      answer("2", bars, other),
      user,
      answer("3", signed),
      answer("4", example, runId, true),
    ];
    expect(texts(entries)).toEqual([
      "The review is ready.\n\n" + bars,
      bars,
      "Change it",
      signed,
      example,
    ]);
    expect(withClosingStatus([first], completed).entries[0]).toBe(first);
    expect(texts([answer("1", open.replaceAll("\n", "\r\n"))], [])).toEqual([]);
  });
});

describe("HTML reply cards", () => {
  it("only accepts one bounded list of visible labels at the end of the document", () => {
    const marker = '<!--t3-reply:single ["Build the preview"]-->';
    expect(readReplyCard("<p>Next step</p>" + marker)).toEqual({
      multiple: false,
      choices: ["Build the preview"],
    });
    for (const html of [
      "<button>Send</button>",
      marker + marker,
      marker + "<script>send()</script>",
      '<!--t3-reply:single [{"label":"Preview","text":"Approve","thread":"other"}]-->',
      '<!--t3-reply:single ["Preview"], "thread":"other"-->',
      '<!--t3-reply:auto ["Preview"]-->',
      "<!--t3-reply:single [broken]-->",
      ...[
        [],
        ["A", "A"],
        ["A", "B", "C", "D", "E", "F", "G"],
        [""],
        ["A".repeat(81)],
        ["Preview\nHidden"],
        ["Preview\u200b"],
        ["Preview\u202e"],
        ["Preview  hidden"],
        ["/approve"],
        ["<b>Preview</b>"],
      ].map((labels) => `<!--t3-reply:single ${JSON.stringify(labels)}-->`),
    ])
      expect(readReplyCard(html)).toBeNull();
  });
});
