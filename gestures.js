const engine = window.rummyEngine;
function isRedSuit(s) { return s === 'H' || s === 'D'; }

let setupConfig = {
  numPlayers: 4, numDecks: 2, round: 1, direction: 'CCW', mySeat: null, rivalSeats: []
};

function speak(text, rate = 1.2) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate;
  window.speechSynthesis.speak(u);
}

function buzz(pattern) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}

function buildOptionButtons(containerId, min, max, defaultVal, onSelect) {
  const container = document.getElementById(containerId);
  for (let i = min; i <= max; i++) {
    const btn = document.createElement('button');
    btn.className = 'opt-btn' + (i === defaultVal ? ' active' : '');
    btn.innerText = i;
    btn.onclick = () => {
      container.querySelectorAll('.opt-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      onSelect(i);
    };
    container.appendChild(btn);
  }
}

buildOptionButtons('player-count-btns', 2, 9, 4, val => {
  setupConfig.numPlayers = val; setupConfig.mySeat = null; setupConfig.rivalSeats = []; renderSeats();
});
buildOptionButtons('deck-count-btns', 1, 4, 2, val => { setupConfig.numDecks = val; });
buildOptionButtons('round-count-btns', 1, 4, 1, val => { setupConfig.round = val; });

document.getElementById('dir-btn').onclick = () => {
  setupConfig.direction = setupConfig.direction === 'CCW' ? 'CW' : 'CCW';
  document.getElementById('dir-btn').innerText = setupConfig.direction === 'CCW' ? 'TURN: ↺ CCW' : 'TURN: ↻ CW';
};

const tableContainer = document.getElementById('table-container');
function renderSeats() {
  document.querySelectorAll('.seat').forEach(s => s.remove());
  const radius = 136;
  for (let i = 0; i < 12; i++) {
    const angleRad = ((i * 30) - 90) * (Math.PI / 180);
    const x = 160 + radius * Math.cos(angleRad) - 19;
    const y = 160 + radius * Math.sin(angleRad) - 19;
    const seat = document.createElement('div');
    seat.className = 'seat';
    seat.style.left = `${x}px`;
    seat.style.top = `${y}px`;
    let label = '';
    if (setupConfig.mySeat === i) { seat.classList.add('me'); label = 'YOU'; }
    else if (setupConfig.rivalSeats.includes(i)) {
      seat.classList.add('rival');
      label = 'P' + (setupConfig.rivalSeats.indexOf(i) + 2);
    }
    seat.innerHTML = `<span>${label}</span>`;
    seat.onclick = () => toggleSeat(i);
    tableContainer.appendChild(seat);
  }
  const hint = document.getElementById('seat-hint');
  if (setupConfig.mySeat === null) hint.innerText = '1. Tap your seat';
  else if (setupConfig.rivalSeats.length < setupConfig.numPlayers - 1) hint.innerText = `2. Pick ${(setupConfig.numPlayers - 1) - setupConfig.rivalSeats.length} rivals`;
  else hint.innerText = 'Table ready';
}

function toggleSeat(idx) {
  if (setupConfig.mySeat === idx) { setupConfig.mySeat = null; setupConfig.rivalSeats = []; }
  else if (setupConfig.mySeat === null) setupConfig.mySeat = idx;
  else if (setupConfig.rivalSeats.includes(idx)) setupConfig.rivalSeats = setupConfig.rivalSeats.filter(s => s !== idx);
  else if (setupConfig.rivalSeats.length < setupConfig.numPlayers - 1) setupConfig.rivalSeats.push(idx);
  renderSeats();
}
renderSeats();

function rankToSpoken(val) {
  if (val === 1) return 'Ace';
  if (val === 11) return 'J';
  if (val === 12) return 'Q';
  if (val === 13) return 'K';
  return `${val}`;
}

function updateHUD() {
  const sim = engine.simulateWinProbs();
  document.getElementById('round-badge').innerText = ROUND_RULES[engine.round].desc;

  // Left domino column: YOUR HAND
  const dominoCol = document.getElementById('hand-domino-col');
  dominoCol.innerHTML = engine.myHand.map(c => {
    const txt = c.rank === 0 ? '★' : `${RANK_NAMES[c.rank] || c.rank}${SUIT_SYM[c.suit]}`;
    const cls = c.rank === 0 ? 'tile joker' : (isRedSuit(c.suit) ? 'tile red' : 'tile');
    return `<div class="${cls}">${txt}</div>`;
  }).join('');

  // Right domino column: RIVAL DROPS & BUYS
  const rivalsCol = document.getElementById('rivals-drops-col');
  rivalsCol.innerHTML = (engine.tableLogEvents || []).slice(-12).map(ev =>
    `<div class="tile rival-tile">${ev}</div>`
  ).join('');

  // Bottom bar: YOUR DROPS
  const dropsBar = document.getElementById('drops-bar');
  const myChips = engine.myDrops.map(c => {
    const txt = c.rank === 0 ? '★' : `${RANK_NAMES[c.rank] || c.rank}${SUIT_SYM[c.suit]}`;
    const cls = c.rank === 0 ? 'drop-chip joker' : (isRedSuit(c.suit) ? 'drop-chip red' : 'drop-chip');
    return `<span class="${cls}">${txt}</span>`;
  });
  dropsBar.innerHTML = myChips.length === 0 ? '<span>Your drops: none</span>' : myChips.join('');

  document.getElementById('advice-hud').innerText =
    `Win: ${sim.myProb}% | ${sim.strat.seekSummary} | ${sim.topRival.id}: ${sim.topRival.focus}`;

  document.getElementById('rivals-hud').innerText = engine.rivals
    .map((r, i) => `${r.id}: ${sim.allProbs[i + 1]}% (${r.cardsCount}c${r.isDown ? ' DOWN' : ''})`)
    .join(' | ');
}

document.getElementById('start-btn').onclick = () => {
  if (setupConfig.mySeat === null || setupConfig.rivalSeats.length < setupConfig.numPlayers - 1) {
    alert('Select your seat and all rival seats first.');
    return;
  }
  const rivalAngles = setupConfig.rivalSeats.map(seatIdx => ((seatIdx - setupConfig.mySeat + 12) % 12) * 30);
  engine.initMatch(setupConfig.numPlayers, setupConfig.numDecks, setupConfig.round, setupConfig.direction, rivalAngles);
  document.getElementById('setup-screen').style.display = 'none';
  document.getElementById('pocket-screen').style.display = 'flex';
  updateHUD();
  buzz([40, 40, 40]);
  speak(`Round ${engine.round}. Ready.`);
};

// --- CENTER BAR ---
const deadzone = document.getElementById('deadzone');
let dzTimer = null;
deadzone.addEventListener('pointerdown', e => {
  if (e.target.id === 'reset-round' || e.target.id === 'btn-reset-round') return;
  dzTimer = setTimeout(() => {
    document.getElementById('pocket-screen').style.display = 'none';
    document.getElementById('setup-screen').style.display = 'flex';
    buzz([60, 40, 60]);
    speak('Setup screen.');
  }, 1500);
});
deadzone.addEventListener('pointerup', () => clearTimeout(dzTimer));
deadzone.addEventListener('pointerleave', () => clearTimeout(dzTimer));

document.getElementById('btn-reset-round').onclick = () => {
  engine.resetRound();
  tableStep = 0; userStep = 0; tRankAcc = 0; rankAcc = 0;
  clearTimeout(tRankTimer); clearTimeout(rankTimer);
  updateHUD();
  buzz([40, 30, 40]);
  speak('Round reset. Ready.');
  document.getElementById('table-log').innerText = 'Ready';
  document.getElementById('user-log').innerText = '[READY] Swipe ↑ Draw (0/10)';
};

document.getElementById('reset-round').onclick = () => {
  engine.round = engine.round < 4 ? engine.round + 1 : 1;
  engine.resetRound();
  tableStep = 0; userStep = 0; tRankAcc = 0; rankAcc = 0;
  clearTimeout(tRankTimer); clearTimeout(rankTimer);
  updateHUD();
  speak(`Round ${engine.round}. Ready.`);
  document.getElementById('table-log').innerText = 'Ready';
  document.getElementById('user-log').innerText = '[READY] Swipe ↑ Draw (0/10)';
};

// --- TOP ZONE: TABLE EVENTS (FIXED TAP/HOLD REGISTRATION) ---
const zoneTable = document.getElementById('zone-table');
let tStartX = 0, tStartY = 0, tStartTime = 0, tLastTap = 0;
let activeTurnIdx = 0;
let tableStep = 0; // 0: Ready/Select Rival, 1: Suit, 2: Rank
let tPendingRival = null, tPendingAction = null, tPendingSuit = null, tRankAcc = 0, tRankTimer = null;

function getTurnOrder() {
  const all = [{ id: 'YOU', relAngle: 0, isMe: true }, ...engine.rivals.map(r => ({ ...r, isMe: false }))];
  all.sort((a, b) => a.relAngle - b.relAngle);
  if (engine.direction === 'CCW') return all;
  return [all[0], ...all.slice(1).reverse()];
}

function advanceTurn() {
  const order = getTurnOrder();
  activeTurnIdx = (activeTurnIdx + 1) % order.length;
  return order[activeTurnIdx];
}

function cancelTableInput() {
  clearTimeout(tRankTimer);
  tableStep = 0; tPendingRival = null; tPendingAction = null; tPendingSuit = null; tRankAcc = 0;
  buzz([30, 30, 30]);
  speak('Table canceled. Ready.');
  document.getElementById('table-log').innerText = '[READY] Swipe → player';
}

function finalizeTableCard() {
  if (tRankAcc < 1 || tRankAcc > 13) tRankAcc = 1;
  const rName = rankToSpoken(tRankAcc);
  const label = `${rName} of ${SUIT_NAMES[tPendingSuit]}`;
  engine.recordRivalEvent(tPendingRival.id, tPendingAction, tRankAcc, tPendingSuit);
  if (tPendingAction === 'DROP') {
    const nextP = advanceTurn();
    document.getElementById('table-log').innerText = `${tPendingRival.id} dropped ${rName}${SUIT_SYM[tPendingSuit]} → Next: ${nextP.id}`;
    speak(`${tPendingRival.id} dropped ${label}. Next ${nextP.id}. Ready.`);
  } else {
    document.getElementById('table-log').innerText = `${tPendingRival.id} bought ${rName}${SUIT_SYM[tPendingSuit]}`;
    speak(`${tPendingRival.id} bought ${label}. Ready.`);
  }
  buzz([30, 30]);
  tableStep = 0; tRankAcc = 0;
  updateHUD();
}

zoneTable.addEventListener('pointerdown', e => {
  e.preventDefault();
  tStartX = e.clientX; tStartY = e.clientY; tStartTime = Date.now();
  clearTimeout(tRankTimer);
});

zoneTable.addEventListener('pointerup', e => {
  e.preventDefault();
  const dx = e.clientX - tStartX;
  const dy = e.clientY - tStartY;
  const dist = Math.hypot(dx, dy);
  const duration = Date.now() - tStartTime;
  const angle = Math.atan2(dy, dx) * (180 / Math.PI);
  const order = getTurnOrder();

  if (tableStep > 0 && dist >= 45 && angle >= 115 && angle <= 160) {
    cancelTableInput();
    return;
  }

  if (tableStep === 0) {
    if (dist < 40) {
      const now = Date.now();
      if (now - tLastTap < 350) {
        if (engine.undo()) {
          updateHUD(); buzz([20, 40, 20]); speak('Table undone. Ready.');
          document.getElementById('table-log').innerText = 'Last table action undone [READY]';
        }
        tLastTap = 0;
        return;
      }
      tLastTap = now;
      if (duration >= 450) {
        const nextP = advanceTurn();
        document.getElementById('table-log').innerText = `Current turn: ${nextP.id} [READY]`;
        buzz(40); speak(`${nextP.id} turn. Ready.`);
        return;
      }
      setTimeout(() => {
        if (Date.now() - tLastTap >= 340 && tLastTap !== 0) {
          const curr = order[activeTurnIdx];
          document.getElementById('table-log').innerText = `Playing now: ${curr.id} [READY]`;
          buzz(20); speak(curr.isMe ? 'Your turn. Ready.' : `${curr.id} turn. Ready.`);
        }
      }, 350);
      return;
    }

    if (engine.rivals.length === 0) return;
    const tableAngle = (270 - angle + 360) % 360;
    let closestRival = engine.rivals[0];
    let minDiff = 360;
    engine.rivals.forEach(r => {
      let diff = Math.abs(r.relAngle - tableAngle);
      if (diff > 180) diff = 360 - diff;
      if (diff < minDiff) { minDiff = diff; closestRival = r; }
    });
    const foundIdx = order.findIndex(p => p.id === closestRival.id);
    if (foundIdx !== -1) activeTurnIdx = foundIdx;

    if (duration >= 1100) {
      engine.recordRivalEvent(closestRival.id, 'DOWN');
      document.getElementById('table-log').innerText = `${closestRival.id} LAID DOWN [READY]`;
      buzz([80, 40, 80]); speak(`Alert: ${closestRival.id} laid down. Ready.`);
      updateHUD();
      return;
    }

    tPendingRival = closestRival;
    tPendingAction = duration >= 350 ? 'BUY' : 'DROP';
    tableStep = 1;
    buzz(25);
    speak(`${closestRival.id} ${tPendingAction === 'BUY' ? 'bought' : 'dropped'}. Suit?`, 1.3);
    document.getElementById('table-log').innerText = `${closestRival.id} [${tPendingAction}]: Suit (↑♥ →♦ ↓♠ ←♣ | Hold=★ | ↙Cancel)`;
    return;
  }

  if (tableStep === 1) {
    if (dist < 45 && duration >= 450) {
      engine.recordRivalEvent(tPendingRival.id, tPendingAction, 0, 'J');
      document.getElementById('table-log').innerText = `${tPendingRival.id} ${tPendingAction} ★`;
      speak(`${tPendingRival.id} Joker. Ready.`);
      buzz([50, 30, 50]); tableStep = 0; updateHUD();
      return;
    }
    if (dist >= 40) {
      if (angle >= -112.5 && angle < -67.5) tPendingSuit = 'H';
      else if (angle >= -22.5 && angle < 22.5) tPendingSuit = 'D';
      else if (angle >= 67.5 && angle < 112.5) tPendingSuit = 'S';
      else if (angle >= 157.5 || angle < -157.5) tPendingSuit = 'C';
      else { speak('Unclear suit. Try again.', 1.3); return; }
      tableStep = 2; tRankAcc = 0; buzz(25);
      speak(`${SUIT_NAMES[tPendingSuit]}. Rank?`, 1.3);
      document.getElementById('table-log').innerText = `${tPendingRival.id} [${SUIT_SYM[tPendingSuit]}]: Tap=1, Hold=5 (↙Cancel)`;
    } else {
      engine.recordRivalEvent(tPendingRival.id, tPendingAction);
      const nextP = tPendingAction === 'DROP' ? advanceTurn() : order[activeTurnIdx];
      document.getElementById('table-log').innerText = `${tPendingRival.id} ${tPendingAction} (unknown) → Next: ${nextP.id}`;
      speak(`${tPendingRival.id} recorded. Ready.`);
      tableStep = 0; updateHUD();
    }
    return;
  }

  if (tableStep === 2) {
    if (dist < 50) {
      if (duration >= 350) { tRankAcc += 5; buzz(55); }
      else { tRankAcc += 1; buzz(20); }
      const spokenVal = rankToSpoken(tRankAcc);
      speak(spokenVal, 1.4);
      document.getElementById('table-log').innerText = `${tPendingRival.id} [${SUIT_SYM[tPendingSuit]}] = ${spokenVal} (wait 1.3s)`;
      tRankTimer = setTimeout(finalizeTableCard, 1300);
    } else {
      speak('Tap or hold for rank.', 1.3);
    }
  }
});

// --- BOTTOM ZONE: USER EVENTS ---
const zoneUser = document.getElementById('zone-user');
let userStep = 0;
let pendingAction = null, pendingSuit = null, rankAcc = 0, rankTimer = null;
let uStartX = 0, uStartY = 0, uStartTime = 0, uLastTap = 0;

function cancelUserInput() {
  clearTimeout(rankTimer);
  userStep = 0; pendingAction = null; pendingSuit = null; rankAcc = 0;
  buzz([30, 30, 30]); speak('Canceled. Ready.');
  document.getElementById('user-log').innerText = '[READY] Swipe ↑ Draw | ↓ Drop | ← Undo';
}

function finalizeCard() {
  if (rankAcc < 1 || rankAcc > 13) rankAcc = 1;
  const rName = rankToSpoken(rankAcc);
  const label = `${rName} of ${SUIT_NAMES[pendingSuit]}`;
  const wasDealing = !engine.dealingComplete;
  if (pendingAction === 'ADD') {
    engine.addCardToHand(rankAcc, pendingSuit);
    if (wasDealing && engine.dealingComplete) {
      document.getElementById('user-log').innerText = `[READY] In: ${label} — 10 cards complete!`;
      speak(`In ${label}. 10 cards done. Ready.`);
    } else {
      document.getElementById('user-log').innerText = `[READY] In: ${label} (${engine.myHand.length})`;
      speak(`In ${label}. Ready.`);
    }
  } else if (pendingAction === 'DROP') {
    engine.removeCardFromHand(rankAcc, pendingSuit);
    document.getElementById('user-log').innerText = `[READY] Dropped: ${label} (${engine.myHand.length})`;
    speak(`Dropped ${label}. Ready.`);
  }
  buzz([30, 30]); userStep = 0; rankAcc = 0; updateHUD();
}

zoneUser.addEventListener('pointerdown', e => {
  e.preventDefault();
  uStartX = e.clientX; uStartY = e.clientY; uStartTime = Date.now();
  clearTimeout(rankTimer);
});

zoneUser.addEventListener('pointerup', e => {
  e.preventDefault();
  const dx = e.clientX - uStartX;
  const dy = e.clientY - uStartY;
  const dist = Math.hypot(dx, dy);
  const duration = Date.now() - uStartTime;
  const angle = Math.atan2(dy, dx) * (180 / Math.PI);

  if (userStep > 0 && dist >= 45 && angle >= 115 && angle <= 160) {
    cancelUserInput();
    return;
  }

  if (userStep === 0) {
    if (dist < 40) {
      const now = Date.now();
      if (now - uLastTap < 350) {
        const sim = engine.simulateWinProbs();
        const recentDrops = engine.myDrops.slice(-3).map(c => engine.formatCard(c.rank, c.suit)).join(', ');
        const dropsSpoken = recentDrops ? ` You dropped ${recentDrops}.` : '';
        speak(`Win ${sim.myProb} percent. ${sim.strat.seekSummary}. ${sim.topRival.id} ${sim.topRival.prob} percent, ${sim.topRival.focus}.${dropsSpoken} Ready.`);
      } else { speak('Ready.'); }
      uLastTap = now;
      return;
    }
    if (angle >= -112.5 && angle < -67.5) {
      pendingAction = 'ADD'; userStep = 1; buzz(25); speak('Draw. Suit?', 1.3);
      document.getElementById('user-log').innerText = 'Step 2 [DRAW]: Suit (↑♥ →♦ ↓♠ ←♣ | Hold=★)';
    } else if (angle >= 67.5 && angle < 112.5) {
      pendingAction = 'DROP'; userStep = 1; buzz(25); speak('Drop. Suit?', 1.3);
      document.getElementById('user-log').innerText = 'Step 2 [DROP]: Suit (↑♥ →♦ ↓♠ ←♣ | Hold=★)';
    } else if (angle >= 157.5 || angle < -157.5) {
      if (engine.undo()) {
        updateHUD(); buzz([20, 40, 20]); speak('Undone. Ready.');
        document.getElementById('user-log').innerText = '[READY] Last card undone';
      }
    } else { speak('Invalid swipe. Ready.', 1.3); }
    return;
  }

  if (userStep === 1) {
    if (dist < 45 && duration >= 450) {
      const wasDealing = !engine.dealingComplete;
      if (pendingAction === 'ADD') engine.addCardToHand(0, 'J');
      else engine.removeCardFromHand(0, 'J');
      if (wasDealing && engine.dealingComplete) {
        document.getElementById('user-log').innerText = '[READY] In: ★ — 10 cards complete!';
        speak('In Joker. 10 cards done. Ready.');
      } else {
        document.getElementById('user-log').innerText = pendingAction === 'ADD' ? '[READY] In: ★' : '[READY] Dropped: ★';
        speak(pendingAction === 'ADD' ? 'In Joker. Ready.' : 'Dropped Joker. Ready.');
      }
      buzz([50, 30, 50]); userStep = 0; updateHUD();
      return;
    }
    if (dist >= 40) {
      if (angle >= -112.5 && angle < -67.5) pendingSuit = 'H';
      else if (angle >= -22.5 && angle < 22.5) pendingSuit = 'D';
      else if (angle >= 67.5 && angle < 112.5) pendingSuit = 'S';
      else if (angle >= 157.5 || angle < -157.5) pendingSuit = 'C';
      else { speak('Unclear suit. Try again.', 1.3); return; }
      userStep = 2; rankAcc = 0; buzz(25);
      speak(`${SUIT_NAMES[pendingSuit]}. Rank?`, 1.3);
      document.getElementById('user-log').innerText = `Step 3 [${SUIT_SYM[pendingSuit]}]: Tap=1, Hold=5 (↙Cancel)`;
    } else { speak('Need suit swipe.', 1.3); }
    return;
  }

  if (userStep === 2) {
    if (dist < 50) {
      if (duration >= 350) { rankAcc += 5; buzz(55); }
      else { rankAcc += 1; buzz(20); }
      const spokenVal = rankToSpoken(rankAcc);
      speak(spokenVal, 1.4);
      document.getElementById('user-log').innerText = `Value [${SUIT_SYM[pendingSuit]}] = ${spokenVal} (wait 1.3s)`;
      rankTimer = setTimeout(finalizeCard, 1300);
    } else { speak('Tap or hold for rank.', 1.3); }
  }
});