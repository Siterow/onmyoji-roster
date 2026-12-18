import fs from "node:fs/promises";
import path from "node:path";

const ROOT = "/Users/shutianyu/Documents/others/onmyoji-roster";
const SCRAPED_PATH = path.join(ROOT, "data", "scraped.json");
const AVATAR_DIR = path.join(ROOT, "assets", "avatars");
const OUTPUT_PATH = path.join(ROOT, "data", "roster-data.js");

const scraped = JSON.parse(await fs.readFile(SCRAPED_PATH, "utf8"));
await fs.mkdir(AVATAR_DIR, { recursive: true });

let cursor = 0;
const queue = scraped.included.map((entry, index) => ({
  entry,
  index,
}));
const failures = [];

async function worker() {
  while (cursor < queue.length) {
    const item = queue[cursor++];
    const id = String(item.index + 1).padStart(3, "0");
    const target = path.join(AVATAR_DIR, `${id}.png`);
    try {
      const response = await fetch(item.entry.avatar, {
        headers: { "user-agent": "Mozilla/5.0" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const type = response.headers.get("content-type") || "";
      if (!type.startsWith("image/")) {
        throw new Error(`unexpected content type ${type}`);
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 1000) throw new Error("image is unexpectedly small");
      await fs.writeFile(target, bytes);
      item.entry.localId = id;
    } catch (error) {
      failures.push({
        name: item.entry.name,
        url: item.entry.avatar,
        error: String(error),
      });
    }
  }
}

await Promise.all(Array.from({ length: 8 }, () => worker()));
if (failures.length) {
  console.error(JSON.stringify(failures, null, 2));
  process.exitCode = 1;
} else {
  const characters = scraped.included.map((entry) => ({
    id: entry.localId,
    name: entry.name,
    rarity: entry.rarity,
    year: entry.year,
    releaseDate: entry.releaseDate,
    gender: entry.gender,
    world: entry.world,
    origin: entry.origin,
    avatar: `assets/avatars/${entry.localId}.png`,
    rosterUrl: entry.rosterUrl,
    skillsUrl: entry.skillsUrl,
    stats: entry.stats,
    skills: entry.skills,
  }));

  const byRarity = Object.fromEntries(
    ["UR", "SP", "SSR", "SR", "R", "N"].map((rarity) => [
      rarity,
      characters.filter((character) => character.rarity === rarity).length,
    ]),
  );

  const finalData = {
    meta: {
      title: "阴阳师正式服式神图鉴",
      cutoff: scraped.cutoff,
      generatedAt: scraped.generatedAt,
      total: characters.length,
      byRarity,
      skillCount: characters.reduce(
        (sum, character) => sum + character.skills.length,
        0,
      ),
      release2026: characters.filter((character) => character.year === "2026")
        .length,
      sources: scraped.sources,
      excluded: scraped.excluded.map((entry) => ({
        name: entry.name,
        rarity: entry.rarity,
        releaseDate: entry.releaseDate,
        reason: entry.exclusionReason,
        evidence: entry.exclusionEvidence || "",
      })),
      notes: [
        "统计范围为正式服可玩式神，不包含达摩等养成素材。",
        "2026-12-30 才上线的魔卡少女樱联动第二弹角色不计入本表。",
        "玉取最终未正式上线；文车妖妃截至统计日尚未作为可玩式神实装。",
        "技能页面显示当前版本效果与升级效果；若机制存在版本差异，以游戏内正式服为准。",
      ],
    },
    characters,
  };

  const content =
    "/* 本文件由 scripts/build-data.mjs 自动生成，数据抓取来源见 meta.sources。 */\n" +
    "window.YYS_ROSTER_DATA = " +
    JSON.stringify(finalData, null, 2) +
    ";\n";
  await fs.writeFile(OUTPUT_PATH, content, "utf8");

  console.log(
    JSON.stringify(
      {
        output: OUTPUT_PATH,
        total: characters.length,
        byRarity,
        avatars: characters.length,
      },
      null,
      2,
    ),
  );
}
