import fs from "node:fs/promises";
import path from "node:path";

const ROOT = "/Users/shutianyu/Documents/others/onmyoji-roster";
const SOURCE_DIR =
  process.argv[2] || "/Users/shutianyu/Documents/others/yysrank-lite/data";
const BATTLES_PATH = path.join(SOURCE_DIR, "battles-compact.json");
const DICTS_PATH = path.join(SOURCE_DIR, "dicts.json");
const ROSTER_PATH = path.join(ROOT, "data", "scraped.json");
const OUTPUT_PATH = path.join(ROOT, "data", "custom-lineup-data.js");

const SCORE_FLOOR = 3000;
const MIN_TEAM_GAMES = 3;

const [battleBundle, dictionaries, scraped] = await Promise.all([
  fs.readFile(BATTLES_PATH, "utf8").then(JSON.parse),
  fs.readFile(DICTS_PATH, "utf8").then(JSON.parse),
  fs.readFile(ROSTER_PATH, "utf8").then(JSON.parse),
]);

const characters = scraped.included;
const characterNumberByName = new Map(
  characters.map((character, index) => [character.name, index + 1]),
);
const dataNameById = new Map(
  dictionaries.shishen.map((entry) => [Number(entry.id), entry.name]),
);
for (const alias of dictionaries.alias || []) {
  if (!dataNameById.has(Number(alias.id))) {
    dataNameById.set(Number(alias.id), alias.name);
  }
}

function teamKey(ids) {
  return [...ids].sort((left, right) => left - right).join("-");
}

function addStat(map, key, won) {
  let record = map.get(key);
  if (!record) {
    record = { games: 0, wins: 0 };
    map.set(key, record);
  }
  record.games += 1;
  if (won) record.wins += 1;
}

function recordTeam(ids, won) {
  const key = teamKey(ids);
  let record = teams.get(key);
  if (!record) {
    record = { games: 0, wins: 0, orders: new Map() };
    teams.set(key, record);
  }
  record.games += 1;
  if (won) record.wins += 1;
  const orderKey = ids.join(",");
  let order = record.orders.get(orderKey);
  if (!order) {
    order = { ids: [...ids], count: 0 };
    record.orders.set(orderKey, order);
  }
  order.count += 1;
  return key;
}

const teams = new Map();
const pairStats = new Map();
const coveredDays = new Set();
const seenBattles = new Set();
let battleCount = 0;
let skippedBattle = 0;

for (const row of battleBundle.data) {
  const [day, score, winFlag, btime, , , myRawIds, enemyRawIds] = row;
  if (Number(score) < SCORE_FLOOR) continue;

  const myNames = myRawIds.map((id) => dataNameById.get(Number(id)));
  const enemyNames = enemyRawIds.map((id) => dataNameById.get(Number(id)));
  if (
    ![...myNames, ...enemyNames].every((name) =>
      characterNumberByName.has(name),
    )
  ) {
    skippedBattle += 1;
    continue;
  }

  if (btime) {
    const ours = myRawIds.join(",");
    const theirs = enemyRawIds.join(",");
    const key = `${btime}|${
      ours < theirs ? `${ours}::${theirs}` : `${theirs}::${ours}`
    }`;
    if (seenBattles.has(key)) continue;
    seenBattles.add(key);
  }

  battleCount += 1;
  coveredDays.add(day);
  const myIds = myNames.map((name) => characterNumberByName.get(name));
  const enemyIds = enemyNames.map((name) => characterNumberByName.get(name));
  const ourWin = Boolean(winFlag);
  const myKey = recordTeam(myIds, ourWin);
  const enemyKey = recordTeam(enemyIds, !ourWin);

  if (myKey !== enemyKey) {
    addStat(pairStats, `${myKey}::${enemyKey}`, ourWin);
    addStat(pairStats, `${enemyKey}::${myKey}`, !ourWin);
  }
}

const eligibleKeys = [...teams.entries()]
  .filter(([, record]) => record.games >= MIN_TEAM_GAMES)
  .map(([key]) => key);
const eligibleSet = new Set(eligibleKeys);

const opponentsByTeam = new Map(
  eligibleKeys.map((key) => [key, []]),
);
const referencedKeys = new Set(eligibleKeys);

for (const [pairKey, record] of pairStats.entries()) {
  const [leftKey, rightKey] = pairKey.split("::");
  if (!eligibleSet.has(leftKey)) continue;
  referencedKeys.add(rightKey);
  opponentsByTeam.get(leftKey).push({
    key: rightKey,
    games: record.games,
    wins: record.wins,
  });
}

const orderedReferencedKeys = [...referencedKeys].sort(
  (left, right) =>
    teams.get(right).games - teams.get(left).games ||
    left.localeCompare(right),
);
const teamIndexByKey = new Map(
  orderedReferencedKeys.map((key, index) => [key, index]),
);

function representativeOrder(record) {
  return [...record.orders.values()].sort(
    (left, right) =>
      right.count - left.count ||
      left.ids.join(",").localeCompare(right.ids.join(",")),
  )[0].ids;
}

const compactTeams = orderedReferencedKeys.map((key) => {
  const record = teams.get(key);
  return [record.games, record.wins, representativeOrder(record)];
});

const lineups = {};
for (const key of eligibleKeys) {
  const opponents = opponentsByTeam
    .get(key)
    .sort(
      (left, right) =>
        right.games - left.games ||
        right.wins / right.games - left.wins / left.games ||
        teamIndexByKey.get(left.key) - teamIndexByKey.get(right.key),
    );
  const flat = [];
  for (const opponent of opponents) {
    flat.push(
      teamIndexByKey.get(opponent.key),
      opponent.games,
      opponent.wins,
    );
  }
  lineups[key] = [teamIndexByKey.get(key), ...flat];
}

const sortedDays = [...coveredDays].sort();
const result = {
  meta: {
    generatedAt: new Date().toISOString(),
    sourceName: "yysrank-lite",
    sourceUrl: "https://github.com/la123698xyz/yysrank-lite",
    coverageStart: sortedDays[0],
    coverageEnd: sortedDays.at(-1),
    scoreFloor: SCORE_FLOOR,
    scoreLabel: "3000 分及以上",
    minTeamGames: MIN_TEAM_GAMES,
    battleCount,
    skippedBattle,
    eligibleTeams: eligibleKeys.length,
    referencedTeams: compactTeams.length,
    note:
      "顺序不参与匹配；同一套五人组合只按式神集合查询。对手阵容按实际交手场次排序。",
  },
  teams: compactTeams,
  lineups,
};

await fs.writeFile(
  OUTPUT_PATH,
  "/* 本文件由 scripts/build-custom-lineups.mjs 自动生成。 */\n" +
    "window.YYS_CUSTOM_LINEUP_DATA = " +
    JSON.stringify(result) +
    ";\n",
  "utf8",
);

const size = (await fs.stat(OUTPUT_PATH)).size;
console.log(
  JSON.stringify(
    {
      output: OUTPUT_PATH,
      sizeMB: Math.round((size / 1024 / 1024) * 100) / 100,
      battles: battleCount,
      eligibleTeams: eligibleKeys.length,
      referencedTeams: compactTeams.length,
      coverage: [result.meta.coverageStart, result.meta.coverageEnd],
    },
    null,
    2,
  ),
);
