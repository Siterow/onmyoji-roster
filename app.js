(() => {
  "use strict";

  const data = window.YYS_ROSTER_DATA;
  if (!data) {
    throw new Error("未能加载式神数据文件 data/roster-data.js");
  }
  const counterData = window.YYS_COUNTER_DATA || null;
  const teamData = window.YYS_TEAM_DATA || null;
  let customLineupData = window.YYS_CUSTOM_LINEUP_DATA || null;
  let customLineupLoading = null;

  const RARITIES = ["UR", "SP", "SSR", "SR", "R", "N"];
  const RARITY_COLORS = {
    UR: "#d8a53d",
    SP: "#9d5a9b",
    SSR: "#bd8130",
    SR: "#7b69af",
    R: "#4f829a",
    N: "#747b76",
  };
  const RARITY_NAMES = {
    UR: "UR 式神",
    SP: "SP 式神",
    SSR: "SSR 式神",
    SR: "SR 式神",
    R: "R 式神",
    N: "N 式神",
  };
  const STAT_ORDER = [
    "攻击",
    "生命",
    "防御",
    "速度",
    "暴击",
    "暴击伤害",
    "效果命中",
    "效果抵抗",
  ];
  const PREVIEW_NUMBERS = ["壹", "贰", "叁", "肆"];
  const MY_RECORDS_STORAGE_KEY = "yys-my-lineup-records-v1";

  const state = {
    rarity: "SSR",
    query: "",
    sort: "latest",
    view: "roster",
    readyViews: new Set(["roster", "method"]),
    matchupTarget: "T01",
    compareA: "T01",
    compareB: "T33",
    customPicks: ["", "", "", "", ""],
    customOpponentLimit: 12,
    customResult: null,
    myFormPicks: {
      opponent: ["", "", "", "", ""],
      mine: ["", "", "", "", ""],
    },
    myRecords: [],
  };

  const characters = data.characters;
  const characterById = new Map(
    characters.map((character) => [character.id, character]),
  );
  const characterByName = new Map(
    characters.map((character) => [character.name, character]),
  );
  const teamById = new Map(
    (teamData?.popularTeams || []).map((team) => [team.id, team]),
  );
  const searchCache = new Map();

  const elements = {
    heroCutoff: document.querySelector("#heroCutoff"),
    statTotal: document.querySelector("#statTotal"),
    statSkills: document.querySelector("#statSkills"),
    statNew: document.querySelector("#statNew"),
    methodSummary: document.querySelector("#methodSummary"),
    raritySummary: document.querySelector("#raritySummary"),
    excludedList: document.querySelector("#excludedList"),
    notesList: document.querySelector("#notesList"),
    sourceLinks: document.querySelector("#sourceLinks"),
    methodDetails: document.querySelector("#methodDetails"),
    matchupNote: document.querySelector("#matchupNote"),
    rarityTabs: document.querySelector("#rarityTabs"),
    searchInput: document.querySelector("#searchInput"),
    clearSearch: document.querySelector("#clearSearch"),
    sortSelect: document.querySelector("#sortSelect"),
    resultSummary: document.querySelector("#resultSummary"),
    rosterGroups: document.querySelector("#rosterGroups"),
    emptyState: document.querySelector("#emptyState"),
    resetFiltersButton: document.querySelector("#resetFiltersButton"),
    matchupSummary: document.querySelector("#matchupSummary"),
    matchupSourceLink: document.querySelector("#matchupSourceLink"),
    viewTabs: document.querySelector("#viewTabs"),
    viewPanels: [...document.querySelectorAll("[data-view-panel]")],
    teamResultSummary: document.querySelector("#teamResultSummary"),
    teamMethod: document.querySelector("#teamMethod"),
    popularTeamGrid: document.querySelector("#popularTeamGrid"),
    matchupResultSummary: document.querySelector("#matchupResultSummary"),
    matchupTeamSearch: document.querySelector("#matchupTeamSearch"),
    matchupSearchCount: document.querySelector("#matchupSearchCount"),
    matchupTargetSelect: document.querySelector("#matchupTargetSelect"),
    matchupTargetSummary: document.querySelector("#matchupTargetSummary"),
    counterTeamCount: document.querySelector("#counterTeamCount"),
    counterTeamGrid: document.querySelector("#counterTeamGrid"),
    beatenTeamCount: document.querySelector("#beatenTeamCount"),
    beatenTeamGrid: document.querySelector("#beatenTeamGrid"),
    compareTeamASearch: document.querySelector("#compareTeamASearch"),
    compareTeamASelect: document.querySelector("#compareTeamASelect"),
    compareTeamBSearch: document.querySelector("#compareTeamBSearch"),
    compareTeamBSelect: document.querySelector("#compareTeamBSelect"),
    directMatchupResult: document.querySelector("#directMatchupResult"),
    customLineupCoverage: document.querySelector("#customLineupCoverage"),
    customPicks: document.querySelector("#customPicks"),
    customQuickImport: document.querySelector("#customQuickImport"),
    customQuickTeamSelect: document.querySelector("#customQuickTeamSelect"),
    importCustomTeamButton: document.querySelector("#importCustomTeamButton"),
    customLineupHint: document.querySelector("#customLineupHint"),
    runCustomLineupButton: document.querySelector("#runCustomLineupButton"),
    clearCustomLineupButton: document.querySelector("#clearCustomLineupButton"),
    customLineupResult: document.querySelector("#customLineupResult"),
    mineLineupForm: document.querySelector("#mineLineupForm"),
    mineQuickImport: document.querySelector("#mineQuickImport"),
    mineQuickTeamSelect: document.querySelector("#mineQuickTeamSelect"),
    importMineOpponentButton: document.querySelector("#importMineOpponentButton"),
    importMineOwnButton: document.querySelector("#importMineOwnButton"),
    mineOpponentPicks: document.querySelector("#mineOpponentPicks"),
    mineMinePicks: document.querySelector("#mineMinePicks"),
    clearMineFormButton: document.querySelector("#clearMineFormButton"),
    mineFormHint: document.querySelector("#mineFormHint"),
    mineRows: document.querySelector("#mineRows"),
    mineRowCount: document.querySelector("#mineRowCount"),
    detailDialog: document.querySelector("#detailDialog"),
    detailContent: document.querySelector("#detailContent"),
    detailCloseButton: document.querySelector("#detailCloseButton"),
  };

  const teamSelectConfigs = [
    {
      key: "matchupTarget",
      select: elements.matchupTargetSelect,
      input: elements.matchupTeamSearch,
      count: elements.matchupSearchCount,
    },
    {
      key: "compareA",
      select: elements.compareTeamASelect,
      input: elements.compareTeamASearch,
      count: null,
    },
    {
      key: "compareB",
      select: elements.compareTeamBSelect,
      input: elements.compareTeamBSearch,
      count: null,
    },
  ];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
      const map = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      };
      return map[character];
    });
  }

  function safeUrl(value) {
    try {
      const url = new URL(value, window.location.href);
      if (["http:", "https:"].includes(url.protocol)) return url.href;
    } catch {
      // Ignore invalid source URLs.
    }
    return "#";
  }

  function normalizeSearchText(value) {
    return String(value ?? "")
      .toLocaleLowerCase("zh-CN")
      .replace(/\s+/g, "");
  }

  function getSearchText(character) {
    if (searchCache.has(character.id)) {
      return searchCache.get(character.id);
    }
    const skillText = character.skills.flatMap((skill) => [
      skill.name,
      skill.quote,
      skill.tags.join(" "),
      skill.description,
      skill.upgrades.join(" "),
      skill.mechanics
        .map((mechanic) => `${mechanic.term} ${mechanic.definition}`)
        .join(" "),
    ]);
    const text = normalizeSearchText(
      [
        character.name,
        character.rarity,
        character.year,
        character.releaseDate,
        character.gender,
        character.world,
        character.origin,
        ...skillText,
      ].join(" "),
    );
    searchCache.set(character.id, text);
    return text;
  }

  function initializeSummary() {
    const meta = data.meta;
    elements.heroCutoff.textContent = meta.cutoff.replaceAll("-", ".");
    elements.heroCutoff.setAttribute("datetime", meta.cutoff);
    elements.statTotal.textContent = meta.total;
    elements.statSkills.textContent = meta.skillCount;
    elements.statNew.textContent = meta.release2026;
    elements.methodSummary.textContent =
      `截至 ${meta.cutoff}，共收录 ${meta.total} 位可玩式神。` +
      "统计范围不包含素材，并已剔除尚未正式上线或晚于统计日上线的角色。";

    elements.raritySummary.innerHTML = RARITIES.map(
      (rarity) => `
        <div
          class="rarity-summary__item"
          data-rarity="${rarity}"
        >
          <span>${rarity}</span>
          <strong>${meta.byRarity[rarity]}</strong>
        </div>
      `,
    ).join("");

    elements.excludedList.innerHTML = meta.excluded
      .map((entry) => {
        const evidence = entry.evidence
          ? ` <a href="${escapeHtml(safeUrl(entry.evidence))}" target="_blank" rel="noreferrer">核对来源</a>`
          : "";
        return `
          <li>
            <strong>${escapeHtml(entry.name)}</strong>（${escapeHtml(entry.rarity)}）：
            ${escapeHtml(entry.reason)}${evidence}
          </li>
        `;
      })
      .join("");

    elements.notesList.innerHTML = meta.notes
      .map((note) => `<li>${escapeHtml(note)}</li>`)
      .join("");

    elements.sourceLinks.innerHTML = `
      <a href="${escapeHtml(safeUrl(meta.sources.roster))}" target="_blank" rel="noreferrer">
        式神名单 · 阴阳师 BWIKI ↗
      </a>
      <a href="${escapeHtml(safeUrl(meta.sources.skills))}" target="_blank" rel="noreferrer">
        技能资料 · 灰机 Wiki ↗
      </a>
      ${
        counterData
          ? `<a href="${escapeHtml(safeUrl(counterData.meta.sourceUrl))}" target="_blank" rel="noreferrer">
              斗技对位 · yysrank-lite 公开战报快照 ↗
            </a>`
          : ""
      }
    `;

    if (counterData) {
      const matchup = counterData.meta;
      elements.matchupSummary.textContent =
        `UR、SP、SSR 式神附带“克制 / 被克制”统计信号。口径为 ` +
        `${matchup.scoreLabel}、至少 ${matchup.minGames} 场对位，` +
        `双方胜率差至少 10 个百分点且 95% 置信区间不跨过 50%。` +
        `数据区间 ${matchup.coverageStart} 至 ${matchup.coverageEnd}；` +
        "它反映的是完整阵容环境下的战报相关性，并非单卡必然克制。" +
        "yysrank.win 原站的“克制关系”模块需登录/升级权限，本页采用公开的 yysrank-lite 战报快照。";
      elements.matchupSourceLink.href = safeUrl(matchup.sourceUrl);
      elements.matchupSourceLink.textContent = "查看公开数据项目 ↗";
    } else {
      elements.matchupNote.hidden = true;
    }
  }

  function renderRarityTabs() {
    const tabs = [
      {
        key: "ALL",
        label: "全部",
        count: data.meta.total,
        color: "#202822",
      },
      ...RARITIES.map((rarity) => ({
        key: rarity,
        label: rarity,
        count: data.meta.byRarity[rarity],
        color: RARITY_COLORS[rarity],
      })),
    ];

    elements.rarityTabs.innerHTML = tabs
      .map(
        (tab) => `
          <button
            class="rarity-tab"
            type="button"
            role="tab"
            data-rarity-tab="${tab.key}"
            aria-selected="${tab.key === state.rarity}"
            style="--tab-color: ${tab.color}"
          >
            ${tab.label}
            <small>${tab.count}</small>
          </button>
        `,
      )
      .join("");
  }

  function updateRarityTabs() {
    elements.rarityTabs
      .querySelectorAll("[data-rarity-tab]")
      .forEach((button) => {
        button.setAttribute(
          "aria-selected",
          String(button.dataset.rarityTab === state.rarity),
        );
      });
  }

  function getFilteredCharacters() {
    const normalizedQuery = normalizeSearchText(state.query);
    const queryTokens = normalizedQuery
      ? state.query
          .toLocaleLowerCase("zh-CN")
          .split(/\s+/)
          .map((token) => normalizeSearchText(token))
          .filter(Boolean)
      : [];

    const filtered = characters.filter((character) => {
      if (state.rarity !== "ALL" && character.rarity !== state.rarity) {
        return false;
      }
      if (!queryTokens.length) return true;
      const haystack = getSearchText(character);
      return queryTokens.every((token) => haystack.includes(token));
    });

    const indexed = filtered.map((character, index) => ({
      character,
      index,
      matchRank: !normalizedQuery
        ? 0
        : normalizeSearchText(character.name) === normalizedQuery
          ? 0
          : normalizeSearchText(character.name).includes(normalizedQuery)
            ? 1
            : 2,
    }));

    indexed.sort((left, right) => {
      if (normalizedQuery && left.matchRank !== right.matchRank) {
        return left.matchRank - right.matchRank;
      }
      if (state.sort === "name") {
        return (
          left.character.name.localeCompare(right.character.name, "zh-CN") ||
          left.index - right.index
        );
      }
      if (state.sort === "year-desc") {
        const leftYear = Number(left.character.year) || 0;
        const rightYear = Number(right.character.year) || 0;
        return rightYear - leftYear || left.index - right.index;
      }
      return left.index - right.index;
    });

    return indexed.map((item) => item.character);
  }

  function formatGames(games) {
    return new Intl.NumberFormat("zh-CN").format(games);
  }

  function renderCounterChip(item, subjectName, direction) {
    const relationship =
      direction === "counter"
        ? `${subjectName}对${item.name}`
        : `${item.name}对${subjectName}`;
    return `
      <span
        class="counter-chip"
        data-rarity="${escapeHtml(item.rarity)}"
        title="${escapeHtml(relationship)}胜率 ${escapeHtml(item.rate)}%，样本 ${escapeHtml(formatGames(item.games))} 场"
      >
        <i aria-hidden="true"></i>
        <strong>${escapeHtml(item.name)}</strong>
        <small>${escapeHtml(item.rate)}%</small>
      </span>
    `;
  }

  function renderCounterPreview(character) {
    if (
      !counterData ||
      !counterData.meta.displayRarities.includes(character.rarity)
    ) {
      return "";
    }
    const record = counterData.byCharacter[character.name];
    const previewLimit = 4;

    if (!record?.covered) {
      return `
        <div class="card-counters card-counters--empty">
          <span class="card-counters__title">斗技克制</span>
          <p>该式神尚未进入 ${escapeHtml(counterData.meta.coverageStart)} 至 ${escapeHtml(counterData.meta.coverageEnd)} 的公开战报快照。</p>
        </div>
      `;
    }

    const hasSignal = record.counters.length || record.counteredBy.length;
    if (!hasSignal) {
      return `
        <div class="card-counters card-counters--empty">
          <span class="card-counters__title">斗技克制</span>
          <p>暂无达到样本量与置信度门槛的稳定对位信号。</p>
        </div>
      `;
    }

    const renderRow = (items, direction, label) => {
      const shown = items.slice(0, previewLimit);
      const rest = items.length - shown.length;
      return `
        <div class="counter-line counter-line--${direction}">
          <span class="counter-line__label">${label}</span>
          <div class="counter-chips">
            ${
              shown.length
                ? shown
                    .map((item) =>
                      renderCounterChip(item, character.name, direction),
                    )
                    .join("")
                : `<span class="counter-none">暂无显著对位</span>`
            }
            ${
              rest > 0
                ? `<span class="counter-more" title="打开完整技能详情查看其余 ${rest} 位">另 ${rest} 位</span>`
                : ""
            }
          </div>
        </div>
      `;
    };

    return `
      <div class="card-counters">
        <div class="card-counters__head">
          <span class="card-counters__title">斗技克制信号</span>
          <span>${escapeHtml(counterData.meta.coverageStart.slice(5))}—${escapeHtml(counterData.meta.coverageEnd.slice(5))}</span>
        </div>
        ${renderRow(record.counters, "counter", "克制")}
        ${renderRow(record.counteredBy, "countered", "被克制")}
      </div>
    `;
  }

  function renderCard(character) {
    const tags = [
      ...new Set(
        character.skills.flatMap((skill) => skill.tags).filter(Boolean),
      ),
    ].slice(0, 4);
    const visibleSkills = character.skills.slice(0, 3);
    const firstCharacter =
      Array.from(character.name.trim())[0] || character.name.slice(0, 1);

    return `
      <article
        class="character-card"
        data-character-id="${escapeHtml(character.id)}"
        data-rarity="${escapeHtml(character.rarity)}"
        role="button"
        tabindex="0"
        aria-label="查看 ${escapeHtml(character.name)} 的完整技能与斗技克制"
      >
        <div class="card-header">
          <div class="avatar-frame">
            <img
              src="${escapeHtml(character.avatar)}"
              alt="${escapeHtml(character.name)}头像"
              loading="lazy"
              width="92"
              height="92"
            />
            <span class="avatar-fallback" aria-hidden="true">${escapeHtml(firstCharacter)}</span>
            <span class="rarity-chip">${escapeHtml(character.rarity)}</span>
          </div>
          <div class="card-identity">
            <div class="card-kicker">
              <span class="origin-pill">${escapeHtml(character.origin)}</span>
              <span>${escapeHtml(character.year || "年份未注")}</span>
            </div>
            <h3 class="card-title">${escapeHtml(character.name)}</h3>
            <p class="card-subline">
              ${escapeHtml(character.gender)} · ${escapeHtml(character.world)}
            </p>
            <div class="card-tags">
              ${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}
            </div>
          </div>
        </div>

        <div class="card-skills">
          ${visibleSkills
            .map(
              (skill, index) => `
                <div class="skill-preview">
                  <span class="skill-preview__number" aria-hidden="true">
                    ${PREVIEW_NUMBERS[index] || index + 1}
                  </span>
                  <div>
                    <strong>${escapeHtml(skill.name)}</strong>
                    <p>${escapeHtml(skill.description)}</p>
                  </div>
                </div>
              `,
            )
            .join("")}
        </div>

        ${renderCounterPreview(character)}

        <span class="card-open">
          展开 ${character.skills.length} 条完整技能
          <span aria-hidden="true">↗</span>
        </span>
      </article>
    `;
  }

  function renderRoster() {
    const filtered = getFilteredCharacters();
    const grouped = new Map(RARITIES.map((rarity) => [rarity, []]));
    filtered.forEach((character) => {
      grouped.get(character.rarity)?.push(character);
    });

    const visibleRarities =
      state.rarity === "ALL"
        ? RARITIES.filter((rarity) => grouped.get(rarity)?.length)
        : [state.rarity].filter((rarity) => grouped.get(rarity)?.length);

    elements.rosterGroups.innerHTML = visibleRarities
      .map((rarity) => {
        const group = grouped.get(rarity) || [];
        return `
          <section
            class="rarity-group"
            data-rarity="${rarity}"
            aria-labelledby="rarity-${rarity}"
          >
            <div class="rarity-heading">
              <span class="rarity-emblem">${rarity}</span>
              <h3 id="rarity-${rarity}">${RARITY_NAMES[rarity]}</h3>
              <span class="rarity-heading__count">${group.length} 位</span>
              <span class="rarity-heading__line" aria-hidden="true"></span>
            </div>
            <div class="cards-grid">
              ${group.map(renderCard).join("")}
            </div>
          </section>
        `;
      })
      .join("");

    elements.rosterGroups
      .querySelectorAll(".avatar-frame img")
      .forEach((image) => {
        image.addEventListener(
          "error",
          () => image.classList.add("is-missing"),
          { once: true },
        );
      });

    elements.emptyState.hidden = filtered.length > 0;
    elements.rosterGroups.hidden = filtered.length === 0;

    const queryNote = state.query.trim()
      ? `，关键词“${state.query.trim()}”`
      : "";
    elements.resultSummary.textContent =
      `当前显示 ${filtered.length} / ${data.meta.total} 位` +
      (state.rarity === "ALL" ? "" : ` · ${state.rarity}`) +
      queryNote;
  }

  function render() {
    renderRoster();
  }

  async function setView(view, { scroll = true } = {}) {
    if (
      !["roster", "matchups", "picks", "mine", "method"].includes(
        view,
      )
    ) {
      return;
    }
    if (!teamData && view === "matchups") {
      view = "roster";
    }
    state.view = view;
    elements.viewTabs
      .querySelectorAll("[data-view-tab]")
      .forEach((button) => {
        button.setAttribute(
          "aria-selected",
          String(button.dataset.viewTab === view),
        );
      });
    elements.viewPanels.forEach((panel) => {
      panel.hidden = panel.dataset.viewPanel !== view;
    });
    if (scroll) {
      elements.viewTabs.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
    await ensureViewReady(view);
  }

  function loadCustomLineupData() {
    if (customLineupData) return Promise.resolve(customLineupData);
    if (customLineupLoading) return customLineupLoading;
    customLineupLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "data/custom-lineup-data.js?v=20261218-14";
      script.async = true;
      script.onload = () => {
        customLineupData = window.YYS_CUSTOM_LINEUP_DATA || null;
        if (customLineupData) {
          resolve(customLineupData);
        } else {
          reject(new Error("自选阵容数据文件为空"));
        }
      };
      script.onerror = () => reject(new Error("自选阵容数据加载失败"));
      document.head.append(script);
    }).finally(() => {
      customLineupLoading = null;
    });
    return customLineupLoading;
  }

  async function ensureViewReady(view) {
    if (state.readyViews.has(view)) return;
    if (view === "matchups" && teamData) {
      populateTeamSelects();
      renderPopularTeams();
      renderMatchupView();
      state.readyViews.add("matchups");
      return;
    }
    if (view === "mine") {
      initializeMineLineup();
      state.readyViews.add("mine");
      return;
    }
    if (view === "picks") {
      elements.customLineupHint.textContent = "正在加载自选阵容数据…";
      try {
        await loadCustomLineupData();
        if (!state.readyViews.has("picks")) {
          initializeCustomLineup();
          state.readyViews.add("picks");
        }
      } catch (error) {
        elements.customLineupHint.textContent = error.message;
        elements.customLineupResult.innerHTML = `
          <div class="custom-result-empty">
            <strong>自选阵容数据加载失败</strong>
            <p>请刷新页面后重试。</p>
          </div>
        `;
      }
    }
  }

  function getCharacterRarity(name) {
    return characterByName.get(name)?.rarity || "";
  }

  function renderTeamLineup(order, { compact = false } = {}) {
    return `
      <div class="team-lineup${compact ? " team-lineup--compact" : ""}">
        ${order
          .map((name, index) => {
            const rarity = getCharacterRarity(name);
            return `
              <button
                class="team-member"
                type="button"
                data-character-name="${escapeHtml(name)}"
                data-rarity="${escapeHtml(rarity)}"
                title="查看 ${escapeHtml(name)} 的技能与克制"
              >
                <span class="team-member__pick">${index + 1}</span>
                <span class="team-member__name">${escapeHtml(name)}</span>
                <small>${escapeHtml(rarity)}</small>
              </button>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderPopularTeams() {
    if (!teamData) return;
    const { meta, popularTeams } = teamData;
    elements.teamMethod.innerHTML = `
      <strong>统计口径</strong>
      <p>
        按完整五人阵容的出场场次排序，展示前 ${meta.popularTeamCount} 套。
        每套阵容按最常见的翻牌顺序排列；统计范围为 ${escapeHtml(meta.scoreLabel)}、
        ${escapeHtml(meta.coverageStart)} 至 ${escapeHtml(meta.coverageEnd)} 的公开战报快照。
      </p>
    `;
    elements.teamResultSummary.textContent =
      `出场前 ${meta.popularTeamCount} 套 · ${meta.coverageStart.slice(5)}—${meta.coverageEnd.slice(5)}`;
    elements.popularTeamGrid.innerHTML = popularTeams
      .map(
        (team, index) => `
          <article class="popular-team-card" data-team-id="${escapeHtml(team.id)}">
            <header class="popular-team-card__head">
              <span class="team-rank">#${String(index + 1).padStart(2, "0")}</span>
              <div>
                <strong>${escapeHtml(team.id)}</strong>
                <small>常见翻牌顺序</small>
              </div>
              <span class="team-counter-count">可被 ${team.counters.length} 套反制</span>
            </header>
            ${renderTeamLineup(team.order)}
            <div class="team-metrics">
              <span><small>外战胜率</small><strong>${Number(team.winRate).toFixed(1)}%</strong></span>
              <span><small>出场场次</small><strong>${escapeHtml(formatGames(team.games))}</strong></span>
              <span><small>选用占比</small><strong>${Number(team.pickRate).toFixed(2)}%</strong></span>
            </div>
            <div class="team-actions">
              <button
                class="team-action"
                type="button"
                data-action="view-counters"
                data-team-id="${escapeHtml(team.id)}"
              >
                查看能反制它的阵容
                <span aria-hidden="true">→</span>
              </button>
              <button
                class="team-action team-action--secondary"
                type="button"
                data-action="use-as-my-lineup"
                data-team-id="${escapeHtml(team.id)}"
              >
                用这套查实际对手
                <span aria-hidden="true">↗</span>
              </button>
            </div>
          </article>
        `,
      )
      .join("");
  }

  function getMatchingTeams(query) {
    if (!teamData) return [];
    const tokens = String(query || "")
      .toLocaleLowerCase("zh-CN")
      .split(/\s+/)
      .map((token) => normalizeSearchText(token))
      .filter(Boolean);
    if (!tokens.length) return teamData.popularTeams;
    return teamData.popularTeams.filter((team) => {
      const haystack = normalizeSearchText(
        [
          team.id,
          ...team.order,
          ...team.order.map((name) => getCharacterRarity(name)),
        ].join(" "),
      );
      return tokens.every((token) => haystack.includes(token));
    });
  }

  function teamOptionMarkup(team) {
    return (
      `<option value="${escapeHtml(team.id)}">` +
      `${escapeHtml(team.id)}｜${escapeHtml(team.order.join(" / "))}` +
      "</option>"
    );
  }

  function filterTeamSelect(config, { render = true } = {}) {
    if (!teamData) return;
    const matches = getMatchingTeams(config.input.value);
    let selectedId = state[config.key];
    let changed = false;

    if (
      matches.length &&
      !matches.some((team) => team.id === selectedId)
    ) {
      const otherKey =
        config.key === "compareA"
          ? "compareB"
          : config.key === "compareB"
            ? "compareA"
            : "";
      const nextTeam =
        matches.find((team) => team.id !== state[otherKey]) || matches[0];
      selectedId = nextTeam.id;
      state[config.key] = selectedId;
      changed = true;
    }

    config.select.disabled = matches.length === 0;
    config.select.innerHTML = matches.length
      ? matches.map(teamOptionMarkup).join("")
      : '<option value="">没有匹配的热门阵容</option>';
    if (matches.length) {
      config.select.value = selectedId;
    }

    if (config.count) {
      config.count.textContent = matches.length
        ? `匹配 ${matches.length} / ${teamData.meta.popularTeamCount} 套`
        : "没有匹配的热门阵容，请调整关键词";
      config.count.classList.toggle("is-empty", matches.length === 0);
    }

    if (!render || !matches.length) return;
    if (config.key === "matchupTarget") {
      renderMatchupView();
    } else if (changed || matches.length) {
      renderDirectMatchup();
    }
  }

  function populateTeamSelects() {
    if (!teamData) return;
    state.matchupTarget = teamById.has(state.matchupTarget)
      ? state.matchupTarget
      : teamData.popularTeams[0].id;
    state.compareA = teamById.has(state.compareA)
      ? state.compareA
      : teamData.popularTeams[0].id;
    state.compareB =
      teamById.has(state.compareB) && state.compareB !== state.compareA
        ? state.compareB
        : teamData.popularTeams.find((team) => team.id !== state.compareA).id;
    teamSelectConfigs.forEach((config) =>
      filterTeamSelect(config, { render: false }),
    );
  }

  function renderTeamSummary(team, { isTarget = false } = {}) {
    return `
      <div class="${isTarget ? "matchup-target-card" : "counter-team-card"}">
        <div class="matchup-team-head">
          <span class="team-rank">${escapeHtml(team.id || "候选")}</span>
          <div>
            <strong>${escapeHtml(team.order.join(" / "))}</strong>
            <small>外战 ${Number(team.winRate).toFixed(1)}% · ${escapeHtml(formatGames(team.games))} 场</small>
          </div>
          ${
            team.directGames
              ? `
                <span class="direct-rate">
                  <strong>${Number(team.directWinRate).toFixed(1)}%</strong>
                  <small>${escapeHtml(formatGames(team.directGames))} 场直接交手</small>
                </span>
              `
              : ""
          }
        </div>
        ${renderTeamLineup(team.order, { compact: true })}
      </div>
    `;
  }

  function renderCounterTeamCards(items) {
    const visible = items.slice(0, 6);
    const remaining = items.slice(6);
    const makeCards = (records) =>
      records
        .map((team) => renderTeamSummary(team))
        .join("");
    return `
      <div class="counter-team-cards">
        ${makeCards(visible)}
      </div>
      ${
        remaining.length
          ? `
            <details class="counter-team-more">
              <summary>展开其余 ${remaining.length} 套</summary>
              <div class="counter-team-cards">
                ${makeCards(remaining)}
              </div>
            </details>
          `
          : ""
      }
    `;
  }

  function renderDirectMatchup() {
    if (!teamData) return;
    const left = teamById.get(state.compareA);
    const right = teamById.get(state.compareB);
    if (!left || !right) return;
    if (left.id === right.id) {
      elements.directMatchupResult.innerHTML = `
        <div class="direct-result direct-result--empty">
          <strong>请选择两套不同的阵容</strong>
        </div>
      `;
      return;
    }

    const record =
      teamData.topTeamMatchups[`${left.id}::${right.id}`];
    if (!record) {
      elements.directMatchupResult.innerHTML = `
        <div class="direct-result direct-result--empty">
          <strong>当前快照内暂无直接交手记录</strong>
          <p>两套阵容通常都有更常见的对手，样本可能不足以形成直接对位。</p>
        </div>
      `;
      return;
    }

    const leftRate = Number(record.rate);
    const rightRate = Math.max(0, Math.min(100, 100 - leftRate));
    const difference = Math.abs(leftRate - rightRate);
    const verdict =
      difference < 5
        ? "样本表现接近五五开"
        : leftRate > rightRate
          ? `${left.id} 在这场对位中占优`
          : `${right.id} 在这场对位中占优`;
    const sampleNote =
      record.games < teamData.meta.minDirectGames
        ? `仅 ${record.games} 场，样本偏少`
        : `共 ${formatGames(record.games)} 场直接交手`;

    elements.directMatchupResult.innerHTML = `
      <article class="direct-result">
        <div class="direct-result__side" data-rarity="${escapeHtml(characterByName.get(left.order[0])?.rarity || "")}">
          <span>${escapeHtml(left.id)}</span>
          <strong>${leftRate.toFixed(1)}%</strong>
          <small>${escapeHtml(left.order.join(" / "))}</small>
        </div>
        <div class="direct-result__center">
          <span class="versus-mini">VS</span>
          <strong>${escapeHtml(verdict)}</strong>
          <small>${escapeHtml(sampleNote)}</small>
        </div>
        <div class="direct-result__side direct-result__side--right" data-rarity="${escapeHtml(characterByName.get(right.order[0])?.rarity || "")}">
          <span>${escapeHtml(right.id)}</span>
          <strong>${rightRate.toFixed(1)}%</strong>
          <small>${escapeHtml(right.order.join(" / "))}</small>
        </div>
        <div class="rate-split" aria-hidden="true">
          <i style="width: ${leftRate}%"></i>
          <i style="width: ${rightRate}%"></i>
        </div>
      </article>
    `;
  }

  function renderMatchupView() {
    if (!teamData) return;
    const target =
      teamById.get(state.matchupTarget) || teamData.popularTeams[0];
    state.matchupTarget = target.id;
    elements.matchupTargetSelect.value = target.id;
    elements.matchupResultSummary.textContent =
      `反制门槛：至少 ${teamData.meta.minDirectGames} 场直接交手`;
    elements.matchupTargetSummary.innerHTML = renderTeamSummary(target, {
      isTarget: true,
    });
    elements.counterTeamCount.textContent = `${target.counters.length} 套`;
    elements.beatenTeamCount.textContent = `${target.beats.length} 套`;
    elements.counterTeamGrid.innerHTML = target.counters.length
      ? renderCounterTeamCards(target.counters)
      : `
        <div class="direct-result direct-result--empty">
          <strong>暂无达到门槛的反制阵容</strong>
          <p>可以降低筛选分数段或等待更多公开战报样本。</p>
        </div>
      `;
    elements.beatenTeamGrid.innerHTML = target.beats.length
      ? renderCounterTeamCards(target.beats)
      : `
        <div class="direct-result direct-result--empty">
          <strong>暂无达到门槛的优势对局</strong>
        </div>
      `;
    renderDirectMatchup();
  }

  function getCharacterByNumber(number) {
    return characterById.get(String(number).padStart(3, "0"));
  }

  function getMatchingCharactersForQuery(query, currentId = "") {
    const tokens = String(query || "")
      .toLocaleLowerCase("zh-CN")
      .split(/\s+/)
      .map((token) => normalizeSearchText(token))
      .filter(Boolean);
    if (!tokens.length) {
      return currentId && characterById.has(currentId)
        ? [characterById.get(currentId)]
        : [];
    }
    return characters.filter((character) => {
      const haystack = normalizeSearchText(
        `${character.id} ${character.name} ${character.rarity}`,
      );
      return tokens.every((token) => haystack.includes(token));
    });
  }

  function renderCustomPickers() {
    elements.customPicks.innerHTML = state.customPicks
      .map(
        (_, index) => `
          <div class="custom-pick-slot" data-pick-index="${index}">
            <label for="customPickSelect${index}">我方 ${index + 1}</label>
            <input
              class="custom-pick-search"
              type="search"
              autocomplete="off"
              placeholder="搜索式神名"
              aria-label="搜索我方第 ${index + 1} 位式神"
            />
            <select
              id="customPickSelect${index}"
              aria-label="我方第 ${index + 1} 位式神"
            ></select>
          </div>
        `,
      )
      .join("");
    refreshCustomPickers();
  }

  function refreshCustomPickers(autoSelectIndex = -1) {
    const otherIds = (index) =>
      new Set(
        state.customPicks.filter(
          (characterId, pickIndex) =>
            pickIndex !== index && characterId,
        ),
      );

    elements.customPicks
      .querySelectorAll(".custom-pick-slot")
      .forEach((slot) => {
        const index = Number(slot.dataset.pickIndex);
        const input = slot.querySelector(".custom-pick-search");
        const select = slot.querySelector("select");
        const matches = getMatchingCharactersForQuery(
          input.value,
          state.customPicks[index],
        );
        const usedElsewhere = otherIds(index);
        let selected = state.customPicks[index];
        const exactMatch =
          index === autoSelectIndex
            ? matches.find(
                (character) =>
                  normalizeSearchText(character.name) ===
                    normalizeSearchText(input.value) &&
                  !usedElsewhere.has(character.id),
              )
            : null;

        if (selected && usedElsewhere.has(selected)) {
          selected = "";
        }
        if (exactMatch) {
          selected = exactMatch.id;
        } else if (
          !selected ||
          !matches.some((character) => character.id === selected)
        ) {
          selected =
            index === autoSelectIndex
              ? matches.find(
                  (character) => !usedElsewhere.has(character.id),
                )?.id || ""
              : "";
        }
        state.customPicks[index] = selected;

        select.disabled = matches.length === 0;
        select.innerHTML = matches.length
          ? matches
              .map(
                (character) => `
                  <option
                    value="${escapeHtml(character.id)}"
                    ${usedElsewhere.has(character.id) ? "disabled" : ""}
                  >
                    ${escapeHtml(character.name)}｜${escapeHtml(character.rarity)}
                  </option>
                `,
              )
              .join("")
          : `<option value="">${
              input.value.trim()
                ? "没有匹配的式神"
                : "输入关键词搜索式神"
            }</option>`;
        if (matches.length) {
          select.value = selected || "";
        }
      });

    const chosen = state.customPicks.filter(Boolean).length;
    elements.customLineupHint.textContent =
      chosen === 5
        ? "已选满 5 位不同式神，可以查询实际对手"
        : `已选择 ${chosen} / 5 位，还需选择 ${5 - chosen} 位`;
  }

  function invalidateCustomResult(message = "") {
    state.customResult = null;
    elements.customLineupResult.innerHTML = "";
    if (message) elements.customLineupHint.textContent = message;
  }

  function clearCustomLineup() {
    state.customPicks = ["", "", "", "", ""];
    state.customOpponentLimit = 12;
    elements.customPicks
      .querySelectorAll(".custom-pick-search")
      .forEach((input) => {
        input.value = "";
      });
    refreshCustomPickers();
    elements.customLineupResult.innerHTML = "";
    state.customResult = null;
  }

  function renderCustomOpponentRow(opponent, index) {
    const opponentTeam = customLineupData.teams[opponent.teamIndex];
    const orderNames = opponentTeam[2].map(
      (number) => getCharacterByNumber(number)?.name || `#${number}`,
    );
    const losses = opponent.games - opponent.wins;
    const winRate = opponent.games
      ? Math.round((opponent.wins / opponent.games) * 1000) / 10
      : 0;
    return `
      <article class="custom-opponent-row">
        <header>
          <span class="opponent-order">#${index + 1}</span>
          <span>交手 ${escapeHtml(formatGames(opponent.games))} 场</span>
          <strong>我方胜率 ${Number(winRate).toFixed(1)}%</strong>
        </header>
        ${renderTeamLineup(orderNames, { compact: true })}
        <div class="custom-opponent-record">
          <span>我方 ${escapeHtml(formatGames(opponent.wins))} 胜</span>
          <span>${escapeHtml(formatGames(losses))} 负</span>
          <div class="custom-record-bar" aria-hidden="true">
            <i style="width: ${winRate}%"></i>
          </div>
        </div>
      </article>
    `;
  }

  function renderCustomLineupResult() {
    const result = state.customResult;
    if (!result) return;
    const { opponents, singles, summary, ourNames } = result;
    const visible = opponents.slice(0, state.customOpponentLimit);
    const remaining = opponents.length - visible.length;

    elements.customLineupResult.innerHTML = `
      <div class="custom-result-summary">
        <div class="custom-result-our">
          <span>我方阵容</span>
          <strong>${escapeHtml(ourNames.join(" / "))}</strong>
        </div>
        <div class="custom-result-kpis">
          <span><small>实际对局</small><strong>${escapeHtml(formatGames(summary.games))}</strong></span>
          <span><small>我方胜率</small><strong>${Number(summary.winRate).toFixed(1)}%</strong></span>
          <span><small>胜 / 负</small><strong>${escapeHtml(formatGames(summary.wins))} / ${escapeHtml(formatGames(summary.losses))}</strong></span>
          <span><small>不同对手阵容</small><strong>${escapeHtml(formatGames(opponents.length))}</strong></span>
        </div>
      </div>

      <div class="custom-result-grid">
        <section class="custom-opponents">
          <div class="custom-result-head">
            <div>
              <p class="kicker">按交手次数</p>
              <h4>实际遇到的对手阵容</h4>
            </div>
            <span>显示 ${visible.length} / ${opponents.length} 套</span>
          </div>
          <div class="custom-opponent-list">
            ${visible
              .map((opponent, index) =>
                renderCustomOpponentRow(opponent, index),
              )
              .join("")}
          </div>
          ${
            remaining > 0
              ? `
                <button
                  class="custom-load-more"
                  type="button"
                  data-action="custom-more-opponents"
                >
                  再显示 ${Math.min(12, remaining)} 套（还有 ${escapeHtml(formatGames(remaining))} 套）
                </button>
              `
              : ""
          }
        </section>

        <aside class="custom-singles">
          <div class="custom-result-head">
            <div>
              <p class="kicker">对方式神曝光</p>
              <h4>你最常遇到谁</h4>
            </div>
          </div>
          <div class="custom-single-list">
            ${singles
              .slice(0, 12)
              .map((item) => {
                const character = getCharacterByNumber(item.number);
                return `
                  <button
                    class="custom-single-row"
                    type="button"
                    data-character-name="${escapeHtml(character?.name || "")}"
                    data-rarity="${escapeHtml(character?.rarity || "")}"
                  >
                    <span>
                      <i aria-hidden="true"></i>
                      <strong>${escapeHtml(character?.name || `#${item.number}`)}</strong>
                      <small>${escapeHtml(character?.rarity || "")}</small>
                    </span>
                    <span>
                      <strong>${escapeHtml(formatGames(item.games))} 场</strong>
                      <small>我方 ${Number(item.winRate).toFixed(1)}%</small>
                    </span>
                  </button>
                `;
              })
              .join("")}
          </div>
        </aside>
      </div>

      <p class="custom-result-note">
        统计范围：${escapeHtml(customLineupData.meta.scoreLabel)}、${escapeHtml(customLineupData.meta.coverageStart)} 至 ${escapeHtml(customLineupData.meta.coverageEnd)}。
        阵容按五人集合匹配，选择顺序不影响结果；对手列表默认按实际交手场次从高到低排列。
      </p>
    `;
  }

  function runCustomLineupQuery() {
    if (!customLineupData) return;
    const pickedIds = state.customPicks.filter(Boolean);
    if (pickedIds.length !== 5) {
      elements.customLineupHint.textContent = `还需要选择 ${5 - pickedIds.length} 位式神`;
      return;
    }
    if (new Set(pickedIds).size !== 5) {
      elements.customLineupHint.textContent = "5 位式神不能重复";
      return;
    }

    const numbers = pickedIds.map((id) => Number(id));
    const key = [...numbers].sort((left, right) => left - right).join("-");
    const raw = customLineupData.lineups[key];
    if (!raw) {
      state.customResult = null;
      elements.customLineupResult.innerHTML = `
        <div class="custom-result-empty">
          <strong>这套阵容在快照中不足 ${customLineupData.meta.minTeamGames} 场</strong>
          <p>可能是组合较冷门或尚未出现，增加更多战报后才能给出实际对手统计。</p>
        </div>
      `;
      elements.customLineupHint.textContent = "查询完成：样本不足";
      return;
    }

    const teamIndex = raw[0];
    const ourTeam = customLineupData.teams[teamIndex];
    const opponents = [];
    const singleStats = new Map();

    for (let index = 1; index < raw.length; index += 3) {
      const opponentTeamIndex = raw[index];
      const games = raw[index + 1];
      const wins = raw[index + 2];
      opponents.push({
        teamIndex: opponentTeamIndex,
        games,
        wins,
      });
      const opponentOrder = customLineupData.teams[opponentTeamIndex][2];
      for (const characterNumber of opponentOrder) {
        let single = singleStats.get(characterNumber);
        if (!single) {
          single = { number: characterNumber, games: 0, wins: 0 };
          singleStats.set(characterNumber, single);
        }
        single.games += games;
        single.wins += wins;
      }
    }

    const singles = [...singleStats.values()]
      .map((single) => ({
        ...single,
        winRate: Math.round((single.wins / single.games) * 1000) / 10,
      }))
      .sort(
        (left, right) =>
          right.games - left.games ||
          right.winRate - left.winRate ||
          left.number - right.number,
      );

    state.customOpponentLimit = 12;
    state.customResult = {
      ourNames: pickedIds.map(
        (id) => characterById.get(id)?.name || id,
      ),
      summary: {
        games: ourTeam[0],
        wins: ourTeam[1],
        losses: ourTeam[0] - ourTeam[1],
        winRate: Math.round((ourTeam[1] / ourTeam[0]) * 1000) / 10,
      },
      opponents,
      singles,
    };
    renderCustomLineupResult();
    elements.customLineupHint.textContent =
      `查询完成：匹配 ${formatGames(ourTeam[0])} 场实际对局`;
  }

  function fillCustomLineupFromTeam(team) {
    state.customPicks = team.order.map(
      (name) => characterByName.get(name)?.id || "",
    );
    elements.customPicks
      .querySelectorAll(".custom-pick-search")
      .forEach((input) => {
        input.value = "";
      });
    refreshCustomPickers();
    runCustomLineupQuery();
  }

  function populateCustomQuickTeams() {
    if (!teamData) {
      elements.customQuickImport.hidden = true;
      return;
    }
    elements.customQuickTeamSelect.innerHTML = teamData.popularTeams
      .map(
        (team) =>
          `<option value="${escapeHtml(team.id)}">${escapeHtml(team.id)}｜${escapeHtml(team.order.join(" / "))}</option>`,
      )
      .join("");
    elements.customQuickTeamSelect.value = teamData.popularTeams[0].id;
  }

  function initializeCustomLineup() {
    if (!customLineupData) {
      elements.customPicks.closest(".custom-lineup").hidden = true;
      elements.viewTabs.querySelector(
        '[data-view-tab="picks"]',
      ).hidden = true;
      return;
    }
    renderCustomPickers();
    populateCustomQuickTeams();
    elements.customLineupCoverage.textContent =
      `${customLineupData.meta.coverageStart} 至 ${customLineupData.meta.coverageEnd} · ` +
      `至少 ${customLineupData.meta.minTeamGames} 场`;
  }

  function renderMinePickerColumns() {
    const renderColumn = (side, container) => {
      const prefix = side === "opponent" ? "对方" : "我方";
      container.innerHTML = Array.from({ length: 5 }, (_, index) => `
        <div
          class="mine-pick-slot"
          data-mine-side="${side}"
          data-pick-index="${index}"
        >
          <label for="minePick-${side}-${index}">${prefix} ${index + 1}</label>
          <input
            class="mine-pick-search"
            type="search"
            autocomplete="off"
            placeholder="搜索式神"
            aria-label="${prefix}第 ${index + 1} 位搜索"
          />
          <select
            id="minePick-${side}-${index}"
            aria-label="${prefix}第 ${index + 1} 位式神"
          ></select>
        </div>
      `).join("");
    };
    renderColumn("opponent", elements.mineOpponentPicks);
    renderColumn("mine", elements.mineMinePicks);
  }

  function updateMineFormHint(message = "") {
    if (message) {
      elements.mineFormHint.textContent = message;
      return;
    }
    const opponentCount = state.myFormPicks.opponent.filter(Boolean).length;
    const mineCount = state.myFormPicks.mine.filter(Boolean).length;
    elements.mineFormHint.textContent =
      opponentCount === 5 && mineCount === 5
        ? "左右两列均已选满，可以添加一行"
        : `对方 ${opponentCount} / 5，我方 ${mineCount} / 5`;
  }

  function refreshMinePickers(autoTarget = null) {
    ["opponent", "mine"].forEach((side) => {
      const container =
        side === "opponent"
          ? elements.mineOpponentPicks
          : elements.mineMinePicks;
      const picks = state.myFormPicks[side];

      container.querySelectorAll(".mine-pick-slot").forEach((slot) => {
        const index = Number(slot.dataset.pickIndex);
        const input = slot.querySelector(".mine-pick-search");
        const select = slot.querySelector("select");
        const matches = getMatchingCharactersForQuery(input.value, picks[index]);
        const usedElsewhere = new Set(
          picks.filter(
            (characterId, pickIndex) =>
              pickIndex !== index && characterId,
          ),
        );
        const isAutoTarget =
          autoTarget?.side === side && autoTarget?.index === index;
        const exactMatch = isAutoTarget
          ? matches.find(
              (character) =>
                normalizeSearchText(character.name) ===
                  normalizeSearchText(input.value) &&
                !usedElsewhere.has(character.id),
            )
          : null;
        let selected = picks[index];

        if (selected && usedElsewhere.has(selected)) {
          selected = "";
        }
        if (exactMatch) {
          selected = exactMatch.id;
        } else if (
          !selected ||
          !matches.some((character) => character.id === selected)
        ) {
          selected = isAutoTarget
            ? matches.find(
                (character) => !usedElsewhere.has(character.id),
              )?.id || ""
            : "";
        }
        picks[index] = selected;

        select.disabled = matches.length === 0;
        select.innerHTML = matches.length
          ? matches
              .map(
                (character) => `
                  <option
                    value="${escapeHtml(character.id)}"
                    ${usedElsewhere.has(character.id) ? "disabled" : ""}
                  >
                    ${escapeHtml(character.name)}｜${escapeHtml(character.rarity)}
                  </option>
                `,
              )
              .join("")
          : `<option value="">${
              input.value.trim()
                ? "没有匹配的式神"
                : "输入关键词搜索式神"
            }</option>`;
        if (matches.length) {
          select.value = selected || "";
        }
      });
    });
    updateMineFormHint();
  }

  function clearMineLineupForm(message = "") {
    state.myFormPicks = {
      opponent: ["", "", "", "", ""],
      mine: ["", "", "", "", ""],
    };
    [elements.mineOpponentPicks, elements.mineMinePicks].forEach(
      (container) => {
        container
          .querySelectorAll(".mine-pick-search")
          .forEach((input) => {
            input.value = "";
          });
      },
    );
    refreshMinePickers();
    updateMineFormHint(message);
  }

  function populateMineQuickTeams() {
    if (!teamData) {
      elements.mineQuickImport.hidden = true;
      return;
    }
    elements.mineQuickTeamSelect.innerHTML = teamData.popularTeams
      .map(
        (team) =>
          `<option value="${escapeHtml(team.id)}">${escapeHtml(team.id)}｜${escapeHtml(team.order.join(" / "))}</option>`,
      )
      .join("");
    elements.mineQuickTeamSelect.value = teamData.popularTeams[0].id;
  }

  function importMineQuickTeam(side) {
    if (!teamData) return;
    const team = teamById.get(elements.mineQuickTeamSelect.value);
    if (!team) return;
    state.myFormPicks[side] = team.order.map(
      (name) => characterByName.get(name)?.id || "",
    );
    const container =
      side === "opponent"
        ? elements.mineOpponentPicks
        : elements.mineMinePicks;
    container.querySelectorAll(".mine-pick-search").forEach((input) => {
      input.value = "";
    });
    refreshMinePickers();
    updateMineFormHint(
      `已将 ${team.id} 导入${side === "opponent" ? "对方阵容" : "我的阵容"}`,
    );
  }

  function loadMineRecords() {
    try {
      const raw = JSON.parse(
        window.localStorage.getItem(MY_RECORDS_STORAGE_KEY) || "[]",
      );
      if (!Array.isArray(raw)) return [];
      return raw.filter(
        (record) =>
          record &&
          ["opponent", "mine"].every(
            (key) =>
              Array.isArray(record[key]) &&
              record[key].length === 5 &&
              record[key].every((name) => characterByName.has(name)),
          ),
      );
    } catch {
      return [];
    }
  }

  function saveMineRecords() {
    try {
      window.localStorage.setItem(
        MY_RECORDS_STORAGE_KEY,
        JSON.stringify(state.myRecords),
      );
    } catch {
      // The form still works in memory if browser storage is unavailable.
    }
  }

  function formatRecordTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  function renderMineRows() {
    elements.mineRowCount.textContent = `${state.myRecords.length} 行`;
    if (!state.myRecords.length) {
      elements.mineRows.innerHTML = `
        <div class="mine-records-empty">
          <strong>还没有添加记录</strong>
          <p>在左侧选择对方阵容，在右侧选择我方阵容，然后点击“添加一行”。</p>
        </div>
      `;
      return;
    }
    elements.mineRows.innerHTML = state.myRecords
      .map(
        (record, index) => `
          <article class="mine-record-row" data-record-id="${escapeHtml(record.id)}">
            <header>
              <span class="record-index">#${String(index + 1).padStart(2, "0")}</span>
              <time>${escapeHtml(formatRecordTime(record.createdAt))}</time>
              <button
                type="button"
                class="mine-record-delete"
                data-action="delete-mine-row"
              >
                删除
              </button>
            </header>
            <div class="mine-record-columns">
              <section>
                <h4>对方阵容</h4>
                ${renderTeamLineup(record.opponent, { compact: true })}
              </section>
              <section>
                <h4>我的阵容</h4>
                ${renderTeamLineup(record.mine, { compact: true })}
              </section>
            </div>
          </article>
        `,
      )
      .join("");
  }

  function initializeMineLineup() {
    renderMinePickerColumns();
    populateMineQuickTeams();
    state.myRecords = loadMineRecords();
    refreshMinePickers();
    renderMineRows();
  }

  function initializeNavigation() {
    if (!teamData) {
      elements.viewTabs
        .querySelectorAll('[data-view-tab="matchups"]')
        .forEach((button) => {
          button.hidden = true;
        });
    }
    void setView("roster", { scroll: false });
  }

  function formatCost(cost) {
    if (cost === "") return "";
    if (/^\d+$/.test(cost)) return `鬼火 ${cost}`;
    return cost;
  }

  function renderUpgrade(upgrade) {
    const match = upgrade.match(/^(Lv\.\d+)\s*(.*)$/);
    if (!match) return escapeHtml(upgrade);
    return `<b>${escapeHtml(match[1])}</b>${escapeHtml(match[2])}`;
  }

  function renderDetailSkills(character) {
    return character.skills
      .map((skill, index) => {
        const cost = formatCost(skill.cost);
        const badges = [
          cost ? `<span class="cost-badge">${escapeHtml(cost)}</span>` : "",
          ...skill.tags.map(
            (tag) => `<span class="effect-badge">${escapeHtml(tag)}</span>`,
          ),
        ].join("");
        const description = skill.description
          .split("\n")
          .filter(Boolean)
          .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
          .join("");
        const upgrades = skill.upgrades.length
          ? `
            <ul class="upgrade-list">
              ${skill.upgrades
                .map((upgrade) => `<li>${renderUpgrade(upgrade)}</li>`)
                .join("")}
            </ul>
          `
          : "";
        const mechanics = skill.mechanics.length
          ? `
            <details class="mechanics-box">
              <summary>机制释义（${skill.mechanics.length}）</summary>
              <dl class="mechanics-list">
                ${skill.mechanics
                  .map(
                    (mechanic) => `
                      <div>
                        <dt>${escapeHtml(mechanic.term)}</dt>
                        <dd>${escapeHtml(mechanic.definition)}</dd>
                      </div>
                    `,
                  )
                  .join("")}
              </dl>
            </details>
          `
          : "";

        return `
          <section class="detail-skill">
            <div class="detail-skill__head">
              <div>
                <h4>
                  <span class="detail-skill__index">${String(index + 1).padStart(2, "0")}</span>
                  ${escapeHtml(skill.name)}
                </h4>
                ${
                  skill.quote
                    ? `<p class="detail-skill__quote">“${escapeHtml(skill.quote)}”</p>`
                    : ""
                }
              </div>
              <div class="detail-skill__badges">${badges}</div>
            </div>
            <div class="detail-skill__effect">${description}</div>
            ${upgrades}
            ${mechanics}
          </section>
        `;
      })
      .join("");
  }

  function renderDetailCounterItems(items, direction, subjectName) {
    if (!items.length) {
      return `<p class="detail-counter-empty">暂无达到统计门槛的对位信号。</p>`;
    }

    const makeItem = (item) => {
      const relationship =
        direction === "counter"
          ? `${subjectName}对${item.name}`
          : `${item.name}对${subjectName}`;
      return `
        <li class="detail-counter-item" data-rarity="${escapeHtml(item.rarity)}">
          <span class="detail-counter-item__name">
            <i aria-hidden="true"></i>
            <strong>${escapeHtml(item.name)}</strong>
            <small>${escapeHtml(item.rarity)}</small>
          </span>
          <span class="detail-counter-item__rate" title="${escapeHtml(relationship)}胜率 ${escapeHtml(item.rate)}%，样本 ${escapeHtml(formatGames(item.games))} 场">
            <strong>${escapeHtml(item.rate)}%</strong>
            <small>${escapeHtml(formatGames(item.games))} 场</small>
          </span>
        </li>
      `;
    };

    const visible = items.slice(0, 8);
    const remaining = items.slice(8);
    return `
      <ul class="detail-counter-list">
        ${visible.map(makeItem).join("")}
      </ul>
      ${
        remaining.length
          ? `
            <details class="detail-counter-more">
              <summary>展开其余 ${remaining.length} 位</summary>
              <ul class="detail-counter-list">
                ${remaining.map(makeItem).join("")}
              </ul>
            </details>
          `
          : ""
      }
    `;
  }

  function renderDetailCounters(character) {
    if (
      !counterData ||
      !counterData.meta.displayRarities.includes(character.rarity)
    ) {
      return "";
    }
    const { meta } = counterData;
    const record = counterData.byCharacter[character.name];

    if (!record?.covered) {
      return `
        <section class="detail-matchups" aria-label="斗技克制信号">
          <h3 class="detail-section-title">斗技克制信号</h3>
          <div class="detail-counter-unavailable">
            <strong>暂无公开快照数据</strong>
            <p>${escapeHtml(character.name)} 尚未进入 ${escapeHtml(meta.coverageStart)} 至 ${escapeHtml(meta.coverageEnd)} 的战报样本，因此不生成克制或受制名单。</p>
          </div>
        </section>
      `;
    }

    return `
      <section class="detail-matchups" aria-label="斗技克制信号">
        <h3 class="detail-section-title">斗技克制信号</h3>
        <div class="detail-matchup-grid">
          <div class="detail-counter-group detail-counter-group--counter">
            <div class="detail-counter-group__head">
              <span>克制</span>
              <small>该式神对下列式神的胜率</small>
            </div>
            ${renderDetailCounterItems(record.counters, "counter", character.name)}
          </div>
          <div class="detail-counter-group detail-counter-group--countered">
            <div class="detail-counter-group__head">
              <span>被克制</span>
              <small>下列式神对该式神的胜率</small>
            </div>
            ${renderDetailCounterItems(record.counteredBy, "countered", character.name)}
          </div>
        </div>
        <p class="detail-matchup-note">
          统计口径：${escapeHtml(meta.scoreLabel)}、至少 ${meta.minGames} 场对位、胜率至少 55%；
          同时要求胜率的 Wilson 95% 置信区间下限高于 50%。数据来自
          <a href="${escapeHtml(safeUrl(meta.sourceUrl))}" target="_blank" rel="noreferrer">${escapeHtml(meta.sourceName)}</a>
          ${escapeHtml(meta.coverageStart)} 至 ${escapeHtml(meta.coverageEnd)} 的公开战报快照。
          这是完整阵容和当前环境下的统计相关性，不等同于单卡技能上的必然克制。
        </p>
      </section>
    `;
  }

  function renderCharacterDetail(character) {
    const firstCharacter =
      Array.from(character.name.trim())[0] || character.name.slice(0, 1);
    const stats = STAT_ORDER.map(
      (name) => `
        <div class="detail-stat">
          <span>${escapeHtml(name)}</span>
          <strong>${escapeHtml(character.stats[name] || "—")}</strong>
        </div>
      `,
    ).join("");

    elements.detailDialog.dataset.rarity = character.rarity;
    elements.detailContent.innerHTML = `
      <div class="detail-hero" data-rarity="${escapeHtml(character.rarity)}">
        <div class="detail-avatar">
          <img
            src="${escapeHtml(character.avatar)}"
            alt="${escapeHtml(character.name)}头像"
            width="164"
            height="164"
          />
          <span class="avatar-fallback" aria-hidden="true">${escapeHtml(firstCharacter)}</span>
        </div>
        <div class="detail-hero__text">
          <div class="detail-hero__meta">
            <span class="detail-rarity">${escapeHtml(character.rarity)}</span>
            <span>${escapeHtml(character.origin)}</span>
            <span>${escapeHtml(character.year || "年份未注")}</span>
            ${
              character.releaseDate
                ? `<span>${escapeHtml(character.releaseDate)}</span>`
                : ""
            }
          </div>
          <h2 id="detailTitle">${escapeHtml(character.name)}</h2>
          <p class="detail-hero__subline">
            ${escapeHtml(character.gender)} · ${escapeHtml(character.world)}
          </p>
        </div>
      </div>

      <div class="detail-body">
        <div class="detail-stats" aria-label="觉醒后基础属性">
          ${stats}
        </div>

        ${renderDetailCounters(character)}

        <h3 class="detail-section-title">技能效果</h3>
        <div class="detail-skills">
          ${renderDetailSkills(character)}
        </div>

        <div class="detail-source-row">
          <a href="${escapeHtml(safeUrl(character.skillsUrl))}" target="_blank" rel="noreferrer">
            查看技能原页 ↗
          </a>
          <a href="${escapeHtml(safeUrl(character.rosterUrl))}" target="_blank" rel="noreferrer">
            查看档册原页 ↗
          </a>
        </div>
      </div>
    `;

    const detailImage = elements.detailContent.querySelector(
      ".detail-avatar img",
    );
    detailImage?.addEventListener(
      "error",
      () => detailImage.classList.add("is-missing"),
      { once: true },
    );
  }

  function updateCharacterHash(character) {
    const hash =
      character === null
        ? ""
        : `#char=${encodeURIComponent(character.name)}`;
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}${hash}`,
    );
  }

  function openCharacter(character) {
    if (!character) return;
    renderCharacterDetail(character);
    if (!elements.detailDialog.open) {
      elements.detailDialog.showModal();
    }
    updateCharacterHash(character);
    elements.detailDialog.querySelector(".detail-dialog__surface").scrollTop = 0;
  }

  function closeCharacterDialog() {
    if (elements.detailDialog.open) {
      elements.detailDialog.close();
    }
    if (window.location.hash.startsWith("#char=")) {
      updateCharacterHash(null);
    }
  }

  function openCharacterFromHash() {
    if (!window.location.hash.startsWith("#char=")) return;
    const encodedName = window.location.hash.slice("#char=".length);
    let name = "";
    try {
      name = decodeURIComponent(encodedName);
    } catch {
      return;
    }
    const character = characterByName.get(name);
    if (character) openCharacter(character);
  }

  function resetFilters() {
    state.rarity = "ALL";
    state.query = "";
    state.sort = "latest";
    elements.searchInput.value = "";
    elements.sortSelect.value = "latest";
    elements.clearSearch.hidden = true;
    updateRarityTabs();
    render();
  }

  let searchTimer = 0;
  function updateSearch(value) {
    state.query = value;
    elements.clearSearch.hidden = value.length === 0;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(render, 90);
  }

  elements.rarityTabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-rarity-tab]");
    if (!button) return;
    state.rarity = button.dataset.rarityTab;
    updateRarityTabs();
    render();
  });

  elements.searchInput.addEventListener("input", (event) => {
    updateSearch(event.currentTarget.value);
  });

  elements.clearSearch.addEventListener("click", () => {
    elements.searchInput.value = "";
    updateSearch("");
    elements.searchInput.focus();
  });

  elements.sortSelect.addEventListener("change", (event) => {
    state.sort = event.currentTarget.value;
    render();
  });

  elements.resetFiltersButton.addEventListener("click", resetFilters);

  elements.viewTabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view-tab]");
    if (!button) return;
    setView(button.dataset.viewTab);
  });

  elements.popularTeamGrid.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    if (button.dataset.action === "view-counters") {
      state.matchupTarget = button.dataset.teamId;
      elements.matchupTeamSearch.value = "";
      filterTeamSelect(teamSelectConfigs[0], { render: false });
      setView("matchups");
      return;
    }
    if (button.dataset.action === "use-as-my-lineup") {
      await setView("picks");
      if (customLineupData) {
        fillCustomLineupFromTeam(teamById.get(button.dataset.teamId));
        elements.customPicks.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }
    }
  });

  teamSelectConfigs.forEach((config) => {
    config.input.addEventListener("input", () => {
      filterTeamSelect(config);
    });
  });

  elements.matchupTargetSelect.addEventListener("change", (event) => {
    state.matchupTarget = event.currentTarget.value;
    renderMatchupView();
  });

  elements.compareTeamASelect.addEventListener("change", (event) => {
    state.compareA = event.currentTarget.value;
    renderDirectMatchup();
  });

  elements.compareTeamBSelect.addEventListener("change", (event) => {
    state.compareB = event.currentTarget.value;
    renderDirectMatchup();
  });

  elements.customPicks.addEventListener("input", (event) => {
    const input = event.target.closest(".custom-pick-search");
    if (!input) return;
    const index = Number(
      input.closest(".custom-pick-slot").dataset.pickIndex,
    );
    refreshCustomPickers(index);
    invalidateCustomResult();
  });

  elements.customPicks.addEventListener("change", (event) => {
    const select = event.target.closest(".custom-pick-slot select");
    if (!select) return;
    const index = Number(
      select.closest(".custom-pick-slot").dataset.pickIndex,
    );
    state.customPicks[index] = select.value || "";
    refreshCustomPickers();
    invalidateCustomResult();
  });

  elements.runCustomLineupButton.addEventListener("click", () => {
    runCustomLineupQuery();
  });

  elements.importCustomTeamButton.addEventListener("click", () => {
    if (!customLineupData) return;
    fillCustomLineupFromTeam(
      teamById.get(elements.customQuickTeamSelect.value),
    );
  });

  elements.clearCustomLineupButton.addEventListener("click", () => {
    clearCustomLineup();
  });

  elements.customLineupResult.addEventListener("click", (event) => {
    const button = event.target.closest(
      '[data-action="custom-more-opponents"]',
    );
    if (!button || !state.customResult) return;
    state.customOpponentLimit += 12;
    renderCustomLineupResult();
  });

  elements.mineLineupForm.addEventListener("input", (event) => {
    const input = event.target.closest(".mine-pick-search");
    if (!input) return;
    const slot = input.closest(".mine-pick-slot");
    refreshMinePickers({
      side: slot.dataset.mineSide,
      index: Number(slot.dataset.pickIndex),
    });
  });

  elements.mineLineupForm.addEventListener("change", (event) => {
    const select = event.target.closest(".mine-pick-slot select");
    if (!select) return;
    const slot = select.closest(".mine-pick-slot");
    state.myFormPicks[slot.dataset.mineSide][
      Number(slot.dataset.pickIndex)
    ] = select.value || "";
    refreshMinePickers();
  });

  elements.mineLineupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const opponentIds = state.myFormPicks.opponent.filter(Boolean);
    const mineIds = state.myFormPicks.mine.filter(Boolean);
    if (opponentIds.length !== 5 || mineIds.length !== 5) {
      updateMineFormHint(
        `还不能添加：对方 ${opponentIds.length} / 5，我方 ${mineIds.length} / 5`,
      );
      return;
    }
    const record = {
      id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      opponent: opponentIds.map(
        (id) => characterById.get(id)?.name || id,
      ),
      mine: mineIds.map((id) => characterById.get(id)?.name || id),
    };
    state.myRecords.push(record);
    saveMineRecords();
    renderMineRows();
    clearMineLineupForm(`已添加第 ${state.myRecords.length} 行`);
  });

  elements.clearMineFormButton.addEventListener("click", () => {
    clearMineLineupForm();
  });

  elements.importMineOpponentButton.addEventListener("click", () => {
    importMineQuickTeam("opponent");
  });

  elements.importMineOwnButton.addEventListener("click", () => {
    importMineQuickTeam("mine");
  });

  elements.mineRows.addEventListener("click", (event) => {
    const button = event.target.closest(
      '[data-action="delete-mine-row"]',
    );
    if (!button) return;
    const row = button.closest("[data-record-id]");
    state.myRecords = state.myRecords.filter(
      (record) => record.id !== row.dataset.recordId,
    );
    saveMineRecords();
    renderMineRows();
  });

  elements.rosterGroups.addEventListener("click", (event) => {
    const card = event.target.closest("[data-character-id]");
    if (!card) return;
    openCharacter(characterById.get(card.dataset.characterId));
  });

  elements.rosterGroups.addEventListener("keydown", (event) => {
    if (!["Enter", " "].includes(event.key)) return;
    const card = event.target.closest("[data-character-id]");
    if (!card) return;
    event.preventDefault();
    openCharacter(characterById.get(card.dataset.characterId));
  });

  elements.detailCloseButton.addEventListener("click", closeCharacterDialog);

  elements.detailDialog.addEventListener("click", (event) => {
    if (event.target === elements.detailDialog) {
      closeCharacterDialog();
    }
  });

  elements.detailDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeCharacterDialog();
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isTyping =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target?.isContentEditable;

    if (
      event.key === "/" &&
      !isTyping &&
      !elements.detailDialog.open
    ) {
      event.preventDefault();
      if (state.view !== "roster") {
        setView("roster", { scroll: false });
      }
      elements.searchInput.focus();
      elements.searchInput.select();
    }
  });

  document.addEventListener("click", (event) => {
    const member = event.target.closest("[data-character-name]");
    if (!member) return;
    event.preventDefault();
    openCharacter(characterByName.get(member.dataset.characterName));
  });

  window.addEventListener("hashchange", () => {
    if (!window.location.hash.startsWith("#char=")) return;
    openCharacterFromHash();
  });

  initializeSummary();
  renderRarityTabs();
  render();
  initializeNavigation();
  openCharacterFromHash();
})();
