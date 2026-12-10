window.F1_SIM = (function () {
  const D = window.F1_DATA;
  const MINI_SECTORS = 40;

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  function buildTrack(key) {
    const cfg = D.CIRCUITS[key];
    const pts = cfg.pts, n = pts.length, raw = [], steps = 64;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        raw.push({
          x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
          y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
          w: p1[2] + (p2[2] - p1[2]) * t
        });
      }
    }
    let totalLen = 0;
    const samples = raw.map((p, i) => {
      if (i > 0) totalLen += Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y);
      return { ...p, s: totalLen, tx: 1, ty: 0, nx: 0, ny: 1, kappa: 0 };
    });
    totalLen += Math.hypot(samples[0].x - samples[samples.length - 1].x, samples[0].y - samples[samples.length - 1].y);

    for (let i = 0; i < samples.length; i++) {
      const cur = samples[i], nxt = samples[(i + 1) % samples.length];
      const dx = nxt.x - cur.x, dy = nxt.y - cur.y, len = Math.hypot(dx, dy) || 1;
      cur.tx = dx / len; cur.ty = dy / len; cur.nx = -cur.ty; cur.ny = cur.tx;
    }
    // True geometric spline curvature kappa = |dT/ds|
    for (let i = 0; i < samples.length; i++) {
      const prev = samples[(i - 2 + samples.length) % samples.length];
      const next = samples[(i + 2) % samples.length];
      const ds = Math.max(1, (4 / samples.length) * totalLen);
      const dtx = next.tx - prev.tx, dty = next.ty - prev.ty;
      samples[i].kappa = Math.hypot(dtx, dty) / ds;
    }
    return { ...cfg, key, samples, totalLen };
  }

  function sampleAtS(track, s) {
    const w = ((s % track.totalLen) + track.totalLen) % track.totalLen;
    const idx = Math.min(track.samples.length - 1, Math.floor((w / track.totalLen) * track.samples.length));
    return track.samples[idx];
  }

  function buildInitialState() {
    const teams = D.TEAMS_RAW.map(t => ({
      id: t[0], name: t[1], color: t[2], engine: t[3], budgetM: t[4],
      chassis: { straight: t[5], cornering: t[6], drivability: t[7], cooling: 0 },
      facilities: { aero: 3, factory: 3, pit: 3 },
      engineUpgrades: { power: 0, eff: 0, cool: 0 },
      points: 0
    }));
    const drivers = D.DRIVERS_RAW.map(d => ({
      code: d[0], name: d[1], teamId: d[2], seat: d[3],
      consistency: d[4] / 100, battle: d[5] / 100, adapt: d[6] / 100,
      tireMgmt: d[7] / 100, reaction: d[8] / 100, defense: d[9] / 100,
      perfBias: d[10] / 100, points: 0
    }));
    return {
      screen: "title",
      myTeamId: "fer",
      teams,
      drivers,
      roundIndex: 0,
      dayNumber: 1,
      daysUntilGp: D.CALENDAR[0].gap,
      hqLogs: [],
      devQueue: [],
      practiceDone: 0,
      practiceConf: 0.25,
      qualiDone: false,
      qualiGrid: [],
      track: buildTrack("suzuka"),
      cars: [],
      logs: [],
      raceTime: 0,
      flag: "GREEN",
      flagTimer: 0,
      scLapsLeft: 0,
      raceFinished: false,
      paused: false,
      speedMult: 1,
      selectedCarId: 0,
      followCam: true,
      camZoom: 2.8,
      camX: null,
      camY: null
    };
  }

  function getOrderedCars(state) {
    return [...state.cars].sort((a, b) => {
      if (a.dnf && !b.dnf) return 1;
      if (!a.dnf && b.dnf) return -1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished && !b.finished) return -1;
      if (!a.finished && b.finished) return 1;
      // Mini-sector + lap exact ordering
      const scoreA = a.lap * 10000 + a.miniSector * 100 + a.miniSub;
      const scoreB = b.lap * 10000 + b.miniSector * 100 + b.miniSub;
      return scoreB - scoreA;
    });
  }

  function startRace(state) {
    const track = state.track;
    const L = track.totalLen;
    const grid = state.qualiGrid.length ? state.qualiGrid : state.drivers.map(d => d.code);
    const nominalFuel = track.laps * 1.55;

    state.cars = grid.map((code, idx) => {
      const d = state.drivers.find(x => x.code === code);
      const team = state.teams.find(t => t.id === d.teamId);
      const eng = D.ENGINES[team.engine];
      const effMult = eng.eff + team.engineUpgrades.eff * 0.015;
      const startCmp = idx < 6 ? "S" : idx % 2 === 0 ? "M" : "H";
      const gridBack = (idx + 1) * 8.5;

      return {
        id: idx, code: d.code, name: d.name, teamId: team.id, teamName: team.name, color: team.color,
        consistency: d.consistency, battle: d.battle, adapt: d.adapt, tireMgmt: d.tireMgmt, reaction: d.reaction, defense: d.defense,
        straightMult: 0.94 + team.chassis.straight * 0.12 + (eng.power - 1) * 1.6 + team.engineUpgrades.power * 0.008,
        cornerMult: 0.92 + team.chassis.cornering * 0.15,
        effMult,
        coolMult: eng.cool + team.chassis.cooling + team.engineUpgrades.cool * 0.02,
        s: L - gridBack,
        d: idx % 2 === 0 ? -2.2 : 2.2,
        speed: 0,
        lap: 0,
        miniSector: 0,
        miniSub: 0,
        totalProgress: -gridBack,
        fuelKg: nominalFuel + 1.1, // Calibrated ~1.1kg margin at STD/BALANCED
        burnPerLap: 1.55 / effMult,
        fuelDeltaLaps: 0.7,
        battery: 0.92,
        engineTemp: 92,
        tyreFront: 1.0,
        tyreRear: 1.0,
        tyreTemp: 94,
        compound: startCmp,
        nextCompound: startCmp === "S" ? "M" : "H",
        tyreLaps: 0,
        pitStops: 0,
        pitQueued: false,
        pitState: "NONE",
        pitTimer: 0,
        paceOrder: "BALANCED",
        ersMode: "BALANCED",
        throttleMode: "STANDARD",
        licoActive: false,
        tempOrder: "DEFAULT",
        attackIntent: false,
        ovtActive: false,
        request: null,
        reqCooldown: 12 + Math.random() * 8,
        finished: false,
        finishTime: null,
        dnf: false,
        dnfReason: ""
      };
    });

    state.raceTime = 0;
    state.flag = "GREEN";
    state.flagTimer = 0;
    state.scLapsLeft = 0;
    state.raceFinished = false;
    state.paused = false;
    state.speedMult = 1; // Always reset speed multiplier to 1x
    state.camX = null;
    state.camY = null;
    state.logs = [{ t: "0.0s", msg: `${D.CALENDAR[state.roundIndex].gp} 스탠딩 스타트! (1x 배속 초기화)`, kind: "ovt" }];

    const mine = state.cars.find(c => c.teamId === state.myTeamId);
    if (mine) state.selectedCarId = mine.id;
  }

  function stepSimulation(state, dt) {
    if (state.paused || state.raceFinished) return;
    const L = state.track.totalLen;

    if (state.flag === "YELLOW" || state.flag === "VSC") {
      state.flagTimer -= dt;
      if (state.flagTimer <= 0) {
        state.flag = "GREEN";
        state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: "그린 플래그 — 레이스 재개", kind: "ovt" });
      }
    }

    const ordered = getOrderedCars(state);
    const active = ordered.filter(c => !c.dnf);

    for (let rank = 0; rank < active.length; rank++) {
      const car = active[rank];
      const ahead = rank > 0 ? active[rank - 1] : null;
      const pt = sampleAtS(state.track, car.s);
      const cmp = D.COMPOUNDS[car.compound] || D.COMPOUNDS.M;
      const remLaps = Math.max(0, state.track.laps - Math.max(1, car.lap) + (1 - (((car.s % L) + L) % L) / L));

      // Pitstop handling
      if (car.pitState === "BOX") {
        car.speed = 0;
        car.pitTimer -= dt;
        if (car.pitTimer <= 0) {
          car.compound = car.nextCompound;
          car.tyreFront = 1.0;
          car.tyreRear = 1.0;
          car.tyreLaps = 0;
          car.pitStops += 1;
          car.pitQueued = false;
          car.pitState = "NONE";
          car.nextCompound = car.compound === "S" ? "M" : "H";
          state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `${car.code} 피트스톱 완료 (${car.compound})`, kind: "ovt" });
        }
        continue;
      }

      const normS = (((car.s % L) + L) % L) / L;
      if (car.pitQueued && car.lap >= 1 && Math.abs(normS - state.track.pitIn) < 0.025) {
        car.pitState = "BOX";
        car.pitTimer = 2.6;
        continue;
      }

      // AI strategy
      if (car.teamId !== state.myTeamId) {
        if (!car.pitQueued && car.tyreLaps >= cmp.targetLaps && remLaps >= 3) car.pitQueued = true;
        car.licoActive = car.fuelDeltaLaps < -0.2;
        car.throttleMode = car.licoActive ? "CONSERVE" : "STANDARD";
      }

      // Fuel burn & DNF on empty tank
      const thrMult = car.throttleMode === "HIGH" ? 1.14 : car.throttleMode === "CONSERVE" ? 0.85 : 1.0;
      const licoMult = car.licoActive ? 0.86 : 1.0;
      const burnSec = (car.burnPerLap / 28.0) * thrMult * licoMult;
      car.fuelKg = Math.max(0, car.fuelKg - burnSec * dt);
      car.fuelDeltaLaps = (car.fuelKg / Math.max(0.4, car.burnPerLap * thrMult * licoMult)) - remLaps;

      if (car.fuelKg <= 0.01) {
        car.dnf = true;
        car.dnfReason = "연료 고갈";
        car.speed = 0;
        state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `${car.code} 연료 고갈로 트랙 정지 (DNF)`, kind: "crash" });
        continue;
      }

      // ERS & Battery
      if (car.ersMode === "HARVEST" || pt.kappa > 0.014) {
        car.battery = Math.min(1, car.battery + 0.045 * dt);
      } else if (car.ersMode === "DEPLOY" && car.battery > 0.05) {
        car.battery = Math.max(0, car.battery - 0.050 * dt);
      } else {
        car.battery = Math.max(0, car.battery - 0.010 * dt);
      }

      // Thermal call (DEFAULT / COOL / PUSH_HEAT)
      const heatOffset = car.tempOrder === "COOL" ? -6.5 : car.tempOrder === "PUSH_HEAT" ? 5.5 : 0;
      const targetTemp = (92 + heatOffset + (car.throttleMode === "HIGH" ? 4.5 : 0)) / car.coolMult;
      car.engineTemp += (targetTemp - car.engineTemp) * Math.min(1, 0.25 * dt);

      // True spline curvature speed limit (straights stay fast, sharp corners drop < 190 km/h)
      const curvature = pt.kappa;
      const cornerCap = curvature < 0.004
        ? 95 * car.straightMult
        : Math.max(36, (94 - curvature * 2450) * car.cornerMult * cmp.grip);

      const ersBoost = car.ersMode === "DEPLOY" && car.battery > 0.05 ? 1.028 : car.ersMode === "HARVEST" ? 0.982 : 1.0;
      const paceBoost = car.paceOrder === "PUSH" ? 1.018 : car.paceOrder === "SAVE" ? 0.982 : 1.0;
      const flagMult = state.flag === "SC" ? 0.62 : state.flag === "VSC" ? 0.72 : state.flag === "YELLOW" ? 0.90 : 1.0;

      let targetSpeed = Math.min(95 * car.straightMult, cornerCap) * ersBoost * paceBoost * flagMult;

      // No overtaking under YELLOW / VSC / SC / RED
      if (ahead && state.flag !== "GREEN") {
        const gapM = ahead.totalProgress - car.totalProgress;
        if (gapM > 0 && gapM < 18) targetSpeed = Math.min(targetSpeed, ahead.speed * 0.96);
      } else if (ahead && state.flag === "GREEN") {
        const gapM = ahead.totalProgress - car.totalProgress;
        if (gapM > 0 && gapM < 22) {
          const attackBonus = car.attackIntent ? 0.14 : 0;
          const canPass = (car.battle + attackBonus + (car.ersMode === "DEPLOY" ? 0.08 : 0)) > (ahead.defense + 0.05);
          if (canPass) {
            car.d += ((ahead.d >= 0 ? -pt.w * 0.28 : pt.w * 0.28) - car.d) * Math.min(1, 4 * dt);
            // Incident chance during aggressive wheel-to-wheel battle
            if (Math.random() < (car.attackIntent ? 0.0022 : 0.0006) * dt) {
              car.dnf = true;
              car.dnfReason = "추월 접촉 사고";
              state.flag = "SC";
              state.scLapsLeft = 2;
              state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `사고 발생! ${car.code} 리타이어 — 세이프티카(SC) 출동!`, kind: "crash" });
              continue;
            }
          } else {
            targetSpeed = Math.min(targetSpeed, ahead.speed * 0.992);
          }
        } else {
          car.d += (0 - car.d) * Math.min(1, 2.5 * dt);
        }
      }

      const accel = state.raceTime < 4.0 ? 5.5 : 3.4;
      car.speed += (targetSpeed - car.speed) * Math.min(1, accel * dt);

      // Tyre wear
      car.tyreFront = Math.max(0, car.tyreFront - (0.0008 * cmp.wear / car.tireMgmt) * dt);
      car.tyreRear = Math.max(0, car.tyreRear - (0.00085 * cmp.wear / car.tireMgmt) * dt);

      // Driver radio request (for player team)
      if (car.teamId === state.myTeamId && !car.request) {
        car.reqCooldown -= dt;
        if (car.reqCooldown <= 0) {
          if (car.fuelDeltaLaps < -0.3 && !car.licoActive) {
            car.request = { type: "LICO", text: `${car.code}: "연료가 부족합니다. LiCo를 켤까요?"`, label: "LiCo 켜기" };
          } else if (car.tyreLaps >= cmp.targetLaps && !car.pitQueued) {
            car.request = { type: "PIT", text: `${car.code}: "타이어 수명이 다했습니다. 피트인할까요?"`, label: "피트인 예약" };
          }
          car.reqCooldown = 16;
        }
      }

      // Advance position & mini-sector tracking
      const ds = car.speed * dt;
      const prevProg = car.totalProgress;
      car.s = (car.s + ds) % L;
      car.totalProgress += ds;

      const wrapS = ((car.s % L) + L) % L;
      const sectorFloat = (wrapS / L) * MINI_SECTORS;
      car.miniSector = Math.floor(sectorFloat);
      car.miniSub = Math.floor((sectorFloat - car.miniSector) * 100);

      const prevLap = Math.floor(prevProg / L);
      const curLap = Math.floor(car.totalProgress / L);
      if (curLap > prevLap) {
        if (curLap === 1) {
          car.lap = 1;
        } else {
          car.tyreLaps += 1;
          if (rank === 0 && state.flag === "SC") {
            state.scLapsLeft -= 1;
            if (state.scLapsLeft <= 0) {
              state.flag = "GREEN";
              state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: "세이프티카(SC) 피트 인 — 그린 플래그!", kind: "ovt" });
            }
          }
          if (car.lap >= state.track.laps) {
            car.finished = true;
            car.finishTime = state.raceTime;
            if (rank === 0) {
              state.raceFinished = true;
              state.paused = true;
              state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `체커 플래그! ${car.code} 우승!`, kind: "ovt" });
            }
          } else {
            car.lap = curLap;
          }
        }
      }
    }
    state.raceTime += dt;
  }

  return { buildTrack, sampleAtS, buildInitialState, getOrderedCars, startRace, stepSimulation };
})();
