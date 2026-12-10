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
    const scale = cfg.lengthM / totalLen;
    const N = samples.length;
    for (let i = 0; i < N; i++) {
      const prev = samples[(i - 4 + N) % N], next = samples[(i + 4) % N];
      const ds = ((next.s - prev.s + totalLen) % totalLen) * scale;
      samples[i].kappa = Math.hypot(next.tx - prev.tx, next.ty - prev.ty) / Math.max(1, ds);
    }
    return { ...cfg, key, samples, totalLen, scale };
  }

  function sampleAtS(track, s) {
    const w = ((s % track.totalLen) + track.totalLen) % track.totalLen;
    const p = track.samples;
    let lo = 0, hi = p.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (p[mid].s <= w) lo = mid; else hi = mid;
    }
    const a = p[lo], b = p[hi % p.length];
    const t = (w - a.s) / ((hi === p.length ? track.totalLen : b.s) - a.s);
    const mix = k => a[k] + (b[k] - a[k]) * t;
    return { x: mix('x'), y: mix('y'), w: mix('w'), nx: mix('nx'), ny: mix('ny'),
      tx: mix('tx'), ty: mix('ty'), kappa: mix('kappa'), idx: lo, nextIdx: hi % p.length, t };
  }

  function speedProfile(track, car) {
    const p = track.samples, n = p.length, top = 87 * car.straightMult;
    const v = p.map(x => Math.max(24, Math.min(top,
      Math.sqrt(25 * car.cornerMult / Math.max(0.00001, x.kappa)))));
    for (let j = 2 * n - 1; j >= 0; j--) {
      const i = j % n, k = (i + 1) % n;
      const ds = ((p[k].s - p[i].s + track.totalLen) % track.totalLen) * track.scale;
      v[i] = Math.min(v[i], Math.sqrt(v[k] ** 2 + 2 * car.brakeDecel * ds));
    }
    return v;
  }

  function makeTyrePool() {
    const sets = [];
    for (let i = 1; i <= 6; i++) sets.push({ id: `S${i}`, cmp: "S", life: 1.0, used: false });
    for (let i = 1; i <= 4; i++) sets.push({ id: `M${i}`, cmp: "M", life: 1.0, used: false });
    for (let i = 1; i <= 3; i++) sets.push({ id: `H${i}`, cmp: "H", life: 1.0, used: false });
    return sets;
  }

  function buildInitialState() {
    const teams = D.TEAMS_RAW.map(t => ({
      id: t[0], name: t[1], color: t[2], engine: t[3], budgetM: t[4],
      chassis: { straight: t[5], cornering: t[6], drivability: t[7], cooling: 0 },
      facilities: { aero: 3, factory: 3, pit: 3 },
      engineUpgrades: { power: 0, eff: 0, cool: 0 },
      airSupply: { front_wing: 100, front_tyre: 45, intake: 45, sidepod: 55, floor: 50, shark_fin: 35, diffuser: 45, rear_wing: 40 },
      points: 0
    }));
    const drivers = D.DRIVERS_RAW.map(d => ({
      code: d[0], name: d[1], teamId: d[2], seat: d[3],
      consistency: d[4] / 100, battle: d[5] / 100, adapt: d[6] / 100,
      tireMgmt: d[7] / 100, reaction: d[8] / 100, defense: d[9] / 100,
      perfBias: d[10] / 100, points: 0
    }));
    const tyrePools = {};
    drivers.forEach(d => { tyrePools[d.code] = makeTyrePool(); });

    return {
      screen: "title",
      seasonNumber: 1,
      myTeamId: "fer",
      teams,
      drivers,
      tyrePools,
      selectedStartTyres: {},
      roundIndex: 0,
      dayNumber: 1,
      daysUntilGp: D.CALENDAR[0].gap,
      hqLogs: [{ day: 1, text: "2026 시즌 개막. 프론트→후방 공기 라우팅과 엔진/시설/드라이버 개발을 진행하세요." }],
      devQueue: [],
      practiceDone: 0,
      practiceConf: 0.25,
      qualiDone: false,
      qualiGrid: [],
      track: buildTrack("suzuka"),
      cars: [],
      logs: [],
      raceTime: 0,
      startLightsTimer: 0,
      flag: "GREEN",
      flagTimer: 0,
      scLapsLeft: 0,
      raceFinished: false,
      paused: false,
      speedMult: 1,
      selectedCarId: 0,
      camZoom: 2.8,
      camX: null,
      camY: null
    };
  }

  function queuePartBuild(state, partKey, allocMap, rush) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const spec = D.PARTS.find(p => p.key === partKey);
    if (!team || !spec) return { ok: false, msg: "파츠 정보를 찾을 수 없습니다." };
    if (["local", ...spec.downstream].some(k => !Number.isFinite(allocMap[k] ?? 0) || (allocMap[k] ?? 0) < 0) ||
        ["local", ...spec.downstream].reduce((sum, k) => sum + (allocMap[k] ?? 0), 0) > 100)
      return { ok: false, msg: "공기 배분 합계는 100% 이하여야 합니다." };
    const days = rush ? Math.max(4, Math.round(spec.days * 0.65)) : spec.days;
    const cost = Number((spec.cost * (rush ? 1.4 : 1.0)).toFixed(1));
    if (team.budgetM < cost) return { ok: false, msg: `예산 부족 (필요 $${cost.toFixed(1)}M)` };
    if (state.devQueue.some(q => q.kind === "part" && q.partKey === partKey)) return { ok: false, msg: "이미 개발 중인 파츠입니다." };

    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    state.devQueue.push({
      kind: "part", partKey, partName: spec.name,
      alloc: { ...allocMap }, totalDays: days, daysLeft: days
    });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[파츠 착수] ${spec.name} (${days}일, -$${cost.toFixed(1)}M)` });
    return { ok: true, msg: `${spec.name} 개발을 시작했습니다.` };
  }

  function queueEngineUpgrade(state, branch) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const spec = D.UPGRADES[branch];
    if (!spec) return { ok: false, msg: "알 수 없는 개발 항목입니다." };
    const lv = team.engineUpgrades[branch] || 0;
    if (lv >= 3 || state.devQueue.some(q => q.kind === "engine" && q.branch === branch))
      return { ok: false, msg: "이미 진행 중이거나 최대 레벨입니다." };
    const cost = +(spec.cost + lv * 1.2).toFixed(1);
    if (team.budgetM < cost) return { ok: false, msg: "예산이 부족합니다." };
    team.budgetM = +(team.budgetM - cost).toFixed(1);
    state.devQueue.push({ kind: "engine", branch, label: spec.name, totalDays: spec.days, daysLeft: spec.days });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[개발 착수] ${spec.name} Lv.${lv + 1} (${spec.days}일)` });
    return { ok: true, msg: `${spec.name} 개발을 시작했습니다.` };
  }

  function queueFacilityUpgrade(state, facKey) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    if (!Object.hasOwn(team.facilities, facKey) || state.devQueue.some(q => q.facKey === facKey))
      return { ok: false, msg: "이미 확장 중이거나 올바르지 않은 시설입니다." };
    const lv = team.facilities[facKey] || 3;
    const cost = Number((5.0 + lv * 1.5).toFixed(1));
    if (lv >= 6) return { ok: false, msg: "최대 레벨(Lv.6)입니다." };
    if (team.budgetM < cost) return { ok: false, msg: `예산 부족 ($${cost.toFixed(1)}M 필요)` };
    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    const label = facKey === "aero" ? "에어로 랩" : facKey === "factory" ? "카본 팩토리" : "피트 크루 랩";
    state.devQueue.push({ kind: "facility", facKey, label, totalDays: 12, daysLeft: 12 });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[시설 개발] ${label} Lv.${lv + 1} 확장 착수 (12일)` });
    return { ok: true, msg: `${label} 확장을 시작했습니다.` };
  }

  function trainDriver(state, code, statKey) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const dr = state.drivers.find(d => d.code === code);
    const cost = 2.5;
    if (!dr || team.budgetM < cost) return { ok: false, msg: "예산 부족 ($2.5M 필요)" };
    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    state.devQueue.push({ kind: "driver", code, statKey, label: `${code} ${statKey}`, totalDays: 7, daysLeft: 7 });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[드라이버 훈련] ${dr.name} (${statKey}) 7일 프로그램 시작` });
    return { ok: true, msg: `${dr.name} 훈련을 시작했습니다.` };
  }

  function advanceDay(state) {
    state.dayNumber += 1;
    if (state.daysUntilGp > 0) state.daysUntilGp -= 1;

    const myTeam = state.teams.find(t => t.id === state.myTeamId);
    const nextQueue = [];
    for (const proj of state.devQueue) {
      proj.daysLeft -= 1;
      if (proj.daysLeft <= 0) {
        if (proj.kind === "part") {
          const spec = D.PARTS.find(p => p.key === proj.partKey);
          const incoming = myTeam.airSupply[proj.partKey] ?? 50;
          const skillFactor = (myTeam.facilities.aero + myTeam.facilities.factory) / 10;
          const baseVortex = 14 - skillFactor * 7;
          const rngJitter = (Math.random() - 0.35) * (10 - skillFactor * 5);
          const vortexPct = Math.max(3, Math.min(35, Math.round(baseVortex + rngJitter)));
          const usableAir = Math.max(0, (incoming / 100) * (1 - vortexPct / 100));
          const localShare = (proj.alloc.local || 0) / 100;
          const aeroGain = usableAir * localShare * 0.022;

          myTeam.chassis.cornering = Math.min(1.06, Number((myTeam.chassis.cornering + aeroGain * 0.65).toFixed(4)));
          myTeam.chassis.straight = Math.min(1.06, Number((myTeam.chassis.straight + aeroGain * 0.45).toFixed(4)));
          myTeam.chassis.drivability = Math.min(1.02, Number((myTeam.chassis.drivability + usableAir * 0.012).toFixed(4)));

          for (const dst of spec.downstream) {
            const sentPct = proj.alloc[dst] || 0;
            if (sentPct <= 0) {
              continue; // 배분하지 않은 경로의 기존 공급 유지
            } else {
              const devVariance = (1 - skillFactor * 0.45) * (Math.random() - 0.5) * 20;
              myTeam.airSupply[dst] = Math.max(0, Math.min(100, Math.round((myTeam.airSupply[dst] ?? 50) * 0.65 + sentPct * usableAir * 0.35 + devVariance * 0.35)));
            }
          }
          state.hqLogs.unshift({ day: state.dayNumber, text: `[제작 완료] ${proj.partName} — 자동 와류 ${vortexPct}%, 공력 +${(aeroGain * 100).toFixed(2)}` });
        } else if (proj.kind === "engine") {
          myTeam.engineUpgrades[proj.branch] = (myTeam.engineUpgrades[proj.branch] || 0) + 1;
          state.hqLogs.unshift({ day: state.dayNumber, text: `[엔진 완료] ${proj.label} Lv.${myTeam.engineUpgrades[proj.branch]} 반영` });
        } else if (proj.kind === "facility") {
          myTeam.facilities[proj.facKey] = (myTeam.facilities[proj.facKey] || 3) + 1;
          state.hqLogs.unshift({ day: state.dayNumber, text: `[시설 완료] ${proj.label} Lv.${myTeam.facilities[proj.facKey]} 가동` });
        } else if (proj.kind === "driver") {
          const dr = state.drivers.find(d => d.code === proj.code);
          if (dr) {
            dr[proj.statKey] = Math.min(0.99, Number((dr[proj.statKey] + 0.02).toFixed(3)));
            state.hqLogs.unshift({ day: state.dayNumber, text: `[훈련 완료] ${dr.name} ${proj.statKey} +2` });
          }
        }
      } else {
        nextQueue.push(proj);
      }
    }
    state.devQueue = nextQueue;

    if (state.dayNumber % 7 === 0) {
      for (const t of state.teams) {
        if (t.id === state.myTeamId) continue;
        t.chassis.straight = Math.min(1.05, Number((t.chassis.straight + 0.004).toFixed(4)));
        t.chassis.cornering = Math.min(1.05, Number((t.chassis.cornering + 0.004).toFixed(4)));
      }
    }

    if (state.dayNumber % 10 === 0 && Math.random() < 0.55) {
      myTeam.budgetM = Number((myTeam.budgetM + 2.0).toFixed(1));
      state.hqLogs.unshift({ day: state.dayNumber, text: "FOM 중계권 및 기술 계약 배당 +$2.0M 입금" });
    }
  }

  function getOrderedCars(state) {
    return [...state.cars].sort((a, b) => {
      if (a.dnf && !b.dnf) return 1;
      if (!a.dnf && b.dnf) return -1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished && !b.finished) return -1;
      if (!a.finished && b.finished) return 1;
      return b.totalProgress - a.totalProgress;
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
      const chosenSetId = state.selectedStartTyres[code];
      const pool = state.tyrePools[code] || makeTyrePool();
      const chosenSet = pool.find(s => s.id === chosenSetId && !s.used) || pool.find(s => !s.used) || { id: "M1", cmp: "M", life: 1.0, used: false };
      chosenSet.used = true;
      const gridBack = (idx + 1) * 8.5 / track.scale;

      return {
        id: idx, code: d.code, name: d.name, teamId: team.id, teamName: team.name, color: team.color,
        consistency: d.consistency, battle: d.battle, adapt: d.adapt, tireMgmt: d.tireMgmt, reaction: d.reaction, defense: d.defense,
        straightMult: 0.94 + team.chassis.straight * 0.12 + (eng.power - 1) * 1.6 + team.engineUpgrades.power * 0.008 + ((team.engineUpgrades.duct || 0) - (team.engineUpgrades.louvre || 0)) * 0.002,
        drivability: team.chassis.drivability,
        pitService: Math.max(1.85, 2.6 - (team.facilities.pit - 3) * 0.25),
        brakeDecel: 14 + (team.engineUpgrades.brake || 0) * 1.25,
        cornerMult: 0.92 + team.chassis.cornering * 0.15,
        effMult,
        coolMult: eng.cool + team.chassis.cooling + team.engineUpgrades.cool * 0.02 + (team.engineUpgrades.louvre || 0) * 0.025 + (team.engineUpgrades.duct || 0) * 0.012,
        s: L - gridBack, d: idx % 2 === 0 ? -2.4 : 2.4,
        speed: 0,
        launchDelay: Math.max(0.12, (1 - d.reaction) * 1.2 + Math.random() * 0.25),
        lap: 0, miniSector: 0, miniSub: 0, totalProgress: -gridBack,
        fuelKg: nominalFuel / effMult + 1.1, burnPerLap: 1.55 / effMult, fuelDeltaLaps: 0.7,
        battery: 0.92, engineTemp: 92,
        tyreFront: chosenSet.life, tyreRear: chosenSet.life, tyreTemp: 94,
        compound: chosenSet.cmp, nextCompound: chosenSet.cmp === "S" ? "M" : "H",
        tyreLaps: 0, pitStops: 0, pitQueued: false, pitState: "NONE", pitTimer: 0,
        paceOrder: "BALANCED", ersMode: "BALANCED", throttleMode: "STANDARD",
        licoActive: false, tempOrder: "DEFAULT", attackIntent: false, aeroState: "CLEAN",
        request: null, reqCooldown: 14 + Math.random() * 6,
        finished: false, finishTime: null, dnf: false, dnfReason: ""
      };
    });

    state.raceTime = 0;
    state.startLightsTimer = 2.2;
    state.flag = "GREEN";
    state.flagTimer = 0;
    state.scLapsLeft = 0;
    state.raceFinished = false;
    state.paused = false;
    state.speedMult = 1;
    state.camX = null;
    state.camY = null;
    state.logs = [{ t: "0.0s", msg: "그리드 정렬 — 5등 시그널 점등 중 (1x 배속)", kind: "info" }];

    const mine = state.cars.find(c => c.teamId === state.myTeamId);
    if (mine) state.selectedCarId = mine.id;
  }

  function stepSimulation(state, dt) {
    if (state.paused || state.raceFinished) return;
    const L = state.track.totalLen;

    if (state.startLightsTimer > 0) {
      state.startLightsTimer -= dt;
      if (state.startLightsTimer <= 0) {
        state.startLightsTimer = 0;
        state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: "라이트 아웃! 레이스 스타트!", kind: "ovt" });
      }
      state.raceTime += dt;
      return;
    }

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
      const remLaps = Math.max(0, state.track.laps - car.totalProgress / L);

      if (car.launchDelay > 0) { car.launchDelay -= dt; car.speed = 0; continue; }

      if (car.pitState === "BOX") {
        car.speed = 0; car.pitTimer -= dt;
        if (car.pitTimer <= 0) {
          const pool = state.tyrePools[car.code] || [];
          const fresh = pool.find(s => s.cmp === car.nextCompound && !s.used) || pool.find(s => !s.used);
          if (fresh) { fresh.used = true; car.compound = fresh.cmp; car.tyreFront = fresh.life; car.tyreRear = fresh.life; }
          else { car.compound = car.nextCompound; car.tyreFront = 1.0; car.tyreRear = 1.0; }
          car.tyreLaps = 0; car.pitStops += 1; car.pitQueued = false; car.pitState = "NONE";
          car.nextCompound = car.compound === "S" ? "M" : "H";
          state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `${car.code} 피트스톱 완료 (${car.compound})`, kind: "ovt" });
        }
        continue;
      }

      const normS = (((car.s % L) + L) % L) / L;
      if (car.pitQueued && car.lap >= 1 && Math.abs(normS - state.track.pitIn) < 0.025) {
        car.pitState = "BOX"; car.pitTimer = car.pitService; continue;
      }

      if (car.teamId !== state.myTeamId) {
        const stratFactor = (car.id % 3 === 0) ? 0.85 : (car.id % 3 === 1) ? 1.0 : 1.15;
        if (!car.pitQueued && car.tyreLaps >= Math.round(cmp.targetLaps * stratFactor) && remLaps >= 3) {
          car.pitQueued = true; car.nextCompound = (car.id % 2 === 0) ? "M" : "H";
        }
        car.licoActive = car.fuelDeltaLaps < -0.25;
        car.throttleMode = car.licoActive ? "CONSERVE" : "STANDARD";
      }

      const thrMult = car.throttleMode === "HIGH" ? 1.14 : car.throttleMode === "CONSERVE" ? 0.85 : 1.0;
      const licoMult = car.licoActive ? 0.86 : 1.0;

      if (car.fuelKg <= 0.01) {
        car.dnf = true; car.dnfReason = "연료 고갈"; car.speed = 0;
        state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `${car.code} 연료 고갈로 정지 (DNF)`, kind: "crash" });
        continue;
      }

      if (car.ersMode === "HARVEST" || pt.kappa > 0.014) {
        car.battery = Math.min(1, car.battery + 0.045 * dt);
      } else if (car.ersMode === "DEPLOY" && car.battery > 0.05) {
        car.battery = Math.max(0, car.battery - 0.050 * dt);
      } else {
        car.battery = Math.max(0, car.battery - 0.010 * dt);
      }

      const heatOffset = car.tempOrder === "COOL" ? -6.5 : car.tempOrder === "PUSH_HEAT" ? 5.5 : 0;
      const targetTemp = (92 + heatOffset + (car.throttleMode === "HIGH" ? 4.5 : 0)) / car.coolMult;
      car.engineTemp += (targetTemp - car.engineTemp) * Math.min(1, 0.25 * dt);
      car.tyreTemp += ((cmp.optMin + 2 + heatOffset * 0.5) - car.tyreTemp) * Math.min(1, 0.2 * dt);

      const curvature = pt.kappa;
      const profile = car.speedProfile ??= speedProfile(state.track, car);
      const cornerCap = profile[pt.idx] + (profile[pt.nextIdx] - profile[pt.idx]) * pt.t;
      const grip = 1 + (cmp.grip - 1) * 0.5 - (1 - Math.min(car.tyreFront, car.tyreRear)) ** 2 * 0.09;

      const ersBoost = car.ersMode === "DEPLOY" && car.battery > 0.05 ? 1.028 : car.ersMode === "HARVEST" ? 0.982 : 1.0;
      const paceBoost = car.paceOrder === "PUSH" ? 1.018 : car.paceOrder === "SAVE" ? 0.982 : 1.0;
      const flagMult = state.flag === "SC" ? 0.62 : state.flag === "VSC" ? 0.72 : state.flag === "YELLOW" ? 0.90 : 1.0;

      car.aeroState = "CLEAN";
      let targetSpeed = Math.min(87 * car.straightMult * ersBoost * paceBoost, cornerCap * grip) * flagMult;

      if (ahead && state.flag !== "GREEN") {
        const gapM = (ahead.totalProgress - car.totalProgress) * state.track.scale;
        if (gapM > 0 && gapM < 18) targetSpeed = Math.min(targetSpeed, ahead.speed * 0.96);
      } else if (ahead && state.flag === "GREEN") {
        const gapM = (ahead.totalProgress - car.totalProgress) * state.track.scale;
        if (gapM > 0 && gapM < 24) {
          car.aeroState = curvature < 0.005 ? "SLIPSTREAM" : "DIRTY_AIR";
          const attackBonus = car.attackIntent ? 0.14 : 0;
          const canPass = (car.battle + attackBonus + (car.ersMode === "DEPLOY" ? 0.08 : 0)) > (ahead.defense + 0.05);
          if (canPass && gapM < 20) {
            car.d += ((ahead.d >= 0 ? -pt.w * 0.26 : pt.w * 0.26) - car.d) * Math.min(1, 4 * dt);
            if (Math.random() < (car.attackIntent ? 0.0020 : 0.0005) * dt) {
              car.dnf = true; car.dnfReason = "추월 접촉 사고";
              state.flag = "SC"; state.scLapsLeft = 2;
              state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `사고! ${car.code} 리타이어 — 세이프티카(SC) 출동!`, kind: "crash" });
              continue;
            }
          } else {
            targetSpeed = Math.min(targetSpeed, ahead.speed * 0.992);
          }
        } else {
          car.d += (0 - car.d) * Math.min(1, 2.5 * dt);
        }
      }

      const before = car.speed;
      const accel = Math.max(2, 8.8 + (car.drivability - 0.75) * 2 - before * 0.083) * car.straightMult * paceBoost * ersBoost;
      car.speed += Math.max(-car.brakeDecel * dt, Math.min(accel * dt, targetSpeed - before));
      car.drivePhase = car.speed < before - 0.05 ? "제동" : car.speed > before + 0.05 ? "가속" : "유지";
      car.tyreFront = Math.max(0, car.tyreFront - (0.68 * cmp.wear / cmp.targetLaps / car.tireMgmt) * car.speed * dt / state.track.lengthM);
      car.tyreRear = Math.max(0, car.tyreRear - (0.72 * cmp.wear / cmp.targetLaps / car.tireMgmt) * car.speed * dt / state.track.lengthM);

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

      const ds = (before + car.speed) * 0.5 * dt / state.track.scale;
      car.fuelKg = Math.max(0, car.fuelKg - car.burnPerLap * thrMult * licoMult * ds / L);
      car.fuelDeltaLaps = car.fuelKg / (car.burnPerLap * thrMult * licoMult) - Math.max(0, remLaps - ds / L);
      const prevProg = car.totalProgress;
      car.s = (car.s + ds) % L;
      car.totalProgress += ds;

      const wrapS = ((car.s % L) + L) % L;
      const secFloat = (wrapS / L) * MINI_SECTORS;
      car.miniSector = Math.floor(secFloat);
      car.miniSub = Math.floor((secFloat - car.miniSector) * 100);

      const prevLap = Math.floor(prevProg / L);
      const curLap = Math.floor(car.totalProgress / L);
      if (curLap > prevLap) {
        if (curLap === 0) { car.lap = 1; }
        else {
          car.tyreLaps += 1;
          if (rank === 0 && state.flag === "SC") {
            state.scLapsLeft -= 1;
            if (state.scLapsLeft <= 0) {
              state.flag = "GREEN";
              state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: "세이프티카(SC) 복귀 — 그린 플래그!", kind: "ovt" });
            }
          }
          if (car.lap >= state.track.laps) {
            car.finished = true; car.finishTime = state.raceTime;
            if (rank === 0) {
              state.raceFinished = true; state.paused = true;
              state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `체커 플래그! ${car.code} 우승!`, kind: "ovt" });
            }
          } else { car.lap = curLap + 1; }
        }
      }
    }
    state.raceTime += dt;
  }

  return {
    buildTrack, sampleAtS, makeTyrePool, buildInitialState,
    queuePartBuild, queueEngineUpgrade, queueFacilityUpgrade, trainDriver,
    advanceDay, getOrderedCars, startRace, stepSimulation
  };
})();
