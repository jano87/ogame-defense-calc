/* ===================================================
   OGame Defense Calculator — Universe Pluto (S271)
   Economy ×6 | Fleet ×4 | Research ×12
   =================================================== */

'use strict';

// ── Dark Mode Toggle ────────────────────────────────
(function () {
  const t = document.querySelector('[data-theme-toggle]');
  const r = document.documentElement;
  let d = matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
  r.setAttribute('data-theme', d);
  t && t.addEventListener('click', () => {
    d = d === 'dark' ? 'light' : 'dark';
    r.setAttribute('data-theme', d);
    t.setAttribute('aria-label', 'Switch to ' + (d === 'dark' ? 'light' : 'dark') + ' mode');
    t.innerHTML = d === 'dark'
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  });
})();

// ── Defense Unit Data ──────────────────────────────
// Source: https://ogame.fandom.com/wiki/Defense
const UNITS = {
  rl:  { id: 'rl',  name: 'Rocket Launcher', short: 'RL',  color: '#9ca3af', metal: 2000,  crystal: 0,     deut: 0,     hull: 2000,  shield: 20,  weapon: 80,   rfCruiser: 10, rfBomber: 20, rfDestroyer: 0, rfDS: 200 },
  ll:  { id: 'll',  name: 'Light Laser',      short: 'LL',  color: '#60a5fa', metal: 1500,  crystal: 500,   deut: 0,     hull: 2000,  shield: 25,  weapon: 100,  rfCruiser: 0,  rfBomber: 20, rfDestroyer: 10, rfDS: 200 },
  hl:  { id: 'hl',  name: 'Heavy Laser',      short: 'HL',  color: '#c084fc', metal: 6000,  crystal: 2000,  deut: 0,     hull: 8000,  shield: 100, weapon: 250,  rfCruiser: 0,  rfBomber: 10, rfDestroyer: 0, rfDS: 100 },
  gc:  { id: 'gc',  name: 'Gauss Cannon',     short: 'GC',  color: '#f59e0b', metal: 20000, crystal: 15000, deut: 2000,  hull: 35000, shield: 200, weapon: 1100, rfCruiser: 0,  rfBomber: 5,  rfDestroyer: 0, rfDS: 50 },
  pt:  { id: 'pt',  name: 'Plasma Turret',    short: 'PT',  color: '#f97316', metal: 50000, crystal: 50000, deut: 30000, hull: 100000,shield: 300, weapon: 3000, rfCruiser: 0,  rfBomber: 5,  rfDestroyer: 0, rfDS: 0 },
};
const UNIT_ORDER = ['rl','ll','hl','gc','pt'];

// ── Exchange Rates (metal equivalent) ─────────────
// Community standard 2.5:1.5:1 ratio
const EXCH = { metal: 1, crystal: 2.5/1.5, deut: 2.5 };
// More conservative: 3:2:1
// Using wiki's 2.5:1.5:1 for cost equivalency

function metalEquiv(m, c, d) {
  return m + c * (2.5/1.5) + d * 2.5;
}

// ── Ratio Presets ──────────────────────────────────
// Each preset: ratios per 1 PT (except unit 'by' which is anchor)
const PRESETS = {
  standard: {
    label: 'Standard',
    desc:  '5k RL / 5k LL / 1.5k HL / 200 GC / 100 PT',
    // Normalize to per-PT
    ratios: { rl: 50, ll: 50, hl: 15, gc: 2, pt: 1 }
  },
  balanced: {
    label: 'Balanced 40:25',
    desc:  '40:25:10:4:1 (RL:LL:HL:GC:PT)',
    ratios: { rl: 40, ll: 25, hl: 10, gc: 4, pt: 1 }
  },
  heavy: {
    label: 'Heavy Gun',
    desc:  'RL fodder + HL anti-fighter + PT killers',
    // 1000 RL / 300 HL / 20 PT + 20 GC
    ratios: { rl: 50, ll: 0, hl: 15, gc: 1, pt: 1 }
  },
  plasma: {
    label: 'Plasma Wall',
    desc:  'PT-centric deathstar deterrence',
    // 50 RL per PT, minimal HL, strong PT
    ratios: { rl: 50, ll: 50, hl: 0, gc: 0, pt: 1 }
  },
  custom: {
    label: 'Custom',
    ratios: null
  }
};

// ── Mine production per hour (x6 economy) ──────────
// Formula: 30 × level × 1.1^level × (1 + robotics?) simplified
// OGame formula: Metal = 30 * level * 1.1^level * uni_speed
// Crystal = 20 * level * 1.1^level * uni_speed
// Deut = 10 * level * (-0.002 * temp + 1.28) * level * uni_speed (avg temp assumed)
const ECO_SPEED = 6;
function mineProduction(level, type, temp = 50) {
  if (level <= 0) return 0;
  switch(type) {
    case 'metal':    return 30 * level * Math.pow(1.1, level) * ECO_SPEED;
    case 'crystal':  return 20 * level * Math.pow(1.1, level) * ECO_SPEED;
    case 'deut':     return 10 * level * (-0.002 * temp + 1.28) * Math.pow(1.1, level) * ECO_SPEED;
    default: return 0;
  }
}

// ── Build time formula ─────────────────────────────
// time(s) = (metal + crystal) / (2500 * (1 + shipyard) * 2^nanite)
// We use shipyard=10, nanite=1 as typical mid-game values
function buildTime(metal, crystal, shipyardLevel = 10, naniteLevel = 1) {
  const hours = (metal + crystal) / (2500 * (1 + shipyardLevel) * Math.pow(2, naniteLevel));
  return hours;
}
function formatTime(hours) {
  if (hours < 1) return Math.round(hours * 60) + 'm';
  if (hours < 24) return hours.toFixed(1) + 'h';
  return (hours / 24).toFixed(1) + 'd';
}

// ── Number formatting ──────────────────────────────
function fmt(n, decimals = 0) {
  if (n === undefined || n === null) return '—';
  if (Math.abs(n) >= 1e9) return (n/1e9).toFixed(2) + 'B';
  if (Math.abs(n) >= 1e6) return (n/1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e3) return (n/1e3).toFixed(1) + 'k';
  return n.toFixed(decimals);
}

// ── Core Calculation ───────────────────────────────
function calcDefense(inputs) {
  const { metalMine, crystalMine, deutSynth, stockMetal, stockCrystal, stockDeut,
          deterrence, slotsUsed, slotsTotal, preset, customRatios } = inputs;

  const ratios = preset === 'custom' ? customRatios : PRESETS[preset].ratios;

  // Production per day (hours * 24)
  const prodMetal   = mineProduction(metalMine, 'metal') * 24;
  const prodCrystal = mineProduction(crystalMine, 'crystal') * 24;
  const prodDeut    = mineProduction(deutSynth, 'deut') * 24;
  const prodPerDayMetalEq = metalEquiv(prodMetal, prodCrystal, prodDeut);

  // Total available resources
  const totalMetal   = stockMetal;
  const totalCrystal = stockCrystal;
  const totalDeut    = stockDeut;
  const totalMetalEq = metalEquiv(totalMetal, totalCrystal, totalDeut);

  // Calculate cost of "1 unit" (1 PT + ratios of others)
  const blockCost = {
    metal:   0,
    crystal: 0,
    deut:    0,
  };
  for (const id of UNIT_ORDER) {
    const u = UNITS[id];
    const r = ratios[id] || 0;
    blockCost.metal   += u.metal   * r;
    blockCost.crystal += u.crystal * r;
    blockCost.deut    += u.deut    * r;
  }
  const blockCostMetalEq = metalEquiv(blockCost.metal, blockCost.crystal, blockCost.deut);

  // How many "blocks" can we build?
  // Limited by each resource proportionally
  // We find the scale factor limited by whichever runs out first
  function scaleForBudget(budgetM, budgetC, budgetD) {
    var scale = Infinity;
    if (blockCost.metal   > 0) scale = Math.min(scale, budgetM / blockCost.metal);
    if (blockCost.crystal > 0) scale = Math.min(scale, budgetC / blockCost.crystal);
    if (blockCost.deut    > 0) scale = Math.min(scale, budgetD / blockCost.deut);
    return isFinite(scale) ? scale : 0;
  }

  const maxScale = Math.floor(scaleForBudget(totalMetal, totalCrystal, totalDeut));

  // Calculate quantities at maxScale
  const quantities = {};
  for (const id of UNIT_ORDER) {
    quantities[id] = Math.floor((ratios[id] || 0) * maxScale);
  }

  // Total cost of recommended build
  const cost = { metal: 0, crystal: 0, deut: 0 };
  for (const id of UNIT_ORDER) {
    cost.metal   += UNITS[id].metal   * quantities[id];
    cost.crystal += UNITS[id].crystal * quantities[id];
    cost.deut    += UNITS[id].deut    * quantities[id];
  }
  const costMetalEq = metalEquiv(cost.metal, cost.crystal, cost.deut);

  // Defense power stats
  let totalHull = 0, totalShield = 0, totalWeapon = 0, totalCount = 0;
  for (const id of UNIT_ORDER) {
    const u = UNITS[id];
    const q = quantities[id];
    totalHull   += u.hull   * q;
    totalShield += u.shield * q;
    totalWeapon += u.weapon * q;
    totalCount  += q;
  }

  // Deterrence check
  // Rule of thumb: attack unprofitable if attacker loses > 50% of loot value
  // Simplified: defense "value" should exceed deterrence threshold
  const deterrenceCoverageOk = costMetalEq >= deterrence;

  // Days of production equivalent
  const daysProduction = prodPerDayMetalEq > 0 ? costMetalEq / prodPerDayMetalEq : 0;

  // Slots needed (each unit = 1 slot unless using bunker)
  const slotsNeeded = totalCount;
  const slotsAvailable = slotsTotal - slotsUsed;
  const slotsSufficient = slotsNeeded <= slotsAvailable;

  // Build time (sum of all units sequentially — simplified, single shipyard)
  let totalBuildHours = 0;
  for (const id of UNIT_ORDER) {
    const u = UNITS[id];
    const q = quantities[id];
    if (q > 0) {
      totalBuildHours += buildTime(u.metal, u.crystal) * q;
    }
  }

  // Expedition impact
  // Large Cargo cost: 2000 metal, 2000 crystal, 0 deut
  const LGC_METAL = 2000, LGC_CRYSTAL = 2000;
  const LGCCostMetalEq = metalEquiv(LGC_METAL, LGC_CRYSTAL, 0);
  const LGCsForSameCost = Math.floor(costMetalEq / LGCCostMetalEq);
  // Per expedition: 2800 LGC * 25M cargo cap = ~70 billion per run (rough)
  // At x6 economy, approx income per expedition slot per day
  const LGCPerExpedition = 2800;
  const expoProfitPerDay = prodPerDayMetalEq * 0.3; // rough: expeditions add ~30% on top of mines for mid-game
  const expoTripsLost = LGCsForSameCost / LGCPerExpedition;

  // Alternative affordable scales
  const scales = [];
  // 25%, 50%, 75%, 100% of budget
  for (const frac of [0.25, 0.5, 0.75, 1.0]) {
    const s = Math.floor(scaleForBudget(totalMetal * frac, totalCrystal * frac, totalDeut * frac));
    if (s > 0) {
      const q = {};
      const c = { metal: 0, crystal: 0, deut: 0 };
      let total = 0;
      for (const id of UNIT_ORDER) {
        q[id] = Math.floor((ratios[id] || 0) * s);
        c.metal   += UNITS[id].metal   * q[id];
        c.crystal += UNITS[id].crystal * q[id];
        c.deut    += UNITS[id].deut    * q[id];
        total     += q[id];
      }
      scales.push({
        label: Math.round(frac * 100) + '% budget',
        scale: s,
        quantities: q,
        cost: c,
        costMetalEq: metalEquiv(c.metal, c.crystal, c.deut),
        totalCount: total,
        isRecommended: frac === 1.0
      });
    }
  }

  return {
    quantities, cost, costMetalEq,
    totalHull, totalShield, totalWeapon, totalCount,
    deterrenceCoverageOk,
    daysProduction, slotsNeeded, slotsAvailable, slotsSufficient,
    totalBuildHours,
    prodMetal, prodCrystal, prodDeut, prodPerDayMetalEq,
    LGCsForSameCost, expoTripsLost,
    scales, ratios, maxScale,
    remainingMetal:   totalMetal   - cost.metal,
    remainingCrystal: totalCrystal - cost.crystal,
    remainingDeut:    totalDeut    - cost.deut,
  };
}

// ── Render Results ─────────────────────────────────
function renderResults(inputs, result) {
  document.getElementById('results-placeholder').classList.add('hidden');
  document.getElementById('results-content').classList.remove('hidden');

  // Summary bar
  const detStatus = document.getElementById('sum-deterrence-status');
  detStatus.textContent = result.deterrenceCoverageOk ? '✓ Protected' : '✗ Exposed';
  detStatus.className = 'summary-value ' + (result.deterrenceCoverageOk ? 'ok' : 'bad');

  document.getElementById('sum-total-cost').textContent = fmt(result.costMetalEq) + ' M-eq';
  document.getElementById('sum-production-days').textContent = result.daysProduction.toFixed(1) + 'd';

  const slotEl = document.getElementById('sum-slots-used');
  slotEl.textContent = result.slotsNeeded + ' slots';
  slotEl.className = 'summary-value ' + (result.slotsSufficient ? 'ok' : 'bad');

  // Alert
  const alertBox = document.getElementById('alert-box');
  const warnings = [];
  if (!result.slotsSufficient) {
    warnings.push(`⚠ Not enough planet fields: need ${result.slotsNeeded}, only ${result.slotsAvailable} free. Reduce scale or expand the planet.`);
  }
  if (!result.deterrenceCoverageOk) {
    warnings.push(`⚠ Defense cost (${fmt(result.costMetalEq)} M-eq) is below your deterrence target (${fmt(inputs.deterrence)}). Build more or increase your budget.`);
  }
  if (result.maxScale === 0) {
    warnings.push('⚠ Cannot afford even 1 complete ratio block. Check your stockpile or switch to a less resource-intensive preset.');
  }
  if (warnings.length > 0) {
    alertBox.innerHTML = warnings.join('<br/>');
    alertBox.className = 'alert warn';
    alertBox.classList.remove('hidden');
  } else {
    alertBox.classList.add('hidden');
  }

  // Defense table
  const tbody = document.getElementById('def-table-body');
  const tfoot = document.getElementById('def-table-foot');
  tbody.innerHTML = '';

  let totalM = 0, totalC = 0, totalD = 0, totalMEq = 0;
  for (const id of UNIT_ORDER) {
    const u = UNITS[id];
    const q = result.quantities[id];
    if (q === 0) continue;
    const m = u.metal * q, c = u.crystal * q, d = u.deut * q;
    const meq = metalEquiv(m, c, d);
    totalM += m; totalC += c; totalD += d; totalMEq += meq;
    const bt = buildTime(u.metal * q, u.crystal * q);
    tbody.innerHTML += `
      <tr>
        <td><span class="unit-icon" style="background:${u.color}"></span><span class="unit-name">${u.name}</span></td>
        <td class="right c-qty">${fmt(q)}</td>
        <td class="right c-metal">${fmt(m)}</td>
        <td class="right c-crystal">${fmt(c)}</td>
        <td class="right c-deut">${d > 0 ? fmt(d) : '—'}</td>
        <td class="right c-total">${fmt(meq)}</td>
        <td class="right c-time">${formatTime(bt)}</td>
      </tr>`;
  }
  tfoot.innerHTML = `
    <tr>
      <td>TOTAL</td>
      <td class="right">${fmt(result.totalCount)}</td>
      <td class="right">${fmt(totalM)}</td>
      <td class="right">${fmt(totalC)}</td>
      <td class="right">${totalD > 0 ? fmt(totalD) : '—'}</td>
      <td class="right">${fmt(totalMEq)}</td>
      <td class="right">${formatTime(result.totalBuildHours)}</td>
    </tr>`;

  // Resource bars
  const barContainer = document.getElementById('resource-bars');
  barContainer.innerHTML = '';
  const resources = [
    { label: 'Metal',    have: inputs.stockMetal,   need: result.cost.metal,   cls: 'metal' },
    { label: 'Crystal',  have: inputs.stockCrystal, need: result.cost.crystal, cls: 'crystal' },
    { label: 'Deuterium',have: inputs.stockDeut,    need: result.cost.deut,    cls: 'deut' },
  ];
  for (const r of resources) {
    const pct = r.have > 0 ? Math.min(100, (r.need / r.have) * 100) : 100;
    const over = r.need > r.have;
    barContainer.innerHTML += `
      <div class="res-bar-item">
        <div class="res-bar-header">
          <span class="res-bar-label" style="color: var(--color-${r.cls})">${r.label}</span>
          <span class="res-bar-nums">${fmt(r.need)} / ${fmt(r.have)} ${over ? '⚠ Short by ' + fmt(r.need - r.have) : '✓ ' + fmt(r.have - r.need) + ' remaining'}</span>
        </div>
        <div class="res-bar-track">
          <div class="res-bar-fill ${r.cls} ${over ? 'over' : ''}" style="width:${pct.toFixed(1)}%"></div>
        </div>
      </div>`;
  }

  // Scales
  const scalesGrid = document.getElementById('scales-grid');
  scalesGrid.innerHTML = '';
  for (const sc of result.scales) {
    const unitsHtml = UNIT_ORDER
      .filter(id => (sc.quantities[id] || 0) > 0)
      .map(id => `<div class="scale-unit-row"><span class="scale-unit-name">${UNITS[id].short}</span><span class="scale-unit-qty">${fmt(sc.quantities[id])}</span></div>`)
      .join('');
    scalesGrid.innerHTML += `
      <div class="scale-card ${sc.isRecommended ? 'recommended' : ''}">
        <div class="scale-label">${sc.label}${sc.isRecommended ? ' <span class="scale-badge">Max</span>' : ''}</div>
        <div class="scale-units">${unitsHtml}</div>
        <div class="scale-cost">${fmt(sc.costMetalEq)} M-eq · ${sc.totalCount} slots</div>
      </div>`;
  }

  // Expedition impact
  const expoGrid = document.getElementById('expo-grid');
  const lgcBuildTime = buildTime(LGC_METAL_TOTAL(result.LGCsForSameCost), LGC_CRYSTAL_TOTAL(result.LGCsForSameCost));
  expoGrid.innerHTML = `
    <div class="expo-card">
      <div class="expo-card-label">Equivalent LGC</div>
      <div class="expo-card-value">${fmt(result.LGCsForSameCost)}</div>
      <div class="expo-card-sub">at 2:2:0 k/u cost</div>
    </div>
    <div class="expo-card">
      <div class="expo-card-label">Expo fleets lost</div>
      <div class="expo-card-value">${result.expoTripsLost.toFixed(1)}×</div>
      <div class="expo-card-sub">at 2800 LGC/slot</div>
    </div>
    <div class="expo-card">
      <div class="expo-card-label">Daily prod. (x6)</div>
      <div class="expo-card-value">${fmt(result.prodMetal)}</div>
      <div class="expo-card-sub">Metal/day · Mine ${inputs.metalMine}</div>
    </div>
    <div class="expo-card">
      <div class="expo-card-label">Days of production</div>
      <div class="expo-card-value">${result.daysProduction.toFixed(1)}d</div>
      <div class="expo-card-sub">all resources combined</div>
    </div>
    <div class="expo-card">
      <div class="expo-card-label">Recovery time</div>
      <div class="expo-card-value">${result.daysProduction.toFixed(1)}d</div>
      <div class="expo-card-sub">to recoup via mines alone</div>
    </div>`;

  // Defense stats
  const statsGrid = document.getElementById('stats-grid');
  // Deathstar resilience: PT count / 7 ≈ DS kills possible (7 PT draw 1 DS)
  const ptCount = result.quantities.pt || 0;
  const dsResilience = ptCount > 0 ? Math.floor(ptCount / 7) : 0;
  statsGrid.innerHTML = `
    <div class="stat-card">
      <div class="stat-label">Total HP (hull)</div>
      <div class="stat-value">${fmt(result.totalHull)}</div>
      <div class="stat-sub">structural integrity</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Total Shield</div>
      <div class="stat-value">${fmt(result.totalShield)}</div>
      <div class="stat-sub">combined shield power</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Total Firepower</div>
      <div class="stat-value">${fmt(result.totalWeapon)}</div>
      <div class="stat-sub">weapon power</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">DS Resilience</div>
      <div class="stat-value">${dsResilience > 0 ? '~' + dsResilience + ' DS' : '—'}</div>
      <div class="stat-sub">Plasma Turrets × 7 = 1 DS draw</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Plasma Turrets</div>
      <div class="stat-value">${fmt(ptCount)}</div>
      <div class="stat-sub">Deathstar deterrent</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Total Units</div>
      <div class="stat-value">${fmt(result.totalCount)}</div>
      <div class="stat-sub">defense structures</div>
    </div>`;

  // Ratio visual
  const ratioVisual = document.getElementById('ratio-visual');
  ratioVisual.innerHTML = '';
  const totalRatio = UNIT_ORDER.reduce((s, id) => s + (result.ratios[id] || 0), 0);
  for (const id of UNIT_ORDER) {
    const u = UNITS[id];
    const r = result.ratios[id] || 0;
    if (r === 0) continue;
    const pct = totalRatio > 0 ? ((r / totalRatio) * 100).toFixed(0) : 0;
    ratioVisual.innerHTML += `
      <div class="ratio-item">
        <span class="ratio-dot" style="background:${u.color}"></span>
        <span class="ratio-name">${u.short}</span>
        <span class="ratio-num">${r}:1 (${pct}%)</span>
      </div>`;
  }
}

const LGC_METAL_TOTAL   = (n) => n * 2000;
const LGC_CRYSTAL_TOTAL = (n) => n * 2000;

// ── UI State ───────────────────────────────────────
let currentPreset = 'standard';

document.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentPreset = btn.dataset.preset;
    const cr = document.getElementById('custom-ratios');
    if (currentPreset === 'custom') {
      cr.classList.remove('hidden');
    } else {
      cr.classList.add('hidden');
    }
  });
});

document.getElementById('calc-btn').addEventListener('click', () => {
  const inputs = {
    metalMine:    parseInt(document.getElementById('metal-mine').value)    || 0,
    crystalMine:  parseInt(document.getElementById('crystal-mine').value)  || 0,
    deutSynth:    parseInt(document.getElementById('deuterium-synth').value) || 0,
    stockMetal:   parseFloat(document.getElementById('stock-metal').value)   || 0,
    stockCrystal: parseFloat(document.getElementById('stock-crystal').value) || 0,
    stockDeut:    parseFloat(document.getElementById('stock-deut').value)    || 0,
    deterrence:   parseFloat(document.getElementById('deterrence').value)    || 0,
    slotsUsed:    parseInt(document.getElementById('planet-slots-used').value)  || 0,
    slotsTotal:   parseInt(document.getElementById('planet-slots-total').value) || 250,
    preset: currentPreset,
    customRatios: {
      rl: parseInt(document.getElementById('ratio-rl').value) || 0,
      ll: parseInt(document.getElementById('ratio-ll').value) || 0,
      hl: parseInt(document.getElementById('ratio-hl').value) || 0,
      gc: parseInt(document.getElementById('ratio-gc').value) || 0,
      pt: parseInt(document.getElementById('ratio-pt').value) || 1,
    }
  };

  const result = calcDefense(inputs);
  renderResults(inputs, result);
  // Smooth scroll to results on mobile
  if (window.innerWidth < 900) {
    document.getElementById('results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

// Auto-run on load (script is at end of body, DOM already ready)
document.getElementById('calc-btn').click();
