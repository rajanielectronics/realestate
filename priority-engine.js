/**
 * M&MESTATE Priority Scoring, Ranking & Head-to-Head Land Comparison Engine
 * Evaluates every property across all user-defined priority categories + Smart Notes Analysis (Total: 100 pts).
 */
(function (global) {
  'use strict';

  const GUNTHA_PER_VIGHA = 23.5;
  const VAAR_PER_GUNTHA = 121.0;
  const GUNTHA_PER_ACRE = 40.0;

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function extractAreaAndRates(prop) {
    const guntha =
      Number(prop.land_area_guntha) ||
      (Number(prop.land_area_vigha) ? Number(prop.land_area_vigha) * GUNTHA_PER_VIGHA : 0) ||
      (Number(prop.land_area_acre) ? Number(prop.land_area_acre) * GUNTHA_PER_ACRE : 0) ||
      (Number(prop.land_area_sq_yard) ? Number(prop.land_area_sq_yard) / VAAR_PER_GUNTHA : 0) ||
      (Number(prop.area_sqft) ? Number(prop.area_sqft) / (VAAR_PER_GUNTHA * 9) : 0) ||
      0;

    const vigha = Number(prop.land_area_vigha) || (guntha > 0 ? round2(guntha / GUNTHA_PER_VIGHA) : 0);
    const vaar = Number(prop.land_area_sq_yard) || (guntha > 0 ? Math.round(guntha * VAAR_PER_GUNTHA) : 0);
    const acre = Number(prop.land_area_acre) || (guntha > 0 ? round2(guntha / GUNTHA_PER_ACRE) : 0);

    const totalPrice = Number(prop.total_price) || Number(prop.price) || 0;

    let ratePerGuntha = Number(prop.price_per_guntha) || 0;
    if (ratePerGuntha <= 0 && Number(prop.price_per_vigha) > 0) {
      ratePerGuntha = Number(prop.price_per_vigha) / GUNTHA_PER_VIGHA;
    }
    if (ratePerGuntha <= 0 && totalPrice > 0 && guntha > 0) {
      ratePerGuntha = totalPrice / guntha;
    }

    const ratePerVigha =
      Number(prop.price_per_vigha) > 0
        ? Number(prop.price_per_vigha)
        : ratePerGuntha > 0
          ? Math.round(ratePerGuntha * GUNTHA_PER_VIGHA)
          : 0;

    const ratePerVaar = ratePerGuntha > 0 ? Math.round(ratePerGuntha / VAAR_PER_GUNTHA) : 0;

    return {
      guntha: round2(guntha),
      vigha: round2(vigha),
      vaar: Math.round(vaar),
      acre: round2(acre),
      totalPrice: Math.round(totalPrice),
      ratePerGuntha: Math.round(ratePerGuntha),
      ratePerVigha: Math.round(ratePerVigha),
      ratePerVaar: Math.round(ratePerVaar)
    };
  }

  function score712Names(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    if (!low || low.includes('not known') || low.includes('unspecified')) {
      return { score: 0, max: 8, count: null, label: val || 'Not Specified' };
    }
    if (low.includes('more than 10')) {
      return { score: 0.5, max: 8, count: 11, label: val };
    }
    const match = low.match(/\d+/);
    if (match) {
      const n = parseInt(match[0], 10);
      if (n >= 1 && n <= 10) {
        const scale = [0, 8, 7, 6, 5, 4, 3, 2.5, 2, 1.5, 1];
        return { score: scale[n], max: 8, count: n, label: val };
      }
      return { score: 0.5, max: 8, count: n, label: val };
    }
    return { score: 0, max: 8, count: null, label: val || 'Not Specified' };
  }

  function scoreOldDocs(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    if (low.includes('yes') || val.includes('હા')) {
      return { score: 4, max: 4, label: 'Yes (Available)' };
    }
    if (low.includes('process') || val.includes('ચાલુ')) {
      return { score: 2, max: 4, label: 'In Process' };
    }
    if (low.includes('no') || val.includes('ના')) {
      return { score: 0, max: 4, label: 'No' };
    }
    return { score: 0, max: 4, label: val || 'Not Specified' };
  }

  function scoreLandType(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    // Priority: 1. N/A Land > 2. Agricultural Land
    if (!low || low.includes('not known') || low.includes('unspecified')) {
      return { score: 0, max: 6, tier: 3, label: 'Not Specified' };
    }
    if (low.includes('n/a') || low.includes('na land') || low.includes('non-agri') || val.includes('બિનખેતી')) {
      return { score: 6, max: 6, tier: 1, label: val };
    }
    if (low.includes('agri') || val.includes('ખેતી')) {
      return { score: 2.5, max: 6, tier: 2, label: val };
    }
    return { score: 0, max: 6, tier: 3, label: val };
  }

  function scoreGovRecord(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    // Priority: 1. Old Sharat (જૂની શરત) > 2. New Sharat (નવી શરત) > 3. Not Knowing
    if (!low || low.includes('not know') || low.includes('unspecified') || val.includes('માહિતી નથી')) {
      return { score: 0, max: 5, tier: 3, label: val || 'Not Knowing (માહિતી નથી)' };
    }
    if (low.includes('old') || val.includes('જૂની')) {
      return { score: 5, max: 5, tier: 1, label: val };
    }
    if (low.includes('new') || val.includes('નવી')) {
      return { score: 2, max: 5, tier: 2, label: val };
    }
    return { score: 0, max: 5, tier: 3, label: val };
  }

  function scoreRoadType(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    // Priority: 1. Highway, 2. Cemented, 3. Damar, 4. Rough
    if (low.includes('highway') || val.includes('હાઈવે')) {
      return { score: 10, max: 10, tier: 1, label: val };
    }
    if (low.includes('cement') || val.includes('સીસી') || val.includes('સિમેન્ટ')) {
      return { score: 7.5, max: 10, tier: 2, label: val };
    }
    if (low.includes('damar') || val.includes('ડામર')) {
      return { score: 5, max: 10, tier: 3, label: val };
    }
    if (low.includes('rough') || val.includes('કાચો')) {
      return { score: 2, max: 10, tier: 4, label: val };
    }
    return { score: 0, max: 10, tier: 5, label: val || 'Not Specified' };
  }

  function scoreFrontWidth(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    // Priority: 1. Wide, 2. Narrow
    if (low.includes('wide') || val.includes('મોટો') || val.includes('પહોળો')) {
      return { score: 5, max: 5, label: val };
    }
    if (low.includes('narrow') || val.includes('સાંકડો')) {
      return { score: 1.5, max: 5, label: val };
    }
    return { score: 0, max: 5, label: val || 'Not Specified' };
  }

  function scoreNearestPop(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    // Priority: Closest / nearest population gets highest score
    if (!low || low.includes('not specified')) {
      return { score: 0, max: 7, km: 999, label: 'Not Specified' };
    }
    if (low.includes('< 1') || low.includes('<1') || val.includes('ઓછું')) {
      return { score: 7, max: 7, km: 0.5, label: val };
    }
    if (low.includes('15+')) {
      return { score: 1, max: 7, km: 18, label: val };
    }
    const match = low.match(/\d+(\.\d+)?/);
    if (match) {
      const km = parseFloat(match[0]);
      const pts = Math.max(1, round2(7 - km * 0.4));
      return { score: pts, max: 7, km: km, label: val };
    }
    return { score: 0, max: 7, km: 999, label: val };
  }

  function scoreRoadHeight(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    // Priority: 1. Below Land, 2. Same Level, 3. Above Land
    if (low.includes('below') || val.includes('નીચો')) {
      return { score: 7, max: 7, tier: 1, label: val };
    }
    if (low.includes('same') || val.includes('સરખા')) {
      return { score: 4.5, max: 7, tier: 2, label: val };
    }
    if (low.includes('above') || val.includes('ઊંચો')) {
      return { score: 2, max: 7, tier: 3, label: val };
    }
    return { score: 0, max: 7, tier: 4, label: val || 'Not Specified' };
  }

  function scoreYesNo(raw, maxPts) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    if (low.includes('yes') || val.includes('હા')) {
      return { score: maxPts, max: maxPts, isYes: true, label: val };
    }
    if (low.includes('no') || val.includes('ના')) {
      return { score: 0, max: maxPts, isYes: false, label: val };
    }
    return { score: 0, max: maxPts, isYes: false, label: val || 'Not Specified' };
  }

  function scoreMuslimPopDistance(raw) {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    // Priority: Farthest / None gets highest score
    if (!low || low.includes('none') || val.includes('નથી')) {
      return { score: 5, max: 5, km: 999, label: val || 'None (નથી)' };
    }
    if (low.includes('10+')) {
      return { score: 4.5, max: 5, km: 15, label: val };
    }
    const match = low.match(/\d+(\.\d+)?/);
    if (match) {
      const km = parseFloat(match[0]);
      const pts = round2(Math.min(4.2, 0.2 + km * 0.4));
      return { score: pts, max: 5, km: km, label: val };
    }
    return { score: 2.5, max: 5, km: 5, label: val };
  }

  function scoreWaterFacilities(rawFacilities) {
    let arr = [];
    if (Array.isArray(rawFacilities)) {
      arr = rawFacilities;
    } else if (typeof rawFacilities === 'string' && rawFacilities.trim()) {
      arr = rawFacilities.split(',').map(s => s.trim());
    }

    const valid = arr.filter(item => {
      const s = String(item || '').trim().toLowerCase();
      return s && !s.includes('none') && !s.includes('કોઈ નહીં');
    });

    const count = valid.length;
    const scale = [0, 2, 3.5, 4.8, 5.5, 6];
    const pts = scale[Math.min(count, scale.length - 1)];

    return {
      score: pts,
      max: 6,
      count: count,
      sources: valid,
      label: count > 0 ? `${count} (${valid.map(v => String(v).split(' ')[0]).join(', ')})` : 'None'
    };
  }

  function matchesWithoutNegation(lowText, regex) {
    const match = regex.exec(lowText);
    if (!match) return false;
    const before = lowText.slice(Math.max(0, match.index - 20), match.index);
    return !/\b(no|without|free of|zero|not)\s+$/.test(before);
  }

  const POSITIVE_NOTE_RULES = [
    {
      id: 'trees',
      icon: '🌳',
      tag: 'Mango / Fruit Trees',
      delta: 2.0,
      pattern: /\b(mango|mangoes|chikoo|coconut|guava|orchard|fruit tree|fruit trees|trees|plantation|wadi|amba|kheti bag)\b|આંબા|વાડી|ઝાડ/i
    },
    {
      id: 'waterfront',
      icon: '🌊',
      tag: 'Lake / Beach / Waterfront',
      delta: 2.0,
      pattern: /\b(lake|pond|talav|river|beach|sea\s*view|dandi beach|waterfront|canal touch|dam)\b|તળાવ|દરિયા|બીચ|નદી/i
    },
    {
      id: 'multiroad',
      icon: '🛣️',
      tag: '3-Way / Multi-Side / Corner Road',
      delta: 2.0,
      pattern: /\b(3\s*-?\s*way|three\s*-?\s*way|2\s*-?\s*way|two\s*-?\s*way|3\s*road|two\s*road|double\s*road|two\s*side\s*road|one\s*side\s*village\s*road|fornt\s*road\s*touch|front\s*road\s*touch|corner\s*plot|corner\s*land|junction|char\s*rasta|tran\s*rasta)\b|ત્રણ રસ્તા|બે રસ્તા|કોર્નર/i
    },
    {
      id: 'proximity',
      icon: '📍',
      tag: 'Prime Location / Attached Land',
      delta: 1.5,
      pattern: /\b(gam\s*taleti|village\s*touch|attached\s*\d*\s*vigha|extra\s*land|main\s*road|50\s*m\s*from|highway\s*near|market|school|hospital|temple|commercial\s*zone|industrial\s*zone|growth\s*zone)\b|ગામ તળેટી|મેઈન રોડ/i
    },
    {
      id: 'setup',
      icon: '✨',
      tag: 'Farm / Cleaned / Title Perks',
      delta: 1.0,
      pattern: /\b(farm\s*base|for\s*farm|na\s*land|clear\s*title|land\s*to\s*be\s*cleaned|sweet\s*water|fertile|level\s*land|square\s*plot|drip|shed|compound|gate|no\s*high\s*tension)\b/i
    }
  ];

  const NEGATIVE_NOTE_RULES = [
    {
      id: 'htline',
      icon: '⚡',
      tag: 'High-Tension Wire / Tower',
      delta: -3.0,
      pattern: /\b(high\s*-?\s*tension|ht\s*line|tower\s*wire|electric\s*tower|pylon|overhead\s*wire|11kv|66kv|132kv|220kv)\b|હાઈ\s*ટેન્શન|વીજ\s*થાંભલા/i
    },
    {
      id: 'nuisance',
      icon: '⚠️',
      tag: 'Dog Shelter / Unwanted Neighbor',
      delta: -2.5,
      pattern: /\b(dog\s*shalter|dog\s*shelter|dog\s*caretaker|kabristan|crematorium|smashan|garbage|dumping|slum|drain|gutter|nala|bad\s*smell|poultry)\b|સ્મશાન|કચરો/i
    },
    {
      id: 'legalrisk',
      icon: '⚖️',
      tag: 'Dispute / Litigation Risk',
      delta: -3.0,
      pattern: /\b(dispute|litigation|court\s*case|stay\s*order|encroach|encroachment|illegal\s*possession|kaccha\s*claim)\b|વિવાદ|કોર્ટ\s*કેસ/i
    },
    {
      id: 'accessfriction',
      icon: '🚧',
      tag: 'Narrow Approach / Terrain Issue',
      delta: -1.0,
      pattern: /\b(narrow\s*space|narrow\s*road|landlocked|no\s*road|flood|water\s*logging|low\s*lying|rocky)\b/i
    }
  ];

  /**
   * Analyzes free-text property remarks ("Other Information / Notes") for value-adding perks and risks.
   * Starts at a neutral baseline of 5/10 so properties without special notes aren't unfairly penalized.
   */
  function analyzePropertyNotes(rawText) {
    const text = String(rawText || '').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim();
    const low = text.toLowerCase();

    if (!text) {
      return {
        score: 5,
        max: 10,
        positives: [],
        negatives: [],
        label: 'No extra notes (Baseline 5/10)'
      };
    }

    let score = 5;
    const positives = [];
    const negatives = [];

    POSITIVE_NOTE_RULES.forEach(rule => {
      if (matchesWithoutNegation(low, rule.pattern)) {
        score += rule.delta;
        positives.push({ icon: rule.icon, tag: rule.tag, delta: `+${rule.delta}` });
      }
    });

    NEGATIVE_NOTE_RULES.forEach(rule => {
      if (matchesWithoutNegation(low, rule.pattern)) {
        score += rule.delta;
        negatives.push({ icon: rule.icon, tag: rule.tag, delta: `${rule.delta}` });
      }
    });

    const clamped = round2(Math.max(0, Math.min(10, score)));
    const tags = [
      ...positives.map(p => `${p.icon} ${p.tag} (${p.delta})`),
      ...negatives.map(n => `${n.icon} ${n.tag} (${n.delta})`)
    ];

    return {
      score: clamped,
      max: 10,
      positives: positives,
      negatives: negatives,
      label: tags.length > 0 ? tags.join(' • ') : 'Standard Remarks (5/10)'
    };
  }

  function computeCatalogBaselines(propertiesList) {
    const list = Array.isArray(propertiesList) ? propertiesList : [];
    const metricsList = list.map(extractAreaAndRates);

    const validRates = metricsList.map(m => m.ratePerGuntha).filter(r => r > 0);
    const validAreas = metricsList.map(m => m.guntha).filter(a => a > 0);

    return {
      minRate: validRates.length > 0 ? Math.min.apply(null, validRates) : 0,
      maxRate: validRates.length > 0 ? Math.max.apply(null, validRates) : 0,
      maxArea: validAreas.length > 0 ? Math.max.apply(null, validAreas) : 0
    };
  }

  function evaluateProperty(prop, baselines) {
    const base = baselines || { minRate: 0, maxRate: 0, maxArea: 0 };
    const metrics = extractAreaAndRates(prop || {});

    // 1. Price & Area Value (Max 17 pts = 11 cheaper rate + 6 larger area)
    const rateScore =
      metrics.ratePerGuntha > 0 && base.minRate > 0
        ? round2(11 * (base.minRate / metrics.ratePerGuntha))
        : 0;

    const areaScore =
      metrics.guntha > 0 && base.maxArea > 0
        ? round2(6 * (metrics.guntha / base.maxArea))
        : 0;

    const priceValueScore = round2(rateScore + areaScore);

    // 2. Legal, 7/12, Land Type & Gov. Record Upp. (Total 23 pts)
    const cLandType = scoreLandType(prop.land_type);
    const cGovRecord = scoreGovRecord(prop.gov_record_type);
    const c712 = score712Names(prop.names_in_7_12);
    const cOldDocs = scoreOldDocs(prop.old_documents_available);

    // 3..10. Physical, Road & Facilities (Total 50 pts)
    const cRoadType = scoreRoadType(prop.road_type);
    const cFrontWidth = scoreFrontWidth(prop.front_face_width);
    const cNearestPop = scoreNearestPop(prop.nearest_population);
    const cRoadHeight = scoreRoadHeight(prop.road_height_from_land);
    const cFencing = scoreYesNo(prop.fencing, 5);
    const cLight = scoreYesNo(prop.light_electricity, 5);
    const cMuslimPop = scoreMuslimPopDistance(prop.nearest_muslim_population);
    const cWater = scoreWaterFacilities(prop.water_facilities);

    // 11. Other Info / Smart Notes Analysis (Max 10 pts, neutral baseline 5)
    const notesCombined = [
      prop.description || '',
      Array.isArray(prop.amenities) ? prop.amenities.join(' ') : (prop.amenities || '')
    ].join(' ');
    const cNotes = analyzePropertyNotes(notesCombined);

    const totalScore = round2(
      priceValueScore +
      cLandType.score +
      cGovRecord.score +
      c712.score +
      cOldDocs.score +
      cRoadType.score +
      cFrontWidth.score +
      cNearestPop.score +
      cRoadHeight.score +
      cFencing.score +
      cLight.score +
      cMuslimPop.score +
      cWater.score +
      cNotes.score
    );

    const highlights = [];
    if (rateScore >= 9 && metrics.ratePerGuntha > 0) highlights.push('Best Rate Value');
    if (cLandType.tier === 1) highlights.push('N/A Land');
    if (cGovRecord.tier === 1) highlights.push('Old Sharat');
    if (c712.count === 1) highlights.push('1 Name 7/12');
    if (cRoadType.tier === 1) highlights.push('Highway Touch');
    if (cRoadHeight.tier === 1) highlights.push('Road Below Land');
    cNotes.positives.slice(0, 2).forEach(p => highlights.push(p.tag));

    return {
      totalScore: totalScore,
      maxScore: 100,
      matchPercent: Math.round(totalScore),
      metrics: metrics,
      highlights: highlights,
      breakdown: {
        priceValue: {
          title: 'Price & Area Value (સસ્તો ભાવ + વધુ જમીન)',
          score: priceValueScore,
          max: 17,
          rateScore: rateScore,
          areaScore: areaScore,
          label: metrics.ratePerGuntha > 0
            ? `₹${metrics.ratePerGuntha.toLocaleString('en-IN')}/Guntha • ${metrics.guntha} Guntha`
            : 'Price Not Set'
        },
        landType: { title: 'Land Type (N/A > Agricultural)', ...cLandType },
        govRecord: { title: 'Gov. Record Upp. (Old > New Sharat)', ...cGovRecord },
        names712: { title: 'Names in 7/12 (ઓછા નામ)', ...c712 },
        oldDocs: { title: 'Old Documents (જૂના દસ્તાવેજ)', ...cOldDocs },
        roadType: { title: 'Road Type (હાઈવે > સીસી > ડામર)', ...cRoadType },
        frontWidth: { title: 'Front Width (મોટો મોઢો)', ...cFrontWidth },
        nearestPop: { title: 'Nearest Population (નજીકની વસ્તી)', ...cNearestPop },
        roadHeight: { title: 'Road Height Level (નીચો રોડ શ્રેષ્ઠ)', ...cRoadHeight },
        fencing: { title: 'Fencing (તાર ફેન્સિંગ)', ...cFencing },
        light: { title: 'Light / Electricity (વીજળી)', ...cLight },
        muslimPop: { title: 'Nearest Muslim Population (દૂર હોય તે શ્રેષ્ઠ)', ...cMuslimPop },
        water: { title: 'Water Facilities (વધુ પાણી સ્ત્રોત)', ...cWater },
        notesAnalysis: { title: 'Other Info / Smart Notes (વધારાની વિગતો)', ...cNotes }
      }
    };
  }

  function rankProperties(propertiesList) {
    const list = Array.isArray(propertiesList) ? propertiesList : [];
    const baselines = computeCatalogBaselines(list);

    const enriched = list.map(prop => ({
      prop: prop,
      priority: evaluateProperty(prop, baselines)
    }));

    enriched.sort((a, b) => {
      if (b.priority.totalScore !== a.priority.totalScore) {
        return b.priority.totalScore - a.priority.totalScore;
      }
      const rateA = a.priority.metrics.ratePerGuntha || Infinity;
      const rateB = b.priority.metrics.ratePerGuntha || Infinity;
      if (rateA !== rateB) return rateA - rateB;
      return b.priority.metrics.guntha - a.priority.metrics.guntha;
    });

    enriched.forEach((item, index) => {
      item.priority.rank = index + 1;
      item.priority.isTopChoice = index === 0 && list.length > 0;
    });

    return enriched;
  }

  function compareTwoLands(propA, propB) {
    if (!propA || !propB) return null;

    const pairBaselines = computeCatalogBaselines([propA, propB]);
    const evalA = evaluateProperty(propA, pairBaselines);
    const evalB = evaluateProperty(propB, pairBaselines);

    const rows = [
      {
        key: 'ratePerUnit',
        category: '1A. Unit Price Rate (જમીન ભાવ)',
        rule: 'Cheaper per Guntha / Vigha / Sq. Yard wins',
        valA: evalA.metrics.ratePerGuntha > 0
          ? `₹${evalA.metrics.ratePerGuntha.toLocaleString('en-IN')}/Guntha`
          : 'Not Set',
        subA: evalA.metrics.ratePerGuntha > 0
          ? `₹${evalA.metrics.ratePerVigha.toLocaleString('en-IN')}/Vigha • ₹${evalA.metrics.ratePerVaar.toLocaleString('en-IN')}/Sq.Yd`
          : '',
        valB: evalB.metrics.ratePerGuntha > 0
          ? `₹${evalB.metrics.ratePerGuntha.toLocaleString('en-IN')}/Guntha`
          : 'Not Set',
        subB: evalB.metrics.ratePerGuntha > 0
          ? `₹${evalB.metrics.ratePerVigha.toLocaleString('en-IN')}/Vigha • ₹${evalB.metrics.ratePerVaar.toLocaleString('en-IN')}/Sq.Yd`
          : '',
        scoreA: evalA.breakdown.priceValue.rateScore,
        scoreB: evalB.breakdown.priceValue.rateScore,
        max: 11
      },
      {
        key: 'landArea',
        category: '1B. Land Area & Total Value (જમીનનું માપ)',
        rule: 'Larger land area gets higher priority',
        valA: `${evalA.metrics.vigha} Vigha (${evalA.metrics.guntha} Guntha)`,
        subA: `${evalA.metrics.vaar.toLocaleString('en-IN')} Sq.Yd • Total ₹${evalA.metrics.totalPrice.toLocaleString('en-IN')}`,
        valB: `${evalB.metrics.vigha} Vigha (${evalB.metrics.guntha} Guntha)`,
        subB: `${evalB.metrics.vaar.toLocaleString('en-IN')} Sq.Yd • Total ₹${evalB.metrics.totalPrice.toLocaleString('en-IN')}`,
        scoreA: evalA.breakdown.priceValue.areaScore,
        scoreB: evalB.breakdown.priceValue.areaScore,
        max: 6
      },
      {
        key: 'landType',
        category: '2A. Land Type (જમીનનો પ્રકાર)',
        rule: '1. N/A Land > 2. Agricultural Land',
        valA: evalA.breakdown.landType.label,
        valB: evalB.breakdown.landType.label,
        scoreA: evalA.breakdown.landType.score,
        scoreB: evalB.breakdown.landType.score,
        max: 6
      },
      {
        key: 'govRecord',
        category: '2B. Gov. Record Upp. (સરકારી શરત)',
        rule: '1. Old Sharat (જૂની શરત) > 2. New Sharat > 3. Not Knowing',
        valA: evalA.breakdown.govRecord.label,
        valB: evalB.breakdown.govRecord.label,
        scoreA: evalA.breakdown.govRecord.score,
        scoreB: evalB.breakdown.govRecord.score,
        max: 5
      },
      {
        key: 'names712',
        category: '2C. Names in 7/12 (૭/૧૨ માં નામ)',
        rule: 'Fewer names in 7/12 prioritized first',
        valA: evalA.breakdown.names712.label,
        valB: evalB.breakdown.names712.label,
        scoreA: evalA.breakdown.names712.score,
        scoreB: evalB.breakdown.names712.score,
        max: 8
      },
      {
        key: 'oldDocs',
        category: '2D. Old Documents (જૂના દસ્તાવેજ)',
        rule: 'Old documents available prioritized first',
        valA: evalA.breakdown.oldDocs.label,
        valB: evalB.breakdown.oldDocs.label,
        scoreA: evalA.breakdown.oldDocs.score,
        scoreB: evalB.breakdown.oldDocs.score,
        max: 4
      },
      {
        key: 'roadType',
        category: '3. Road Type (રસ્તાનો પ્રકાર)',
        rule: '1. Highway > 2. Cemented > 3. Damar > 4. Rough',
        valA: evalA.breakdown.roadType.label,
        valB: evalB.breakdown.roadType.label,
        scoreA: evalA.breakdown.roadType.score,
        scoreB: evalB.breakdown.roadType.score,
        max: 10
      },
      {
        key: 'frontWidth',
        category: '4. Front Width (મોઢું)',
        rule: '1. Wide > 2. Narrow',
        valA: evalA.breakdown.frontWidth.label,
        valB: evalB.breakdown.frontWidth.label,
        scoreA: evalA.breakdown.frontWidth.score,
        scoreB: evalB.breakdown.frontWidth.score,
        max: 5
      },
      {
        key: 'nearestPop',
        category: '5. Nearest Population (નજીકની વસ્તી)',
        rule: 'Closer distance to population prioritized',
        valA: evalA.breakdown.nearestPop.label,
        valB: evalB.breakdown.nearestPop.label,
        scoreA: evalA.breakdown.nearestPop.score,
        scoreB: evalB.breakdown.nearestPop.score,
        max: 7
      },
      {
        key: 'roadHeight',
        category: '6. Road Height Level (રોડ લેવલ)',
        rule: '1. Below Land > 2. Same Level > 3. Above Land',
        valA: evalA.breakdown.roadHeight.label,
        valB: evalB.breakdown.roadHeight.label,
        scoreA: evalA.breakdown.roadHeight.score,
        scoreB: evalB.breakdown.roadHeight.score,
        max: 7
      },
      {
        key: 'fencing',
        category: '7. Fencing (તાર ફેન્સિંગ)',
        rule: '1. Yes > 2. No',
        valA: evalA.breakdown.fencing.label,
        valB: evalB.breakdown.fencing.label,
        scoreA: evalA.breakdown.fencing.score,
        scoreB: evalB.breakdown.fencing.score,
        max: 5
      },
      {
        key: 'light',
        category: '8. Light / Electricity (વીજળી)',
        rule: '1. Yes > 2. No',
        valA: evalA.breakdown.light.label,
        valB: evalB.breakdown.light.label,
        scoreA: evalA.breakdown.light.score,
        scoreB: evalB.breakdown.light.score,
        max: 5
      },
      {
        key: 'muslimPop',
        category: '9. Nearest Muslim Population',
        rule: 'Farthest / None prioritized first',
        valA: evalA.breakdown.muslimPop.label,
        valB: evalB.breakdown.muslimPop.label,
        scoreA: evalA.breakdown.muslimPop.score,
        scoreB: evalB.breakdown.muslimPop.score,
        max: 5
      },
      {
        key: 'water',
        category: '10. Water Facilities (પાણીની સગવડ)',
        rule: 'More water facilities prioritized first',
        valA: evalA.breakdown.water.label,
        valB: evalB.breakdown.water.label,
        scoreA: evalA.breakdown.water.score,
        scoreB: evalB.breakdown.water.score,
        max: 6
      },
      {
        key: 'notesAnalysis',
        category: '11. Other Info & Remarks Value (વધારાની વિગતો)',
        rule: 'Trees, Lake/Beach, Multi-Road (+); Towers, Shelters, Disputes (-)',
        valA: evalA.breakdown.notesAnalysis.label,
        subA: propA.description ? propA.description.slice(0, 90) : '',
        valB: evalB.breakdown.notesAnalysis.label,
        subB: propB.description ? propB.description.slice(0, 90) : '',
        scoreA: evalA.breakdown.notesAnalysis.score,
        scoreB: evalB.breakdown.notesAnalysis.score,
        max: 10
      }
    ];

    let winsA = 0;
    let winsB = 0;
    let ties = 0;
    const reasonsA = [];
    const reasonsB = [];

    rows.forEach(r => {
      if (Math.abs(r.scoreA - r.scoreB) < 0.01) {
        r.winner = 'tie';
        ties++;
      } else if (r.scoreA > r.scoreB) {
        r.winner = 'A';
        winsA++;
        reasonsA.push(r.category.replace(/^\d+[A-D]?\.\s*/, '').split(' (')[0]);
      } else {
        r.winner = 'B';
        winsB++;
        reasonsB.push(r.category.replace(/^\d+[A-D]?\.\s*/, '').split(' (')[0]);
      }
    });

    let overallWinner = 'tie';
    if (Math.abs(evalA.totalScore - evalB.totalScore) >= 0.01) {
      overallWinner = evalA.totalScore > evalB.totalScore ? 'A' : 'B';
    } else if (winsA !== winsB) {
      overallWinner = winsA > winsB ? 'A' : 'B';
    }

    return {
      evalA: evalA,
      evalB: evalB,
      rows: rows,
      winsA: winsA,
      winsB: winsB,
      ties: ties,
      reasonsA: reasonsA,
      reasonsB: reasonsB,
      overallWinner: overallWinner,
      winnerProp: overallWinner === 'A' ? propA : overallWinner === 'B' ? propB : null
    };
  }

  global.EstatePriority = {
    extractAreaAndRates: extractAreaAndRates,
    analyzePropertyNotes: analyzePropertyNotes,
    evaluateProperty: evaluateProperty,
    rankProperties: rankProperties,
    compareTwoLands: compareTwoLands
  };
})(window);
