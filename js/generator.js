/* GymApp - Generatore di scheda mensile.
   Crea 4 settimane di allenamento in base a giorni, obiettivo, corporatura, esperienza, età e sesso.
   Le indicazioni sono generali: non sostituiscono un istruttore o un medico. */
(function () {
    'use strict';

    // Esercizi per schema motorio. c = multiarticolare, heavy = da evitare in età avanzata,
    // min = livello minimo (0 principiante, 1 intermedio, 2 avanzato), core/cardio = prescrizione dedicata.
    const POOL = {
        squat: [
            { n: 'Squat con bilanciere', c: true, heavy: true, min: 1 },
            { n: 'Leg press', c: true },
            { n: 'Goblet squat con manubrio', c: true },
            { n: 'Squat al multipower', c: true, min: 1 }
        ],
        hinge: [
            { n: 'Stacchi rumeni con bilanciere', c: true, heavy: true, min: 1 },
            { n: 'Stacchi rumeni con manubri', c: true },
            { n: 'Hip thrust con bilanciere', c: true }
        ],
        glute: [{ n: 'Hip thrust con bilanciere', c: true }, { n: 'Affondi indietro con manubri', c: true }],
        lunge: [{ n: 'Affondi con manubri', c: true }, { n: 'Affondi indietro con manubri', c: true }],
        quadIso: [{ n: 'Leg extension' }],
        hamIso: [{ n: 'Leg curl sdraiato' }, { n: 'Leg curl da seduto' }],
        calf: [{ n: 'Calf in piedi' }, { n: 'Calf alla leg press' }],
        hpush: [
            { n: 'Panca piana con bilanciere', c: true, min: 1 },
            { n: 'Spinte con manubri su panca piana', c: true },
            { n: 'Piegamenti sulle braccia', c: true, bw: true }
        ],
        incPush: [
            { n: 'Spinte con manubri su panca 30°', c: true },
            { n: 'Panca 30° al multipower', c: true }
        ],
        chestIso: [{ n: 'Croci con manubri su panca piana' }, { n: 'Peck deck' }, { n: 'Croci ai cavi' }],
        vpull: [
            { n: 'Lat machine presa larga', c: true },
            { n: 'Lat machine presa stretta (triangolo)', c: true },
            { n: 'Trazioni alla sbarra', c: true, min: 2 }
        ],
        hpull: [
            { n: 'Pulley basso con triangolo', c: true },
            { n: 'Rematore con manubrio', c: true },
            { n: 'T-bar row', c: true, min: 1 }
        ],
        vpush: [
            { n: 'Spinte con manubri in alto (shoulder press)', c: true },
            { n: 'Arnold press', c: true, min: 1 }
        ],
        latRaise: [{ n: 'Alzate laterali con manubri' }],
        rearDelt: [{ n: 'Face pull al cavo' }, { n: 'Deltoidi posteriori su panca 30°' }],
        biceps: [
            { n: 'Curl con manubri alternato' }, { n: 'Curl a martello' },
            { n: 'Curl con bilanciere EZ' }, { n: 'Curl su panca inclinata 45°' }
        ],
        triceps: [
            { n: 'Push down tricipiti con corda' }, { n: 'French press con manubri' },
            { n: 'Dip alle parallele', c: true, min: 1, bw: true }
        ],
        core: [{ n: 'Plank', core: 'time' }, { n: 'Crunch', core: 'reps' }, { n: 'Leg raise su panca', core: 'reps' }],
        cardio: [{ n: 'Cardio: cyclette, ellittica o tapis roulant', cardio: true }]
    };

    // Giorni-tipo: elenco di schemi motori (gli extra si aggiungono con l'esperienza)
    const DAY_TYPES = {
        fbA: { name: 'Full body A', focus: 'tutto il corpo', slots: ['squat', 'hpush', 'hpull', 'vpush', 'hamIso', 'core'], extra: ['biceps', 'triceps'] },
        fbB: { name: 'Full body B', focus: 'tutto il corpo', slots: ['hinge', 'incPush', 'vpull', 'latRaise', 'quadIso', 'core'], extra: ['triceps', 'calf'] },
        fbC: { name: 'Full body C', focus: 'tutto il corpo', slots: ['lunge', 'hpush', 'vpull', 'rearDelt', 'biceps', 'core'], extra: ['triceps', 'calf'] },
        push: { name: 'Spinta', focus: 'petto, spalle, tricipiti', slots: ['hpush', 'incPush', 'vpush', 'latRaise', 'chestIso', 'triceps'], extra: ['triceps', 'core'] },
        pull: { name: 'Tirata', focus: 'dorso, deltoidi posteriori, bicipiti', slots: ['vpull', 'hpull', 'hpull', 'rearDelt', 'biceps', 'biceps'], extra: ['core'] },
        legs: { name: 'Gambe', focus: 'gambe, glutei, addome', slots: ['squat', 'hinge', 'quadIso', 'hamIso', 'calf', 'core'], extra: ['lunge'] },
        upper: { name: 'Parte alta', focus: 'petto, dorso, spalle, braccia', slots: ['hpush', 'hpull', 'vpush', 'vpull', 'biceps', 'triceps'], extra: ['latRaise'] },
        lower: { name: 'Parte bassa', focus: 'gambe, glutei, addome', slots: ['squat', 'hinge', 'lunge', 'hamIso', 'calf', 'core'], extra: ['quadIso'] }
    };

    function schedule(days, level) {
        switch (days) {
            case 2: return [['fbA', 0], ['fbB', 0]];
            case 3: return level === 0 ? [['fbA', 0], ['fbB', 0], ['fbC', 0]] : [['push', 0], ['pull', 0], ['legs', 0]];
            case 4: return [['upper', 0], ['lower', 0], ['upper', 1], ['lower', 1]];
            case 5: return [['push', 0], ['pull', 0], ['legs', 0], ['upper', 1], ['lower', 1]];
            default: return [['push', 0], ['pull', 0], ['legs', 0], ['push', 1], ['pull', 1], ['legs', 1]];
        }
    }

    const GOALS = {
        massa: { label: 'Massa muscolare', comp: [4, '8-10', 90], iso: [3, '10-12', 60] },
        forza: { label: 'Forza', comp: [5, '5', 150], iso: [3, '8-10', 75] },
        dimagrire: { label: 'Dimagrire', comp: [3, '12-15', 60], iso: [3, '15', 45] },
        tonificare: { label: 'Tonificare', comp: [3, '10-12', 75], iso: [3, '12-15', 60] }
    };
    const BODY = { magro: 'Magro', normale: 'Normale', robusto: 'Robusto' };
    const LEVELS = ['Principiante', 'Intermedio', 'Avanzato'];

    const WEEKS = [
        { name: 'Adattamento', note: 'Settimana di adattamento: carichi moderati, chiudi ogni serie con 2-3 ripetizioni di margine.' },
        { name: 'Costruzione', note: 'Quando completi tutte le ripetizioni con buona tecnica, aumenta leggermente il carico.' },
        { name: 'Intensificazione', note: 'Prova ad aumentare il carico del 2,5-5% sugli esercizi principali.' },
        { name: 'Scarico', note: 'Settimana di scarico: carichi circa -20%, recupera per il mese successivo.' }
    ];

    function pick(slot, variant, ctx, used) {
        const pool = (POOL[slot] || []).filter(ex =>
            (ex.min || 0) <= ctx.level &&
            !(ex.heavy && ctx.age >= 60) &&
            !(ex.bw && ctx.age >= 65));
        if (!pool.length) return null;
        for (let k = 0; k < pool.length; k++) {
            const ex = pool[(variant + k) % pool.length];
            if (!used.has(ex.n)) { used.add(ex.n); return ex; }
        }
        return pool[variant % pool.length];
    }

    function prescribe(ex, slotIndex, p, week) {
        if (ex.cardio) {
            const min = p.goal === 'dimagrire' ? '20-25 min' : '15-20 min';
            return { sets: '1', reps: min, rest: '', notes: 'Ritmo costante: devi riuscire a parlare, ma con fatica.' };
        }
        if (ex.core) {
            const reps = ex.core === 'time' ? (p.level === 0 || p.age >= 55 ? '20-30s' : '30-45s') : (p.level === 0 ? '10-12' : '12-15');
            return { sets: String(week === 0 ? 2 : 3), reps, rest: '45s', notes: '' };
        }
        const g = GOALS[p.goal];
        let [sets, reps, rest] = ex.c ? g.comp : g.iso;
        const main = ex.c && slotIndex === 0;

        if (p.goal === 'forza' && ex.c && !main) { reps = '6-8'; rest = 120; }
        if (p.body === 'magro') { if (ex.c) rest += 30; else sets -= 1; }
        if (p.body === 'robusto') rest = Math.max(45, rest - 15);
        if (p.level === 0) { sets = Math.min(sets, 3); if (reps === '5' || reps === '6-8') reps = '8-10'; }
        if (p.level === 2 && main) sets += 1;
        if (p.age >= 45) { if (reps === '5' || reps === '6-8') reps = '8-10'; rest += 15; }
        if (p.age >= 60) sets = Math.min(sets, 3);
        if (ex.bw && ex.n.startsWith('Piegamenti')) reps = p.level === 0 ? '6-10' : '10-15';

        // Progressione mensile
        if (week === 0) sets -= 1;
        if (week === 2 && ex.c && !(p.age >= 60)) sets += 1;
        if (week === 3 && p.level > 0) sets -= 1;
        sets = Math.max(2, Math.min(sets, 6));

        const restLabel = rest >= 120 && rest % 60 === 0 ? `${rest / 60} min` : `${rest}s`;
        return { sets: String(sets), reps, rest: restLabel, notes: '' };
    }

    function generatePlan(input) {
        const p = {
            days: Math.min(6, Math.max(2, parseInt(input.days, 10) || 3)),
            goal: GOALS[input.goal] ? input.goal : 'tonificare',
            body: BODY[input.body] ? input.body : 'normale',
            level: Math.min(2, Math.max(0, parseInt(input.level, 10) || 0)),
            age: parseInt(input.age, 10) || 30,
            weight: parseFloat(String(input.weight).replace(',', '.')) || 0,
            height: parseFloat(String(input.height || '').replace(',', '.')) || 0,
            sex: input.sex === 'F' || input.sex === 'M' ? input.sex : '',
            cycle: parseInt(input.cycle, 10) || 0
        };
        const plan = schedule(p.days, p.level);
        const perDay = p.level === 0 ? 5 : (p.level === 1 ? 6 : 7);
        const addCardio = p.goal === 'dimagrire' || p.body === 'robusto';

        // Esercizi scelti una volta sola per giorno-tipo: restano uguali tutto il mese, cambia la progressione
        const dayExercises = plan.map(([type, variant], dayIdx) => {
            const def = DAY_TYPES[type];
            let slots = def.slots.concat(def.extra);
            if (p.sex === 'F' && ['legs', 'lower', 'fbB'].includes(type)) slots.splice(2, 0, 'glute');
            slots = slots.slice(0, perDay);
            if (p.age >= 60 && !slots.includes('core')) slots[slots.length - 1] = 'core';
            const used = new Set();
            const chosen = slots.map(slot => pick(slot, variant + p.cycle, p, used)).filter(Boolean);
            if (addCardio) chosen.push(POOL.cardio[0]);
            const title = `Giorno ${dayIdx + 1} · ${def.name}${variant ? ' B' : ''}`;
            return { title, focus: def.focus, exercises: chosen };
        });

        const sections = WEEKS.map((w, weekIdx) => {
            const isLast = weekIdx === 3;
            const weekName = isLast && p.level === 0 ? 'Consolidamento' : w.name;
            const weekNote = isLast && p.level === 0 ? 'Mantieni i carichi della settimana scorsa e cura la tecnica.' : w.note;
            return {
                sectionName: `Settimana ${weekIdx + 1} · ${weekName}`,
                days: dayExercises.map(d => ({
                    name: d.title,
                    exercises: d.exercises.map((ex, i) => {
                        const rx = prescribe(ex, i, p, isLast && p.level === 0 ? 2 : weekIdx);
                        const notes = [];
                        if (i === 0) notes.push(`Prima: 5-10 min di riscaldamento e 1-2 serie leggere. ${weekNote}`);
                        if (rx.notes) notes.push(rx.notes);
                        return { name: ex.n, sets: rx.sets, reps: rx.reps, rest: rx.rest, load: '', notes: notes.join(' '), videoId: '' };
                    })
                }))
            };
        });

        return { sections, profile: p, advice: buildAdvice(p) };
    }

    function round(n, step = 5) { return Math.round(n / step) * step; }

    function buildAdvice(p) {
        const tips = [];
        const facts = [];
        if (p.weight && p.height) {
            const bmi = p.weight / Math.pow(p.height / 100, 2);
            const cat = bmi < 18.5 ? 'sottopeso' : bmi < 25 ? 'normopeso' : bmi < 30 ? 'sovrappeso' : 'obesità';
            facts.push({ label: 'BMI', value: bmi.toFixed(1).replace('.', ','), hint: `${cat} (indice indicativo: non distingue muscoli e grasso)` });
        }
        if (p.weight) {
            const [lo, hi] = p.goal === 'massa' || p.goal === 'forza' ? [1.6, 2.2] : p.goal === 'dimagrire' ? [1.8, 2.2] : [1.4, 1.8];
            facts.push({ label: 'Proteine al giorno', value: `${round(p.weight * lo)}-${round(p.weight * hi)} g`, hint: `circa ${String(lo).replace('.', ',')}-${String(hi).replace('.', ',')} g per kg di peso` });
            const water = p.weight * 0.033;
            facts.push({ label: 'Acqua al giorno', value: `${water.toFixed(1).replace('.', ',')} l circa`, hint: 'di più nei giorni di allenamento e quando fa caldo' });
        }
        const body = {
            magro: 'Corporatura magra: allenamenti brevi e intensi, recuperi più lunghi. Se vuoi crescere, mangia un po\' più del tuo fabbisogno (circa 300-500 kcal in più) e non saltare i pasti.',
            normale: 'Corporatura normale: segui la progressione e aumenta i carichi gradualmente.',
            robusto: 'Corporatura robusta: recuperi più brevi e cardio a fine seduta. Cammina molto anche nei giorni di riposo (8-10 mila passi).'
        };
        tips.push(body[p.body]);
        const goals = {
            massa: 'Per la massa conta la costanza: stessi esercizi per tutto il mese, aumentando il carico quando completi le ripetizioni.',
            forza: 'Per la forza: tecnica perfetta sui primi esercizi, recuperi completi, carichi crescenti a piccoli passi.',
            dimagrire: 'Per dimagrire conta soprattutto l\'alimentazione: un leggero deficit calorico, proteine alte e allenamento costante.',
            tonificare: 'Per tonificare: ritmo controllato, recuperi brevi e poco tempo morto tra un esercizio e l\'altro.'
        };
        tips.push(goals[p.goal]);
        if (p.level === 0) tips.push('Sei all\'inizio: chiedi all\'istruttore di controllare la tecnica dei primi allenamenti, soprattutto su squat e stacchi.');
        if (p.age >= 40) tips.push('Dopo i 40 anni il riscaldamento conta di più: dedica 10 minuti a mobilità e serie leggere.');
        if (p.age >= 60) tips.push('Ho escluso gli esercizi con bilanciere più impegnativi per la schiena: usa macchine e manubri con carichi controllati.');
        if (p.age < 18) tips.push('Sotto i 18 anni: carichi moderati e sempre con la supervisione di un istruttore.');
        tips.push('Dormi 7-9 ore: il muscolo cresce durante il recupero, non in palestra.');
        return {
            summary: `${p.days} giorni · ${GOALS[p.goal].label} · ${BODY[p.body]} · ${LEVELS[p.level]}`,
            facts,
            tips,
            disclaimer: 'Indicazioni generali, non mediche. Se non ti alleni da tempo o hai problemi di salute, fai prima un controllo medico.'
        };
    }

    self.GymGenerator = { generatePlan, GOALS, BODY, LEVELS, POOL };
})();
