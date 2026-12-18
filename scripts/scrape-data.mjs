import fs from "node:fs/promises";
import path from "node:path";

const TASK_NAME = "onmyoji-roster";
const CUTOFF = "2026-12-18";
const BILIBILI_ROSTER =
  "https://wiki.biligame.com/yys/%E5%BC%8F%E7%A5%9E%E6%A1%A3%E5%86%8C";
const HUIJI_ORIGIN = "https://yys.huijiwiki.com";
const OUTPUT_DIR = "/Users/shutianyu/Documents/others/onmyoji-roster/data";
const EXPLICIT_EXCLUSIONS = new Map([
  [
    "知世&小可",
    {
      releaseDate: "2026-12-30",
      reason: "魔卡少女樱联动第二弹定于 2026-12-30 上线，晚于统计截止日",
      evidence:
        "https://www.taptap.cn/moment/882367893231108098",
    },
  ],
  [
    "雪兔&月",
    {
      releaseDate: "2026-12-30",
      reason: "魔卡少女樱联动第二弹定于 2026-12-30 上线，晚于统计截止日",
      evidence:
        "https://www.taptap.cn/moment/882367893231108098",
    },
  ],
  [
    "玉取",
    {
      releaseDate: "",
      reason: "式神档册明确注明最终未正式上线",
      evidence: BILIBILI_ROSTER,
    },
  ],
  [
    "文车妖妃",
    {
      releaseDate: "",
      reason: "截至截止日尚未作为可玩式神进入正式服",
      evidence:
        "https://wiki.biligame.com/yys/%E6%96%87%E8%BD%A6%E5%A6%96%E5%A6%83",
    },
  ],
]);

async function connect() {
  const spaces = await listTaskSpaces();
  const found = spaces.find((space) => space.name === TASK_NAME);
  return found ? useTaskSpace(TASK_NAME) : createTaskSpace(TASK_NAME);
}

function norm(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

function cleanInlineText(value) {
  return norm(value)
    .replace(/\n+/g, " ")
    .replace(/\[(?:extra|s)_[^\]]*\]/g, "")
    .replace(/。。+/g, "。")
    .replace(/，。/g, "。")
    .replace(/；。/g, "。")
    .replace(/\s+([，。；：、])/g, "$1")
    .replace(/([（【「]) +/g, "$1")
    .replace(/ +([）】」])/g, "$1")
    .trim();
}

const task = await connect();
const page = task.page("p1");

await page.goto(BILIBILI_ROSTER);
const rosterRows = await page.evaluate(() => {
  const table = [...document.querySelectorAll("table")].find(
    (node) =>
      node.innerText.includes("上线年份") && node.innerText.includes("式神名"),
  );
  if (!table) return [];
  return [...table.rows].slice(1).flatMap((row) => {
    const cells = [...row.cells];
    const name =
      cells[0]?.querySelector("a:last-of-type")?.innerText.trim() ||
      cells[0]?.innerText.trim();
    if (!name) return [];
    const links = [...(cells[0]?.querySelectorAll("a") || [])];
    const image = cells[0]?.querySelector("img");
    return [
      {
        name,
        rarity: cells[1]?.innerText.trim() || "",
        year: cells[2]?.innerText.trim() || "",
        gender: cells[3]?.innerText.trim() || "",
        world: cells[4]?.innerText.trim() || "",
        origin: cells[5]?.innerText.trim() || "",
        rosterUrl: links[0]?.href || "",
        avatar:
          image?.currentSrc ||
          image?.src ||
          image?.getAttribute("data-src") ||
          "",
      },
    ];
  });
});

const playableRows = rosterRows.filter((row) => row.rarity !== "素材");

await page.goto(`${HUIJI_ORIGIN}/wiki/%E5%88%BB%E4%B8%96%E5%91%BD`);

async function scrapeBatch(names) {
  return page.evaluate(async (inputNames) => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const normalize = (value) =>
      String(value ?? "")
        .replace(/\u00a0/g, " ")
        .replace(/[ \t]+/g, " ")
        .replace(/\s*\n\s*/g, "\n")
        .trim();
    const cleanNode = (node, multiline = false) => {
      const clone = node.cloneNode(true);
      clone.querySelectorAll(".huiji-tt-preload").forEach((item) => item.remove());
      clone.querySelectorAll("br").forEach((item) => item.replaceWith("\n"));
      let text = normalize(clone.textContent);
      text = multiline ? text : text.replace(/\n+/g, " ");
      return text
        .replace(/\[(?:extra|s)_[^\]]*\]/g, "")
        .replace(/。。+/g, "。")
        .replace(/，。/g, "。")
        .replace(/；。/g, "。")
        .replace(/\s+([，。；：、])/g, "$1")
        .replace(/([（【「]) +/g, "$1")
        .replace(/ +([）】」])/g, "$1")
        .trim();
    };

    const workers = Array.from({ length: 6 }, async (_, workerIndex) => {
      const output = [];
      for (let index = workerIndex; index < inputNames.length; index += 6) {
        const requestedName = inputNames[index];
        const pageUrl =
          "/index.php?title=" +
          encodeURIComponent(requestedName) +
          "&action=render";
        try {
          await sleep(workerIndex * 70);
          const response = await fetch(pageUrl);
          if (!response.ok) {
            output.push({
              requestedName,
              error: `HTTP ${response.status}`,
            });
            continue;
          }
          const doc = new DOMParser().parseFromString(
            await response.text(),
            "text/html",
          );
          if (
            doc.querySelector(".noarticletext") ||
            doc.body.textContent.includes("这个页面目前没有内容")
          ) {
            output.push({ requestedName, error: "page-not-found" });
            continue;
          }

          const metadata = {};
          for (const item of doc.querySelectorAll("dl.document .item")) {
            const key = item.querySelector("dt")?.textContent.trim();
            const value = item.querySelector("dd")?.textContent.trim();
            if (key && value) metadata[key] = value;
          }
          const stats = {};
          for (const item of doc.querySelectorAll(".chara-attr .attr-item")) {
            const key = item.querySelector(".attr-name")?.textContent.trim();
            const value = item.querySelector(".attr-value")?.textContent.trim();
            if (key && value) stats[key] = value;
          }

          const skills = [
            ...doc.querySelectorAll(".skills > .skill"),
          ]
            .filter((skill) => skill.querySelector(".skill-name"))
            .map((skill) => {
              const primary =
                skill.querySelector(
                  '.tabber-content > .tabber-item[data-skill="ori"]',
                ) ||
                skill.querySelector(".tabber-content > .tabber-item") ||
                skill;
              const mechanics = [];
              const seenMechanics = new Set();
              for (const tooltip of primary.querySelectorAll(".huiji-tt")) {
                const preload = tooltip.querySelector(".huiji-tt-preload");
                if (!preload) continue;
                const termClone = tooltip.cloneNode(true);
                termClone
                  .querySelectorAll(".huiji-tt-preload")
                  .forEach((item) => item.remove());
                const term = normalize(termClone.textContent);
                const definition = normalize(preload.textContent);
                const key = `${term}\u0000${definition}`;
                if (!term || !definition || seenMechanics.has(key)) continue;
                seenMechanics.add(key);
                mechanics.push({ term, definition });
              }
              const paragraphTexts = [
                ...primary.querySelectorAll(":scope > p"),
              ]
                .map((node) => cleanNode(node, true))
                .filter(Boolean);
              return {
                name:
                  primary.querySelector(".skill-name")?.textContent.trim() ||
                  skill.querySelector(".skill-name")?.textContent.trim() ||
                  "",
                quote:
                  primary.querySelector(".skill-brief")?.textContent.trim() ||
                  skill.querySelector(".skill-brief")?.textContent.trim() ||
                  "",
                cost:
                  primary.querySelector(".cost")?.textContent
                    .replace(/\s+/g, "")
                    .trim() || "",
                tags: [
                  ...(primary.querySelectorAll(".skill-tags > span") || []),
                ]
                  .map((node) => node.textContent.trim())
                  .filter(Boolean),
                description: paragraphTexts.join("\n"),
                upgrades: [...primary.querySelectorAll(".lvup > li")]
                  .map((node) => cleanNode(node))
                  .filter(Boolean),
                mechanics,
              };
            });

          output.push({
            requestedName,
            title: requestedName,
            releaseDate: metadata["实装日期"] || "",
            rarity: metadata["稀有度"] || "",
            stats,
            skills,
          });
        } catch (error) {
          output.push({ requestedName, error: String(error) });
        }
      }
      return output;
    });
    return (await Promise.all(workers)).flat();
  }, names);
}

const names = playableRows.map((row) => row.name);
const batchSize = 16;
const extracted = [];
for (let index = 0; index < names.length; index += batchSize) {
  const batch = names.slice(index, index + batchSize);
  const results = await scrapeBatch(batch);
  extracted.push(...results);
  console.log(`skills ${Math.min(index + batch.length, names.length)}/${names.length}`);
}

const extractedByName = new Map(
  extracted.map((item) => [item.requestedName, item]),
);
const entries = playableRows.map((row) => {
  const skillData = extractedByName.get(row.name);
  return {
    ...row,
    releaseDate: skillData?.releaseDate || "",
    huijiTitle: skillData?.title || "",
    stats: skillData?.stats || {},
    skills: skillData?.skills || [],
    skillsUrl:
      `${HUIJI_ORIGIN}/wiki/` +
      encodeURIComponent(skillData?.title || row.name),
    scrapeError: skillData?.error || "",
  };
});

const included = [];
const excluded = [];
for (const entry of entries) {
  const explicitExclusion = EXPLICIT_EXCLUSIONS.get(entry.name);
  if (explicitExclusion) {
    excluded.push({
      ...entry,
      releaseDate: explicitExclusion.releaseDate || entry.releaseDate,
      exclusionReason: explicitExclusion.reason,
      exclusionEvidence: explicitExclusion.evidence,
    });
  } else if (entry.releaseDate && entry.releaseDate > CUTOFF) {
    excluded.push({
      ...entry,
      exclusionReason: `实装日期晚于 ${CUTOFF}`,
    });
  } else {
    included.push(entry);
  }
}

const issues = entries.filter(
  (entry) =>
    !EXPLICIT_EXCLUSIONS.has(entry.name) &&
    (entry.scrapeError ||
      entry.skills.length === 0 ||
      entry.skills.some((skill) => !skill.description)),
);

const payload = {
  generatedAt: new Date().toISOString(),
  cutoff: CUTOFF,
  sources: {
    roster: BILIBILI_ROSTER,
    skills: HUIJI_ORIGIN,
  },
  counts: {
    rosterRows: rosterRows.length,
    playableRows: playableRows.length,
    included: included.length,
    excluded: excluded.length,
    issues: issues.length,
  },
  included,
  excluded,
  issues,
};

await fs.mkdir(OUTPUT_DIR, { recursive: true });
await fs.writeFile(
  path.join(OUTPUT_DIR, "scraped.json"),
  JSON.stringify(payload, null, 2),
  "utf8",
);
console.log(
  JSON.stringify(
    {
      output: path.join(OUTPUT_DIR, "scraped.json"),
      counts: payload.counts,
      issueNames: issues.map((item) => item.name),
    },
    null,
    2,
  ),
);
