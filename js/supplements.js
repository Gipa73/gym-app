/* GymApp - Integratori: catalogo, totali giornalieri e controlli.
   I valori predefiniti sono tipici: si correggono con quelli dell'etichetta.
   Limiti di sicurezza: EFSA (caffeina 400 mg/giorno e 200 mg a dose negli adulti; 200 mg/giorno in gravidanza;
   3 mg/kg negli adolescenti; vitamina D 100 µg/giorno; magnesio da integratori 250 mg/giorno).
   L'app non suggerisce dosi: registra quello che la persona usa già. */
(function () {
    'use strict';

    // id: nome, unità della porzione, quantità per porzione, kcal e proteine per porzione, campi extra, allergeni, nota
    const CATALOG = {
        whey: { n: 'Proteine del siero (whey)', unit: 'g', qty: 30, kcal: 120, p: 24, allergens: 'DT', icon: '🥤', note: 'Contiene latte. Le "isolate" hanno pochissimo lattosio, ma non sono adatte a chi è allergico al latte.' },
        caseina: { n: 'Caseina', unit: 'g', qty: 30, kcal: 110, p: 24, allergens: 'DT', icon: '🥤', note: 'Proteina del latte a lento assorbimento.' },
        veg_protein: { n: 'Proteine vegetali (pisello, riso, soia)', unit: 'g', qty: 30, kcal: 115, p: 21, allergens: '', icon: '🌱', note: 'Controlla in etichetta se contengono soia.' },
        gainer: { n: 'Gainer (aumento di peso)', unit: 'g', qty: 100, kcal: 380, p: 20, allergens: 'DTG', icon: '🥤', note: 'Molte calorie soprattutto da zuccheri: conta come un pasto.' },
        barretta: { n: 'Barretta proteica', unit: 'pz', qty: 1, kcal: 210, p: 20, allergens: 'DTN', icon: '🍫', note: 'Spesso contiene latte, frutta a guscio o soia: leggi l\'etichetta.' },
        eaa: { n: 'Aminoacidi (EAA o BCAA)', unit: 'g', qty: 10, kcal: 40, p: 9, allergens: '', icon: '💧', note: 'Se mangi abbastanza proteine di solito non servono.' },
        creatina: { n: 'Creatina', unit: 'g', qty: 3, kcal: 0, p: 0, allergens: '', icon: '⚡', note: 'Non ha calorie né proteine utili: non cambia il menù. Bevi acqua a sufficienza.' },
        preworkout: { n: 'Pre-workout', unit: 'g', qty: 10, kcal: 10, p: 0, caffeine: 200, allergens: '', icon: '🔥', note: 'Quasi sempre contiene caffeina: scrivi quanta ne indica l\'etichetta.' },
        caffeina: { n: 'Caffeina (compresse)', unit: 'pz', qty: 1, kcal: 0, p: 0, caffeine: 100, allergens: '', icon: '☕', note: 'Conta anche caffè, energy drink e tè della giornata.' },
        multivitaminico: { n: 'Multivitaminico', unit: 'pz', qty: 1, kcal: 0, p: 0, vitd: 5, allergens: '', icon: '💊', note: 'Evita di sommare più prodotti con le stesse vitamine.' },
        vitamina_d: { n: 'Vitamina D', unit: 'pz', qty: 1, kcal: 0, p: 0, vitd: 25, allergens: '', icon: '☀️', note: '1 µg = 40 UI (es. 1000 UI = 25 µg).' },
        omega3: { n: 'Omega-3 (olio di pesce)', unit: 'pz', qty: 1, kcal: 9, p: 0, allergens: 'F', icon: '🐟', note: 'Contiene pesce (esistono versioni da alghe).' },
        magnesio: { n: 'Magnesio', unit: 'pz', qty: 1, kcal: 0, p: 0, mg: 150, allergens: '', icon: '💊', note: 'Dosi alte possono avere un effetto lassativo.' },
        elettroliti: { n: 'Sali minerali / elettroliti', unit: 'g', qty: 10, kcal: 35, p: 0, allergens: '', icon: '💧', note: 'Utili soprattutto con molto sudore o caldo.' },
        altro: { n: 'Altro integratore', unit: 'g', qty: 10, kcal: 0, p: 0, allergens: '', icon: '💊', note: 'Scrivi calorie e proteine dall\'etichetta.' }
    };
    const ALLERGEN_NAMES = { D: 'latte', T: 'lattosio', G: 'glutine', N: 'frutta a guscio', F: 'pesce', Y: 'soia' };

    // Media al giorno: "solo nei giorni di allenamento" pesa giorni/7
    function dailyTotals(list, trainingDays) {
        const days = Math.min(7, Math.max(1, +trainingDays || 3));
        const t = { kcal: 0, p: 0, caffeineMax: 0, caffeineAvg: 0, vitd: 0, mg: 0, proteinProducts: 0 };
        (list || []).forEach(s => {
            const base = CATALOG[s.type] || CATALOG.altro;
            const servings = Math.max(0, +s.servings || 0);
            const w = s.when === 'allenamento' ? days / 7 : 1;
            const kcal = (+s.kcal || 0) * servings, p = (+s.p || 0) * servings;
            t.kcal += kcal * w; t.p += p * w;
            const caf = (+s.caffeine || 0) * servings;
            t.caffeineMax += caf; t.caffeineAvg += caf * w;
            t.vitd += (+s.vitd || 0) * servings;
            t.mg += (+s.mg || 0) * servings;
            if (p > 0 && ['whey', 'caseina', 'veg_protein', 'gainer', 'barretta', 'eaa'].includes(s.type)) t.proteinProducts++;
            t.servingCaffeine = Math.max(t.servingCaffeine || 0, +s.caffeine || 0);
            void base;
        });
        t.kcal = Math.round(t.kcal); t.p = Math.round(t.p);
        return t;
    }

    // Controlli: restituisce avvisi { level: 'warn'|'info', text }
    function checks(list, totals, ctx) {
        const out = [];
        const age = +ctx.age || 0, weight = +ctx.weight || 0;
        const adult = !age || age >= 18;
        // Caffeina (EFSA)
        if (totals.caffeineMax > 0) {
            const dailyLimit = adult ? 400 : Math.round(3 * (weight || 50));
            if (totals.caffeineMax > dailyLimit) out.push({ level: 'warn', text: `Caffeina dagli integratori: ${totals.caffeineMax} mg nei giorni in cui li prendi. Il limite ritenuto sicuro ${adult ? 'per un adulto è 400 mg al giorno' : `alla tua età è circa ${dailyLimit} mg al giorno (3 mg per kg)`}, contando anche caffè, tè ed energy drink.` });
            else out.push({ level: 'info', text: `Caffeina dagli integratori: ${totals.caffeineMax} mg. Ricorda di sommare caffè (circa 80 mg a espresso), tè ed energy drink: il limite per un adulto è 400 mg al giorno, 200 mg in gravidanza.` });
            if (adult && (totals.servingCaffeine || 0) > 200) out.push({ level: 'warn', text: `Una singola porzione supera 200 mg di caffeina: è oltre la dose singola considerata sicura per un adulto.` });
            out.push({ level: 'info', text: 'Evita la caffeina nelle 6 ore prima di dormire: peggiora il sonno e quindi il recupero.' });
        }
        // Vitamina D (EFSA UL 100 µg)
        if (totals.vitd > 100) out.push({ level: 'warn', text: `Vitamina D dagli integratori: ${totals.vitd} µg al giorno (${totals.vitd * 40} UI). Il limite massimo tollerabile è 100 µg (4000 UI) al giorno: parlane con il medico.` });
        // Magnesio da integratori (EFSA UL 250 mg)
        if (totals.mg > 250) out.push({ level: 'warn', text: `Magnesio dagli integratori: ${totals.mg} mg al giorno. Oltre 250 mg può dare disturbi intestinali.` });
        // Doppioni
        const multi = list.filter(s => s.type === 'multivitaminico').length;
        if (multi > 1) out.push({ level: 'warn', text: 'Hai più multivitaminici: rischi di raddoppiare le stesse vitamine.' });
        // Proteine: quanto arriva dagli integratori
        if (ctx.proteinTarget && totals.p > ctx.proteinTarget * 0.5) out.push({ level: 'warn', text: `Più di metà delle proteine (${totals.p} g su ${ctx.proteinTarget} g) arriva dagli integratori: meglio ridurli e prenderle da cibi veri, che danno anche fibre, vitamine e minerali.` });
        else if (ctx.proteinTarget && totals.p > ctx.proteinTarget * 0.35) out.push({ level: 'info', text: `Gli integratori coprono ${Math.round((totals.p / ctx.proteinTarget) * 100)}% delle tue proteine: va bene, ma non aumentarli.` });
        if (totals.proteinProducts >= 3) out.push({ level: 'info', text: 'Usi diversi prodotti proteici: spesso uno basta, se il menù copre il resto.' });
        // Allergie e dieta
        const prefs = ctx.foodPrefs || {};
        const forbidden = new Set();
        (prefs.allergies || []).forEach(a => { const map = { latte: 'D', lattosio: 'T', glutine: 'G', frutta_guscio: 'N', pesce: 'F', soia: 'Y' }; if (map[a]) forbidden.add(map[a]); });
        if (prefs.diet === 'vegano') ['D', 'T', 'F'].forEach(c => forbidden.add(c));
        if (prefs.diet === 'vegetariano') forbidden.add('F');
        list.forEach(s => {
            const base = CATALOG[s.type];
            if (!base) return;
            const hit = base.allergens.split('').filter(c => forbidden.has(c));
            if (hit.length) out.push({ level: 'warn', text: `${s.name || base.n}: di solito contiene ${[...new Set(hit.map(c => ALLERGEN_NAMES[c]))].join(', ')}, che hai indicato di evitare. Controlla l'etichetta o scegli una versione adatta.` });
        });
        if (!adult && list.some(s => ['preworkout', 'caffeina', 'creatina', 'gainer'].includes(s.type))) {
            out.push({ level: 'warn', text: 'Sotto i 18 anni pre-workout, caffeina, creatina e gainer sono sconsigliati senza il parere del medico.' });
        }
        return out;
    }

    // Obiettivi per il solo cibo, tolto quello che arriva dagli integratori
    function foodTargets(targets, totals) {
        const out = { kcal: targets.kcal, protein: targets.protein };
        if (targets.kcal) out.kcal = Math.max(Math.round(targets.kcal * 0.7), targets.kcal - totals.kcal); // il cibo resta almeno il 70%
        if (targets.protein) out.protein = Math.max(Math.round(targets.protein * 0.5), targets.protein - totals.p);
        return out;
    }

    self.GymSupplements = { CATALOG, dailyTotals, checks, foodTargets };
})();
