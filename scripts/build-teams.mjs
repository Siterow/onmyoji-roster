import fs from "node:fs/promises";
import path from "node:path";

const ROOT = "/Users/shutianyu/Documents/others/onmyoji-roster";
const DATA_DIR = process.argv[2] || "/tmp/yysrank-data";
const BATTLES_PATH = path.join(DATA_DIR, "battles-compact.json");
const DICTS_PATH = path.join(DATA_DIR, "dicts.json");
const ROSTER_PATH = path.join(ROOT, "data", "scraped.json");
const OUTPUT_PATH = path.join(ROOT, "data", "team-data.js");

const SCORE_FLOOR = 3000;
const TOP_TEAM_COUNT = 40;
const MIN_DIRECT_GAMES = 10;
const MIN_TEAM_GAMES = 10;
const WIN_RATE_THRESHOLD = 0.55;
const Z_95 = 1.96;

const [battleBundle, dictionaries, scraped] = await Promise.all([
  fs.readFile(BATTLES_PATH, "utf8").then(JSON.parse),
  fs.readFile(DICTS_PATH, "utf8").then(JSON.parse),
  fs.readFile(ROSTER_PATH, "utf8").then(JSON.parse),
]);

const officialNames = new Set(
  scraped.included.map((character) => character.name),
);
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

function compareNames(left, right) {
  return left.localeCompare(right, "zh-CN");
}

function teamKey(names) {
  return [...names].sort(compareNames).join("|");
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

const seenBattles = new Set();
const teams = new Map();
const pairStats = new Map();
const coveredDays = new Set();
let dedupedBattles = 0;
let skippedBattle = 0;

function recordTeam(names, won) {
  const key = teamKey(names);
  addStat(teams, key, won);
  let record = teams.get(key);
  if (!record.orders) record.orders = new Map();
  const orderKey = names.join("\u0000");
  let order = record.orders.get(orderKey);
  if (!order) {
    order = { names: [...names], count: 0 };
    record.orders.set(orderKey, order);
  }
  order.count += 1;
  return key;
}

function recordPair(leftKey, rightKey, leftWon) {
  addStat(pairStats, `${leftKey}::${rightKey}`, leftWon);
}

for (const row of battleBundle.data) {
  const [day, score, winFlag, btime, , , myIds, enemyIds] = row;
  if (Number(score) < SCORE_FLOOR) continue;

  const myNames = myIds.map((id) => nameById.get(Number(id)));
  const enemyNames = enemyIds.map((id) => nameById.get(Number(id)));
  if (
    ![...myNames, ...enemyNames].every((name) => officialNames.has(name))
  ) {
    skippedBattle += 1;
    continue;
  }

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
  const ourWin = Boolean(winFlag);
  const myKey = recordTeam(myNames, ourWin);
  const enemyKey = recordTeam(enemyNames, !ourWin);

  if (myKey !== enemyKey) {
    recordPair(myKey, enemyKey, ourWin);
    recordPair(enemyKey, myKey, !ourWin);
  }
}

function representativeOrder(record) {
  return [...record.orders.values()].sort(
    (left, right) =>
      right.count - left.count ||
      left.names.join("|").localeCompare(right.names.join("|"), "zh-CN"),
  )[0].names;
}

function makeTeamSummary(key, record, id = "") {
  return {
    id,
    key,
    order: representativeOrder(record),
    games: record.games,
    wins: record.wins,
    winRate: roundRate(record.wins, record.games),
    pickRate: Math.round((record.games / (dedupedBattles * 2)) * 10000) / 100,
    overallConfidence:
      Math.round(wilsonLowerBound(record.wins, record.games) * 1000) / 10,
  };
}

const topRecords = [...teams.entries()]
  .sort(
    ([leftKey, left], [rightKey, right]) =>
      right.games - left.games ||
      right.wins / right.games - left.wins / left.games ||
      compareNames(leftKey, rightKey),
  )
  .slice(0, TOP_TEAM_COUNT);

const topIdByKey = new Map();
const topTeamByKey = new Map();
const popularTeams = topRecords.map(([key, record], index) => {
  const id = `T${String(index + 1).padStart(2, "0")}`;
  topIdByKey.set(key, id);
  const summary = makeTeamSummary(key, record, id);
  topTeamByKey.set(key, summary);
  return summary;
});

const countersByTeam = new Map(
  popularTeams.map((team) => [team.key, []]),
);
const beatsByTeam = new Map(popularTeams.map((team) => [team.key, []]));
const topTeamMatchups = {};

for (const [pairKey, record] of pairStats.entries()) {
  const [leftKey, rightKey] = pairKey.split("::");
  if (leftKey === rightKey) continue;
  const leftId = topIdByKey.get(leftKey);
  const rightId = topIdByKey.get(rightKey);
  const leftRate = record.wins / record.games;
  const rightRate = 1 - leftRate;
  const leftLower = wilsonLowerBound(record.wins, record.games);
  const rightLower = wilsonLowerBound(record.games - record.wins, record.games);

  if (leftId && rightId) {
    topTeamMatchups[`${leftId}::${rightId}`] = {
      games: record.games,
      rate: roundRate(record.wins, record.games),
      confidence: Math.round(leftLower * 1000) / 10,
    };
  }

  if (!leftId) continue;
  const rightRecord = teams.get(rightKey);
  if (!rightRecord) continue;

  if (
    record.games >= MIN_DIRECT_GAMES &&
    rightRecord.games >= MIN_TEAM_GAMES &&
    rightRate >= WIN_RATE_THRESHOLD &&
    rightLower > 0.5
  ) {
    countersByTeam.get(leftKey).push({
      ...makeTeamSummary(
        rightKey,
        rightRecord,
        topIdByKey.get(rightKey) || "",
      ),
      directGames: record.games,
      directWins: record.games - record.wins,
      directWinRate: roundRate(record.games - record.wins, record.games),
      directConfidence: Math.round(rightLower * 1000) / 10,
    });
  }

  if (
    record.games >= MIN_DIRECT_GAMES &&
    rightRecord.games >= MIN_TEAM_GAMES &&
    leftRate >= WIN_RATE_THRESHOLD &&
    leftLower > 0.5
  ) {
    beatsByTeam.get(leftKey).push({
      ...makeTeamSummary(
        rightKey,
        rightRecord,
        topIdByKey.get(rightKey) || "",
      ),
      directGames: record.games,
      directWins: record.wins,
      directWinRate: roundRate(record.wins, record.games),
      directConfidence: Math.round(leftLower * 1000) / 10,
    });
  }
}

function sortDirect(items) {
  return items.sort(
    (left, right) =>
      right.directConfidence - left.directConfidence ||
      right.directGames - left.directGames ||
      right.games - left.games ||
      left.key.localeCompare(right.key, "zh-CN"),
  );
}

const popularTeamsWithCounters = popularTeams.map((team) => ({
  ...team,
  counters: sortDirect(countersByTeam.get(team.key)),
  beats: sortDirect(beatsByTeam.get(team.key)),
}));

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
    battleCount: dedupedBattles,
    skippedBattle,
    popularTeamCount: TOP_TEAM_COUNT,
    minDirectGames: MIN_DIRECT_GAMES,
    minTeamGames: MIN_TEAM_GAMES,
    winRateThreshold: WIN_RATE_THRESHOLD,
    confidenceMethod:
      "至少 10 场直接交手，胜方胜率至少 55%，且 Wilson 95% 置信区间下限高于 50%",
  },
  popularTeams: popularTeamsWithCounters,
  topTeamMatchups,
};

await fs.writeFile(
  OUTPUT_PATH,
  "/* 本文件由 scripts/build-teams.mjs 自动生成。 */\n" +
    "window.YYS_TEAM_DATA = " +
    JSON.stringify(result, null, 2) +
    ";\n",
  "utf8",
);

console.log(
  JSON.stringify(
    {
      output: OUTPUT_PATH,
      coverage: [result.meta.coverageStart, result.meta.coverageEnd],
      battles: dedupedBattles,
      popularTeams: popularTeamsWithCounters.length,
      teamsWithCounters: popularTeamsWithCounters.filter(
        (team) => team.counters.length,
      ).length,
      directTopPairs: Object.keys(topTeamMatchups).length / 2,
      topTeam: popularTeamsWithCounters[0],
    },
    null,
    2,
  ).slice(0, 6000),
);
