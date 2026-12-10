window.F1_DATA = {
  SAVE_KEY: "f1_manager_v20_save",
  COMPOUNDS: {
    S: { code: "S", name: "Soft", grip: 1.024, wear: 1.35, targetLaps: 10, optMin: 95, optMax: 108, warm: 1.35, cliff: 0.18 },
    M: { code: "M", name: "Medium", grip: 1.005, wear: 1.00, targetLaps: 16, optMin: 88, optMax: 102, warm: 1.00, cliff: 0.16 },
    H: { code: "H", name: "Hard", grip: 0.992, wear: 0.76, targetLaps: 22, optMin: 82, optMax: 96, warm: 0.72, cliff: 0.14 }
  },
  POINTS: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
  PARTS: [
    { key: "front_wing", name: "프론트 윙", cost: 4.0, days: 10, downstream: ["front_tyre", "intake", "sidepod", "floor"] },
    { key: "front_tyre", name: "프론트 서스펜션", cost: 3.3, days: 9, downstream: ["floor", "sidepod"] },
    { key: "intake", name: "중앙 흡기구", cost: 2.5, days: 8, downstream: ["sidepod", "shark_fin"] },
    { key: "sidepod", name: "사이드팟", cost: 4.2, days: 11, downstream: ["floor", "diffuser", "rear_wing"] },
    { key: "floor", name: "플로어", cost: 5.2, days: 13, downstream: ["diffuser", "rear_wing"] },
    { key: "shark_fin", name: "샤크핀/커버", cost: 2.1, days: 7, downstream: ["rear_wing"] },
    { key: "diffuser", name: "디퓨저", cost: 4.3, days: 11, downstream: ["rear_wing"] },
    { key: "rear_wing", name: "리어 윙", cost: 3.7, days: 10, downstream: [] }
  ],
  UPGRADES: {
    power: { name: "엔진 출력", cost: 5.2, days: 10, effect: "최고속도 +0.8%p" },
    eff: { name: "연소 효율", cost: 4.5, days: 9, effect: "연료 효율 계수 +0.015" },
    cool: { name: "라디에이터 코어", cost: 4.3, days: 9, effect: "엔진 냉각 계수 +0.020" },
    louvre: { name: "엔진 커버 루버", cost: 3.6, days: 7, effect: "냉각 +0.025 / 직선 속도 −0.2%p" },
    duct: { name: "냉각 덕트 최적화", cost: 4.8, days: 8, effect: "냉각 +0.012 / 직선 속도 +0.2%p" },
    brake: { name: "브레이크 패키지", cost: 4.6, days: 9, effect: "제동 감속 +1.25 m/s²" }
  },
  CIRCUITS: {
    suzuka: {
      lengthM: 5807,
      name: "스즈카 서킷", laps: 26, pitIn: 0.88, pitOut: 0.14, cornerDemand: 0.72,
      pts: [
        [-380, 90, 17.5], [-160, 85, 17.0], [-40, 55, 13.0], [40, -10, 13.0], [120, -65, 11.5],
        [230, -35, 14.0], [340, 45, 15.0], [360, 175, 10.5], [230, 220, 14.0], [90, 160, 14.0],
        [-50, 225, 10.0], [-210, 200, 16.0], [-360, 155, 16.5]
      ]
    },
    spa: {
      lengthM: 7004,
      name: "스파-프랑코르샹", laps: 22, pitIn: 0.86, pitOut: 0.15, cornerDemand: 0.62,
      pts: [
        [-360, 120, 18.0], [-250, 150, 11.5], [-180, 60, 13.0], [-120, -130, 18.5], [80, -150, 18.5],
        [260, -120, 12.0], [350, -30, 14.0], [320, 110, 13.0], [160, 170, 15.0], [-20, 130, 16.5],
        [-210, 175, 10.0], [-310, 110, 15.5]
      ]
    },
    monza: {
      lengthM: 5793,
      name: "몬자 서킷", laps: 28, pitIn: 0.87, pitOut: 0.15, cornerDemand: 0.36,
      pts: [
        [-380, -130, 18.5], [-80, -130, 18.5], [210, -130, 17.5], [330, -90, 10.0], [355, 40, 16.5],
        [270, 180, 13.0], [90, 210, 16.5], [-100, 195, 10.5], [-280, 140, 15.5], [-380, 10, 17.5]
      ]
    },
    monaco: {
      lengthM: 3337,
      name: "몬테카를로 시가지", laps: 32, pitIn: 0.89, pitOut: 0.12, cornerDemand: 0.84,
      pts: [
        [-310, 90, 13.0], [-260, -40, 9.5], [-140, -140, 10.0], [30, -150, 11.0], [190, -100, 9.0],
        [310, -20, 9.5], [290, 110, 12.5], [130, 150, 9.5], [-30, 120, 10.0], [-170, 175, 9.0], [-290, 140, 10.5]
      ]
    }
  },
  CALENDAR: [
    { round: 1, gp: "일본 GP", circuit: "suzuka", gap: 10 },
    { round: 2, gp: "벨기에 GP", circuit: "spa", gap: 14 },
    { round: 3, gp: "이탈리아 GP", circuit: "monza", gap: 14 },
    { round: 4, gp: "모나코 GP", circuit: "monaco", gap: 14 }
  ],
  ENGINES: {
    rossa: { name: "Rossa Works PU", power: 1.008, eff: 1.00, cool: 0.98 },
    brix:  { name: "Brixworth HPP", power: 1.009, eff: 1.03, cool: 1.02 },
    rbpt:  { name: "Red Bull Ford PU", power: 1.007, eff: 1.01, cool: 1.00 },
    viri:  { name: "Viry E-Tech PU", power: 0.998, eff: 1.00, cool: 0.99 },
    audi:  { name: "Neuburg Hybrid PU", power: 0.997, eff: 1.02, cool: 1.01 },
    cad:   { name: "GM Cadillac PU", power: 0.999, eff: 1.01, cool: 1.00 }
  },
  TEAMS_RAW: [
    ["fer", "Scuderia Rossa", "#ef4444", "rossa", 68, 0.91, 0.87, 0.76],
    ["mcl", "Papaya Racing", "#f97316", "brix", 66, 0.89, 0.92, 0.84],
    ["rbr", "Bull Charge", "#3b82f6", "rbpt", 67, 0.92, 0.90, 0.72],
    ["mer", "Silver Arrow", "#14b8a6", "brix", 64, 0.87, 0.85, 0.79],
    ["amr", "Emerald Works", "#22c55e", "brix", 58, 0.82, 0.83, 0.76],
    ["alp", "Azure Alpine", "#ec4899", "viri", 52, 0.79, 0.78, 0.74],
    ["wil", "Heritage Grove", "#38bdf8", "brix", 50, 0.85, 0.74, 0.71],
    ["rb",  "Faenza Bulls", "#818cf8", "rbpt", 48, 0.78, 0.79, 0.75],
    ["haa", "Apex Haas", "#eab308", "rossa", 45, 0.81, 0.72, 0.70],
    ["aud", "Four Rings", "#a855f7", "audi", 54, 0.77, 0.76, 0.80],
    ["cad", "Silverstar Cadillac", "#eab308", "cad", 60, 0.80, 0.78, 0.77]
  ],
  DRIVERS_RAW: [
    ["LEC", "C. Leclerc", "fer", 1, 91, 92, 93, 89, 93, 89, 84],
    ["HAM", "L. Hamilton", "fer", 2, 94, 91, 92, 95, 90, 92, 68],
    ["NOR", "L. Norris", "mcl", 1, 92, 89, 91, 92, 91, 87, 76],
    ["PIA", "O. Piastri", "mcl", 2, 91, 88, 89, 90, 90, 89, 62],
    ["VER", "M. Verstappen", "rbr", 1, 97, 96, 98, 94, 96, 95, 96],
    ["LAW", "L. Lawson", "rbr", 2, 83, 85, 82, 83, 84, 83, 58],
    ["RUS", "G. Russell", "mer", 1, 91, 88, 89, 89, 91, 88, 72],
    ["ANT", "K. Antonelli", "mer", 2, 82, 84, 85, 81, 88, 81, 78],
    ["ALO", "F. Alonso", "amr", 1, 95, 95, 96, 95, 96, 97, 82],
    ["STR", "L. Stroll", "amr", 2, 78, 80, 77, 81, 83, 79, 42],
    ["GAS", "P. Gasly", "alp", 1, 86, 86, 85, 86, 87, 85, 64],
    ["DOO", "J. Doohan", "alp", 2, 79, 78, 78, 80, 81, 78, 48],
    ["ALB", "A. Albon", "wil", 1, 87, 84, 88, 90, 86, 89, 70],
    ["SAI", "C. Sainz", "wil", 2, 92, 90, 91, 92, 89, 91, 65],
    ["TSU", "Y. Tsunoda", "rb", 1, 84, 88, 84, 82, 89, 84, 74],
    ["HAD", "I. Hadjar", "rb", 2, 80, 83, 81, 79, 84, 79, 68],
    ["OCO", "E. Ocon", "haa", 1, 85, 87, 84, 86, 85, 90, 55],
    ["BEA", "O. Bearman", "haa", 2, 81, 84, 83, 81, 85, 80, 70],
    ["HUL", "N. Hulkenberg", "aud", 1, 88, 85, 87, 88, 87, 88, 56],
    ["BOR", "G. Bortoleto", "aud", 2, 81, 82, 82, 83, 84, 81, 60],
    ["BOT", "V. Bottas", "cad", 1, 88, 83, 87, 89, 86, 87, 62],
    ["PER", "S. Perez", "cad", 2, 85, 86, 84, 90, 84, 88, 58]
  ]
};
