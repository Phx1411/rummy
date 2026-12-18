const SUITS = ['H', 'D', 'S', 'C'];
const SUIT_NAMES = { H: 'Hearts', D: 'Diamonds', S: 'Spades', C: 'Clubs', J: 'Joker' };
const SUIT_SYM = { H: '♥', D: '♦', S: '♠', C: '♣', J: '★' };
const RANK_NAMES = { 0: 'Joker', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

const ROUND_RULES = {
  1: { desc: "R1: 1 Set + 1 Run", trios: 1, runs: 1, exactClear: false },
  2: { desc: "R2: 2 Runs", trios: 0, runs: 2, exactClear: false },
  3: { desc: "R3: 3 Sets", trios: 3, runs: 0, exactClear: false },
  4: { desc: "R4: 2 Sets + 1 Run (Full Clear)", trios: 2, runs: 1, exactClear: true }
};

class RummyEngine {
  constructor() {
    this.numPlayers = 4;
    this.numDecks = 2;
    this.round = 1;
    this.direction = 'CCW';
    this.myHand = [];
    this.myDrops = [];
    this.tableLogEvents = [];
    this.rivals = [];
    this.deckCounts = {};
    this.history = [];
    this.dealingComplete = false;
  }

  initMatch(numPlayers, numDecks, round, direction, rivalAngles) {
    this.numPlayers = numPlayers;
    this.numDecks = numDecks;
    this.round = round;
    this.direction = direction;
    this.resetRound(rivalAngles);
  }

  resetRound(rivalAngles = null) {
    this.myHand = [];
    this.myDrops = [];
    this.tableLogEvents = [];
    this.history = [];
    this.dealingComplete = false;
    this.deckCounts = { '0_J': 2 * this.numDecks };
    for (const s of SUITS) {
      for (let r = 1; r <= 13; r++) {
        this.deckCounts[`${r}_${s}`] = this.numDecks;
      }
    }
    if (rivalAngles) {
      this.rivals = rivalAngles.map((angle, idx) => ({
        id: `P${idx + 2}`,
        relAngle: angle,
        cardsCount: 10,
        buys: 0,
        dropsCount: 0,
        isDown: false,
        inferredFocus: "unknown"
      }));
    } else {
      this.rivals.forEach(r => {
        r.cardsCount = 10; r.buys = 0; r.dropsCount = 0; r.isDown = false; r.inferredFocus = "unknown";
      });
    }
  }

  saveSnapshot() {
    this.history.push(JSON.stringify({
      myHand: this.myHand,
      myDrops: this.myDrops,
      tableLogEvents: this.tableLogEvents,
      rivals: this.rivals,
      deckCounts: this.deckCounts,
      dealingComplete: this.dealingComplete
    }));
  }

  undo() {
    if (this.history.length === 0) return false;
    const prev = JSON.parse(this.history.pop());
    this.myHand = prev.myHand;
    this.myDrops = prev.myDrops || [];
    this.tableLogEvents = prev.tableLogEvents || [];
    this.rivals = prev.rivals;
    this.deckCounts = prev.deckCounts;
    this.dealingComplete = prev.dealingComplete;
    return true;
  }

  remainingDeckTotal() {
    return Math.max(1, Object.values(this.deckCounts).reduce((a, b) => a + b, 0));
  }

  formatCard(rank, suit) {
    if (rank === 0) return "★";
    return `${RANK_NAMES[rank] || rank}${SUIT_SYM[suit] || suit}`;
  }

  addCardToHand(rank, suit) {
    this.saveSnapshot();
    const key = `${rank}_${suit}`;
    if (this.deckCounts[key] > 0) this.deckCounts[key]--;
    this.myHand.push({ rank, suit });

    if (!this.dealingComplete && this.myHand.length === 10) {
      this.dealingComplete = true;
      this.rivals.forEach(r => {
        if (r.buys === 0 && !r.isDown) r.cardsCount = 10;
      });
    }
  }

  removeCardFromHand(rank, suit) {
    this.saveSnapshot();
    const idx = this.myHand.findIndex(c => c.rank === rank && c.suit === suit);
    if (idx !== -1) this.myHand.splice(idx, 1);
    this.myDrops.push({ rank, suit });
  }

  recordRivalEvent(rivalId, eventType, rank = null, suit = null) {
    this.saveSnapshot();
    const r = this.rivals.find(x => x.id === rivalId);
    if (!r) return;

    const cardLabel = (rank !== null && suit !== null) ? this.formatCard(rank, suit) : '';

    if (eventType === 'BUY') {
      r.buys++;
      r.cardsCount += 2;
      r.inferredFocus = this.round === 2 ? "closing a run" : "closing a set/run";
      this.tableLogEvents.push(`${rivalId}+${cardLabel || '2'}`);
    } else if (eventType === 'DOWN') {
      r.isDown = true;
      r.cardsCount = Math.max(1, r.cardsCount - 7);
      r.inferredFocus = "dumping deadwood";
      this.tableLogEvents.push(`${rivalId}↓`);
    } else if (eventType === 'DROP') {
      r.dropsCount++;
      if (rank !== null && suit !== null) {
        const key = `${rank}_${suit}`;
        if (this.deckCounts[key] > 0) this.deckCounts[key]--;
        this.tableLogEvents.push(`${rivalId}:${cardLabel}`);
      } else {
        this.tableLogEvents.push(`${rivalId}·`);
      }
      if (r.buys === 0 && r.dropsCount >= 2) {
        r.inferredFocus = this.round === 3 ? "hunting pairs/sets" : "hunting suited connectors";
      }
    }
  }

  evaluateDetailedStrategy() {
    const rule = ROUND_RULES[this.round];
    const jokersCount = this.myHand.filter(c => c.rank === 0).length;
    const normals = this.myHand
      .map((c, idx) => ({ ...c, uid: idx }))
      .filter(c => c.rank !== 0);
    const deckTotal = this.remainingDeckTotal();

    const byRank = {};
    normals.forEach(c => {
      if (!byRank[c.rank]) byRank[c.rank] = [];
      byRank[c.rank].push(c);
    });

    let allTrioOptions = [];
    Object.entries(byRank).forEach(([r, cards]) => {
      const rank = parseInt(r);
      const take3 = cards.slice(0, 3);
      const needed3 = Math.max(0, 3 - take3.length);
      let targets3 = [];
      if (needed3 > 0) {
        for (const s of SUITS) {
          if ((this.deckCounts[`${rank}_${s}`] || 0) > 0) {
            targets3.push(`${RANK_NAMES[rank] || rank}${SUIT_SYM[s]}`);
          }
        }
      }
      allTrioOptions.push({ rank, usedUids: take3.map(c => c.uid), needed: needed3, targetCodes: targets3 });

      if (cards.length >= 3) {
        for (let skip = 0; skip < 3; skip++) {
          const pair = cards.slice(0, 3).filter((_, idx) => idx !== skip);
          let targets2 = [];
          for (const s of SUITS) {
            if ((this.deckCounts[`${rank}_${s}`] || 0) > 0) {
              targets2.push(`${RANK_NAMES[rank] || rank}${SUIT_SYM[s]}`);
            }
          }
          allTrioOptions.push({ rank, usedUids: pair.map(c => c.uid), needed: 1, targetCodes: targets2 });
        }
      }
    });

    const findBestRuns = (availableNormals, countNeeded) => {
      if (countNeeded === 0) return [{ usedUids: [], needed: 0, targetCodes: [], outKeys: [] }];
      let candidates = [];
      for (const s of SUITS) {
        const suited = availableNormals.filter(c => c.suit === s);
        if (suited.length === 0) continue;
        for (let start = 1; start <= 10; start++) {
          const win = [start, start + 1, start + 2, start + 3];
          let usedUids = [];
          let missing = [];
          win.forEach(r => {
            const match = suited.find(c => c.rank === r && !usedUids.includes(c.uid));
            if (match) usedUids.push(match.uid);
            else missing.push(r);
          });
          let consecutiveGaps = false;
          for (let i = 0; i < missing.length - 1; i++) {
            if (missing[i + 1] - missing[i] === 1) consecutiveGaps = true;
          }
          let targetCodes = [];
          let outKeys = [];
          missing.forEach(mr => {
            const key = `${mr}_${s}`;
            outKeys.push(key);
            if ((this.deckCounts[key] || 0) > 0) {
              targetCodes.push(`${RANK_NAMES[mr] || mr}${SUIT_SYM[s]}`);
            }
          });
          candidates.push({
            suit: s, start, usedUids, needed: missing.length,
            penalty: consecutiveGaps ? 0.5 : 0, targetCodes, outKeys
          });
        }
      }
      candidates.sort((a, b) => (a.needed + a.penalty) - (b.needed + b.penalty));
      let picked = [];
      let blockedUids = new Set();
      for (const cand of candidates) {
        if (picked.length >= countNeeded) break;
        if (cand.usedUids.some(id => blockedUids.has(id))) continue;
        cand.usedUids.forEach(id => blockedUids.add(id));
        picked.push(cand);
      }
      while (picked.length < countNeeded) {
        picked.push({ usedUids: [], needed: 4, targetCodes: [], outKeys: [] });
      }
      return picked;
    };

    let bestPlan = null;
    const evaluatePartition = (chosenTrios) => {
      const blocked = new Set();
      let valid = true;
      chosenTrios.forEach(t => {
        t.usedUids.forEach(id => {
          if (blocked.has(id)) valid = false;
          blocked.add(id);
        });
      });
      if (!valid) return;
      const remainingNormals = normals.filter(c => !blocked.has(c.uid));
      const chosenRuns = findBestRuns(remainingNormals, rule.runs);
      let rawNeeded = chosenTrios.reduce((a, t) => a + t.needed, 0) +
                      chosenRuns.reduce((a, r) => a + r.needed, 0);
      let netNeeded = Math.max(0, rawNeeded - jokersCount);
      let uniqueOutKeys = new Set(['0_J']);
      let targetList = [];
      chosenTrios.forEach(t => {
        if (t.needed > 0) {
          targetList.push(...t.targetCodes.slice(0, 4));
          SUITS.forEach(s => uniqueOutKeys.add(`${t.rank}_${s}`));
        }
      });
      chosenRuns.forEach(r => {
        if (r.needed > 0) {
          targetList.push(...r.targetCodes);
          r.outKeys.forEach(k => uniqueOutKeys.add(k));
        }
      });
      let outsCount = 0;
      uniqueOutKeys.forEach(k => { outsCount += (this.deckCounts[k] || 0); });
      if (!bestPlan || netNeeded < bestPlan.needed || (netNeeded === bestPlan.needed && outsCount > bestPlan.outsCount)) {
        bestPlan = { needed: netNeeded, outsCount, targets: [...new Set(targetList)].slice(0, 6) };
      }
    };

    if (rule.trios === 0) evaluatePartition([]);
    else if (rule.trios === 1) {
      if (allTrioOptions.length === 0) evaluatePartition([{ rank: 0, usedUids: [], needed: 3, targetCodes: [] }]);
      else allTrioOptions.forEach(t1 => evaluatePartition([t1]));
    } else if (rule.trios === 2) {
      for (let i = 0; i < Math.max(1, allTrioOptions.length); i++) {
        for (let j = i + 1; j < Math.max(2, allTrioOptions.length); j++) {
          const p = [allTrioOptions[i], allTrioOptions[j]].filter(Boolean);
          while (p.length < 2) p.push({ rank: 0, usedUids: [], needed: 3, targetCodes: [] });
          evaluatePartition(p);
        }
      }
    } else if (rule.trios === 3) {
      for (let i = 0; i < Math.max(1, allTrioOptions.length); i++) {
        for (let j = i + 1; j < Math.max(2, allTrioOptions.length); j++) {
          for (let k = j + 1; k < Math.max(3, allTrioOptions.length); k++) {
            const p = [allTrioOptions[i], allTrioOptions[j], allTrioOptions[k]].filter(Boolean);
            while (p.length < 3) p.push({ rank: 0, usedUids: [], needed: 3, targetCodes: [] });
            evaluatePartition(p);
          }
        }
      }
    }

    if (!bestPlan) bestPlan = { needed: 7, outsCount: 4, targets: [] };
    const drawProb = bestPlan.needed === 0 ? 100 : Math.min(99, Math.round((bestPlan.outsCount / deckTotal) * 100));

    let seekSummary = "";
    if (!this.dealingComplete) seekSummary = `Dealing (${this.myHand.length}/10)`;
    else if (bestPlan.needed === 0) seekSummary = "READY TO LAY DOWN!";
    else {
      const targetsText = bestPlan.targets.length > 0 ? bestPlan.targets.join(", ") : "Any Joker";
      seekSummary = `Need ${bestPlan.needed}: ${targetsText} (${drawProb}%)`;
    }

    return { needed: bestPlan.needed, drawProb, mainOuts: bestPlan.outsCount, seekSummary, targets: bestPlan.targets };
  }

  simulateWinProbs() {
    const strat = this.evaluateDetailedStrategy();
    const totalPlayers = this.rivals.length + 1;
    if (!this.dealingComplete) {
      const baseProb = Math.round(100 / totalPlayers);
      return {
        myProb: baseProb,
        topRival: { id: this.rivals[0]?.id || "P2", prob: baseProb, focus: "dealing" },
        allProbs: new Array(totalPlayers).fill(baseProb),
        strat
      };
    }

    const SIMS = 400;
    const myProgress = Math.max(0, 10 - (strat.needed * 2.0));
    const deckLeft = this.remainingDeckTotal();
    let wins = new Array(totalPlayers).fill(0);

    for (let s = 0; s < SIMS; s++) {
      let myLuck = (Math.random() - 0.5) * (5.5 + strat.mainOuts * 0.2);
      let bestScore = myProgress + (strat.mainOuts * 0.12) + myLuck;
      let winnerIdx = 0;
      this.rivals.forEach((r, idx) => {
        let downBonus = r.isDown ? 4.2 : 0;
        let buyBonus = r.buys * 1.1;
        let rivalLuck = (Math.random() - 0.5) * (6.5 + (deckLeft * 0.04));
        let rScore = 5.0 + downBonus + buyBonus + rivalLuck;
        if (rScore > bestScore) { bestScore = rScore; winnerIdx = idx + 1; }
      });
      wins[winnerIdx]++;
    }

    const probs = wins.map(w => Math.round((w / SIMS) * 100));
    let topRival = { id: "P2", prob: 0, focus: "unknown" };
    this.rivals.forEach((r, idx) => {
      if (probs[idx + 1] >= topRival.prob) {
        topRival = { id: r.id, prob: probs[idx + 1], focus: r.inferredFocus };
      }
    });

    return { myProb: probs[0], topRival, allProbs: probs, strat };
  }
}

window.rummyEngine = new RummyEngine();