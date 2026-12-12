// data.js (v2.0) - Hợp đồng dữ liệu lõi cho 3Q Đấu Trí 9:16 (MVP)
// Lưu ý: Bản Sandbox MVP dùng tự do cả 12 tướng (field rarity dùng sẵn để mở rộng Gacha ở GĐ 1.5).

window.GAME_CONFIG = {
  MAX_RAGE: 4,
  RAGE_ON_ATTACK: 2,
  RAGE_ON_HIT: 1,
  MAX_TURNS: 20,
  MAX_TURNS_RULE: "higher_hp_percent",
  GRID_SLOTS: 6,
  FRONT_ROW: [0, 1, 2],
  BACK_ROW: [3, 4, 5],
  COLUMNS: [[0, 3], [1, 4], [2, 5]],
  CRIT_MULTIPLIER: 1.5
};

// Target vocabulary chuẩn:
// "enemy_front_single" | "enemy_front_all" | "enemy_back_all" | "enemy_all"
// "enemy_column" | "enemy_top2_hp" | "enemy_highest_atk"
// "ally_all" | "ally_front_all" | "ally_lowest_hp" | "self"

window.HEROES = [
  // === THỤC ===
  {
    id: "luu_bi", name: "Lưu Bị", faction: "thuc", role: "support", rarity: "SSR",
    hp: 1150, atk: 140, def: 95, spd: 102, crit: 0.10,
    skill: {
      name: "Nhân Đức", kind: "heal", damageMult: 0, target: "ally_all",
      effects: [
        { type: "heal", atkRatio: 0.85 },
        { type: "rage", amount: 1 }
      ]
    },
    comboId: "dao_vien_ket_nghia",
    quote: "Lấy nhân đức thu phục thiên hạ!"
  },
  {
    id: "quan_vu", name: "Quan Vũ", faction: "thuc", role: "dps", rarity: "SSR",
    hp: 1100, atk: 215, def: 90, spd: 105, crit: 0.22,
    skill: {
      name: "Thanh Long Yển Nguyệt", kind: "damage", damageMult: 1.50, target: "enemy_column",
      effects: [
        { type: "armor_break", amount: 0.30, duration: 2 }
      ]
    },
    comboId: "dao_vien_ket_nghia",
    quote: "Dưới đao Thanh Long, tất cả chỉ là cát bụi!"
  },
  {
    id: "gia_cat_luong", name: "Gia Cát Lượng", faction: "thuc", role: "control", rarity: "SSR",
    hp: 980, atk: 185, def: 80, spd: 112, crit: 0.15,
    skill: {
      name: "Bát Quái Trận", kind: "damage", damageMult: 0.95, target: "enemy_back_all",
      effects: [
        { type: "rage_drain", amount: 1 }
      ]
    },
    comboId: null,
    quote: "Thiên cơ đã định, lui binh còn kịp!"
  },

  // === NGỤY ===
  {
    id: "tao_thao", name: "Tào Tháo", faction: "nguy", role: "support", rarity: "SSR",
    hp: 1200, atk: 155, def: 105, spd: 104, crit: 0.12,
    skill: {
      name: "Ngụy Vũ Chi Uy", kind: "shield", damageMult: 0, target: "ally_all",
      effects: [
        { type: "shield", hpRatio: 0.20, source: "self_max_hp", duration: 2 }
      ]
    },
    comboId: "nguy_vu_quyet_chien",
    quote: "Thà ta phụ người, quyết không để người phụ ta!"
  },
  {
    id: "ha_hau_don", name: "Hạ Hầu Đôn", faction: "nguy", role: "tank", rarity: "SR",
    hp: 1420, atk: 150, def: 125, spd: 92, crit: 0.10,
    skill: {
      name: "Cương Liệt", kind: "damage", damageMult: 1.00, target: "enemy_front_all",
      effects: [
        { type: "counter_stance", counterAtkRatio: 0.60, duration: 1, applyTo: "self" }
      ]
    },
    comboId: "nguy_vu_quyet_chien",
    quote: "Xương máu này, hãy thử chém qua xem!"
  },
  {
    id: "quach_gia", name: "Quách Gia", faction: "nguy", role: "control", rarity: "SR",
    hp: 950, atk: 190, def: 78, spd: 110, crit: 0.15,
    skill: {
      name: "Di Kế Định Liêu", kind: "damage", damageMult: 0.90, target: "enemy_front_all",
      effects: [
        { type: "silence", chance: 0.50, duration: 1 }
      ]
    },
    comboId: null,
    quote: "Kế này ra tay, quân địch tất loạn!"
  },

  // === NGÔ ===
  {
    id: "ton_quyen", name: "Tôn Quyền", faction: "ngo", role: "tank", rarity: "SR",
    hp: 1320, atk: 155, def: 115, spd: 98, crit: 0.12,
    skill: {
      name: "Chế Hành", kind: "buff", damageMult: 0, target: "ally_front_all",
      effects: [
        { type: "buff_atk_def", atkRatio: 0.25, defRatio: 0.25, duration: 2 }
      ]
    },
    comboId: null,
    quote: "Giang Đông dễ thủ khó công!"
  },
  {
    id: "chu_du", name: "Chu Du", faction: "ngo", role: "dps", rarity: "SSR",
    hp: 1020, atk: 205, def: 82, spd: 108, crit: 0.18,
    skill: {
      name: "Hỏa Thiêu Xích Bích", kind: "damage", damageMult: 0.65, target: "enemy_all",
      effects: [
        { type: "burn", atkRatio: 0.25, duration: 2 }
      ]
    },
    comboId: "xich_bich_hoa_cong",
    quote: "Gió Đông đã nổi, thiêu rụi chiến thuyền!"
  },
  {
    id: "tieu_kieu", name: "Tiểu Kiều", faction: "ngo", role: "support", rarity: "SR",
    hp: 1000, atk: 135, def: 85, spd: 106, crit: 0.10,
    skill: {
      name: "Thiên Hương", kind: "heal", damageMult: 0, target: "ally_lowest_hp",
      effects: [
        { type: "heal", atkRatio: 1.60 },
        { type: "rage", amount: 1 }
      ]
    },
    comboId: "xich_bich_hoa_cong",
    quote: "Công Cẩn đừng lo, có thiếp trợ lực!"
  },

  // === QUẦN ===
  {
    id: "lu_bo", name: "Lữ Bố", faction: "quan", role: "dps", rarity: "SSR",
    hp: 1180, atk: 225, def: 88, spd: 109, crit: 0.25,
    skill: {
      name: "Vô Song Loạn Vũ", kind: "damage", damageMult: 2.05, target: "enemy_front_single",
      effects: [
        { type: "crit_chance", amount: 0.20, duration: 1, applyTo: "self", timing: "before_damage" }
      ]
    },
    comboId: "anh_hung_my_nhan",
    quote: "Thiên hạ anh hùng, ai dám địch lại ta!"
  },
  {
    id: "dieu_thuyen", name: "Điêu Thuyền", faction: "quan", role: "control", rarity: "SR",
    hp: 960, atk: 165, def: 80, spd: 115, crit: 0.12,
    skill: {
      name: "Bế Nguyệt", kind: "damage", damageMult: 1.45, target: "enemy_highest_atk",
      effects: [
        { type: "stun", chance: 0.75, duration: 1 }
      ]
    },
    comboId: "anh_hung_my_nhan",
    quote: "Ánh mắt này khiến anh hùng cũng phải khuất phục!"
  },
  {
    id: "hoa_da", name: "Hoa Đà", faction: "quan", role: "support", rarity: "SSR",
    hp: 1120, atk: 130, def: 92, spd: 96, crit: 0.10,
    skill: {
      name: "Thanh Nang Thư", kind: "heal", damageMult: 0, target: "ally_all",
      effects: [
        { type: "heal", atkRatio: 1.25 },
        { type: "cleanse" }
      ]
    },
    comboId: null,
    quote: "Còn một hơi thở, lão phu vẫn cứu được!"
  }
];

window.COMBOS = [
  {
    id: "dao_vien_ket_nghia", name: "Đào Viên Kết Nghĩa", pair: ["luu_bi", "quan_vu"],
    kind: "damage", damageMult: 1.80, target: "enemy_column",
    effects: [
      { type: "heal_pct_max_hp", ratio: 0.15, applyTo: "ally_all" }
    ]
  },
  {
    id: "nguy_vu_quyet_chien", name: "Ngụy Vũ Quyết Chiến", pair: ["tao_thao", "ha_hau_don"],
    kind: "damage", damageMult: 1.25, target: "enemy_front_all",
    effects: [
      { type: "shield", hpRatio: 0.20, source: "target_max_hp", duration: 2, applyTo: "ally_front_all" }
    ]
  },
  {
    id: "xich_bich_hoa_cong", name: "Xích Bích Hỏa Công", pair: ["chu_du", "tieu_kieu"],
    kind: "damage", damageMult: 0.85, target: "enemy_all",
    effects: [
      { type: "burn", atkRatio: 0.25, duration: 2 },
      { type: "rage", amount: 1, applyTo: "self" }
    ]
  },
  {
    id: "anh_hung_my_nhan", name: "Anh Hùng Mỹ Nhân", pair: ["lu_bo", "dieu_thuyen"],
    kind: "damage", damageMult: 1.85, target: "enemy_top2_hp",
    effects: [
      { type: "stun", chance: 0.60, duration: 1 }
    ]
  }
];

// Cẩm Nang gắn theo từng ô đội hình trong state của engine.js (không lưu equippedBy tĩnh ở đây)
window.STRATAGEMS = [
  {
    id: "tu_kham", name: "Cẩm Nang Tử Khâm", scope: "self",
    desc: "Khi tung chiêu, hồi 1 Nộ cho đồng minh mang Du Du (tối đa 1 lần/hiệp).",
    trigger: "on_skill_cast", oncePerTurn: true, pairWith: "du_du",
    effect: { type: "rage", amount: 1, applyTo: "ally_with_du_du" }
  },
  {
    id: "du_du", name: "Cẩm Nang Du Du", scope: "self",
    desc: "+15% sát thương kỹ năng; +1 Nộ đầu trận nếu có đồng minh mang Tử Khâm.",
    trigger: "passive_and_battle_start", oncePerTurn: true, pairWith: "tu_kham",
    effect: { type: "skill_damage_bonus", ratio: 0.15, startRageIfPaired: 1 }
  },
  {
    id: "vo_dich_thuan", name: "Vô Địch Thuẫn", scope: "self",
    desc: "Miễn nhiễm hoàn toàn 1 đòn sát thương đầu tiên nhận vào trong trận.",
    trigger: "on_receive_damage", maxTriggers: 1,
    effect: { type: "negate_damage" }
  },
  {
    id: "tram_mac", name: "Kế Trầm Mặc", scope: "self",
    desc: "Kỹ năng gây sát thương có 35% tỷ lệ gây Câm Lặng 1 hiệp.",
    trigger: "on_skill_hit", oncePerTurn: true,
    effect: { type: "silence", chance: 0.35, duration: 1 }
  },
  {
    id: "hut_mau", name: "Hấp Huyết Quyết", scope: "self",
    desc: "Hồi máu bằng 20% tổng sát thương gây ra.",
    trigger: "on_deal_damage", oncePerTurn: false,
    effect: { type: "lifesteal", ratio: 0.20 }
  },
  {
    id: "truy_kich", name: "Truy Kích Quyết", scope: "self",
    desc: "+30% sát thương lên mục tiêu đang dưới 35% HP (kiểm tra trước khi tính sát thương).",
    trigger: "before_damage", oncePerTurn: false,
    effect: { type: "execute_bonus", hpThreshold: 0.35, damageBonus: 0.30 }
  }
];
