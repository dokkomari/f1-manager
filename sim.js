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
    for (let i = 0; i < samples.length; i++) {
      const prev = samples[(i - 2 + samples.length) % samples.length];
      const next = samples[(i + 2) % samples.length];
      const ds = Math.max(1, (4 / samples.length) * totalLen);
      samples[i].kappa = Math.hypot(next.tx - prev.tx, next.ty - prev.ty) / ds;
    }
    return { ...cfg, key, samples, totalLen };
  }

  function sampleAtS(track, s) {
    const w = ((s % track.totalLen) + track.totalLen) % track.totalLen;
    const idx = Math.min(track.samples.length - 1, Math.floor((w / track.totalLen) * track.samples.length));
    return track.samples[idx];
  }

  function pitLaneWorldPos(track, progress01) {
    const startS = track.pitIn * track.totalLen;
    const endS = track.pitOut * track.totalLen;
    const span = ((endS - startS + track.totalLen) % track.totalLen) || track.totalLen * 0.25;
    const s = (startS + progress01 * span) % track.totalLen;
    const pt = sampleAtS(track, s);
    const laneEnv = Math.sin(Math.min(1, Math.max(0, progress01)) * Math.PI);
    const offset = -pt.w * 0.5 - 5.2 * Math.min(1, laneEnv * 1.45);
    return { x: pt.x + pt.nx * offset, y: pt.y + pt.ny * offset, s };
  }

  function makeTyrePool() {
    const sets = [];
    for (let i = 1; i <= 7; i++) sets.push({ id: `S${i}`, cmp: "S", life: 1.0, used: false, returned: false });
    for (let i = 1; i <= 4; i++) sets.push({ id: `M${i}`, cmp: "M", life: 1.0, used: false, returned: false });
    for (let i = 1; i <= 3; i++) sets.push({ id: `H${i}`, cmp: "H", life: 1.0, used: false, returned: false });
    return sets;
  }

  function buildInitialState() {
    const teams = D.TEAMS_RAW.map((t, idx) => ({
      id: t[0], name: t[1], color: t[2], engine: t[3], budgetM: t[4],
      pitBoxPos: 0.22 + (idx / 11) * 0.56,
      chassis: { straight: t[5], cornering: t[6], drivability: t[7], cooling: 0, weightKg: 798 },
      facilities: { aero: 3, factory: 3, pit: 3 },
      engineUpgrades: { power: 0, eff: 0, cool: 0 },
      engineerLv: 3,
      partBuildsCount: { front_wing: 0, front_tyre: 0, intake: 0, sidepod: 0, floor: 0, shark_fin: 0, diffuser: 0, rear_wing: 0 },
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
      hqLogs: [{ day: 1, text: "2026 시즌 개막. 공기흐름 배분, 내구도/경량화 비율, 엔지니어 업그레이드로 챔피언십에 도전하세요." }],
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

  function queuePartBuild(state, partKey, allocMap, durPct, lightPct, rush) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const spec = D.PARTS.find(p => p.key === partKey);
    if (!team || !spec) return { ok: false, msg: "파츠 정보를 찾을 수 없습니다." };
    const days = rush ? Math.max(4, Math.round(spec.days * 0.65)) : spec.days;
    const cost = Number((spec.cost * (rush ? 1.4 : 1.0)).toFixed(1));
    if (team.budgetM < cost) return { ok: false, msg: `예산 부족 (필요 $${cost.toFixed(1)}M)` };
    if (state.devQueue.some(q => q.kind === "part" && q.partKey === partKey)) return { ok: false, msg: "이미 개발 중인 파츠입니다." };

    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    state.devQueue.push({
      kind: "part", partKey, partName: spec.name,
      alloc: { ...allocMap }, durPct, lightPct, totalDays: days, daysLeft: days,
      startDay: state.dayNumber, finishDay: state.dayNumber + days
    });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[파츠 착수] ${spec.name} (내구 ${durPct}% / 경량 ${lightPct}%, ${days}일 → Day ${state.dayNumber + days} 완료)` });
    return { ok: true, msg: `${spec.name} 개발을 시작했습니다.` };
  }

  function queueEngineUpgrade(state, branch) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const cost = 4.5;
    if (team.budgetM < cost) return { ok: false, msg: "예산 부족 ($4.5M 필요)" };
    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    const label = branch === "power" ? "엔진 출력" : branch === "eff" ? "엔진 연료효율" : "엔진 냉각";
    state.devQueue.push({ kind: "engine", branch, label, totalDays: 9, daysLeft: 9, startDay: state.dayNumber, finishDay: state.dayNumber + 9 });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[엔진 개발] ${label} 업그레이드 착수 (9일 → Day ${state.dayNumber + 9} 완료)` });
    return { ok: true, msg: `${label} 개발을 시작했습니다.` };
  }

  function queueFacilityUpgrade(state, facKey) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const lv = team.facilities[facKey] || 3;
    const cost = Number((5.0 + lv * 1.5).toFixed(1));
    if (lv >= 6) return { ok: false, msg: "최대 레벨(Lv.6)입니다." };
    if (team.budgetM < cost) return { ok: false, msg: `예산 부족 ($${cost.toFixed(1)}M 필요)` };
    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    const label = facKey === "aero" ? "에어로 랩" : facKey === "factory" ? "카본 팩토리" : "피트 크루 랩";
    state.devQueue.push({ kind: "facility", facKey, label, totalDays: 12, daysLeft: 12, startDay: state.dayNumber, finishDay: state.dayNumber + 12 });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[시설 개발] ${label} Lv.${lv + 1} 확장 착수 (12일 → Day ${state.dayNumber + 12} 완료)` });
    return { ok: true, msg: `${label} 확장을 시작했습니다.` };
  }

  function queueEngineerUpgrade(state) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const cost = Number((4.0 + team.engineerLv * 1.4).toFixed(1));
    if (team.engineerLv >= 7) return { ok: false, msg: "수석 엔지니어 최대 등급(Lv.7)입니다." };
    if (team.budgetM < cost) return { ok: false, msg: `예산 부족 ($${cost.toFixed(1)}M 필요)` };
    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    state.devQueue.push({ kind: "engineer", label: `수석 엔지니어 Lv.${team.engineerLv + 1}`, totalDays: 10, daysLeft: 10, startDay: state.dayNumber, finishDay: state.dayNumber + 10 });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[인력 강화] 수석 엔지니어 Lv.${team.engineerLv + 1} 착수 (10일 → Day ${state.dayNumber + 10} 완료)` });
    return { ok: true, msg: "수석 엔지니어 업그레이드를 시작했습니다." };
  }

  function trainDriver(state, code, statKey) {
    const team = state.teams.find(t => t.id === state.myTeamId);
    const dr = state.drivers.find(d => d.code === code);
    const cost = 2.5;
    if (!dr || team.budgetM < cost) return { ok: false, msg: "예산 부족 ($2.5M 필요)" };
    team.budgetM = Number((team.budgetM - cost).toFixed(1));
    state.devQueue.push({ kind: "driver", code, statKey, label: `${code} ${statKey}`, totalDays: 7, daysLeft: 7, startDay: state.dayNumber, finishDay: state.dayNumber + 7 });
    state.hqLogs.unshift({ day: state.dayNumber, text: `[드라이버 훈련] ${dr.name} (${statKey}) 7일 → Day ${state.dayNumber + 7} 완료` });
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
          const techSkill = (myTeam.facilities.aero + myTeam.facilities.factory + myTeam.engineerLv * 1.4) / 16;

          const baseVortex = 15 - techSkill * 8;
          const rngJitter = (Math.random() - 0.35) * (10 - techSkill * 5);
          const vortexPct = Math.max(2, Math.min(35, Math.round(baseVortex + rngJitter)));

          const usableAir = Math.max(0, (incoming / 100) * (1 - vortexPct / 100));
          const localShare = (proj.alloc.local || 0) / 100;

          myTeam.partBuildsCount[proj.partKey] = (myTeam.partBuildsCount[proj.partKey] || 0) + 1;
          const iterMult = 1 + Math.min(0.6, (myTeam.partBuildsCount[proj.partKey] - 1) * 0.12);

          const aeroGain = (usableAir * localShare * 0.020 + 0.004 * techSkill) * iterMult;
          const durDelta = ((proj.durPct - 50) / 50) * 0.018 + (techSkill - 0.5) * 0.01;
          const rawWeightSave = ((proj.lightPct - 45) / 55) * 2.4 * techSkill;
          const excessPenaltyKg = Math.max(0, (1.1 - techSkill) * (0.4 + Math.random() * 1.6));
          const netWeightDelta = Number((excessPenaltyKg - rawWeightSave).toFixed(2));

          myTeam.chassis.cornering = Math.min(1.10, Number((myTeam.chassis.cornering + aeroGain * 0.65).toFixed(4)));
          myTeam.chassis.straight = Math.min(1.10, Number((myTeam.chassis.straight + aeroGain * 0.45).toFixed(4)));
          myTeam.chassis.drivability = Math.max(0.55, Math.min(1.04, Number((myTeam.chassis.drivability + durDelta).toFixed(4))));
          myTeam.chassis.weightKg = Math.max(782, Math.min(815, Number((myTeam.chassis.weightKg + netWeightDelta).toFixed(2))));

          for (const dst of spec.downstream) {
            const sentPct = proj.alloc[dst] || 0;
            if (sentPct <= 0) {
              myTeam.airSupply[dst] = 0;
            } else {
              const devVariance = (1 - techSkill * 0.4) * (Math.random() - 0.5) * 18;
              myTeam.airSupply[dst] = Math.max(0, Math.min(100, Math.round(sentPct * usableAir + devVariance)));
            }
          }
          const wSign = netWeightDelta >= 0 ? "+" : "";
          state.hqLogs.unshift({
            day: state.dayNumber,
            text: `[제작 완료] ${proj.partName} (누적 ${myTeam.partBuildsCount[proj.partKey]}회) — 자동 와류 ${vortexPct}%, 중량 ${wSign}${netWeightDelta}kg (현재 ${myTeam.chassis.weightKg}kg)`
          });
        } else if (proj.kind === "engine") {
          myTeam.engineUpgrades[proj.branch] = (myTeam.engineUpgrades[proj.branch] || 0) + 1;
          state.hqLogs.unshift({ day: state.dayNumber, text: `[엔진 완료] ${proj.label} Lv.${myTeam.engineUpgrades[proj.branch]} 반영` });
        } else if (proj.kind === "facility") {
          myTeam.facilities[proj.facKey] = (myTeam.facilities[proj.facKey] || 3) + 1;
          state.hqLogs.unshift({ day: state.dayNumber, text: `[시설 완료] ${proj.label} Lv.${myTeam.facilities[proj.facKey]} 가동` });
        } else if (proj.kind === "engineer") {
          myTeam.engineerLv += 1;
          state.hqLogs.unshift({ day: state.dayNumber, text: `[인력 완료] 수석 엔지니어 Lv.${myTeam.engineerLv} 취임` });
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
        t.chassis.straight = Math.min(1.08, Number((t.chassis.straight + 0.0045).toFixed(4)));
        t.chassis.cornering = Math.min(1.08, Number((t.chassis.cornering + 0.0045).toFixed(4)));
        t.chassis.weightKg = Math.max(786, Number((t.chassis.weightKg - 0.15).toFixed(2)));
      }
    }

    if (state.dayNumber % 10 === 0 && Math.random() < 0.55) {
      myTeam.budgetM = Number((myTeam.budgetM + 2.2).toFixed(1));
      state.hqLogs.unshift({ day: state.dayNumber, text: "FOM 중계권 및 기술 계약 배당 +$2.2M 입금" });
    }
  }

  function getOrderedCars(state) {
    return [...state.cars].sort((a, b) => {
      if (a.dnf && !b.dnf) return 1;
      if (!a.dnf && b.dnf) return -1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished && !b.finished) return -1;
      if (!a.finished && b.finished) return 1;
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
      const chosenSetId = state.selectedStartTyres[code];
      const pool = state.tyrePools[code] || makeTyrePool();
      const chosenSet = pool.find(s => s.id === chosenSetId && !s.used && !s.returned) || pool.find(s => !s.used && !s.returned) || { id: "M1", cmp: "M", life: 1.0, used: false };
      chosenSet.used = true;
      const gridBack = (idx + 1) * 8.5;

      return {
        id: idx, code: d.code, name: d.name, teamId: team.id, teamName: team.name, color: team.color,
        engineName: eng.name,
        pitBoxPos: team.pitBoxPos,
        pitCrewBonus: team.facilities.pit * 0.14,
        baseCarWeight: team.chassis.weightKg,
        straightStat: Math.round(team.chassis.straight * 100),
        cornerStat: Math.round(team.chassis.cornering * 100),
        drivability: team.chassis.drivability,
        consistency: d.consistency, battle: d.battle, adapt: d.adapt, tireMgmt: d.tireMgmt, reaction: d.reaction, defense: d.defense,
        straightMult: 0.94 + team.chassis.straight * 0.12 + (eng.power - 1) * 1.6 + team.engineUpgrades.power * 0.008,
        cornerMult: 0.92 + team.chassis.cornering * 0.15,
        effMult,
        coolMult: eng.cool + team.chassis.cooling + team.engineUpgrades.cool * 0.02,
        s: L - gridBack, d: idx % 2 === 0 ? -2.4 : 2.4,
        speed: 0,
        launchDelay: Math.max(0.12, (1 - d.reaction) * 1.2 + Math.random() * 0.25),
        lap: 0, miniSector: 0, miniSub: 0, totalProgress: -gridBack,
        fuelKg: nominalFuel + 1.1, burnPerLap: 1.55 / effMult, fuelDeltaLaps: 0.7,
        battery: 0.92, engineTemp: 92,
        tyreFront: chosenSet.life, tyreRear: chosenSet.life, tyreTemp: 94,
        compound: chosenSet.cmp, nextSetId: null, nextCompound: chosenSet.cmp === "S" ? "M" : "H",
        tyreLaps: 0, pitStops: 0, pitQueued: false, pitState: "NONE", pitProgress: 0, pitTimer: 0,
        paceOrder: "BALANCED", ersMode: "BALANCED", throttleMode: "STANDARD",
        licoActive: false, tempOrder: "DEFAULT", aeroState: "CLEAN",
        lapHistory: [], fuelHistory: [Number((nominalFuel + 1.1).toFixed(1))], curLapStartTime: 0,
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
    const pitSpanMeters = ((state.track.pitOut - state.track.pitIn + 1) % 1) * L;
    const pitLimiterSpeed = 22.2;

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
      const remLaps = Math.max(0, state.track.laps - Math.max(1, car.lap) + (1 - (((car.s % L) + L) % L) / L));

      if (car.launchDelay > 0) { car.launchDelay -= dt; car.speed = 0; continue; }

      if (car.pitState !== "NONE") {
        if (car.pitState === "ENTERING") {
          car.speed += (pitLimiterSpeed - car.speed) * Math.min(1, 5.5 * dt);
          const dsPit = car.speed * dt;
          car.pitProgress += dsPit / Math.max(1, pitSpanMeters);
          car.totalProgress += dsPit;
          if (car.pitProgress >= car.pitBoxPos) {
            car.pitProgress = car.pitBoxPos;
            car.pitState = "BOX";
            car.pitTimer = Math.max(2.0, 3.0 - car.pitCrewBonus + (Math.random() - 0.5) * 0.25);
            car.speed = 0;
          }
        } else if (car.pitState === "BOX") {
          car.speed = 0;
          car.pitTimer -= dt;
          if (car.pitTimer <= 0) {
            const pool = state.tyrePools[car.code] || [];
            const chosen = (car.nextSetId ? pool.find(s => s.id === car.nextSetId && !s.used && !s.returned) : null)
              || pool.find(s => s.cmp === car.nextCompound && !s.used && !s.returned)
              || pool.find(s => !s.used && !s.returned);
            if (chosen) {
              chosen.used = true;
              car.compound = chosen.cmp;
              car.tyreFront = chosen.life;
              car.tyreRear = chosen.life;
            } else {
              car.compound = car.nextCompound;
              car.tyreFront = 1.0;
              car.tyreRear = 1.0;
            }
            car.nextSetId = null;
            car.tyreLaps = 0;
            car.pitStops += 1;
            car.pitQueued = false;
            car.pitState = "EXITING";
            car.nextCompound = car.compound === "S" ? "M" : "H";
            state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `${car.code} 피트박스 작업 완료 (${car.compound}) — 피트 탈출 중`, kind: "ovt" });
          }
        } else if (car.pitState === "EXITING") {
          car.speed += (pitLimiterSpeed - car.speed) * Math.min(1, 5.5 * dt);
          const dsPit = car.speed * dt;
          car.pitProgress += dsPit / Math.max(1, pitSpanMeters);
          car.totalProgress += dsPit;
          if (car.pitProgress >= 1.0) {
            const pw = pitLaneWorldPos(state.track, 1.0);
            car.s = pw.s;
            car.d = -2.0;
            car.pitState = "NONE";
            car.pitProgress = 0;
          }
        }
        const wrapPitS = ((pitLaneWorldPos(state.track, car.pitProgress).s % L) + L) % L;
        const secFloat = (wrapPitS / L) * MINI_SECTORS;
        car.miniSector = Math.floor(secFloat);
        car.miniSub = Math.floor((secFloat - car.miniSector) * 100);
        continue;
      }

      const normS = (((car.s % L) + L) % L) / L;
      if (car.pitQueued && car.lap >= 1 && Math.abs(normS - state.track.pitIn) < 0.025) {
        car.pitState = "ENTERING";
        car.pitProgress = 0.01;
        state.logs.unshift({ t: state.raceTime.toFixed(1) + "s", msg: `${car.code} 피트레인 진입 (80 km/h 리미터)`, kind: "info" });
        continue;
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
      const burnSec = (car.burnPerLap / 26.0) * thrMult * licoMult;
      car.fuelKg = Math.max(0, car.fuelKg - burnSec * dt);
      car.fuelDeltaLaps = (car.fuelKg / Math.max(0.4, car.burnPerLap * thrMult * licoMult)) - remLaps;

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

      const totalMassKg = car.baseCarWeight + car.fuelKg;
      const massAdvantage = 1.0 + ((835 - totalMassKg) / 835) * 0.045;

      const curvature = pt.kappa;
      const cornerCap = curvature < 0.004
        ? 95 * car.straightMult * massAdvantage
        : Math.max(34, (93 - curvature * 2550) * car.cornerMult * cmp.grip * massAdvantage);

      const ersBoost = car.ersMode === "DEPLOY" && car.battery > 0.05 ? 1.028 : car.ersMode === "HARVEST" ? 0.982 : 1.0;
      const paceBoost = car.paceOrder === "PUSH" ? 1.018 : car.paceOrder === "SAVE" ? 0.982 : 1.0;
      const flagMult = state.flag === "SC" ? 0.62 : state.flag === "VSC" ? 0.72 : state.flag === "YELLOW" ? 0.90 : 1.0;

      car.aeroState = "CLEAN";
      let targetSpeed = Math.min(95 * car.straightMult * massAdvantage, cornerCap) * ersBoost * paceBoost * flagMult;

      if (ahead && state.flag !== "GREEN") {
        const gapM = ahead.totalProgress - car.totalProgress;
        if (gapM > 0 && gapM < 18) targetSpeed = Math.min(targetSpeed, ahead.speed * 0.96);
      } else if (ahead && state.flag === "GREEN") {
        const gapM = ahead.totalProgress - car.totalProgress;
        if (gapM > 0 && gapM < 24) {
          car.aeroState = curvature < 0.005 ? "SLIPSTREAM" : "DIRTY_AIR";
          const canPass = (car.battle + (car.ersMode === "DEPLOY" ? 0.09 : 0) + (car.paceOrder === "PUSH" ? 0.06 : 0)) > (ahead.defense + 0.05);
          if (canPass && gapM < 20) {
            car.d += ((ahead.d >= 0 ? -pt.w * 0.26 : pt.w * 0.26) - car.d) * Math.min(1, 4 * dt);
            const riskBase = (1.1 - car.drivability) * 0.0012;
            if (Math.random() < (riskBase + (car.paceOrder === "PUSH" ? 0.0008 : 0.0002)) * dt) {
              car.dnf = true; car.dnfReason = "배틀 접촉 사고";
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

      car.speed += (targetSpeed - car.speed) * Math.min(1, 4.2 * dt);
      const durWearProtect = 0.85 + (1.0 - car.drivability) * 0.35;
      car.tyreFront = Math.max(0, car.tyreFront - (0.0008 * cmp.wear * durWearProtect / car.tireMgmt) * dt);
      car.tyreRear = Math.max(0, car.tyreRear - (0.00085 * cmp.wear * durWearProtect / car.tireMgmt) * dt);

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

      const ds = car.speed * dt;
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
        if (curLap === 1) {
          car.lap = 1;
          car.curLapStartTime = state.raceTime;
        } else {
          const lapTime = Number((state.raceTime - car.curLapStartTime).toFixed(2));
          car.curLapStartTime = state.raceTime;
          car.lapHistory.push(lapTime);
          car.fuelHistory.push(Number(car.fuelKg.toFixed(1)));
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
          } else { car.lap = curLap; }
        }
      }
    }
    state.raceTime += dt;
  }

  return {
    buildTrack, sampleAtS, pitLaneWorldPos, makeTyrePool, buildInitialState,
    queuePartBuild, queueEngineUpgrade, queueFacilityUpgrade, queueEngineerUpgrade, trainDriver,
    advanceDay, getOrderedCars, startRace, stepSimulation
  };
})();
