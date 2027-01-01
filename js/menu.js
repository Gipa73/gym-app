/* GymApp - Generatore del menù settimanale.
   Indicazioni generali, non mediche: con allergie gravi o patologie seguire il medico o il nutrizionista. */
(function () {
    'use strict';
    const { I, R, SUBS, CATEGORIES } = self.GymFoodData;

    const DIETS = { onnivoro: 'Onnivoro', pescetariano: 'Pescetariano', vegetariano: 'Vegetariano', vegano: 'Vegano' };
    // Allergeni e intolleranze: codice negli ingredienti
    const ALLERGENS = {
        glutine: ['Glutine (celiachia)', 'G'], lattosio: ['Lattosio (intolleranza)', 'T'], latte: ['Latte (allergia: anche senza lattosio)', 'D'],
        uova: ['Uova', 'E'], frutta_guscio: ['Frutta a guscio', 'N'], arachidi: ['Arachidi', 'P'], pesce: ['Pesce', 'F'],
        crostacei: ['Crostacei', 'S'], molluschi: ['Molluschi', 'K'], soia: ['Soia', 'Y'], sesamo: ['Sesamo', 'Z'],
        sedano: ['Sedano', 'C'], senape: ['Senape', 'U'], lupini: ['Lupini', 'L']
    };
    const SLOTS = {
        3: [['colazione', 'Colazione', 'c', 0.25], ['pranzo', 'Pranzo', 'p', 0.40], ['cena', 'Cena', 'p', 0.35]],
        4: [['colazione', 'Colazione', 'c', 0.22], ['pranzo', 'Pranzo', 'p', 0.35], ['spuntino', 'Spuntino', 's', 0.10], ['cena', 'Cena', 'p', 0.33]],
        5: [['colazione', 'Colazione', 'c', 0.20], ['spuntino1', 'Spuntino', 's', 0.10], ['pranzo', 'Pranzo', 'p', 0.30], ['spuntino2', 'Merenda', 's', 0.10], ['cena', 'Cena', 'p', 0.30]]
    };
    const DAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
    // Frequenze settimanali indicative (modello mediterraneo) per pranzi e cene
    const PROTEIN_TARGET = { pesce: 3, legumi: 4, bianca: 3, rossa: 1, uova: 2, formaggi: 1, altro: 1 };

    const info = id => I[id];
    const flags = id => (I[id] ? I[id][4] : '');
    const isStaple = id => flags(id).includes('*');
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    function forbidden(prefs) {
        const codes = new Set();
        (prefs.allergies || []).forEach(a => { if (ALLERGENS[a]) codes.add(ALLERGENS[a][1]); });
        const d = prefs.diet;
        if (d === 'vegano') ['M', 'W', 'F', 'S', 'K', 'D', 'E', 'H'].forEach(c => codes.add(c));
        if (d === 'vegetariano') ['M', 'W', 'F', 'S', 'K'].forEach(c => codes.add(c));
        if (d === 'pescetariano') ['M', 'W'].forEach(c => codes.add(c));
        return codes;
    }
    function avoidWords(prefs) {
        return String(prefs.avoid || '').split(/[,;\n]+/).map(w => norm(w).trim()).filter(w => w.length >= 3);
    }
    function allowedIngredient(id, codes, words) {
        const f = flags(id);
        for (const c of codes) if (f.includes(c)) return false;
        const name = norm(info(id)[0]);
        return !words.some(w => name.includes(w) || norm(id).includes(w));
    }

    // Come gli ingredienti compaiono nei nomi dei piatti, per aggiornare il nome dopo una sostituzione
    const NAME_WORDS = {
        pane_int: 'pane integrale', pasta_int: 'pasta integrale', pasta: 'pasta', couscous: 'cous cous', farro: 'farro',
        orzo: 'orzo', piadina: 'piadina', fette: 'fette biscottate', avena: 'avena', granola: 'granola', seitan: 'seitan',
        latte: 'latte', yogurt_greco: 'yogurt greco', yogurt: 'yogurt', mozzarella: 'mozzarella', feta: 'feta', ricotta: 'ricotta',
        fiocchi_latte: 'fiocchi di latte', miele: 'miele', burro_arachidi: 'burro d\'arachidi', noci: 'noci', mandorle: 'mandorl[ae]',
        hummus: 'hummus', edamame: 'edamame', bev_soia: 'bevanda di soia', yogurt_soia: 'yogurt di soia', tofu: 'tofu',
        piselli: 'piselli', parmigiano: 'parmigiano', spezie: 'cannella'
    };
    const SHORT = {
        pasta_sg: 'pasta senza glutine', pane_sg: 'pane senza glutine', gallette: 'gallette di riso', quinoa: 'quinoa',
        riso_int: 'riso integrale', avena_sg: 'avena senza glutine', tortilla_mais: 'tortilla di mais', tofu: 'tofu', ceci: 'ceci',
        latte_sl: 'latte senza lattosio', bev_soia: 'bevanda di soia', bev_riso: 'bevanda di riso', yogurt_sl: 'yogurt senza lattosio',
        yogurt_soia: 'yogurt di soia', mozzarella_sl: 'mozzarella senza lattosio', marmellata: 'marmellata', mandorle: 'mandorle',
        semi_zucca: 'semi di zucca', fagiolini: 'fagiolini'
    };
    function renameRecipe(name, subs, removed) {
        let n = name;
        subs.forEach(([from, to]) => {
            const w = NAME_WORDS[from];
            if (w && SHORT[to]) n = n.replace(new RegExp(`\\b${w}\\b`, 'i'), m => (m[0] === m[0].toUpperCase() ? SHORT[to].charAt(0).toUpperCase() + SHORT[to].slice(1) : SHORT[to]));
        });
        removed.forEach(id => {
            const w = NAME_WORDS[id];
            if (!w) return;
            n = n.replace(new RegExp(`, ([^,]+) e ${w}\\b`, 'i'), ' e $1')
                .replace(new RegExp(` (e|con) ${w}\\b`, 'i'), '')
                .replace(new RegExp(`, ${w}\\b`, 'i'), '');
        });
        return n;
    }

    // Adatta una ricetta alle restrizioni: sostituisce o toglie gli ingredienti non adatti
    function adapt(recipe, codes, words) {
        const out = [];
        const changes = [];
        const subs = [], removed = [];
        for (const [id, g] of recipe.ing) {
            if (allowedIngredient(id, codes, words)) { out.push([id, g]); continue; }
            const sub = (SUBS[id] || []).find(s => allowedIngredient(s, codes, words));
            if (sub) { out.push([sub, g]); subs.push([id, sub]); changes.push(`${info(sub)[0]} al posto di ${info(id)[0].toLowerCase()}`); continue; }
            if ((recipe.opt || []).includes(id)) { removed.push(id); changes.push(`senza ${info(id)[0].toLowerCase()}`); continue; }
            return null; // ingrediente essenziale non sostituibile
        }
        return { ing: out, changes, name: renameRecipe(recipe.n, subs, removed) };
    }

    function macros(ing) {
        return ing.reduce((t, [id, g]) => { const x = info(id); t.kcal += (x[2] * g) / 100; t.p += (x[3] * g) / 100; return t; }, { kcal: 0, p: 0 });
    }

    function proteinCategory(ing) {
        const has = f => ing.some(([id]) => flags(id).includes(f));
        if (has('F') || has('S') || has('K')) return 'pesce';
        if (has('M')) return 'rossa';
        if (has('W')) return 'bianca';
        if (ing.some(([id, g]) => id === 'uova' && g >= 100)) return 'uova';
        if (ing.some(([id]) => ['ceci', 'lenticchie', 'fagioli', 'tofu', 'seitan', 'edamame', 'piselli'].includes(id) && info(id))) return 'legumi';
        if (ing.some(([id, g]) => ['mozzarella', 'mozzarella_sl', 'feta', 'ricotta', 'parmigiano', 'fiocchi_latte'].includes(id) && g >= 25)) return 'formaggi';
        return 'altro';
    }

    // Fabbisogno: Mifflin-St Jeor x attività, corretto per obiettivo (correzioni prudenti)
    function computeTargets(profile) {
        const p = profile || {};
        const w = +p.weight || 0, h = +p.height || 0, a = +p.age || 0;
        const out = { kcal: null, protein: null, note: '' };
        if (w) {
            const [lo, hi] = p.goal === 'massa' || p.goal === 'forza' ? [1.6, 2.0] : p.goal === 'dimagrire' ? [1.6, 2.0] : [1.2, 1.6];
            // In sovrappeso le proteine si calcolano sul peso di riferimento (BMI 25), non su quello attuale
            const ref = h && w / Math.pow(h / 100, 2) > 27 ? 25 * Math.pow(h / 100, 2) : w;
            out.protein = Math.round((ref * (lo + hi)) / 2 / 5) * 5;
        }
        if (!(w && h && a && (p.sex === 'M' || p.sex === 'F'))) {
            out.note = 'Aggiungi altezza e sesso nella scheda per porzioni calcolate su di te: per ora uso porzioni standard.';
            return out;
        }
        const bmr = 10 * w + 6.25 * h - 5 * a + (p.sex === 'M' ? 5 : -161);
        const days = +p.days || 3;
        const activity = days <= 2 ? 1.375 : days <= 4 ? 1.45 : 1.55;
        let kcal = bmr * activity;
        const adj = { massa: p.body === 'magro' ? 0.15 : 0.10, forza: 0.05, tonificare: -0.05, dimagrire: -0.15 }[p.goal] || 0;
        if (a < 18) {
            out.note = 'Sotto i 18 anni non riduco le calorie: il menù copre il fabbisogno per crescere e allenarsi.';
        } else {
            kcal *= 1 + adj;
        }
        kcal = Math.max(kcal, bmr * 1.1); // mai sotto il metabolismo di base
        out.kcal = Math.round(kcal / 50) * 50;
        out.bmr = Math.round(bmr);
        return out;
    }

    function rng(seed) {
        let t = seed >>> 0;
        return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
    }

    function roundGrams(id, g) {
        const x = info(id);
        if (x[5]) return Math.max(x[5] / 2, Math.round(g / (x[5] / 2)) * (x[5] / 2)); // mezzi pezzi
        if (isStaple(id) && x[2] === 0) return g;
        if (g >= 100) return Math.round(g / 10) * 10;
        return Math.max(5, Math.round(g / 5) * 5);
    }

    function portion(candidate, targetKcal) {
        const base = macros(candidate.ing).kcal || 1;
        const factor = targetKcal ? Math.min(1.8, Math.max(0.6, targetKcal / base)) : 1;
        const ing = candidate.ing.map(([id, g]) => [id, roundGrams(id, id === 'olio' ? Math.min(g * factor, g * 1.3) : g * factor)]);
        const m = macros(ing);
        return { ing, kcal: Math.round(m.kcal), p: Math.round(m.p) };
    }

    function candidatesFor(type, prefs) {
        const codes = forbidden(prefs), words = avoidWords(prefs);
        const pantry = new Set(prefs.pantry || []);
        const fridge = prefs.mode === 'frigo';
        return R.filter(r => r.m === type).map(r => {
            const a = adapt(r, codes, words);
            if (!a) return null;
            const needed = a.ing.filter(([id]) => !isStaple(id));
            const missing = needed.filter(([id]) => !pantry.has(id)).map(([id]) => id);
            const coverage = needed.length ? (needed.length - missing.length) / needed.length : 1;
            return { id: r.id, n: a.name, ing: a.ing, changes: a.changes, cat: proteinCategory(a.ing), missing: fridge ? missing : [], coverage: fridge ? coverage : 1 };
        }).filter(Boolean);
    }

    // Integratori: calorie e proteine già coperte, tolte dagli obiettivi del cibo
    function applySupplements(menu, supplements, profile) {
        const S = self.GymSupplements;
        if (!S) return menu;
        menu.supp = S.dailyTotals(supplements || [], (profile || {}).days);
        menu.foodTargets = S.foodTargets(menu.targets, menu.supp);
        return menu;
    }

    function generateMenu(prefs, profile, seed, supplements) {
        const targets = computeTargets(profile);
        const tmp = applySupplements({ targets }, supplements, profile);
        const ft = tmp.foodTargets || targets;
        const slots = SLOTS[prefs.meals] || SLOTS[4];
        const random = rng(seed || Date.now());
        const pools = { c: candidatesFor('c', prefs), s: candidatesFor('s', prefs), p: candidatesFor('p', prefs) };
        const uses = {};
        const catCount = {};
        const days = DAYS.map(() => ({ meals: [] }));
        const needDensity = ft.protein && ft.kcal ? (ft.protein / ft.kcal) * 100 : (ft.protein ? 5 : 0);
        const problems = [];

        days.forEach((day, d) => {
            const todayIds = new Set();
            slots.forEach(([slot, label, type, share]) => {
                const pool = pools[type];
                if (!pool.length) { problems.push(type); return; }
                const maxUses = type === 'p' ? 2 : 3;
                const prevDay = d > 0 ? days[d - 1].meals.map(m => m.rid) : [];
                const scored = pool.map(c => {
                    let score = random() * 0.6;
                    if (needDensity) {                                    // avvicinati alle proteine che servono, senza esagerare
                        const m = macros(c.ing);
                        score -= Math.min(2, Math.abs((m.p / (m.kcal || 1)) * 100 - needDensity) * 0.35);
                    }
                    score += c.coverage * 3;                              // frigo: usa quello che hai
                    score -= (uses[c.id] || 0) * 1.2;                     // varietà
                    if (todayIds.has(c.id)) score -= 10;
                    if (prevDay.includes(c.id)) score -= 2;
                    if ((uses[c.id] || 0) >= maxUses) score -= 6;
                    if (type === 'p') {
                        const have = catCount[c.cat] || 0, want = PROTEIN_TARGET[c.cat] || 1;
                        score += have < want ? 0.8 : -0.9 * (have - want + 1);
                        const todayCats = day.meals.filter(m => m.type === 'p').map(m => m.cat);
                        if (todayCats.includes(c.cat)) score -= 0.7;      // pranzo e cena diversi
                    }
                    return [score, c];
                }).sort((a, b) => b[0] - a[0]);
                const choice = scored[0][1];
                uses[choice.id] = (uses[choice.id] || 0) + 1;
                todayIds.add(choice.id);
                if (type === 'p') catCount[choice.cat] = (catCount[choice.cat] || 0) + 1;
                day.meals.push({ slot, label, type, rid: choice.id, cat: choice.cat, share });
            });
        });
        const genSupp = tmp.supp ? { kcal: tmp.supp.kcal, p: tmp.supp.p } : { kcal: 0, p: 0 };
        return { createdAt: Date.now(), seed, prefs, targets, supp: tmp.supp, foodTargets: tmp.foodTargets, genSupp, days, problems: [...new Set(problems)] };
    }

    // Dettaglio di un pasto (porzioni ricalcolate ogni volta: così cambiando preferenze resta coerente)
    function mealDetail(menu, meal) {
        const pool = candidatesFor(meal.type, menu.prefs);
        const c = pool.find(x => x.id === meal.rid);
        if (!c) return null;
        const ft = menu.foodTargets || menu.targets;
        const target = ft.kcal ? ft.kcal * meal.share : null;
        const por = portion(c, target);
        return Object.assign({}, c, por);
    }

    function swapMeal(menu, dayIdx, mealIdx) {
        const meal = menu.days[dayIdx].meals[mealIdx];
        const pool = candidatesFor(meal.type, menu.prefs);
        const usedToday = new Set(menu.days[dayIdx].meals.map(m => m.rid));
        const weekUses = {};
        menu.days.forEach(d => d.meals.forEach(m => { weekUses[m.rid] = (weekUses[m.rid] || 0) + 1; }));
        const options = pool.filter(c => !usedToday.has(c.id))
            .sort((a, b) => (b.coverage - a.coverage) || ((weekUses[a.id] || 0) - (weekUses[b.id] || 0)) || (Math.random() - 0.5));
        if (!options.length) return false;
        const pick = options[Math.floor(Math.random() * Math.min(3, options.length))];
        Object.assign(meal, { rid: pick.id, cat: pick.cat });
        return true;
    }

    function shoppingList(menu) {
        const totals = {};
        menu.days.forEach(d => d.meals.forEach(m => {
            const det = mealDetail(menu, m);
            if (!det) return;
            det.ing.forEach(([id, g]) => { if (!isStaple(id)) totals[id] = (totals[id] || 0) + g; });
        }));
        const pantry = new Set(menu.prefs.pantry || []);
        const groups = {};
        Object.entries(totals).forEach(([id, g]) => {
            const x = info(id);
            const cat = x[1];
            (groups[cat] = groups[cat] || []).push({ id, name: x[0], qty: formatQty(id, g), have: menu.prefs.mode === 'frigo' && pantry.has(id) });
        });
        Object.values(groups).forEach(list => list.sort((a, b) => a.name.localeCompare(b.name, 'it')));
        return Object.keys(CATEGORIES).filter(c => groups[c]).map(c => ({ cat: c, label: CATEGORIES[c], items: groups[c] }));
    }

    function formatQty(id, g) {
        const x = info(id);
        if (x[5]) {
            const n = Math.round((g / x[5]) * 2) / 2;
            const PLURAL = { uovo: 'uova', mela: 'mele', banana: 'banane', arancia: 'arance', pera: 'pere', limone: 'limoni' };
            const word = n <= 1 ? x[6] : (PLURAL[x[6]] || x[6]);
            return `${String(n).replace('.', ',')} ${word}`;
        }
        if (g >= 1000) return `${String(Math.round(g / 100) / 10).replace('.', ',')} kg`;
        return `${Math.round(g)} g`;
    }

    function ingredientLine(id, g) {
        const x = info(id);
        if (isStaple(id) && x[2] === 0) return x[0];
        if (id === 'olio') return `${x[0]}: ${Math.round(g / 5) * 5 >= 10 ? Math.round(g / 10) + ' cucchiai' : '1 cucchiaino'} (${Math.round(g)} g)`;
        return `${x[0]}: ${formatQty(id, g)}`;
    }

    self.GymMenu = {
        generateMenu, applySupplements, mealDetail, swapMeal, shoppingList, computeTargets, ingredientLine, formatQty,
        DIETS, ALLERGENS, SLOTS, DAYS, CATEGORIES, INGREDIENTS: I, isStaple
    };
})();
