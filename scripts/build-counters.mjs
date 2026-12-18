import fs from "node:fs/promises";
import path from "node:path";

const ROOT = "/Users/shutianyu/Documents/others/onmyoji-roster";
const DATA_DIR = process.argv[2] || "/tmp/yysrank-data";
const BATTLES_PATH = path.join(DATA_DIR, "battles-compact.json");
const DICTS_PATH = path.join(DATA_DIR, "dicts.json");
const ROSTER_PATH = path.join(ROOT, "data", "scraped.json");
const OUTPUT_PATH = path.join(ROOT, "data", "counter-data.js");

const DISPLAY_RARITIES = new Set(["UR", "SP", "SSR"]);
const SCORE_FLOOR = 3000;
const MIN_GAMES = 50;
const WIN_RATE_THRESHOLD = 0.55;
const Z_95 = 1.96;

const [battleBundle, dictionaries, scraped] = await Promise.all([
  fs.readFile(BATTLES_PATH, "utf8").then(JSON.parse),
  fs.readFile(DICTS_PATH, "utf8").then(JSON.parse),
  fs.readFile(ROSTER_PATH, "utf8").then(JSON.parse),
]);

const targetCharacters = scraped.included.filter((character) =>
  DISPLAY_RARITIES.has(character.rarity),
);
const targetRarityByName = new Map(
  targetCharacters.map((character) => [character.name, character.rarity]),
);
const targetNames = new Set(targetRarityByName.keys());

const nameById = new Map(
  dictionaries.shishen.map((entry) => [Number(entry.id), entry.name]),
);
for (const alias of dictionaries.alias || []) {
  if (!nameById.has(Number(alias.id))) {
    nameById.set(Number(alias.id), alias.name);
  }
}

function wilsonLowerBound(wins, games) {
  if (!games) return 0;
  const p = wins / games;
  const z2 = Z_95 * Z_95;
  const denominator = 1 + z2 / games;
  const center = (p + z2 / (2 * games)) / denominator;
  const margin =
    (Z_95 *
      Math.sqrt(
        (p * (1 - p)) / games + z2 / (4 * games * games),
      )) /
    denominator;
  return center - margin;
}

function roundRate(wins, games) {
  return games ? Math.round((wins / games) * 1000) / 10 : 0;
}

function incrementPair(map, subject, opponent, subjectWon) {
  const key = `${subject}\u0000${opponent}`;
  let record = map.get(key);
  if (!record) {
    record = { games: 0, wins: 0 };
    map.set(key, record);
  }
  record.games += 1;
  if (subjectWon) record.wins += 1;
}

const seenBattles = new Set();
const matchups = new Map();
const coveredDays = new Set();
let dedupedBattles = 0;

for (const row of battleBundle.data) {
  const [day, score, winFlag, btime, , , myIds, enemyIds] = row;
  if (Number(score) < SCORE_FLOOR) continue;

  if (btime) {
    const ours = myIds.join(",");
    const theirs = enemyIds.join(",");
    const key = `${btime}|${
      ours < theirs ? `${ours}::${theirs}` : `${theirs}::${ours}`
    }`;
    if (seenBattles.has(key)) continue;
    seenBattles.add(key);
  }

  dedupedBattles += 1;
  coveredDays.add(day);
  const ourTargets = myIds
    .map((id) => nameById.get(Number(id)))
    .filter((name) => targetNames.has(name));
  const enemyTargets = enemyIds
    .map((id) => nameById.get(Number(id)))
    .filter((name) => targetNames.has(name));
  const ourWin = Boolean(winFlag);

  for (const subject of ourTargets) {
    for (const opponent of enemyTargets) {
      if (subject === opponent) continue;
      incrementPair(matchups, subject, opponent, ourWin);
      incrementPair(matchups, opponent, subject, !ourWin);
    }
  }
}

const byCharacter = {};
for (const character of targetCharacters) {
  const counters = [];
  const counteredBy = [];

  for (const opponent of targetNames) {
    if (opponent === character.name) continue;
    const direct = matchups.get(`${character.name}\u0000${opponent}`);
    const reverse = matchups.get(`${opponent}\u0000${character.name}`);
    if (!direct || !reverse || direct.games < MIN_GAMES) continue;

    const directRate = direct.wins / direct.games;
    const directLower = wilsonLowerBound(direct.wins, direct.games);
    if (
      directRate >= WIN_RATE_THRESHOLD &&
      directLower > 0.5
    ) {
      counters.push({
        name: opponent,
        rarity: targetRarityByName.get(opponent),
        games: direct.games,
        wins: direct.wins,
        rate: roundRate(direct.wins, direct.games),
        confidence: Math.round(directLower * 1000) / 10,
      });
    }

    const reverseRate = reverse.wins / reverse.games;
    const reverseLower = wilsonLowerBound(reverse.wins, reverse.games);
    if (
      reverseRate >= WIN_RATE_THRESHOLD &&
      reverseLower > 0.5
    ) {
      counteredBy.push({
        name: opponent,
        rarity: targetRarityByName.get(opponent),
        games: reverse.games,
        wins: reverse.wins,
        rate: roundRate(reverse.wins, reverse.games),
        confidence: Math.round(reverseLower * 1000) / 10,
      });
    }
  }

  const sortEvidence = (left, right) =>
    right.confidence - left.confidence ||
    right.games - left.games ||
    left.name.localeCompare(right.name, "zh-CN");

  counters.sort(sortEvidence);
  counteredBy.sort(sortEvidence);

  byCharacter[character.name] = {
    covered: true,
    counters,
    counteredBy,
  };
}

const coveredNames = new Set(nameById.values());
const missingCharacters = targetCharacters
  .filter((character) => !coveredNames.has(character.name))
  .map((character) => character.name);
for (const name of missingCharacters) {
  byCharacter[name] = {
    covered: false,
    counters: [],
    counteredBy: [],
  };
}

const sortedDays = [...coveredDays].sort();
const result = {
  meta: {
    generatedAt: new Date().toISOString(),
    sourceName: "yysrank-lite",
    sourceUrl: "https://github.com/la123698xyz/yysrank-lite",
    sourceDescription:
      "公开 GitHub 仓库中的脱敏斗技战报快照，原始数据取自榜单前 100 名 × 46 区服的公开战报",
    coverageStart: sortedDays[0],
    coverageEnd: sortedDays.at(-1),
    scoreFloor: SCORE_FLOOR,
    scoreLabel: "3000 分及以上",
    minGames: MIN_GAMES,
    winRateThreshold: WIN_RATE_THRESHOLD,
    confidenceMethod:
      "胜率至少偏离 50% 五个百分点，且胜率的 Wilson 95% 置信区间下限高于 50%",
    battleCount: dedupedBattles,
    rawRows: battleBundle.data.length,
    displayRarities: [...DISPLAY_RARITIES],
    matchedCharacters: targetCharacters.length - missingCharacters.length,
    missingCharacters,
    linkLabel: "查看 yysrank-lite 数据项目",
  },
  byCharacter,
};

const output =
  "/* 本文件由 scripts/build-counters.mjs 自动生成。 */\n" +
  "window.YYS_COUNTER_DATA = " +
  JSON.stringify(result, null, 2) +
  ";\n";
await fs.writeFile(OUTPUT_PATH, output, "utf8");

console.log(
  JSON.stringify(
    {
      output: OUTPUT_PATH,
      coverage: [result.meta.coverageStart, result.meta.coverageEnd],
      battles: dedupedBattles,
      targetCharacters: targetCharacters.length,
      missingCharacters,
      charactersWithCounters: Object.values(byCharacter).filter(
        (record) => record.counters.length,
      ).length,
      charactersCounteredBy: Object.values(byCharacter).filter(
        (record) => record.counteredBy.length,
      ).length,
    },
    null,
    2,
  ),
);
